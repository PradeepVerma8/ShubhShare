"""Durable Drive identities. Remote I/O never runs under a database writer lock."""
import json
import time
from googleapiclient.errors import HttpError
from googleapiclient.http import MediaInMemoryUpload
from database import connect

FOLDER = "application/vnd.google-apps.folder"
FIELDS = "id,name,parents,mimeType,ownedByMe,shared,trashed,appProperties,createdTime,size,md5Checksum"
SUBFOLDERS = ("Photos", "Videos", "Thumbnails", "Metadata")


def migrate(db):
    # Organizer IDs are immutable Google permission IDs, including on reconnect.
    db.execute("""CREATE TABLE IF NOT EXISTS qe_drive_objects (
        owner_id TEXT NOT NULL, kind TEXT NOT NULL, logical_id TEXT NOT NULL,
        event_id TEXT NOT NULL, album_id TEXT NOT NULL, drive_id TEXT NOT NULL,
        parent_id TEXT NOT NULL, state TEXT NOT NULL CHECK(state IN ('reserved','ready')),
        created_at BIGINT NOT NULL, updated_at BIGINT NOT NULL,
        PRIMARY KEY(owner_id,kind,logical_id), UNIQUE(owner_id,drive_id))""")
    db.execute("CREATE INDEX IF NOT EXISTS qe_drive_tree ON qe_drive_objects(owner_id,event_id,album_id)")
    db.execute("""CREATE TABLE IF NOT EXISTS qe_creation_requests (
        owner_id TEXT NOT NULL, scope TEXT NOT NULL, request_key TEXT NOT NULL,
        fingerprint TEXT NOT NULL, resource_id TEXT NOT NULL, created_at BIGINT NOT NULL,
        PRIMARY KEY(owner_id,scope,request_key))""")
    db.execute("""CREATE TABLE IF NOT EXISTS qe_album_claims (
        event_id TEXT NOT NULL, normalized TEXT NOT NULL, album_id TEXT NOT NULL,
        PRIMARY KEY(event_id,normalized))""")
    db.execute("""CREATE TABLE IF NOT EXISTS qe_drive_legacy (
        owner_id TEXT NOT NULL, drive_id TEXT NOT NULL, canonical_id TEXT NOT NULL,
        parent_id TEXT NOT NULL, kind TEXT NOT NULL, logical_id TEXT NOT NULL,
        PRIMARY KEY(owner_id,drive_id))""")


def execute(req):
    for attempt in range(3):
        try:
            return req.execute()
        except HttpError as exc:
            if exc.resp.status not in (429, 500, 502, 503, 504) or attempt == 2:
                raise
        except OSError:
            if attempt == 2:
                raise
        time.sleep(.25 * 2 ** attempt)


def listing(service, query):
    token = None
    while True:
        page = execute(service.files().list(q=query, spaces="drive", pageSize=1000,
                       fields=f"nextPageToken,incompleteSearch,files({FIELDS})", pageToken=token))
        if page.get("incompleteSearch") or "files" not in page:
            raise RuntimeError("Drive search incomplete. Retry later.")
        yield from page["files"]
        token = page.get("nextPageToken")
        if not token:
            return


def lookup(service, file_id):
    return execute(service.files().get(fileId=file_id, fields=FIELDS))


def validate(item, parent, props, mime, file_id=None):
    actual = item.get("appProperties") or {}
    if (not item.get("id") or (file_id and item["id"] != file_id)
            or item.get("ownedByMe") is not True or item.get("shared") is not False
            or item.get("trashed") is not False or item.get("parents") != [parent]
            or item.get("mimeType") != mime
            or any(actual.get(k) != v for k, v in props.items())
            or any(k in actual and k not in props for k in (
                "quickevent_event_id", "quickevent_album_id", "quickevent_subfolder", "quickevent_media_id"))):
        raise RuntimeError("Drive identity or access changed. Check permissions and audit mappings.")


def identity(props):
    kind = props["quickevent_type"]
    event = props.get("quickevent_event_id", "")
    album = props.get("quickevent_album_id", "")
    if kind == "album_subfolder":
        kind = props["quickevent_subfolder"]
    return kind, props.get("quickevent_media_id") or album or event or "root", event, album


def _mapping(db, key):
    return db.execute("SELECT * FROM qe_drive_objects WHERE owner_id=? AND kind=? AND logical_id=?", key).fetchone()


def _find(service, props, parent, mime):
    # Search across parents so a moved or trashed resource cannot look absent.
    keys = ["quickevent_type"]
    if "quickevent_media_id" in props:
        keys.append("quickevent_media_id")
    elif "quickevent_album_id" in props:
        keys.append("quickevent_album_id")
    elif "quickevent_event_id" in props:
        keys.append("quickevent_event_id")
    if "quickevent_subfolder" in props:
        keys.append("quickevent_subfolder")
    clauses = []
    for key in keys:
        value = props[key].replace("\\", "\\\\").replace("'", "\\'")
        clauses.append(f"appProperties has {{ key='{key}' and value='{value}' }}")
    matches = list(listing(service, " and ".join(clauses)))
    if len(matches) > 1:
        raise RuntimeError("Duplicate Drive identities. Review the private audit before continuing.")
    if matches:
        validate(matches[0], parent, props, mime)
        return matches[0]["id"]


