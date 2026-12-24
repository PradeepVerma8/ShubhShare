"""Owner-only views for the existing QuickEvent organizer dashboard."""
import io
import json
import secrets
from collections import defaultdict

from flask import Blueprint, abort, jsonify, render_template, request, session, url_for
from PIL import Image, ImageOps, UnidentifiedImageError

import quickevent as qe
from quickevent_accounts import connect, csrf_token, current_organizer, require_organizer

workspace_bp = Blueprint("qe_workspace", __name__, url_prefix="/quickevent")


def _catalog(uid):
    """Project only browser-safe fields. No credentials, PIN hashes or Drive identifiers."""
    by_event = defaultdict(list)
    with connect() as db:
        albums = db.execute("""
            SELECT a.id,a.event_id,a.name,a.status,a.hidden,
                   COUNT(CASE WHEN m.media_type='image' THEN 1 END) AS photos,
                   COUNT(CASE WHEN m.media_type='video' THEN 1 END) AS videos,
                   (SELECT p.id FROM media p WHERE p.event_id=a.event_id AND p.album_id=a.id
                    AND p.media_type='image' ORDER BY p.uploaded_at DESC,p.id LIMIT 1) AS recent,
                   MAX(CASE WHEN m.id=a.cover_media_id AND m.media_type='image' THEN m.id END) AS cover
            FROM albums a JOIN events e ON a.event_id=e.id
            LEFT JOIN media m ON m.event_id=a.event_id AND m.album_id=a.id
            WHERE e.owner_id=? GROUP BY a.id ORDER BY a.sort_order,a.id
        """, (uid,))
        for row in albums:
            by_event[row["event_id"]].append(dict(row))
        events = []
        for row in db.execute("SELECT * FROM events WHERE owner_id=? ORDER BY created_at DESC,id", (uid,)):
            event = {key: row[key] for key in (
                "id", "name", "event_type", "location", "bride_name", "groom_name", "description",
                "start_date", "end_date", "expires_at", "guest_download", "ai_search",
                "archived", "drive_status", "guest_enabled", "guest_visits",
            )}
            eid = row["id"]
            albums = by_event[eid]
            event.update(
                albums=albums, details=json.loads(row["custom_details"]),
                photos=sum(a["photos"] for a in albums), videos=sum(a["videos"] for a in albums),
                available=bool(qe._guest_available(row) and (row["access_pin"] or row["guest_key"])),
                pin_required=bool(row["access_pin"]),
                guest_url=qe.guest_url(row),
                cover=url_for("qe_workspace.cover", event_id=eid) if row["cover_drive_id"] else "",
                delete_url=url_for("quickevent_delete_event", event_id=eid),
            )
            events.append(event)
    missing = qe.unavailable_events(uid, {event["id"] for event in events if event["drive_status"] == "ready"})
    return [event for event in events if event["id"] not in missing]


def dashboard():
    if session.get("qe_review") and not current_organizer():
        # A verified review ticket permits only this read-only dashboard.
        from google_drive import root_recovery
        return root_recovery()
    uid = require_organizer()
    organizer = current_organizer()
    parts = organizer["display_name"].split() or [organizer["email"].split("@")[0]]
    initials = (parts[0][0] + (parts[-1][0] if len(parts) > 1 else "")).upper()
    return render_template(
        "quickevent_workspace.html", events=_catalog(uid), organizer=organizer,
        drive=qe._drive_page_status(uid), csrf_token=csrf_token(), first=parts[0],
        initials=initials, event_types=qe.EVENT_TYPES, defaults=qe.WEDDING_ALBUMS,
    )


@workspace_bp.get("/dashboard/events")
def catalog():
    return jsonify(events=_catalog(require_organizer()))


@workspace_bp.post("/manage/event/<event_id>/edit")
def edit(event_id):
    event = qe._require_owner(event_id)
    qe._event_or_404(event_id)
    try:
        fields = qe.event_fields(request.form)
        # Older events may have couple names but no type. Hidden inputs are omitted on edit.
        if fields["event_type"] == event["event_type"]:
            for key in ("bride_name", "groom_name"):
                if key not in request.form:
                    fields[key] = event[key] or ""
        _, details = qe._event_options(request.form)
    except ValueError as exc:
        return jsonify(error=str(exc)), 400
    with connect() as db:
        if db.execute("SELECT 1 FROM events WHERE owner_id=? AND id<>? AND lower(trim(name))=lower(?)",
                      (event["owner_id"], event_id, fields["name"])).fetchone():
            return jsonify(error="You already have an event with this name."), 409
    try:
        service = qe.get_service(event["owner_id"])
        folders = qe.ensure_event_folders(service, event_id, fields["name"], [])
        metadata = {**fields, "id": event_id, "custom_details": details, "storage_provider": "google_drive",
                    "created_at": event["created_at"], "updated_at": qe._utc_now(),
                    "guest_download": bool(fields["guest_download"]), "guest_upload_enabled": False}
        metadata["ai_search_enabled"] = bool(metadata.pop("ai_search"))
        qe.create_or_update_json_file(service, "event.json", folders["event_id"], metadata,
                                      {"quickevent_app": "QuickShare", "quickevent_event_id": event_id,
                                       "quickevent_type": "event_metadata"}, overwrite=True)
    except Exception:
        return jsonify(error="Could not save event details to your Drive. Check your connection."), 503
    with connect() as db:
        db.execute("""UPDATE events SET name=?,event_type=?,location=?,bride_name=?,groom_name=?,
                   start_date=?,end_date=?,description=?,expires_at=?,ai_search=?,guest_download=?,custom_details=?
                   WHERE id=? AND owner_id=?""",
                   (fields["name"], fields["event_type"], fields["location"], fields["bride_name"],
                    fields["groom_name"], fields["start_date"], fields["end_date"], fields["description"],
                    fields["expires_at"], fields["ai_search"], fields["guest_download"],
                    json.dumps(details, ensure_ascii=False), event_id, event["owner_id"]))
    return jsonify(success=True)


