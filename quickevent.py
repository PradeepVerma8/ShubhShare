import unicodedata
import hmac
from quickevent_drive_store import migrate as migrate_drive, resolve, missing_event_folders, trash_event_folder, MappingConflict
import hashlib
import io
import json
import mimetypes
import os
import re
import secrets
import sqlite3
from database import Postgres, init_postgres, production
from config.quickevent_urls import public_origin
import threading
import time
from quickevent_accounts import (
    connect as _connect, current_organizer, csrf_token as _csrf_token, end_session,
    init_accounts, init_login_sessions, owner_id, require_organizer, start_admin_session,
    valid_csrf as _valid_csrf_token,
)
from datetime import timezone, date, datetime, timedelta
from pathlib import Path

import qrcode
from werkzeug.exceptions import NotFound
from support import restricted
from cryptography.fernet import InvalidToken
from PIL import Image, ImageOps, UnidentifiedImageError
from flask import (
    current_app, g,
    Response,
    abort,
    flash,
    jsonify,
    redirect,
    render_template,
    request,
    send_file,
    session,
    url_for,
)
from werkzeug.utils import secure_filename
from werkzeug.security import check_password_hash, generate_password_hash
from google_drive import (
    create_drive_file as create_drive_file,
    drive_thumbnail,
    ensure_event_folders, ensure_root_folder, drive_failure, paused_status,
    get_service,
    is_connected,
    create_resumable_upload_session,
    verify_file,
    create_or_update_json_file,
    query_resumable_upload_session,
    forward_resumable_upload_chunk,
    storage_status,
    configuration_ready,
    sign_in_available,
    stream_file_to_resumable_session,
    stream_drive_file,
    delete_drive_file,
    encrypt_sensitive,
    decrypt_sensitive,
    UploadSessionExpired,
    move_drive_file,
    read_media_bytes,
    update_json_file,
)


DB_LOCK = threading.RLock()
THUMBNAIL_LOCK = threading.Lock()
THUMBNAIL_JOBS = set()

IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".bmp", ".gif", ".heic", ".tif", ".tiff"}
VIDEO_EXTENSIONS = {".mp4", ".mov", ".m4v", ".mkv", ".avi", ".webm", ".3gp"}
EVENT_VIDEO_LIMIT_GB = 5


def init_quickevent_db():
    with DB_LOCK, _connect() as conn:
        if isinstance(conn, Postgres):
            init_postgres(conn)
        else:
            _init_sqlite(conn)
        from config.seo_store import migrate
        migrate(conn)
        migrate_drive(conn)
        # Additive migrations preserve existing organizer data and original guest URLs.
        columns = {r["name"] for r in conn.execute("PRAGMA table_info(events)")} if not isinstance(conn, Postgres) else set()
        for key, spec in (("event_type", "TEXT NOT NULL DEFAULT 'Other'"),
                          ("location", "TEXT NOT NULL DEFAULT ''"),
                          ("cover_drive_id", "TEXT"), ("guest_key", "TEXT"),
                          ("guest_visits", "BIGINT NOT NULL DEFAULT 0")):
            if key not in columns:
                guard = "IF NOT EXISTS " if isinstance(conn, Postgres) else ""
                conn.execute(f"ALTER TABLE events ADD COLUMN {guard}{key} {spec}")
        init_login_sessions(conn)
        admin_password = (os.environ.get("QUICKEVENT_ADMIN_PASSWORD", "").strip()
                          or os.environ.get("QUICKSHARE_ADMIN_PASSWORD", "").strip())
        if production() and admin_password and len(admin_password) < 16:
            raise RuntimeError("Set a strong administrator password (at least 16 characters)")
        if admin_password:
            existing = conn.execute("SELECT id FROM admins WHERE username='admin'").fetchone()
            if not existing:
                conn.execute(
                    "INSERT INTO admins(username,password_hash,created_at) VALUES (?, ?, ?) ON CONFLICT(username) DO NOTHING",
                    ("admin", generate_password_hash(admin_password), datetime.now(timezone.utc).replace(tzinfo=None).isoformat() + "Z"),
                )