def _check_history(db, owner, kind, event, album, logical):
    # A failed legacy search must not silently replace known user data.
    if kind == "root":
        row = db.execute("SELECT 1 FROM events WHERE owner_id=? LIMIT 1", (owner,)).fetchone()
    elif kind in ("event", "event_metadata"):
        row = db.execute("SELECT 1 FROM events WHERE id=? AND drive_status='ready'", (event,)).fetchone()
    elif kind in ("album", "album_metadata", "Metadata"):
        row = db.execute("""SELECT 1 FROM albums a JOIN events e ON e.id=a.event_id
                            WHERE a.id=? AND e.drive_status='ready'""", (album,)).fetchone()
    elif kind == "thumbnail":
        row = db.execute("SELECT 1 FROM media WHERE id=? AND thumbnail_file_id IS NOT NULL", (logical,)).fetchone()
    elif kind == "media_manifest":
        row = db.execute("SELECT 1 FROM media WHERE id=? AND manifest_file_id IS NOT NULL", (logical,)).fetchone()
    else:
        row = db.execute("SELECT 1 FROM media WHERE album_id=? AND drive_folder_id IS NOT NULL LIMIT 1",
                         (album,)).fetchone()
    if row:
        raise RuntimeError("Missing historical Drive reference. Run a private audit.")


def resolve(service, name, parent, props, data=None, *, binary=False):
    owner = service._qe_owner
    if not owner or not parent:
        raise RuntimeError("Missing Drive account or parent")
    kind, logical, event, album = identity(props)
    key = (owner, kind, logical)
    mime = "image/jpeg" if binary else FOLDER if data is None else "application/json"
    with connect() as db:
        row = _mapping(db, key)
    fresh = False
    if not row:
        found = _find(service, props, parent, mime)
        intended = found or execute(service.files().generateIds(count=1, space="drive"))["ids"][0]
        now = int(time.time())
        with connect() as db:
            if not found and not _mapping(db, key):
                _check_history(db, owner, kind, event, album, logical)
            inserted = db.execute("""INSERT INTO qe_drive_objects
                (owner_id,kind,logical_id,event_id,album_id,drive_id,parent_id,state,created_at,updated_at)
                VALUES (?,?,?,?,?,?,?,?,?,?) ON CONFLICT(owner_id,kind,logical_id) DO NOTHING""",
                (*key, event, album, intended, parent, "ready" if found else "reserved", now, now))
            row = _mapping(db, key)
            fresh = bool(inserted.rowcount and not found)
    if (row["parent_id"], row["event_id"], row["album_id"]) != (parent, event, album):
        raise RuntimeError("Drive parent mismatch. Review mappings.")
    file_id = row["drive_id"]
    item = None
    if not fresh:
        try:
            item = lookup(service, file_id)
        except HttpError as exc:
            if exc.resp.status != 404 or row["state"] != "reserved":
                raise
            # Only replay a durably reserved ID. Never allocate a replacement.
    created = False
    if item is None:
        body = dict(id=file_id, name=name, parents=[parent], mimeType=mime, appProperties=props)
        media = None
        if data is not None:
            media = MediaInMemoryUpload(data if binary else json.dumps(data, ensure_ascii=False).encode(), mimetype=mime)
        try:
            item = execute(service.files().create(body=body, media_body=media, fields=FIELDS))
            created = True
        except HttpError as exc:
            if exc.resp.status != 409:
                raise
            item = lookup(service, file_id)
    validate(item, parent, props, mime, file_id)
    if row["state"] == "reserved":
        with connect() as db:
            db.execute("""UPDATE qe_drive_objects SET state='ready',updated_at=?
                          WHERE owner_id=? AND kind=? AND logical_id=? AND drive_id=?""",
                       (int(time.time()), *key, file_id))
    if data is not None and not binary and not created:
        media = MediaInMemoryUpload(json.dumps(data, ensure_ascii=False).encode(), mimetype=mime)
        execute(service.files().update(fileId=file_id, body={}, media_body=media, fields="id"))
    return item


def ensure_root_folder(service):
    root = execute(service.files().get(fileId="root", fields="id"))["id"]
    return resolve(service, "QuickEvent", root, {"quickevent_type": "root", "quickevent_app": "QuickShare"})["id"]


def ensure_event_folders(service, event_id, event_name, album_names, *, required=SUBFOLDERS):
    root = ensure_root_folder(service)
    event = resolve(service, event_name, root, dict(quickevent_type="event", quickevent_event_id=event_id))["id"]
    albums = {}
    for name, aid in album_names:
        ids = dict(quickevent_event_id=event_id, quickevent_album_id=aid)
        folder = resolve(service, name, event, dict(ids, quickevent_type="album"))["id"]
        albums[aid] = {"id": folder}
        for sub in required:
            props = dict(ids, quickevent_type="album_subfolder", quickevent_subfolder=sub)
            albums[aid][sub] = resolve(service, sub, folder, props)["id"]
    return {"root_id": root, "event_id": event, "albums": albums}


def create_or_update_json_file(service, name, parent_id, data, app_properties):
    kind, logical, event, album = identity(app_properties)
    if (kind not in ("event_metadata", "album_metadata", "media_manifest")
            or not event or data.get("id") != logical
            or (kind != "event_metadata" and data.get("event_id") != event)
            or (kind == "album_metadata" and not album)):
        raise RuntimeError("Metadata identity mismatch")
    return resolve(service, name, parent_id, app_properties, data)