@workspace_bp.route("/manage/event/<event_id>/cover", methods=["GET", "PUT"])
def cover(event_id):
    event = qe._require_owner(event_id)
    uid = event["owner_id"]
    if request.method in ("GET", "HEAD"):
        if not event["cover_drive_id"]:
            abort(404)
        try:
            with qe.stream_drive_file(uid, event["cover_drive_id"]) as upstream:
                content = qe.read_media_bytes(upstream, 12 * 1024 * 1024)
            if not content:
                raise ValueError
            return qe.Response(bytes(content), mimetype="image/jpeg")
        except Exception:
            return jsonify(error="Cover is unavailable."), 503
    qe._event_or_404(event_id)
    if not request.content_length or request.content_length > 10 * 1024 * 1024:
        return jsonify(error="Choose a cover photo under 10 MB."), 413
    try:
        with Image.open(io.BytesIO(request.get_data(cache=False)), formats=["JPEG", "PNG", "WEBP"]) as image:
            if image.width * image.height > 32000000:
                raise ValueError
            image.thumbnail((1920, 1280))
            output = io.BytesIO()
            ImageOps.exif_transpose(image).convert("RGB").save(output, "JPEG", quality=87)
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError):
        return jsonify(error="Choose a valid JPEG, PNG or WebP image up to 32 megapixels."), 400
    try:
        service = qe.get_service(uid)
        folders = qe.ensure_event_folders(service, event_id, event["name"], [])
        file = qe.create_drive_file(service, "cover.jpg", folders["event_id"], output.getvalue(),
                                    "image/jpeg", {"quickevent_event_id": event_id, "quickevent_type": "cover"})
    except Exception:
        return jsonify(error="Could not upload the cover. Check your Google Drive storage."), 503
    with connect() as db:
        db.execute("UPDATE events SET cover_drive_id=? WHERE id=? AND owner_id=?", (file["id"], event_id, uid))
    return jsonify(success=True)


@workspace_bp.post("/manage/event/<event_id>/rotate")
def rotate(event_id):
    event = qe._require_owner(event_id)
    if not qe._guest_available(event):
        return jsonify(error="Enable guest access before generating a new link."), 409
    with connect() as db:
        db.execute("UPDATE events SET guest_key=?,guest_version=guest_version+1 WHERE id=? AND owner_id=?",
                   (secrets.token_urlsafe(24), event_id, event["owner_id"]))
        db.execute("UPDATE photographer_tokens SET revoked=1 WHERE event_id=?", (event_id,))
    return jsonify(success=True)


@workspace_bp.post("/manage/album/<album_id>/cover")
def album_cover(album_id):
    event = qe._require_owner(album_id=album_id)
    media_id = request.form.get("media_id") or None
    with connect() as db:
        if media_id and not db.execute(
            "SELECT 1 FROM media WHERE id=? AND album_id=? AND event_id=? AND media_type='image'",
            (media_id, album_id, event["id"]),
        ).fetchone():
            abort(404)
        db.execute("UPDATE albums SET cover_media_id=? WHERE id=? AND event_id=?",
                   (media_id, album_id, event["id"]))
    return jsonify(success=True)


@workspace_bp.post("/manage/album/<album_id>/delete")
def delete_album(album_id):
    event = qe._require_owner(album_id=album_id)
    if request.form.get("confirm_delete") != album_id:
        return jsonify(error="Confirm the album before removing it."), 400
    with connect() as db:
        db.execute("BEGIN IMMEDIATE")
        db.execute("DELETE FROM qe_album_claims WHERE album_id=? AND event_id=?", (album_id, event["id"]))
        # Only remove records from the gallery. Never delete originals from Drive.
        db.execute("DELETE FROM albums WHERE id=? AND event_id=?", (album_id, event["id"]))
    return jsonify(success=True)