def _init_sqlite(conn):
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS admins (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT UNIQUE NOT NULL,
            password_hash TEXT NOT NULL,
            created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS events (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            bride_name TEXT,
            groom_name TEXT,
            start_date TEXT,
            end_date TEXT,
            description TEXT,
            access_pin TEXT,
            storage_mode TEXT NOT NULL DEFAULT 'hybrid',
            expires_at TEXT,
            guest_download INTEGER NOT NULL DEFAULT 1,
            ai_search INTEGER NOT NULL DEFAULT 0,
            guest_upload INTEGER NOT NULL DEFAULT 0,
            archived INTEGER NOT NULL DEFAULT 0,
            drive_status TEXT NOT NULL DEFAULT 'ready',
            created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS albums (
            id TEXT PRIMARY KEY,
            event_id TEXT NOT NULL,
            name TEXT NOT NULL,
            sort_order INTEGER NOT NULL DEFAULT 0,
            status TEXT NOT NULL DEFAULT 'Upcoming',
            hidden INTEGER NOT NULL DEFAULT 0,
            cover_media_id TEXT,
            starts_at TEXT,
            ends_at TEXT,
            created_at TEXT NOT NULL,
            FOREIGN KEY(event_id) REFERENCES events(id) ON DELETE CASCADE
        );
        CREATE TABLE IF NOT EXISTS media (
            id TEXT PRIMARY KEY,
            event_id TEXT NOT NULL,
            album_id TEXT NOT NULL,
            original_name TEXT NOT NULL,
            media_type TEXT NOT NULL,
            mime_type TEXT,
            size_bytes INTEGER NOT NULL DEFAULT 0,
            sha256 TEXT,
            original_path TEXT,
            preview_path TEXT,
            thumbnail_path TEXT,
            photographer_id TEXT,
            captured_at TEXT,
            uploaded_at TEXT NOT NULL,
            FOREIGN KEY(event_id) REFERENCES events(id) ON DELETE CASCADE,
            FOREIGN KEY(album_id) REFERENCES albums(id) ON DELETE CASCADE
        );
        CREATE TABLE IF NOT EXISTS photographer_tokens (
            token TEXT PRIMARY KEY,
            event_id TEXT NOT NULL,
            label TEXT,
            expires_at TEXT,
            revoked INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL,
            FOREIGN KEY(event_id) REFERENCES events(id) ON DELETE CASCADE
        );
        CREATE INDEX IF NOT EXISTS idx_media_event_album ON media(event_id, album_id);
        CREATE INDEX IF NOT EXISTS idx_albums_event ON albums(event_id, sort_order);
        """
    )
    for column, definition in (
        ("custom_details", "TEXT NOT NULL DEFAULT '[]'"),
        ("cover_path", "TEXT"),
        ("cover_media_id", "TEXT"),
        ("drive_status", "TEXT NOT NULL DEFAULT 'ready'"),
    ):
        try:
            conn.execute(f"ALTER TABLE events ADD COLUMN {column} {definition}")
        except sqlite3.OperationalError:
            pass
    conn.execute(
        """CREATE TABLE IF NOT EXISTS processing_jobs (
            id TEXT PRIMARY KEY,
            media_id TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'pending',
            error TEXT,
            attempts INTEGER NOT NULL DEFAULT 0,
            updated_at TEXT NOT NULL,
            FOREIGN KEY(media_id) REFERENCES media(id) ON DELETE CASCADE
        )"""
    )
    conn.execute(
        """CREATE TABLE IF NOT EXISTS upload_sessions (
            id TEXT PRIMARY KEY,
            event_id TEXT NOT NULL,
            encrypted_payload TEXT NOT NULL,
            reserved_size INTEGER NOT NULL DEFAULT 0,
            status TEXT NOT NULL DEFAULT 'active',
            created_at TEXT NOT NULL,
            FOREIGN KEY(event_id) REFERENCES events(id) ON DELETE CASCADE
        )"""
    )
    upload_columns = {row["name"] for row in conn.execute("PRAGMA table_info(upload_sessions)")}
    if "reserved_size" not in upload_columns:
        conn.execute("ALTER TABLE upload_sessions ADD COLUMN reserved_size INTEGER NOT NULL DEFAULT 0")
    if "last_activity_at" not in upload_columns:
        conn.execute("ALTER TABLE upload_sessions ADD COLUMN last_activity_at TEXT")
    for column, definition in (
        ("storage_provider", "TEXT NOT NULL DEFAULT 'google_drive'"),
        ("drive_file_id", "TEXT"),
        ("thumbnail_file_id", "TEXT"),
        ("manifest_file_id", "TEXT"),
        ("drive_folder_id", "TEXT"),
        ("upload_status", "TEXT NOT NULL DEFAULT 'pending'"),
    ):
        try:
            conn.execute(f"ALTER TABLE media ADD COLUMN {column} {definition}")
        except sqlite3.OperationalError:
            pass
    init_accounts(conn)


def _event_or_404(event_id):
    with _connect() as conn:
        event = conn.execute(
            "SELECT e.* FROM events e JOIN organizers o ON o.id=e.owner_id "
            "WHERE e.id=? AND e.archived=0 AND e.drive_status='ready'",
            (event_id,),
        ).fetchone()
    if not event:
        abort(404)
    return event


def _is_owner(event):
    return bool(event["owner_id"] and event["owner_id"] == owner_id())


def _require_owner(event_id=None, *, album_id=None, media_id=None):
    uid = require_organizer()
    if request.method != "GET" and not _valid_csrf_token():
        abort(403)
    with _connect() as conn:
        query = "SELECT e.* FROM events e WHERE e.owner_id=? AND "
        if album_id is not None:
            query += "e.id=(SELECT event_id FROM albums WHERE id=?)"
            key = album_id
        elif media_id is not None:
            query += "e.id=(SELECT event_id FROM media WHERE id=?)"
            key = media_id
        else:
            query += "e.id=?"
            key = event_id
        event = conn.execute(query, (uid, key)).fetchone()
    if not event:
        abort(404)
    return event


def _guest_available(event):
    return (event["guest_enabled"] and not event["archived"] and not restricted("EV", event["id"]) and event["drive_status"] == "ready"
            and (not event["expires_at"] or event["expires_at"][:10] >= date.today().isoformat()))


def _check_guest_pin(event):
    if _is_owner(event):
        return True
    if not _guest_available(event):
        return False
    return bool((event["access_pin"] or event["guest_key"]) and session.get("qe_guest_" + event["id"]) == event["guest_version"])


def _require_admin():
    if not session.get("quickevent_admin"):
        abort(401)


def _safe_next_url(candidate):
    candidate = (candidate or "").strip()
    if (candidate.startswith("/") and not candidate.startswith("//") and "\\" not in candidate
            and not any(ord(character) < 32 for character in candidate)):
        return candidate
    return url_for("quickevent_admin")


def _drive_page_status(uid):
    configured = configuration_ready()
    paused = paused_status(uid)
    if paused:
        return dict(paused, configured=configured)
    result = {
        "configured": configured,
        "linked": is_connected(uid),
        "connected": False,
        "error": "",
    }
    if not configured:
        result["error"] = "Google sign-in is temporarily unavailable."
        return result
    try:
        if not result["linked"]:
            result["error"] = "Connect your Google Drive to create events and upload media."
            return result
        # get_service refreshes an expired access token using the stored refresh token.
        result.update(storage_status(uid))
        result["configured"] = True
        result["connected"] = True
    except Exception:
        result["error"] = "Google Drive is unavailable. Check the Drive settings or reconnect your account."
        result["reconnect"] = True
    return result


def _quickevent_error(title, message, status, return_url=None, return_label="Back to QuickEvent"):
    if request.accept_mimetypes.best == "application/json":
        return jsonify(success=False, error=f"{title}. {message}"), status
    return render_template(
        "quickevent_error.html",
        title=title,
        message=message,
        return_url=return_url or url_for("quickevent_home"),
        return_label=return_label,
    ), status


def _utc_now():
    return datetime.now(timezone.utc).replace(tzinfo=None).isoformat() + "Z"


def _upload_session_cutoff():
    return (datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(minutes=30)).isoformat() + "Z"


def _purge_inactive_upload_sessions(conn):
    return conn.execute(
        "DELETE FROM upload_sessions WHERE status='active' AND COALESCE(last_activity_at, created_at)<=?",
        (_upload_session_cutoff(),),
    ).rowcount


def cleanup_expired_upload_sessions():
    with DB_LOCK, _connect() as conn:
        return _purge_inactive_upload_sessions(conn)


def _save_upload_session(media_id, event_id, payload, quota):
    encrypted_payload = encrypt_sensitive(json.dumps(payload, separators=(",", ":")))
    with DB_LOCK, _connect() as conn:
        conn.execute("BEGIN IMMEDIATE")
        # A disconnect may have happened while Drive was creating the resumable URL.
        grant = conn.execute(
            "SELECT 1 FROM events e JOIN drive_connections d ON d.owner_id=e.owner_id "
            "JOIN albums a ON a.event_id=e.id WHERE e.id=? AND e.owner_id=? AND a.id=? "
            "AND e.archived=0 AND e.drive_status='ready'",
            (event_id, payload["owner_id"], payload["album_id"]),
        ).fetchone()
        if not grant:
            raise RuntimeError("Event or organizer Drive unavailable")
        _purge_inactive_upload_sessions(conn)
        reserved = int(conn.execute(
            "SELECT COALESCE(SUM(s.reserved_size),0) FROM upload_sessions s JOIN events e ON e.id=s.event_id "
            "WHERE s.status='active' AND e.owner_id=?", (payload["owner_id"],)
        ).fetchone()[0] or 0)
        new_total = int(quota["used"]) + reserved + int(payload["size"])
        if quota["total"] and new_total > int(quota["total"]):
            raise ValueError("Pending uploads plus this file would exceed available Google account storage")
        conn.execute(
            "INSERT INTO upload_sessions(id,event_id,encrypted_payload,reserved_size,status,created_at) VALUES(?,?,?,?, 'active',?)",
            (media_id, event_id, encrypted_payload, int(payload["size"]), _utc_now()),
        )


def _upload_actor():
    return "owner:" + owner_id() if owner_id() else "photo:" + hashlib.sha256(
        request.headers.get("X-QuickEvent-Token", "").encode()).hexdigest()


def _get_upload_session(media_id, event_id):
    actor = _upload_actor()
    with DB_LOCK, _connect() as conn:
        conn.execute("BEGIN IMMEDIATE")
        row = conn.execute(
            "SELECT s.encrypted_payload, e.owner_id FROM upload_sessions s "
            "JOIN events e ON e.id=s.event_id JOIN drive_connections d ON d.owner_id=e.owner_id "
            "WHERE s.id=? AND s.event_id=? AND s.status='active' AND e.archived=0 "
            "AND COALESCE(s.last_activity_at,s.created_at)>?",
            (media_id, event_id, _upload_session_cutoff()),
        ).fetchone()
        if not row:
            return None
        try:
            payload = json.loads(decrypt_sensitive(row["encrypted_payload"]))
        except (ValueError, InvalidToken) as exc:
            raise RuntimeError("Stored upload session could not be decrypted") from exc
        if (payload.get("owner_id") != row["owner_id"] or payload.get("event_id") != event_id
                or payload.get("actor") != actor):
            return None
        conn.execute(
            "UPDATE upload_sessions SET last_activity_at=? WHERE id=? AND event_id=?",
            (_utc_now(), media_id, event_id),
        )
        return payload


def _valid_media_header(filename, content):
    suffix = Path(filename).suffix.lower()
    if suffix in {".jpg", ".jpeg"}:
        return content.startswith(b"\xff\xd8\xff")
    if suffix == ".png":
        return content.startswith(b"\x89PNG\r\n\x1a\n")
    if suffix == ".gif":
        return content.startswith((b"GIF87a", b"GIF89a"))
    if suffix == ".webp":
        return len(content) >= 12 and content[:4] == b"RIFF" and content[8:12] == b"WEBP"
    if suffix == ".bmp":
        return content.startswith(b"BM")
    if suffix in {".tif", ".tiff"}:
        return content.startswith((b"II*\x00", b"MM\x00*"))
    if suffix in {".heic", ".heif"}:
        return len(content) >= 12 and content[4:8] == b"ftyp" and content[8:12] in {b"heic", b"heix", b"hevc", b"mif1"}
    if suffix in {".mp4", ".m4v", ".mov", ".3gp"}:
        return len(content) >= 12 and content[4:8] == b"ftyp"
    if suffix in {".webm", ".mkv"}:
        return content.startswith(b"\x1a\x45\xdf\xa3")
    if suffix == ".avi":
        return len(content) >= 12 and content[:4] == b"RIFF" and content[8:12] == b"AVI "
    return False


def _event_options(form):
    names = [item.strip() for item in form.getlist("album_name") if item.strip()]
    if len({_normalized(name) for name in names}) != len(names):
        raise ValueError("Choose a different name for each album.")
    labels, values = form.getlist("detail_label"), form.getlist("detail_value")
    if len(labels) != len(values):
        raise ValueError("Each event detail needs a label and a value.")
    details = []
    for label, value in zip(labels, values):
        label, value = label.strip(), value.strip()
        if not label and not value:
            continue
        if not label or not value:
            raise ValueError("Fill both parts of each detail or remove the unfinished row.")
        details.append({"label": label, "value": value})
    return names, details


def _normalized(name):
    return " ".join(unicodedata.normalize("NFKC", name).casefold().split())


def _creation_key():
    key = request.headers.get("Idempotency-Key") or request.form.get("idempotency_key", "")
    if len(key) > 160:
        abort(400)
    return key


def _request_id(conn, owner, scope, key, fingerprint, proposed):
    if not key:
        return proposed
    conn.execute("""INSERT INTO qe_creation_requests VALUES (?,?,?,?,?,?)
                    ON CONFLICT(owner_id,scope,request_key) DO NOTHING""",
                 (owner, scope, key, fingerprint, proposed, int(time.time())))
    row = conn.execute("""SELECT * FROM qe_creation_requests
                          WHERE owner_id=? AND scope=? AND request_key=?""", (owner, scope, key)).fetchone()
    if row["fingerprint"] != fingerprint:
        abort(409, "This request key belongs to a different submission.")
    return row["resource_id"]


def _claim_name(conn, eid, name, aid):
    normalized = _normalized(name)
    for other in conn.execute("SELECT id,name FROM albums WHERE event_id=?", (eid,)):
        if other["id"] != aid and _normalized(other["name"]) == normalized:
            return False
    conn.execute("""INSERT INTO qe_album_claims VALUES (?,?,?)
                    ON CONFLICT(event_id,normalized) DO NOTHING""", (eid, normalized, aid))
    return conn.execute("SELECT album_id FROM qe_album_claims WHERE event_id=? AND normalized=?",
                        (eid, normalized)).fetchone()[0] == aid


def _create_albums(conn, event_id, names):
    now = _utc_now()
    for index, name in enumerate(names):
        conn.execute(
            "INSERT INTO albums(id, event_id, name, sort_order, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING",
            (secrets.token_urlsafe(10), event_id, name, index, now),
        )


def _qr_png(data):
    image = qrcode.make(data)
    import io
    output = io.BytesIO()
    image.save(output, format="PNG")
    return output.getvalue()


def quickevent_home():
    return render_template("quickevent.html", organizer=current_organizer(),
                           sign_in_available=sign_in_available())


def organizer_logout():
    require_organizer()
    if not _valid_csrf_token():
        abort(403)
    end_session()
    return redirect(url_for("quickevent_home"))


def _saved(endpoint="quickevent_dashboard", **values):
    if request.accept_mimetypes.best == "application/json":
        return jsonify(success=True, **values)
    return redirect(url_for(endpoint, **values))


EVENT_TYPES = ("Wedding", "Engagement", "Birthday", "Anniversary", "Family Function", "Corporate Event", "Other")
WEDDING_ALBUMS = ("Engagement", "Tilak", "Haldi", "Mehndi", "Sangeet", "Baraat", "Wedding", "Vidai", "Reception")


def event_fields(form):
    fields = {k: form.get(k, "").strip() for k in (
        "name", "bride_name", "groom_name", "start_date", "end_date", "description", "expires_at", "location"
    )}
    fields["event_type"] = form.get("event_type", "Other")
    if fields["event_type"] not in EVENT_TYPES:
        raise ValueError("Choose an event type.")
    if not fields["name"] or len(fields["name"]) > 160:
        raise ValueError("Enter an event name of up to 160 characters.")
    for key in ("start_date", "end_date", "expires_at"):
        if fields[key]:
            try:
                fields[key] = date.fromisoformat(fields[key]).isoformat()
            except ValueError:
                raise ValueError("Choose a valid date.") from None
    if fields["end_date"] and fields["end_date"] < fields["start_date"]:
        raise ValueError("The end date cannot be before the start date.")
    fields["ai_search"] = int(form.get("ai_search") == "on")
    if fields["ai_search"] and form.get("face_permission") != "on":
        raise ValueError("Confirm permission from the people pictured or turn off face search.")
    fields["guest_download"] = int(form.get("guest_download") == "on")
    return fields


def guest_access(event_id):
    event = _require_owner(event_id)
    if request.form.get("permission_only") == "1":
        with _connect() as conn:
            conn.execute("UPDATE events SET guest_download=? WHERE id=? AND owner_id=?",
                         (int(request.form.get("guest_download") == "on"), event_id, event["owner_id"]))
        return _saved()
    enabled = request.form.get("enabled") == "1"
    pin = request.form.get("access_pin", "")
    link_only = enabled and request.form.get("privacy") == "link" and not pin
    if enabled and not link_only and not re.fullmatch(r"[0-9]{4,12}", pin):
        return _quickevent_error("Choose a new PIN", "Use four to twelve digits.", 400,
                                 url_for("quickevent_dashboard"))
    if enabled and event["access_pin"] and check_password_hash(event["access_pin"], pin):
        return _quickevent_error("Choose a different PIN", "The previous PIN cannot be reused.", 400,
                                 url_for("quickevent_dashboard"))
    new_hash = None if link_only else (generate_password_hash(pin) if enabled else event["access_pin"])
    with _connect() as conn:
        conn.execute(
            "UPDATE events SET guest_enabled=?,guest_version=guest_version+1,guest_key=?,access_pin=?,guest_download=? "
            "WHERE id=? AND owner_id=?",
            (int(enabled), secrets.token_urlsafe(24) if link_only else event["guest_key"], new_hash, int(request.form.get("guest_download") == "on") if enabled else event["guest_download"],
             event_id, event["owner_id"]),
        )
        conn.execute("UPDATE photographer_tokens SET revoked=1 WHERE event_id=?", (event_id,))
        conn.execute("DELETE FROM pin_attempts WHERE event_id=?", (event_id,))
    return _saved()


def admin_login():
    error = ""
    next_url = _safe_next_url(request.values.get("next", ""))
    if request.method == "POST":
        if not _valid_csrf_token():
            error = "This sign-in form expired. Reload the page and try again."
            return render_template(
                "quickevent_admin_login.html", error=error,
                next_url=next_url, csrf_token=_csrf_token(),
            ), 400
        username = request.form.get("username", "").strip()
        password = request.form.get("password", "")
        with _connect() as conn:
            admin = conn.execute(
                "SELECT * FROM admins WHERE username=?",
                (username,),
            ).fetchone()
        if admin and check_password_hash(admin["password_hash"], password):
            start_admin_session(username)
            return redirect(next_url)
        error = "Invalid administrator credentials"
    csrf_token = _csrf_token()
    return render_template(
        "quickevent_admin_login.html", error=error,
        next_url=next_url, csrf_token=csrf_token,
    )


def admin_logout():
    _require_admin()
    if not _valid_csrf_token():
        return _quickevent_error(
            "Sign-out form expired", "Reload the administrator page and try signing out again.", 400,
        )
    end_session()
    return redirect(url_for("quickevent_admin_login"))


def quickevent_admin():
    _require_admin()
    with _connect() as conn:
        stats = {
            "organizers": conn.execute("SELECT COUNT(*) FROM organizers").fetchone()[0],
            "connections": conn.execute("SELECT COUNT(*) FROM drive_connections").fetchone()[0],
            "events": conn.execute("SELECT COUNT(*) FROM events").fetchone()[0],
            "albums": conn.execute("SELECT COUNT(*) FROM albums").fetchone()[0],
            "photos": conn.execute("SELECT COUNT(*) FROM media WHERE media_type='image'").fetchone()[0],
            "videos": conn.execute("SELECT COUNT(*) FROM media WHERE media_type='video'").fetchone()[0],
            "media_bytes": conn.execute("SELECT COALESCE(SUM(size_bytes),0) FROM media WHERE upload_status='completed'").fetchone()[0],
            "pending": conn.execute("SELECT COUNT(*) FROM processing_jobs WHERE status='pending'").fetchone()[0],
            "failed": conn.execute("SELECT COUNT(*) FROM processing_jobs WHERE status='failed'").fetchone()[0],
        }
    return render_template(
        "quickevent_admin.html", stats=stats,
        csrf_token=_csrf_token(),
    )


def archive_event(event_id):
    _require_owner(event_id)
    with _connect() as conn:
        conn.execute("UPDATE events SET archived=1,guest_version=guest_version+1 WHERE id=?", (event_id,))
        conn.execute("UPDATE photographer_tokens SET revoked=1 WHERE event_id=?", (event_id,))
    return _saved()


def restore_event(event_id):
    _require_owner(event_id)
    with _connect() as conn:
        restored = conn.execute(
            "UPDATE events SET archived=0 WHERE id=? AND drive_status='ready'",
            (event_id,),
        )
        if not restored.rowcount:
            abort(404)
    return _saved("quickevent_gallery", event_id=event_id)


def delete_event(event_id):
    event = _require_owner(event_id)
    if request.form.get("confirm_delete") != event_id:
        return _quickevent_error(
            "Confirm event deletion", "Choose Delete Event from My Events and confirm the event name.",
            400, return_url=url_for("quickevent_dashboard", _anchor="my-events"),
        )
    trash_drive = request.form.get("trash_drive") == "on"
    if trash_drive:
        try:
            service = get_service(event["owner_id"])
            if service._qe_owner != event["owner_id"]:
                abort(403)
            trash_event_folder(service, event_id)
        except Exception:
            current_app.logger.warning("Event folder trash could not be confirmed")
            return _quickevent_error("Event kept", "Could not verify the folder or move it to Drive Trash. Check your Drive connection and folder access.", 409)
    # Cascades remove gallery records and invitations.
    with _connect() as conn:
        deleted = conn.execute("DELETE FROM events WHERE id=? AND owner_id=?", (event_id, event["owner_id"]))
        if not deleted.rowcount:
            abort(404)
    session.pop("qe_guest_" + event_id, None)
    if request.accept_mimetypes.best == "application/json":
        return jsonify(success=True)
    message = ("Event deleted from QuickEvent. Folder moved to Google Drive Trash." if trash_drive else
               "Event deleted from QuickEvent. Your Google Drive files are unchanged.")
    flash(message, "event_deleted")
    return redirect(url_for("quickevent_dashboard", _anchor="my-events"), code=303)


def _write_album(event, album, *, overwrite=False):
    service = get_service(event["owner_id"])
    folders = ensure_event_folders(
        service, event["id"], event["name"], [(album["name"], album["id"])],
    )
    create_or_update_json_file(
        service, "album.json", folders["albums"][album["id"]]["Metadata"],
        {**album, "hidden": bool(album["hidden"]), "storage_provider": "google_drive",
         "updated_at": _utc_now()},
        {"quickevent_app": "QuickShare", "quickevent_event_id": event["id"],
         "quickevent_album_id": album["id"], "quickevent_type": "album_metadata"}, overwrite=overwrite,
    )


def create_album(event_id):
    event = _require_owner(event_id)
    _event_or_404(event_id)
    name = request.form.get("name", "").strip()
    if not _normalized(name):
        return jsonify(success=False, error="Album name is required"), 400
    hidden = int(request.form.get("hidden") == "on")
    fingerprint = hashlib.sha256(json.dumps([_normalized(name), hidden]).encode()).hexdigest()
    key = _creation_key()
    scope = "album:" + event_id
    with _connect() as conn:
        conn.execute("BEGIN IMMEDIATE")
        proposed = secrets.token_urlsafe(10)
        claim = conn.execute("SELECT album_id FROM qe_album_claims WHERE event_id=? AND normalized=?",
                             (event_id, _normalized(name))).fetchone()
        if claim:
            # A browser reload can lose the client key after a failed request.
            # Only resume an unpublished reservation for the same owner and payload.
            pending = conn.execute("""SELECT 1 FROM qe_creation_requests r
                WHERE owner_id=? AND scope=? AND resource_id=? AND fingerprint=?
                AND NOT EXISTS (SELECT 1 FROM albums WHERE id=r.resource_id)""",
                (event["owner_id"], scope, claim[0], fingerprint)).fetchone()
            if pending:
                proposed = claim[0]
        aid = _request_id(conn, event["owner_id"], scope, key or "legacy-" + proposed, fingerprint, proposed)
        saved = conn.execute("SELECT * FROM albums WHERE id=? AND event_id=?", (aid, event_id)).fetchone()
        if saved and not key:
            return jsonify(error="Album name already exists."), 409
        if not saved:
            if (aid != proposed and not claim) or not _claim_name(conn, event_id, name, aid):
                abort(409, "Album name already exists or creation is pending.")
            position = conn.execute(
                "SELECT COALESCE(MAX(sort_order), -1) + 1 FROM albums WHERE event_id=?", (event_id,)
            ).fetchone()[0]
    if not saved:
        album = dict(id=aid, event_id=event_id, name=name, sort_order=position,
                     status="Upcoming", hidden=hidden, created_at=_utc_now())
        try:
            _write_album(event, album)
        except Exception:
            return _quickevent_error("Album creation failed", "Check your Drive connection and try again.",
                                     503, url_for("quickevent_dashboard"))
        with _connect() as conn:
            conn.execute(
                "INSERT INTO albums(id,event_id,name,sort_order,status,hidden,created_at) "
                "VALUES (?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING",
                (aid, event_id, name, position, album["status"], hidden, album["created_at"]),
            )
    if request.form.get("return_to") == "gallery":
        return redirect(url_for("quickevent_gallery", event_id=event_id, album=aid))
    return _saved()


def update_album(album_id):
    event = _require_owner(album_id=album_id)
    _event_or_404(event["id"])
    with _connect() as conn:
        row = conn.execute(
            "SELECT id,event_id,name,sort_order,status,hidden,created_at FROM albums WHERE id=? AND event_id=?",
            (album_id, event["id"]),
        ).fetchone()
    if not row:
        abort(404)
    album = dict(row)
    album["name"] = request.form.get("name", "").strip() or row["name"]
    status = request.form.get("status", "").strip()
    if status in {"Upcoming", "Live", "Completed", "Hidden"}:
        album["status"] = status
    album["hidden"] = int(request.form.get("hidden") == "on" or album["status"] == "Hidden")
    changed = _normalized(album["name"]) != _normalized(row["name"])
    if changed:
        with _connect() as conn:
            conn.execute("BEGIN IMMEDIATE")
            if not _claim_name(conn, event["id"], album["name"], album_id):
                return jsonify(error="Album name already exists."), 409
    try:
        _write_album(event, album, overwrite=True)
    except Exception:
        if changed:
            with _connect() as conn:
                conn.execute("DELETE FROM qe_album_claims WHERE event_id=? AND album_id=? AND normalized=?",
                             (event["id"], album_id, _normalized(album["name"])))
        return _quickevent_error("Album update failed", "Check your Drive connection and try again.",
                                 503, url_for("quickevent_dashboard"))
    with _connect() as conn:
        if changed:
            conn.execute("DELETE FROM qe_album_claims WHERE event_id=? AND album_id=? AND normalized=?",
                         (event["id"], album_id, _normalized(row["name"])))
        conn.execute(
            "UPDATE albums SET name=?,status=?,hidden=? WHERE id=? AND event_id=?",
            (album["name"], album["status"], album["hidden"], album_id, event["id"]),
        )
    return _saved()


def create_photographer_token(event_id):
    event = _require_owner(event_id)
    _event_or_404(event_id)
    label = request.form.get("label", "").strip() or "Photographer"
    if not _guest_available(event):
        abort(403)
    _require_upload_drive(event)
    lifetime = request.form.get("lifetime_minutes", 60, type=int)
    lifetime = min(max(lifetime, 5), 24 * 60)
    token = secrets.token_urlsafe(32)
    expires_at = (datetime.now(timezone.utc).replace(tzinfo=None) + timedelta(minutes=lifetime)).isoformat() + "Z"
    with _connect() as conn:
        conn.execute(
            "INSERT INTO photographer_tokens(token,event_id,label,expires_at,revoked,created_at) VALUES (?, ?, ?, ?, 0, ?)",
            (hashlib.sha256(token.encode()).hexdigest(), event_id, label, expires_at, _utc_now()),
        )
    invitation = _share_base() + url_for("quickevent_photographer", token=token)
    return jsonify(success=True, token=token, expires_at=expires_at, invitation_url=invitation)


def create_event():
    uid = require_organizer()
    if not _valid_csrf_token():
        return _quickevent_error(
            "Create form expired", "Reload QuickEvent and submit the event form again.", 400,
            return_url=url_for("quickevent_dashboard") + "#create-event",
        )
    try:
        fields = event_fields(request.form)
    except ValueError as exc:
        return _quickevent_error("Check your event", str(exc), 400)
    enabled = request.form.get("privacy") != "private"
    fields.update(storage_mode="cloud_only", guest_upload=0,
                  access_pin=request.form.get("access_pin", "").strip() if enabled else "")
    link_only = request.form.get("privacy") == "link"
    if enabled and not link_only and not re.fullmatch(r"[0-9]{4,12}", fields["access_pin"]):
        return _quickevent_error(
            "Event access PIN required", "Choose a PIN with 4 to 12 digits.", 400,
            return_url=url_for("quickevent_dashboard") + "#create-event",
        )
    try:
        album_names, details = _event_options(request.form)
        if request.form.get("default_albums") == "on" and fields["event_type"] in ("Wedding", "Engagement"):
            album_names = list(WEDDING_ALBUMS) + [n for n in album_names if _normalized(n) not in {_normalized(a) for a in WEDDING_ALBUMS}]
    except ValueError as exc:
        return _quickevent_error("Check your event", str(exc), 400,
                                 return_url=url_for("quickevent_dashboard", _anchor="create-event"))
    fields["access_pin"] = generate_password_hash(fields["access_pin"]) if enabled and not link_only else None
    if not configuration_ready():
        return _quickevent_error(
            "Google Drive setup required",
            "Google sign-in is unavailable. Please try again later.",
            503, return_url=url_for("quickevent_dashboard") + "#google-drive",
            return_label="View Google Drive setup",
        )
    try:
        if not is_connected(uid):
            return _quickevent_error(
                "Connect Google Drive",
                "Connect your own Google Drive to create an event.",
                503, return_url=url_for("quickevent_dashboard") + "#google-drive",
                return_label="Connect Google Drive",
            )
        # get_service refreshes an expired access token where the refresh token is still valid.
        service = get_service(uid)
        # Reserve before inserting the first pending event so history checks stay strict.
        ensure_root_folder(service)
    except Exception as exc:
        message, status = drive_failure("event_root", exc)
        return _quickevent_error(
            "Google Drive connection", message,
            status, return_url=url_for("quickevent_dashboard") + "#google-drive",
            return_label="Reconnect Google Drive",
        )

    # A Drive folder in Trash must not reserve its old name for a fresh event.
    same_name = "SELECT * FROM events WHERE owner_id=? AND lower(trim(name))=lower(trim(?)) "
    args = (uid, fields["name"])
    missing = set()
    if request.form.get("creation_mode") in ("new", "resume"):
        with _connect() as conn:
            ids = {row["id"] for row in conn.execute(same_name + "AND drive_status='ready'", args)}
        missing = unavailable_events(uid, ids)
    now = datetime.now(timezone.utc).replace(tzinfo=None).isoformat() + "Z"
    with DB_LOCK, _connect() as conn:
        conn.execute("BEGIN IMMEDIATE")
        candidates = conn.execute(same_name + "ORDER BY CASE WHEN drive_status='pending' THEN 1 ELSE 0 END, created_at", args)
        existing = next((row for row in candidates if row["id"] not in missing), None)
        key = _creation_key()
        proposed = existing["id"] if existing and existing["drive_status"] == "pending" else secrets.token_urlsafe(12)
        if key:
            payload = sorted((k, request.form.getlist(k)) for k in request.form if k not in ("csrf_token", "idempotency_key"))
            fingerprint = hmac.new(str(current_app.secret_key).encode(), json.dumps(payload).encode(), "sha256").hexdigest()
            reserved = _request_id(conn, uid, "event", key, fingerprint, proposed)
            if reserved != proposed:
                prior = conn.execute("SELECT drive_status FROM events WHERE owner_id=? AND id=?", (uid, reserved)).fetchone()
                if prior and prior[0] == "ready":
                    return _saved("quickevent_gallery", event_id=reserved)
                abort(409)
        if existing and existing["drive_status"] == "pending" and request.form.get("creation_mode") == "new":
            return _quickevent_error("Unfinished event", "Choose another name or use Resume Drive setup for the existing event.", 409)
        if request.form.get("creation_mode") == "resume" and (not existing or existing["id"] != request.form.get("resume_id")):
            abort(409)
        if existing and existing["drive_status"] != "pending":
            return _quickevent_error(
                "Event already exists",
                f"An event named ‘{existing['name']}’ already exists. Open that gallery or choose a different event name.",
                409, return_url=url_for("quickevent_gallery", event_id=existing["id"]),
                return_label="Open existing event",
            )
        if existing:
            # Resume a partially completed Drive setup with the same IDs so appProperties
            # let Google Drive reuse any folders that were already created.
            event_id = existing["id"]
            now = existing["created_at"]
            saved_names = [row["name"] for row in conn.execute(
                "SELECT name FROM albums WHERE event_id=? ORDER BY sort_order", (event_id,)
            )]
            if saved_names and album_names and saved_names != album_names:
                return _quickevent_error(
                    "Finish the saved event first",
                    "Leave albums blank to resume with the saved albums. You can edit them after setup.",
                    409, return_url=url_for("quickevent_dashboard", _anchor="create-event"),
                )
            if saved_names:
                album_names = []
            if not details:
                details = json.loads(existing["custom_details"])
            for key in ("bride_name", "groom_name"):
                fields[key] = fields[key] or existing[key]
            conn.execute(
                """UPDATE events SET name=?, bride_name=?, groom_name=?, start_date=?, end_date=?,
                   description=?, custom_details=?, access_pin=?, storage_mode=?, expires_at=?, guest_download=?,
                   ai_search=?, guest_upload=?, archived=1, drive_status='pending' WHERE id=?""",
                (fields["name"], fields["bride_name"], fields["groom_name"], fields["start_date"],
                 fields["end_date"], fields["description"], json.dumps(details, ensure_ascii=False), fields["access_pin"],
                 fields["storage_mode"], fields["expires_at"], fields["guest_download"],
                 fields["ai_search"], fields["guest_upload"], event_id),
            )
        else:
            event_id = proposed
            conn.execute(
                """INSERT INTO events
                   (owner_id, id, name, bride_name, groom_name, start_date, end_date, description, custom_details,
                    access_pin, storage_mode, expires_at, guest_download, ai_search,
                    guest_upload, archived, drive_status, created_at)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'pending', ?)""",
                (uid, event_id, fields["name"], fields["bride_name"], fields["groom_name"],
                 fields["start_date"], fields["end_date"], fields["description"],
                 json.dumps(details, ensure_ascii=False), fields["access_pin"], fields["storage_mode"], fields["expires_at"],
                 fields["guest_download"], fields["ai_search"], fields["guest_upload"], now),
            )
        conn.execute("UPDATE events SET guest_enabled=?,guest_key=?,event_type=?,location=? WHERE id=? AND owner_id=?",
                     (int(enabled), secrets.token_urlsafe(24) if link_only else None, fields["event_type"], fields["location"], event_id, uid))
        _create_albums(conn, event_id, album_names)

    # Drive operations must not hold the SQLite writer lock across accounts.
    with _connect() as conn:
        try:
            conn_rows = conn.execute(
                "SELECT id,name FROM albums WHERE event_id=? ORDER BY sort_order",
                (event_id,),
            ).fetchall()
            folders = ensure_event_folders(
                service,
                event_id,
                fields["name"],
                [(row["name"], row["id"]) for row in conn_rows],
            )
            create_or_update_json_file(
                service,
                "event.json",
                folders["event_id"],
                {
                    "id": event_id,
                    "name": fields["name"],
                    "event_type": fields["event_type"], "location": fields["location"],
                    "bride_name": fields["bride_name"],
                    "groom_name": fields["groom_name"],
                    "start_date": fields["start_date"],
                    "end_date": fields["end_date"],
                    "description": fields["description"],
                    "custom_details": details,
                    "guest_download": bool(fields["guest_download"]),
                    "ai_search_enabled": bool(fields["ai_search"]),
                    "guest_upload_enabled": bool(fields["guest_upload"]),
                    "storage_provider": "google_drive",
                    "created_at": now,
                },
                {"quickevent_app": "QuickShare", "quickevent_event_id": event_id,
                 "quickevent_type": "event_metadata"},
            )
            for album_order, row in enumerate(conn_rows):
                create_or_update_json_file(
                    service, "album.json",
                    folders["albums"][row["id"]]["Metadata"],
                    {"id": row["id"], "event_id": event_id, "name": row["name"],
                     "sort_order": album_order, "status": "Upcoming", "hidden": False,
                     "storage_provider": "google_drive", "created_at": now},
                    {"quickevent_app": "QuickShare", "quickevent_event_id": event_id,
                     "quickevent_album_id": row["id"], "quickevent_type": "album_metadata"},
                )
            conn.execute("UPDATE events SET archived=0, drive_status='ready' WHERE id=?", (event_id,))
        except Exception:
            return _quickevent_error(
                "Google Drive setup did not finish",
                "The event was saved as pending. Check Drive and choose Resume Drive setup in My Events.",
                503, return_url=url_for("quickevent_dashboard") + "#create-event",
            )
    return _saved("quickevent_gallery", event_id=event_id)


def _gallery_albums(conn, event_id, managing):
    # Only return album fields that can be displayed in this viewer's selectors.
    rows = conn.execute(
        "SELECT a.id,a.name,a.hidden,COUNT(m.id) AS media_count,"
        " COUNT(CASE WHEN m.media_type='image' THEN 1 END) AS photos,"
        " COUNT(CASE WHEN m.media_type='video' THEN 1 END) AS videos "
        "FROM albums a LEFT JOIN media m ON m.album_id=a.id AND m.event_id=a.event_id "
        "WHERE a.event_id=? AND (a.hidden=0 OR ?) GROUP BY a.id ORDER BY a.sort_order,a.id",
        (event_id, managing),
    )
    return [dict(row) for row in rows]


def _media_page(conn, event_id, album_id, managing, limit=50, offset=0, media_type=None, oldest=False):
    query = (
        "SELECT m.id,m.album_id,m.original_name,m.media_type,m.size_bytes,m.uploaded_at "
        "FROM media m JOIN albums a ON a.id=m.album_id AND a.event_id=m.event_id "
        "WHERE m.event_id=?"
    )
    params = [event_id]
    if not managing:
        query += " AND a.hidden=0"
    if album_id:
        query += " AND m.album_id=?"
        params.append(album_id)
    if media_type in ("image", "video"):
        query += " AND m.media_type=?"
        params.append(media_type)
    if request.args.get("photos") == "1":
        query += " AND m.drive_file_id IS NOT NULL"
    order = "ASC" if oldest else "DESC"
    rows = conn.execute(
        query + f" ORDER BY m.uploaded_at {order}, m.id {order} LIMIT ? OFFSET ?",
        (*params, limit, offset),
    )
    return [dict(row) for row in rows]


def _check_invitation(event):
    # Before the first rotation, existing printed QR codes keep their original URL.
    key = event["guest_key"]
    supplied = request.args.get("invite", "")
    if key and (not supplied.isascii() or not secrets.compare_digest(key, supplied)):
        abort(404)


def unavailable_events(uid, ids):
    if not ids:
        return set()
    try:
        if is_connected(uid):
            return missing_event_folders(get_service(uid), ids)
    except Exception:
        current_app.logger.warning("Drive folder status unavailable")
    return set()


def event_gallery(event_id):
    event = _event_or_404(event_id)
    album_id = request.args.get("album")
    managing = _is_owner(event) and request.args.get("preview") != "1"
    if not _is_owner(event):
        try:
            _check_invitation(event)
        except NotFound:
            return _quickevent_error("Invitation unavailable", "Ask the organizer for the latest guest link or QR code.", 404)
        if _guest_available(event) and not event["access_pin"] and event["guest_key"] and not _check_guest_pin(event):
            with _connect() as conn:
                conn.execute("UPDATE events SET guest_visits=guest_visits+1 WHERE id=? AND guest_version=?",
                             (event_id, event["guest_version"]))
            session["qe_guest_" + event_id] = event["guest_version"]
    if not _check_guest_pin(event):
        if not _guest_available(event) or not event["access_pin"]:
            abort(404)
        return render_template("quickevent_pin.html", event=event, album_id=album_id)
    if not is_connected(event["owner_id"]):
        if _is_owner(event):
            return _quickevent_error(
                "Your event is saved", "Reconnect your Google Drive to view and upload media for this event.",
                503, url_for("quickevent_dashboard", _anchor="google-drive"), "My Drive connection",
            )
        return _quickevent_error(
            "Gallery temporarily unavailable", "Please ask the organizer to restore access to this gallery.", 503,
        )
    if event_id in unavailable_events(event["owner_id"], {event_id}):
        return _quickevent_error("Gallery unavailable", "The event folder is unavailable in Google Drive.", 404)
    g.qe_gallery_title = ("Private gallery" if not _guest_available(event) else
                          "PIN-protected gallery" if event["access_pin"] else "Public gallery")
    with _connect() as conn:
        albums = _gallery_albums(conn, event_id, managing)
        if not any(album["id"] == album_id for album in albums):
            album_id = None
        media = _media_page(conn, event_id, album_id, managing)
    return render_template("quickevent_gallery.html", event=event, details=json.loads(event["custom_details"]), albums=albums,
                           album_id=album_id, media=media, managing=managing,
                           shareable=_guest_available(event) and bool(event["access_pin"] or event["guest_key"]),
                           csrf_token=_csrf_token() if managing else "")


def unlock_event(event_id):
    event = _event_or_404(event_id)
    _check_invitation(event)
    if not _guest_available(event) or not event["access_pin"]:
        abort(404)
    pin = request.form.get("pin", "")
    album_id = request.form.get("album") or None
    now = int(time.time())
    client = hashlib.sha256((request.remote_addr or "unknown").encode()).hexdigest()
    with _connect() as conn:
        conn.execute("BEGIN IMMEDIATE")
        conn.execute("DELETE FROM pin_attempts WHERE expires<=?", (now,))
        count = conn.execute("SELECT count FROM pin_attempts WHERE event_id=? AND client=?",
                             (event_id, client)).fetchone()
        if count and count["count"] >= 8:
            return render_template("quickevent_pin.html", event=event, album_id=album_id,
                                   error="Too many attempts. Try again in five minutes."), 429
        conn.execute("INSERT INTO pin_attempts VALUES(?,?,1,?) ON CONFLICT(event_id,client) "
                     "DO UPDATE SET count=pin_attempts.count+1", (event_id, client, now+300))
    if not re.fullmatch(r"[0-9]{4,12}", pin) or not check_password_hash(event["access_pin"], pin):
        return render_template("quickevent_pin.html", event=event, album_id=album_id,
                               error="Incorrect event PIN"), 403
    with _connect() as conn:
        conn.execute("DELETE FROM pin_attempts WHERE event_id=? AND client=?", (event_id, client))
        if not _is_owner(event) and not _check_guest_pin(event):
            conn.execute("UPDATE events SET guest_visits=guest_visits+1 WHERE id=? AND guest_version=?",
                         (event_id, event["guest_version"]))
    session["qe_guest_" + event_id] = event["guest_version"]
    return redirect(url_for("quickevent_gallery", event_id=event_id, album=album_id, invite=event["guest_key"]))


def upload_media(event_id):
    _authorize_upload(event_id)
    return jsonify(
        success=False,
        error="Use the Google Drive resumable upload session API",
        session_route=url_for("quickevent_upload_session", event_id=event_id),
    ), 400


def _require_upload_drive(event):
    if paused_status(event["owner_id"]):
        response = jsonify(success=False, error="Uploads are paused until the organizer verifies Google Drive.")
        response.status_code = 409
        abort(response)
    if not is_connected(event["owner_id"]):
        message = ("Reconnect your Google Drive to upload to this event." if _is_owner(event)
                   else "Uploads are paused until the organizer reconnects Google Drive.")
        response = jsonify(success=False, error=message)
        response.status_code = 503
        abort(response)


def _authorize_upload(event_id):
    event = _event_or_404(event_id)
    if _is_owner(event):
        if request.method != "GET" and not _valid_csrf_token():
            abort(403)
        _require_upload_drive(event)
        return event, "organizer"
    # Explicit event-scoped photographer invitations work without an organizer account.
    token = request.headers.get("X-QuickEvent-Token", "")
    if not token or owner_id() or not _guest_available(event):
        abort(403)
    with _connect() as conn:
        authorized = conn.execute(
            "SELECT 1 FROM photographer_tokens WHERE event_id=? AND token=? "
            "AND revoked=0 AND expires_at>?", (event_id, hashlib.sha256(token.encode()).hexdigest(), _utc_now()),
        ).fetchone()
    if not authorized:
        abort(403)
    _require_upload_drive(event)
    return event, "photographer"


def quickevent_upload_session(event_id):
    event, uploader_type = _authorize_upload(event_id)
    data = request.get_json(silent=True) or {}
    if not isinstance(data, dict):
        return jsonify(success=False, error="Upload details must be a JSON object"), 400
    filename = secure_filename(str(data.get("filename", "")).strip()) or "media"
    try:
        size = int(data.get("size", 0) or 0)
    except (TypeError, ValueError, OverflowError):
        return jsonify(success=False, error="File size must be a valid byte count"), 400
    mime_type = str(data.get("mime_type", "")).strip() or "application/octet-stream"
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9.+_-]*/[A-Za-z0-9][A-Za-z0-9.+_-]*", mime_type):
        return jsonify(success=False, error="Invalid media content type"), 400
    album_id = str(data.get("album_id", "")).strip()
    suffix = Path(filename).suffix.lower()
    if suffix not in IMAGE_EXTENSIONS and suffix not in VIDEO_EXTENSIONS:
        return jsonify(success=False, error="Only supported photo and video files are allowed"), 400
    # Byte counts are stored as signed 64-bit integers. Photos use the owner's Drive quota.
    if not 0 < size < 2 ** 63:
        return jsonify(success=False, error="File size must be a valid byte count"), 400
    media_type = "image" if suffix in IMAGE_EXTENSIONS else "video"
    if media_type == "video" and size > EVENT_VIDEO_LIMIT_GB * 1024 ** 3:
        return jsonify(success=False, error=f"Videos must be {EVENT_VIDEO_LIMIT_GB} GB or smaller."), 400
    guessed_mime = mimetypes.guess_type(filename)[0]
    if mime_type == "application/octet-stream" and guessed_mime:
        mime_type = guessed_mime
    if mime_type != "application/octet-stream" and not mime_type.startswith(media_type + "/"):
        return jsonify(success=False, error="The selected file type does not match its photo/video extension"), 400
    # Do not reflect a browser-supplied active content type on a same-origin gallery.
    mime_type = guessed_mime if guessed_mime and guessed_mime.startswith(media_type + "/") else "application/octet-stream"

    with _connect() as conn:
        album = conn.execute(
            "SELECT id,name FROM albums WHERE id=? AND event_id=? AND (hidden=0 OR ?)",
            (album_id, event_id, uploader_type == "organizer"),
        ).fetchone() if album_id else None
        if album_id and not album:
            return jsonify(success=False, error="The selected album is unavailable"), 404
        if not album:
            album = conn.execute(
                "SELECT id,name FROM albums WHERE event_id=? AND hidden=0 ORDER BY sort_order LIMIT 1",
                (event_id,),
            ).fetchone()
        if not album:
            return jsonify(success=False, error="The event has no available album"), 400

    try:
        quota = storage_status(event["owner_id"])
        if quota["total"] and quota["used"] + size > quota["total"]:
            return jsonify(success=False, error="Your Google Drive has insufficient storage."), 507
    except Exception:
        return jsonify(success=False, error="Cannot verify Drive storage. Reconnect Drive."), 503

    try:
        service = get_service(event["owner_id"])
        folders = ensure_event_folders(
            service,
            event_id,
            event["name"],
            [(album["name"], album["id"])],
            required=("Photos" if media_type == "image" else "Videos", "Metadata", "Thumbnails"),
        )
        album_folders = folders["albums"][album["id"]]
        destination_folder = album_folders["Photos" if media_type == "image" else "Videos"]
        media_id = secrets.token_urlsafe(16)
        upload_url = create_resumable_upload_session(
            event["owner_id"],
            filename,
            mime_type,
            destination_folder,
            app_properties={
                "quickevent_app": "QuickShare",
                "quickevent_event_id": event_id,
                "quickevent_album_id": album["id"],
                "quickevent_media_id": media_id,
            },
            total_size=size,
        )
    except Exception as exc:
        message, status = drive_failure("upload_session", exc)
        if isinstance(exc, MappingConflict) and exc.reason == "missing_history":
            message = ("Drive cannot find this event or album folder. Restore the original folder "
                       "or create a new event and album, then select them before uploading.")
        return jsonify(success=False, error=message), status

    pending = {
        "upload_url": upload_url,
        "owner_id": event["owner_id"],
        "actor": _upload_actor(),
        "event_id": event_id,
        "album_id": album["id"],
        "album_name": album["name"],
        "filename": filename,
        "mime_type": mime_type,
        "size": size,
        "media_type": media_type,
        "folder_id": destination_folder,
        "metadata_folder_id": album_folders["Metadata"],
        "thumbnail_folder_id": album_folders["Thumbnails"],
        "uploader_type": uploader_type,
        "created_at": _utc_now(),
    }
    try:
        _save_upload_session(media_id, event_id, pending, quota)
    except ValueError:
        return jsonify(success=False, error="Not enough Drive space for pending uploads."), 507
    except Exception:
        return jsonify(success=False, error="Drive could not finish this operation. Check your connection and try again."), 503
    return jsonify(success=True, upload_mode="forwarded_chunks", media_id=media_id)


def quickevent_upload_complete(event_id, media_id):
    event, uploader_type = _authorize_upload(event_id)
    data = request.get_json(silent=True) or {}
    if not isinstance(data, dict):
        return jsonify(success=False, error="Upload details must be a JSON object"), 400
    drive_file_id = str(data.get("drive_file_id", "")).strip()
    try:
        pending = _get_upload_session(media_id, event_id)
    except Exception:
        return jsonify(success=False, error="Drive operation failed. Check your connection and try again."), 503
    if not pending or pending["event_id"] != event_id:
        with _connect() as conn:
            completed = conn.execute(
                "SELECT 1 FROM media WHERE id=? AND event_id=? AND drive_file_id=? "
                "AND upload_status='completed' AND manifest_file_id IS NOT NULL",
                (media_id, event_id, drive_file_id),
            ).fetchone()
        if completed:
            return jsonify(success=True, media_id=media_id, drive_file_id=drive_file_id)
        return jsonify(success=False, error="Upload session is unknown or expired"), 404
    if not re.fullmatch(r"[a-zA-Z0-9_-]{1,256}", drive_file_id):
        return jsonify(success=False, error="Google Drive file ID is required"), 400
    try:
        verified = verify_file(event["owner_id"], drive_file_id)
        verified_size = int(verified.get("size", 0) or 0)
        if not verified.get("ownedByMe") or verified.get("shared") or verified.get("trashed"):
            return jsonify(success=False, error="This file must be private and owned by your Drive."), 409
        if verified_size != pending["size"]:
            return jsonify(success=False, error="Uploaded file size does not match the verified Drive file"), 409
        verified_mime = verified.get("mimeType", "")
        if verified_mime and pending["mime_type"] not in {"application/octet-stream", verified_mime}:
            return jsonify(success=False, error="Uploaded file MIME type does not match the expected type"), 409
        properties = verified.get("appProperties") or {}
        if (
            properties.get("quickevent_media_id") != media_id
            or properties.get("quickevent_event_id") != event_id
            or properties.get("quickevent_album_id") != pending["album_id"]
            or pending["folder_id"] not in (verified.get("parents") or [])
        ):
            return jsonify(success=False, error="Uploaded Drive file is not associated with this QuickEvent media item"), 409
    except Exception:
        return jsonify(success=False, error="Drive could not finish this operation. Check your connection and try again."), 503

    now = _utc_now()
    with DB_LOCK, _connect() as conn:
        conn.execute("BEGIN IMMEDIATE")
        existing = conn.execute(
            "SELECT id, uploaded_at, thumbnail_file_id FROM media WHERE event_id=? AND drive_file_id=?",
            (event_id, drive_file_id),
        ).fetchone()
        if existing and existing["id"] != media_id:
            conn.execute("DELETE FROM upload_sessions WHERE id=? AND event_id=?", (media_id, event_id))
            return jsonify(success=True, duplicate=True, media_id=existing["id"])
        if not existing:
            active = conn.execute(
                "SELECT 1 FROM upload_sessions WHERE id=? AND event_id=? AND status='active'",
                (media_id, event_id),
            ).fetchone()
            if not active:
                return jsonify(success=False, error="This upload was cancelled or replaced."), 404
            if not conn.execute("SELECT 1 FROM albums WHERE id=? AND event_id=?",
                                (pending["album_id"], event_id)).fetchone():
                return jsonify(success=False, error="This album was removed. Choose another album."), 409
            conn.execute(
                """INSERT INTO media
               (id,event_id,album_id,original_name,media_type,mime_type,size_bytes,
                sha256,original_path,preview_path,thumbnail_path,photographer_id,
                captured_at,uploaded_at,storage_provider,drive_file_id,
                thumbnail_file_id,manifest_file_id,drive_folder_id,upload_status)
               VALUES (?, ?, ?, ?, ?, ?, ?, NULL, NULL, NULL, NULL, NULL, NULL, ?, 'google_drive',
                       ?, NULL, NULL, ?, 'completed')""",
                (media_id, event_id, pending["album_id"], pending["filename"],
                 pending["media_type"], pending["mime_type"], pending["size"], now,
                 drive_file_id, pending["folder_id"]),
            )
            conn.execute(
                "INSERT INTO processing_jobs(id,media_id,status,error,attempts,updated_at) "
                "VALUES (?, ?, 'ready', NULL, 1, ?)",
                (secrets.token_urlsafe(12), media_id, now),
            )
        else:
            now = existing["uploaded_at"]

    manifest = {
        "id": media_id,
        "event_id": event_id,
        "album_id": pending["album_id"],
        "album_name": pending["album_name"],
        "original_filename": pending["filename"],
        "media_type": pending["media_type"],
        "mime_type": pending["mime_type"],
        "size_bytes": pending["size"],
        "storage_provider": "google_drive",
        "drive_file_id": drive_file_id,
        "drive_folder_id": pending["folder_id"],
        "thumbnail_file_id": existing["thumbnail_file_id"] if existing else None,
        "uploaded_at": now,
        "upload_status": "completed",
        "ai_processing_status": "pending",
    }
    try:
        service = get_service(event["owner_id"])
        with _connect() as conn:
            album = conn.execute(
                "SELECT name FROM albums WHERE event_id=? AND id=?",
                (event_id, pending["album_id"]),
            ).fetchone()
        if not album:
            return jsonify(success=False, error="The upload album is unavailable"), 404
        manifest["album_name"] = album["name"]
        album_folders = ensure_event_folders(
            service, event_id, event["name"], [(album["name"], pending["album_id"])], required=("Metadata", "Thumbnails"),
        )["albums"][pending["album_id"]]
        metadata_folder = album_folders["Metadata"]
        thumbnail_folder = album_folders["Thumbnails"]
        manifest_file = create_or_update_json_file(
            service,
            f"{media_id}.json",
            metadata_folder,
            manifest,
            {"quickevent_app": "QuickShare", "quickevent_media_id": media_id,
             "quickevent_event_id": event_id, "quickevent_type": "media_manifest"},
        )
        with _connect() as conn:
            conn.execute(
                "UPDATE media SET manifest_file_id=?,upload_status='completed' WHERE id=?",
                (manifest_file["id"], media_id),
            )
    except Exception:
        with _connect() as conn:
            conn.execute(
                "UPDATE media SET upload_status='needs_metadata_reconciliation' WHERE id=?",
                (media_id,),
            )
        return jsonify(success=False, error="Drive could not finish this operation. Check your connection and try again.",
                       recovery_media_id=media_id), 503

    _cancel_pending_upload(event_id, media_id)
    if not manifest["thumbnail_file_id"]:
        _queue_drive_thumbnail({**manifest, "manifest_file_id": manifest_file["id"]}, event, thumbnail_folder)
    return jsonify(success=True, media_id=media_id, drive_file_id=drive_file_id)


def _save_drive_thumbnail(event, service, media, folder_id):
    properties = {
        "quickevent_event_id": media["event_id"], "quickevent_album_id": media["album_id"],
        "quickevent_media_id": media["id"], "quickevent_type": "thumbnail",
    }
    name = f"{media['id']}.jpg"
    source_limit = 24 * 1024 * 1024
    original = None
    if media["media_type"] == "image" and media["size_bytes"] <= source_limit:
        with stream_drive_file(event["owner_id"], media["drive_file_id"]) as response:
            original = read_media_bytes(response, source_limit)
    thumbnail = _thumbnail_jpeg(original) or _thumbnail_jpeg(drive_thumbnail(event["owner_id"], service, media["drive_file_id"]))
    if thumbnail:
        return resolve(service, name, folder_id, properties, thumbnail, binary=True)["id"]
    return None


def _thumbnail_jpeg(content):
    if not content:
        return None
    try:
        with Image.open(io.BytesIO(content)) as image:
            if image.width * image.height > 32_000_000:
                return None
            image = ImageOps.exif_transpose(image)
            image.thumbnail((640, 640))
            output = io.BytesIO()
            image.convert("RGB").save(output, format="JPEG", quality=82)
            return output.getvalue()
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError):
        return None


def quickevent_upload_stream(event_id, media_id):
    event, uploader_type = _authorize_upload(event_id)
    try:
        pending = _get_upload_session(media_id, event_id)
    except Exception:
        return jsonify(success=False, error="Drive operation failed. Check your connection and try again."), 503
    if not pending or pending["event_id"] != event_id:
        return jsonify(success=False, error="Upload session is unknown or expired"), 404
    content_length = int(request.headers.get("Content-Length", "0") or 0)
    if content_length != pending["size"]:
        return jsonify(success=False, error="Content length does not match the upload session"), 409
    # A single-stream request must match the size already reserved in Drive.
    request.max_content_length = pending["size"]
    try:
        result = stream_file_to_resumable_session(
            event["owner_id"],
            pending["upload_url"],
            request.stream,
            pending["mime_type"],
            content_length,
            validate_header=lambda content: _valid_media_header(pending["filename"], content),
        )
    except ValueError:
        return jsonify(success=False, error="The file content does not match its photo/video extension"), 415
    except Exception:
        return jsonify(success=False, error="Google Drive could not complete the media stream"), 503
    return jsonify(success=True, drive_file_id=result["id"])


def quickevent_upload_status(event_id, media_id):
    event, uploader_type = _authorize_upload(event_id)
    try:
        with _connect() as conn:
            verified = conn.execute(
                "SELECT drive_file_id,size_bytes FROM media WHERE id=? AND event_id=? AND drive_file_id IS NOT NULL",
                (media_id, event_id),
            ).fetchone()
        if verified:
            return jsonify(success=True, next_offset=verified["size_bytes"],
                           completed_file={"id": verified["drive_file_id"]})
        pending = _get_upload_session(media_id, event_id)
        if not pending:
            return jsonify(success=False, error="Upload session is unknown or expired"), 404
        result = query_resumable_upload_session(event["owner_id"], pending["upload_url"], pending["size"])
        return jsonify(success=True, next_offset=result["next_offset"],
                       completed_file=result.get("file"))
    except UploadSessionExpired:
        _cancel_pending_upload(event_id, media_id)
        return jsonify(success=False, error="Drive operation failed. Check your connection and try again."), 410
    except Exception:
        return jsonify(success=False, error="Unable to check the Google Drive upload position. Try again."), 503


def quickevent_upload_cancel(event_id, media_id):
    event, uploader_type = _authorize_upload(event_id)
    if not _get_upload_session(media_id, event_id):
        abort(404)
    _cancel_pending_upload(event_id, media_id)
    return jsonify(success=True)


def _cancel_pending_upload(event_id, media_id):
    with DB_LOCK, _connect() as conn:
        conn.execute(
            "DELETE FROM upload_sessions WHERE id=? AND event_id=? AND status='active'",
            (media_id, event_id),
        )


def quickevent_upload_chunk(event_id, media_id):
    event, uploader_type = _authorize_upload(event_id)
    try:
        pending = _get_upload_session(media_id, event_id)
        if not pending:
            return jsonify(success=False, error="Upload session is unknown or expired"), 404
        content_length = int(request.headers.get("Content-Length", "0") or 0)
        if content_length <= 0 or content_length > 8 * 1024 * 1024:
            return jsonify(success=False, error="Upload chunks must be between 1 byte and 8 MiB"), 413
        parts = request.headers.get("Content-Range", "").removeprefix("bytes ").split("/")
        if len(parts) != 2:
            return jsonify(success=False, error="A valid Content-Range header is required"), 400
        bounds = parts[0].split("-")
        total = int(parts[1])
        start, end = int(bounds[0]), int(bounds[1])
        if total != pending["size"] or end - start + 1 != content_length or start < 0 or end >= total:
            return jsonify(success=False, error="Chunk range does not match the upload session"), 409
        if end + 1 < total and content_length % (256 * 1024):
            return jsonify(success=False, error="Non-final chunks must be multiples of 256 KiB"), 400

        current = query_resumable_upload_session(event["owner_id"], pending["upload_url"], pending["size"])
        if current.get("file"):
            return jsonify(success=True, next_offset=pending["size"], completed_file=current["file"])
        if start != current["next_offset"]:
            return jsonify(success=False, error="Chunk offset is out of date", next_offset=current["next_offset"]), 409
        chunk = request.stream.read(content_length)
        if len(chunk) != content_length:
            return jsonify(success=False, error="The request ended before the complete chunk arrived"), 400
        if start == 0 and not _valid_media_header(pending["filename"], chunk[:64]):
            return jsonify(success=False, error="The file content does not match its photo/video extension"), 415
        result = forward_resumable_upload_chunk(
            event["owner_id"],
            pending["upload_url"], pending["mime_type"], chunk, start, pending["size"]
        )
        return jsonify(success=True, next_offset=result["next_offset"],
                       completed_file=result.get("file"))
    except (ValueError, IndexError):
        return jsonify(success=False, error="Invalid upload range"), 400
    except UploadSessionExpired:
        _cancel_pending_upload(event_id, media_id)
        return jsonify(success=False, error="Drive operation failed. Check your connection and try again."), 410
    except Exception:
        return jsonify(success=False, error="Google Drive could not receive the upload chunk. Try again."), 503


def serve_media(media_id):
    with _connect() as conn:
        media = conn.execute(
            "SELECT m.*, a.hidden AS album_hidden, a.name AS album_name "
            "FROM media m JOIN albums a ON a.id=m.album_id AND a.event_id=m.event_id WHERE m.id=?", (media_id,),
        ).fetchone()
    if not media:
        abort(404)
    event = _event_or_404(media["event_id"])
    if not _check_guest_pin(event):
        abort(403)
    if media["album_hidden"] and not _is_owner(event):
        abort(404)
    if not is_connected(event["owner_id"]):
        return jsonify(success=False, error="This event’s media is temporarily unavailable."), 503
    kind = request.args.get("kind", "original")
    if kind not in {"original", "thumbnail", "preview"}:
        abort(404)
    if kind == "original" and not event["guest_download"] and not _is_owner(event):
        abort(403)
    if (kind == "preview" and not event["guest_download"] and not _is_owner(event)
            and media["media_type"] == "image"):
        kind = "thumbnail"
    thumbnail_id = media["thumbnail_file_id"]
    if kind == "thumbnail" and not thumbnail_id and media["manifest_file_id"]:
        _queue_drive_thumbnail(media, event)
    if kind == "thumbnail" and not thumbnail_id:
        # Never substitute a multi-megabyte original while a Drive thumbnail is pending.
        return Response(status=202, headers={"Retry-After": "5"})
    serving_thumbnail = kind == "thumbnail" and bool(thumbnail_id)
    drive_file_id = thumbnail_id if serving_thumbnail else media["drive_file_id"]
    if not drive_file_id:
        abort(404)
    try:
        upstream = stream_drive_file(event["owner_id"], drive_file_id, request.headers.get("Range"))
    except Exception:
        return jsonify(success=False, error="Drive operation failed. Check your connection and try again."), 503

    def generate():
        try:
            for chunk in upstream.iter_content(chunk_size=64 * 1024):
                if chunk:
                    yield chunk
        finally:
            upstream.close()

    headers = {
        "Content-Type": "image/jpeg" if serving_thumbnail else (
            media["mime_type"] or upstream.headers.get("Content-Type", "application/octet-stream")
        ),
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
    }
    if upstream.headers.get("Content-Length"):
        headers["Content-Length"] = upstream.headers["Content-Length"]
    if upstream.headers.get("Content-Range"):
        headers["Content-Range"] = upstream.headers["Content-Range"]
    if kind == "preview":
        headers["Content-Disposition"] = "inline"
    if kind == "original":
        headers["Content-Disposition"] = f'attachment; filename="{secure_filename(media["original_name"])}"'
    status = upstream.status_code
    response = Response(generate(), status=status, headers=headers)
    response.call_on_close(upstream.close)
    return response


def _queue_drive_thumbnail(media, event, folder_id=None):
    media_id = media["id"]
    with THUMBNAIL_LOCK:
        if media_id in THUMBNAIL_JOBS or len(THUMBNAIL_JOBS) >= 2:
            return
        THUMBNAIL_JOBS.add(media_id)

    def generate_thumbnail():
        try:
            _recover_drive_thumbnail(media, event, folder_id)
        except Exception:
            # The original remains available. A later gallery request can retry.
            pass
        finally:
            with THUMBNAIL_LOCK:
                THUMBNAIL_JOBS.discard(media_id)

    worker = threading.Thread(target=generate_thumbnail, daemon=True)
    try:
        worker.start()
    except RuntimeError:
        with THUMBNAIL_LOCK:
            THUMBNAIL_JOBS.discard(media_id)


def _recover_drive_thumbnail(media, event, folder_id=None):
    with _connect() as conn:
        current = conn.execute("SELECT * FROM media WHERE id=?", (media["id"],)).fetchone()
    if (not current or current["thumbnail_file_id"] or current["album_id"] != media["album_id"]
            or current["manifest_file_id"] != media["manifest_file_id"]):
        return
    service = get_service(event["owner_id"])
    folders = ensure_event_folders(
        service, event["id"], event["name"], [(media["album_name"], media["album_id"])], required=("Thumbnails",),
    )
    folder_id = folders["albums"][media["album_id"]]["Thumbnails"]
    thumbnail_id = _save_drive_thumbnail(event, service, media, folder_id)
    if not thumbnail_id:
        return
    with stream_drive_file(event["owner_id"], media["manifest_file_id"]) as response:
        manifest = json.loads(read_media_bytes(response, 1024 * 1024))
    update_json_file(service, media["manifest_file_id"], {**manifest, "thumbnail_file_id": thumbnail_id})
    with _connect() as conn:
        conn.execute(
            "UPDATE media SET thumbnail_file_id=? WHERE id=? AND album_id=? AND manifest_file_id=?",
            (thumbnail_id, media["id"], media["album_id"], media["manifest_file_id"]),
        )


def _share_base():
    return public_origin() or os.getenv("QUICKEVENT_PUBLIC_URL", "").rstrip("/") or request.url_root.rstrip("/")


def guest_url(event, album_id=None):
    return _share_base() + url_for("quickevent_gallery", event_id=event["id"], album=album_id, invite=event["guest_key"])


def event_qr(event_id):
    event = _require_owner(event_id)
    _event_or_404(event_id)
    if not _guest_available(event) or not (event["access_pin"] or event["guest_key"]):
        abort(403)
    return _qr_response(guest_url(event))


def album_qr(event_id, album_id):
    event = _require_owner(event_id)
    if not _guest_available(event) or not (event["access_pin"] or event["guest_key"]):
        abort(403)
    _event_or_404(event_id)
    with _connect() as conn:
        album = conn.execute("SELECT 1 FROM albums WHERE id=? AND event_id=?", (album_id, event_id)).fetchone()
    if not album:
        abort(404)
    return _qr_response(guest_url(event, album_id))


def _qr_response(data):
    image = qrcode.make(data)
    import io
    output = io.BytesIO()
    image.save(output, format="PNG")
    output.seek(0)
    return send_file(output, mimetype="image/png", as_attachment=request.args.get("inline") != "1",
                     download_name="quickevent-qr.png")


def event_media_api(event_id):
    event = _event_or_404(event_id)
    if not _check_guest_pin(event):
        return jsonify(success=False, error="Event PIN required"), 403
    if not is_connected(event["owner_id"]):
        return jsonify(success=False, error="This event’s media is temporarily unavailable."), 503
    album_id = request.args.get("album")
    limit = min(max(request.args.get("limit", 50, type=int), 1), 200)
    offset = min(max(request.args.get("offset", 0, type=int), 0), 2**63 - 1)
    managing = _is_owner(event) and request.args.get("preview") != "1"
    with _connect() as conn:
        rows = _media_page(conn, event_id, album_id, managing, limit, offset,
                           "image" if request.args.get("photos") == "1" else request.args.get("type"),
                           request.args.get("sort") == "oldest")
        if request.args.get("gallery") == "1":
            return jsonify(media=rows, albums=_gallery_albums(conn, event_id, managing))
    return jsonify(rows)


def move_media(media_id):
    event = _require_owner(media_id=media_id)
    album_id = request.form.get("album_id", "")
    with _connect() as conn:
        media = conn.execute("SELECT * FROM media WHERE id=?", (media_id,)).fetchone()
        if not media:
            abort(404)
        album = conn.execute(
            "SELECT * FROM albums WHERE id=? AND event_id=?",
            (album_id, media["event_id"]),
        ).fetchone()
        if not album:
            return jsonify(success=False, error="Album does not belong to this event"), 400
        event = conn.execute("SELECT * FROM events WHERE id=?", (media["event_id"],)).fetchone()
    if not is_connected(event["owner_id"]) or not media["drive_file_id"]:
        return jsonify(success=False, error="Google Drive media is unavailable; the media was not moved"), 503
    try:
        service = get_service(event["owner_id"])
        folders = ensure_event_folders(
            service, media["event_id"], event["name"], [(album["name"], album_id)]
        )
        album_folders = folders["albums"][album_id]
        destination = album_folders["Photos" if media["media_type"] == "image" else "Videos"]
        move_drive_file(
            service, media["drive_file_id"], destination,
            {"quickevent_app": "QuickShare", "quickevent_event_id": media["event_id"],
             "quickevent_album_id": album_id, "quickevent_media_id": media_id},
        )
        new_manifest_id = media["manifest_file_id"]
        if media["thumbnail_file_id"]:
            move_drive_file(service, media["thumbnail_file_id"], album_folders["Thumbnails"])
        if new_manifest_id:
            move_drive_file(service, new_manifest_id, album_folders["Metadata"])
            update_json_file(
                service, new_manifest_id,
                {"id": media_id, "event_id": media["event_id"], "album_id": album_id,
                 "album_name": album["name"], "original_filename": media["original_name"],
                 "media_type": media["media_type"], "mime_type": media["mime_type"],
                 "size_bytes": media["size_bytes"], "storage_provider": "google_drive",
                 "drive_file_id": media["drive_file_id"], "drive_folder_id": destination,
                 "thumbnail_file_id": media["thumbnail_file_id"], "uploaded_at": media["uploaded_at"],
                 "upload_status": "completed", "ai_processing_status": "pending"},
                {"quickevent_app": "QuickShare", "quickevent_media_id": media_id,
                 "quickevent_event_id": media["event_id"], "quickevent_type": "media_manifest",
                 "quickevent_album_id": album_id},
            )
        with _connect() as conn:
            conn.execute(
                """UPDATE qe_drive_objects SET parent_id=?, album_id=? WHERE owner_id=? AND drive_id=?""",
                (album_folders["Thumbnails"], album_id, event["owner_id"], media["thumbnail_file_id"]),
            )
            conn.execute("UPDATE qe_drive_objects SET parent_id=? WHERE owner_id=? AND drive_id=?",
                         (album_folders["Metadata"], event["owner_id"], new_manifest_id))
            conn.execute(
                "UPDATE media SET album_id=?,drive_folder_id=? WHERE id=?",
                (album_id, destination, media_id),
            )
    except Exception:
        return jsonify(success=False, error="Drive could not finish this operation. Check your connection and try again."), 503
    return jsonify(success=True)


def delete_media(media_id):
    event = _require_owner(media_id=media_id)
    with _connect() as conn:
        media = conn.execute("SELECT * FROM media WHERE id=?", (media_id,)).fetchone()
        if not media:
            abort(404)
    try:
        if not is_connected(event["owner_id"]):
            return jsonify(success=False, error="Connect Google Drive before deleting cloud media"), 503
        for file_id in (media["drive_file_id"], media["thumbnail_file_id"], media["manifest_file_id"]):
            if file_id:
                delete_drive_file(event["owner_id"], file_id)
    except Exception:
        return jsonify(success=False, error="Drive could not finish this operation. Check your connection and try again."), 503
    with _connect() as conn:
        conn.execute("DELETE FROM media WHERE id=?", (media_id,))
    return jsonify(success=True)


def photographer_dashboard():
    token = request.args.get("token", "").strip()
    with _connect() as conn:
        pairing = conn.execute(
            "SELECT * FROM photographer_tokens WHERE token=? AND revoked=0 "
            "AND (expires_at IS NULL OR expires_at > ?)",
            (hashlib.sha256(token.encode()).hexdigest(), _utc_now()),
        ).fetchone()
        if not pairing:
            return render_template("quickevent_photographer_login.html", error="Invalid or expired photographer QR"), 403
        event = _event_or_404(pairing["event_id"])
        if not _guest_available(event) or (owner_id() and not _is_owner(event)):
            abort(404)
        _require_upload_drive(event)
        albums = conn.execute(
            "SELECT * FROM albums WHERE event_id=? AND hidden=0 ORDER BY sort_order",
            (event["id"],),
        ).fetchall()
        media = conn.execute(
            "SELECT COUNT(*) AS total, "
            "SUM(CASE WHEN media_type='image' THEN 1 ELSE 0 END) AS photos, "
            "SUM(CASE WHEN media_type='video' THEN 1 ELSE 0 END) AS videos "
            "FROM media WHERE event_id=?",
            (event["id"],),
        ).fetchone()
    return render_template(
        "quickevent_photographer.html",
        event=event,
        albums=albums,
        token=token,
        stats=dict(media),
    )


def photographer_pair_api():
    data = request.get_json(silent=True) or {}
    token = str(data.get("token", "")).strip()
    if not token:
        return jsonify(success=False, error="Photographer pairing token is required"), 400
    with _connect() as conn:
        pairing = conn.execute(
            "SELECT event_id,label,expires_at FROM photographer_tokens WHERE token=? AND revoked=0 "
            "AND (expires_at IS NULL OR expires_at>?)",
            (hashlib.sha256(token.encode()).hexdigest(), _utc_now()),
        ).fetchone()
        if not pairing:
            return jsonify(success=False, error="Photographer pairing token is invalid, revoked, or expired"), 403
        event = _event_or_404(pairing["event_id"])
        if not _guest_available(event) or (owner_id() and not _is_owner(event)):
            abort(404)
        _require_upload_drive(event)
        albums = conn.execute(
            "SELECT id,name,status FROM albums WHERE event_id=? AND hidden=0 ORDER BY sort_order",
            (pairing["event_id"],),
        ).fetchall()
    return jsonify(success=True, event={"id": event["id"], "name": event["name"]}, albums=[dict(album) for album in albums],
                   photographer_label=pairing["label"], expires_at=pairing["expires_at"])
