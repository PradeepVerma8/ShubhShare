"""Durable Drive identities. Remote I/O never runs under a database writer lock."""
from dataclasses import dataclass, field
import json
import logging
import secrets
import time
from googleapiclient.errors import HttpError
from googleapiclient.http import MediaInMemoryUpload
from database import connect

FOLDER = "application/vnd.google-apps.folder"
FIELDS = "id,name,parents,mimeType,ownedByMe,shared,trashed,appProperties,createdTime,size,md5Checksum"
ROOT_PROPS = {"quickevent_type": "root", "quickevent_app": "QuickShare"}
logger = logging.getLogger(__name__)
SUBFOLDERS = ("Photos", "Videos", "Thumbnails", "Metadata")


def migrate(db):
    db.execute("""CREATE TABLE IF NOT EXISTS qe_drive_pauses (
        owner_id TEXT PRIMARY KEY, reason TEXT NOT NULL, original TEXT NOT NULL,
        reserved TEXT NOT NULL, challenge TEXT NOT NULL)""")
    db.execute("""CREATE TABLE IF NOT EXISTS qe_root_reviews (
        digest TEXT PRIMARY KEY, owner_id TEXT NOT NULL, grant_cipher TEXT NOT NULL,
        expires BIGINT NOT NULL)""")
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
            raise IncompleteSearch("Drive search incomplete. Retry later.")
        yield from page["files"]
        token = page.get("nextPageToken")
        if not token:
            return


def lookup(service, file_id):
    return execute(service.files().get(fileId=file_id, fields=FIELDS))


class UnsafeFolder(RuntimeError):
    pass


class IncompleteSearch(RuntimeError):
    pass


class MappingConflict(RuntimeError):
    def __init__(self, message, reason="identity_mismatch"):
        super().__init__(message)
        self.reason = reason


def validate(item, parent, props, mime, file_id=None, *, root_membership=False):
    if mime == FOLDER and (item.get("shared") is True or item.get("ownedByMe") is False):
        raise UnsafeFolder("Folder must be private and owned by the organizer")
    actual = item.get("appProperties") or {}
    if item.get("trashed") is True:
        raise MappingConflict("Original item is in Trash", "trashed")
    parent_hidden = (root_membership and parent == "root" and props.get("quickevent_type") == "root"
                     and mime == FOLDER and not item.get("parents"))
    if (not item.get("id") or (file_id and item["id"] != file_id)
            or item.get("ownedByMe") is not True or item.get("shared") is not False
            or item.get("trashed") is not False or (not parent_hidden and item.get("parents") != [parent])
            or item.get("mimeType") != mime
            or any(actual.get(k) != v for k, v in props.items())
            or any(k in actual and k not in props for k in (
                "quickevent_event_id", "quickevent_album_id", "quickevent_subfolder", "quickevent_media_id"))):
        raise MappingConflict("Drive identity or access changed. Check permissions and audit mappings.")


def identity(props):
    kind = props["quickevent_type"]
    event = props.get("quickevent_event_id", "")
    album = props.get("quickevent_album_id", "")
    if kind == "album_subfolder":
        kind = props["quickevent_subfolder"]
    return kind, props.get("quickevent_media_id") or album or event or "root", event, album


def _mapping(db, key):
    return db.execute("SELECT * FROM qe_drive_objects WHERE owner_id=? AND kind=? AND logical_id=?", key).fetchone()


def _root_members(service):
    query = "'root' in parents and appProperties has { key='quickevent_type' and value='root' }"
    members = {}
    for child in listing(service, query):
        members.setdefault(child.get("id"), []).append(child)
    return members


def _verified_parent(service, item, parent, members=None):
    if parent != "root":
        return parent
    # drive.file may hide metadata for My Drive itself. Verify membership
    # independently using Google's root alias before trusting the returned ID.
    if members is None:
        members = _root_members(service)
    children = members.get(item.get("id"), [])
    if len(children) != 1 or not item.get("id"):
        raise MappingConflict("Cannot verify My Drive membership", "root_membership")
    # The scoped query proves the exact ID is a direct child of My Drive.
    # Both responses can omit the parent ID when drive.file hides My Drive.
    parents = item.get("parents") or []
    scoped = children[0].get("parents") or []
    if not parents and not scoped:
        return "root"
    if len(parents) != 1 or not parents[0] or scoped != parents:
        raise MappingConflict("Inconsistent parent metadata", "parent_mismatch")
    return parents[0]


def _event_parent(service, canonical, actual):
    if actual == canonical:
        return canonical
    # Only an explicitly recorded split tree may keep its old event parent.
    with connect() as db:
        legacy = db.execute("""SELECT parent_id FROM qe_drive_legacy WHERE owner_id=?
            AND drive_id=? AND canonical_id=? AND kind='root' AND logical_id='root'""",
            (service._qe_owner, actual, canonical)).fetchone()
    if not legacy:
        raise MappingConflict("Event parent changed", "parent_mismatch")
    verified = verify_root(service, actual, my_drive(service))
    if legacy[0] not in ("root", verified) and verified != "root":
        raise MappingConflict("Legacy parent changed", "parent_mismatch")
    return actual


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
        raise MappingConflict("Duplicate Drive identities. Review the private audit before continuing.", "duplicates")
    if not matches:
        return None, parent
    item = matches[0]
    if props["quickevent_type"] == "event" and len(item.get("parents") or []) == 1:
        parent = _event_parent(service, parent, item["parents"][0])
    validate(item, parent, props, mime)
    return item["id"], parent


def _check_history(db, owner, kind, event, album, logical):
    # A failed legacy search must not silently replace known user data.
    if kind == "root":
        if (db.execute("SELECT 1 FROM qe_drive_objects WHERE owner_id=? LIMIT 1", (owner,)).fetchone()
                or db.execute("SELECT 1 FROM qe_drive_legacy WHERE owner_id=? LIMIT 1", (owner,)).fetchone()):
            raise MappingConflict("Existing Drive history", "missing_history")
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
        raise MappingConflict("Missing historical Drive reference. Run a private audit.", "missing_history")


def resolve(service, name, parent, props, data=None, *, binary=False, create=True, overwrite=False):
    owner = service._qe_owner
    if not owner or not parent:
        raise RuntimeError("Missing Drive account or parent")
    kind, logical, event, album = identity(props)
    key = (owner, kind, logical)
    mime = "image/jpeg" if binary else FOLDER if data is None else "application/json"
    with connect() as db:
        row = _mapping(db, key)
    was_mapped = row is not None
    if kind == "event" and row:
        parent = _event_parent(service, parent, row["parent_id"])
    fresh = False
    if not row:
        if kind == "root":
            review = inspect_roots(service, parent)
            if review.manual:
                raise RootReviewRequired(review)
            found = review.selected
            if found:
                verify_root(service, found, parent)
        else:
            found, parent = _find(service, props, parent, mime)
        if not found:
            if kind == "root":
                # An untagged legacy folder cannot safely be adopted or replaced.
                candidates = listing(service, f"name='QuickEvent' and mimeType='{FOLDER}' and '{parent}' in parents")
                for candidate in candidates:
                    if candidate.get("shared") is True or candidate.get("ownedByMe") is False:
                        raise UnsafeFolder("Unverified shared folder")
                    raise MappingConflict("Unverified QuickEvent folder", "untagged_root")
            if not create:
                with connect() as db:
                    db.execute("BEGIN IMMEDIATE")
                    if not _mapping(db, key):
                        _check_history(db, owner, kind, event, album, logical)
                        return None
                # A concurrent writer won during discovery. Read its ID and
                # validate it outside the transaction, even on read-only login.
                return resolve(service, name, parent, props, data, binary=binary, create=False)
        intended = found or execute(service.files().generateIds(count=1, space="drive"))["ids"][0]
        now = int(time.time())
        with connect() as db:
            # Serialize the history check and reservation with owner recovery.
            # Never hold this transaction across a Drive request.
            db.execute("BEGIN IMMEDIATE")
            if not found and not _mapping(db, key):
                _check_history(db, owner, kind, event, album, logical)
            inserted = db.execute("""INSERT INTO qe_drive_objects
                (owner_id,kind,logical_id,event_id,album_id,drive_id,parent_id,state,created_at,updated_at)
                VALUES (?,?,?,?,?,?,?,?,?,?) ON CONFLICT(owner_id,kind,logical_id) DO NOTHING""",
                (*key, event, album, intended, parent, "ready" if found else "reserved", now, now))
            row = _mapping(db, key)
            fresh = bool(inserted.rowcount and not found)
    if kind == "root" and row["parent_id"] == "root":
        parent = "root"
    if ((row["parent_id"] != parent and not (kind == "root" and parent == "root"))
            or (row["event_id"], row["album_id"]) != (event, album)):
        raise MappingConflict("Drive parent mismatch. Review mappings.")
    file_id = row["drive_id"]
    item = None
    if not fresh:
        try:
            item = lookup(service, file_id)
        except HttpError as exc:
            if kind == "root" and not create and exc.resp.status == 404 and row["state"] == "ready":
                raise MappingConflict("Drive cannot access the saved root", "missing_root") from exc
            if exc.resp.status != 404 or row["state"] != "reserved":
                raise
            if not create:
                return None
            # Only replay a durably reserved ID. Never allocate a replacement.
    created = False
    if item is None:
        body = dict(id=file_id, name=name, parents=[parent], mimeType=mime, appProperties=props)
        if kind == "root" and parent == "root":
            del body["parents"]  # Drive defaults new files to My Drive.
        media = None
        if data is not None:
            media = MediaInMemoryUpload(data if binary else json.dumps(data, ensure_ascii=False).encode(), mimetype=mime)
        try:
            # Do not replay a write after an uncertain response. The next
            # request looks up this exact reserved ID before attempting creation.
            item = service.files().create(body=body, media_body=media, fields=FIELDS).execute()
            created = True
        except HttpError as exc:
            if exc.resp.status != 409:
                raise
            item = lookup(service, file_id)
    if kind == "root" and item.get("trashed") is True and item.get("ownedByMe") is True:
        raise MappingConflict("Original root in Trash", "trashed")
    verified = _verified_parent(service, item, parent)
    # The scoped query confirmed this exact folder under My Drive. Keep
    # the previously recorded concrete parent when Google hides both IDs.
    hidden_root = kind == "root" and parent == verified == "root" and not item.get("parents")
    if not hidden_root and row["parent_id"] not in (parent, verified):
        raise MappingConflict("Mapped Drive parent changed")
    validate(item, verified, props, mime, file_id, root_membership=parent == "root")
    if row["state"] == "reserved" or (row["parent_id"] == "root" and verified != "root"):
        with connect() as db:
            db.execute("""UPDATE qe_drive_objects SET state='ready',parent_id=?,updated_at=?
                          WHERE owner_id=? AND kind=? AND logical_id=? AND drive_id=?""",
                       (row["parent_id"] if hidden_root else verified, int(time.time()), *key, file_id))
    # Creation retries must leave an existing manifest untouched. Only an explicit
    # organizer edit may replace the contents after ownership and ID validation.
    if overwrite and data is not None and not binary and not created:
        media = MediaInMemoryUpload(json.dumps(data, ensure_ascii=False).encode(), mimetype=mime)
        execute(service.files().update(fileId=file_id, body={}, media_body=media, fields="id"))
    if kind == "root" and not create:
        logger.warning("drive_root mapped=%s manual=false resolved=true", was_mapped)
    return item


def my_drive(service):
    try:
        root = execute(service.files().get(fileId="root", fields="id"))["id"]
    except HttpError as exc:
        if exc.resp.status != 404:
            raise
        logging.getLogger(__name__).warning("drive_lookup stage=my_drive_root http=404 fallback=parent_query")
        root = "root"
    return root


def ensure_root_folder(service, *, create=True):
    if create and drive_pause(service._qe_owner):
        raise MappingConflict("Complete Drive recovery in your dashboard", "paused")
    parent = my_drive(service)
    item = resolve(service, "QuickEvent", parent, ROOT_PROPS, create=create)
    return item["id"] if item else None


def drive_pause(uid):
    with connect() as db:
        return db.execute("SELECT * FROM qe_drive_pauses WHERE owner_id=?", (uid,)).fetchone()


def pause_drive(db, uid, reason):
    root = _mapping(db, (uid, "root", "root"))
    original = root["drive_id"] if root else ""
    db.execute("""INSERT INTO qe_drive_pauses(owner_id,reason,original,reserved,challenge)
               VALUES (?,?,?,'',?) ON CONFLICT(owner_id) DO UPDATE SET
               reason=excluded.reason,challenge=excluded.challenge""",
               (uid, reason, original, secrets.token_urlsafe(24)))


def _lookup_optional(service, fid):
    try:
        return lookup(service, fid)
    except HttpError as exc:
        if exc.resp.status != 404:
            raise
        return None


def missing_event_folders(service, event_ids):
    """Check mapped folders by ID and older events by their Drive app properties."""
    with connect() as db:
        mapped = {row["drive_id"]: row["event_id"] for row in db.execute(
            "SELECT drive_id,event_id FROM qe_drive_objects WHERE owner_id=? AND kind='event' AND state='ready'",
            (service._qe_owner,)) if row["event_id"] in event_ids}
    # Events created before qe_drive_objects may survive a root replacement.
    # Only use a complete listing; never associate folders by their display name.
    unmapped = set(event_ids).difference(mapped.values())
    if unmapped or len(mapped) > 1:
        query = f"mimeType='{FOLDER}' and appProperties has {{ key='quickevent_type' and value='event' }}"
        for item in listing(service, query):
            if item.get("trashed") is False:
                mapped.pop(item["id"], None)
                if item.get("ownedByMe") is True:
                    unmapped.discard((item.get("appProperties") or {}).get("quickevent_event_id"))
    missing = unmapped
    for fid, eid in mapped.items():
        item = _lookup_optional(service, fid)
        if item is None or item.get("trashed") is True:
            missing.add(eid)
    return missing


def trash_event_folder(service, event_id):
    with connect() as db:
        row = _mapping(db, (service._qe_owner, "event", event_id))
    if not row or row["event_id"] != event_id or row["state"] != "ready":
        raise MappingConflict("No verified event folder")
    fid = row["drive_id"]
    item = lookup(service, fid)
    validate(item, row["parent_id"], {"quickevent_type":"event", "quickevent_event_id":event_id}, FOLDER, fid)
    result = execute(service.files().update(fileId=fid, body={"trashed":True}, fields="id,trashed"))
    if result.get("id") != fid or result.get("trashed") is not True:
        raise MappingConflict("Could not confirm folder moved to Trash")


def _check_replacement(db, uid, challenge):
    pause = db.execute("SELECT * FROM qe_drive_pauses WHERE owner_id=?", (uid,)).fetchone()
    root = _mapping(db, (uid, "root", "root"))
    if (not pause or pause["reason"] not in ("missing", "trashed") or pause["challenge"] != challenge
            or (root["drive_id"] if root else "") != pause["original"]
            or (root and root["state"] != "ready")):
        raise MappingConflict("Refresh your dashboard", "paused")
    return pause


def replace_missing_root(service, challenge):
    """Explicit owner action only. Keep the old ID and all existing children."""
    uid = service._qe_owner
    with connect() as db:
        pause = _check_replacement(db, uid, challenge)
    parent = my_drive(service)
    old = pause["original"]
    original = _lookup_optional(service, old) if old else None
    if original is not None and (original.get("trashed") is not True
                                 or original.get("ownedByMe") is not True
                                 or original.get("mimeType") != FOLDER):
        raise MappingConflict("Original accessible again", "paused")
    # A 404 can mean lost access. Check for active roots before creating one.
    for query in ("appProperties has { key='quickevent_type' and value='root' }",
                  f"name='QuickEvent' and mimeType='{FOLDER}' and '{parent}' in parents"):
        if any(f.get("trashed") is not True and (not pause["reserved"] or f.get("id") != pause["reserved"])
               for f in listing(service, query)):
            raise MappingConflict("Another folder is visible", "paused")
    proposed = pause["reserved"] or execute(service.files().generateIds(count=1, space="drive"))["ids"][0]
    with connect() as db:
        db.execute("BEGIN IMMEDIATE")
        current = _check_replacement(db, uid, challenge)
        fid = current["reserved"] or proposed
        db.execute("UPDATE qe_drive_pauses SET reserved=? WHERE owner_id=?", (fid, uid))
    if _lookup_optional(service, fid) is None:
        body = dict(id=fid, name="QuickEvent", mimeType=FOLDER, appProperties=ROOT_PROPS)
        if parent != "root":
            body["parents"] = [parent]
        try:
            service.files().create(body=body, fields="id").execute()
        except HttpError as exc:
            if exc.resp.status != 409:
                raise
    verified = verify_root(service, fid, parent)
    now = int(time.time())
    with connect() as db:
        db.execute("BEGIN IMMEDIATE")
        current = _check_replacement(db, uid, challenge)
        if current["reserved"] != fid:
            raise MappingConflict("Reservation changed")
        if old:
            db.execute("""INSERT INTO qe_drive_legacy(owner_id,drive_id,canonical_id,parent_id,kind,logical_id)
                       SELECT owner_id,drive_id,?,parent_id,kind,logical_id FROM qe_drive_objects
                       WHERE owner_id=? AND kind='root' AND logical_id='root' AND drive_id=?""", (fid, uid, old))
            db.execute("""UPDATE qe_drive_objects SET drive_id=?,parent_id=?,updated_at=?
                       WHERE owner_id=? AND kind='root' AND logical_id='root' AND drive_id=?""",
                       (fid, verified, now, uid, old))
        else:
            db.execute("""INSERT INTO qe_drive_objects VALUES (?, 'root','root','','',?,?,'ready',?,?)""",
                       (uid, fid, verified, now, now))
        db.execute("DELETE FROM qe_drive_pauses WHERE owner_id=?", (uid,))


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


def create_or_update_json_file(service, name, parent_id, data, app_properties, *, overwrite=False):
    kind, logical, event, album = identity(app_properties)
    if (kind not in ("event_metadata", "album_metadata", "media_manifest")
            or not event or data.get("id") != logical
            or (kind != "event_metadata" and data.get("event_id") != event)
            or (kind == "album_metadata" and not album)):
        raise RuntimeError("Metadata identity mismatch")
    return resolve(service, name, parent_id, app_properties, data, overwrite=overwrite)

@dataclass
class RootCandidate:
    name: str
    created: str
    events: set = field(default_factory=set)
    albums: set = field(default_factory=set)
    photos: int = 0


@dataclass
class RootReview:
    owner: str
    parent: str
    candidates: dict = field(default_factory=dict)
    selected: str = ""

    @property
    def manual(self):
        return len(self.candidates) > 1 and not self.selected


class RootReviewRequired(MappingConflict):
    def __init__(self, review):
        super().__init__("Owner review required", "duplicates")
        self.review = review


def verify_root(service, fid, parent):
    item = lookup(service, fid)
    verified = _verified_parent(service, item, parent)
    validate(item, verified, ROOT_PROPS, FOLDER, fid, root_membership=parent == "root")
    return verified


def _history(service, review):
    """Use verified folder ancestry and owner-scoped DB keys, never names or counts."""
    owner = review.owner
    with connect() as db:
        events = {r[0] for r in db.execute("SELECT id FROM events WHERE owner_id=?", (owner,))}
        albums = {r[0]: r[1] for r in db.execute(
            "SELECT a.id,a.event_id FROM albums a JOIN events e ON e.id=a.event_id WHERE e.owner_id=?", (owner,))}
        mapped = {(r["kind"], r["logical_id"]): r for r in db.execute(
            "SELECT * FROM qe_drive_objects WHERE owner_id=? AND kind IN ('event','album')", (owner,))}
        legacy = {r[0] for r in db.execute(
            "SELECT canonical_id FROM qe_drive_legacy WHERE owner_id=? AND kind='root' AND logical_id='root'",
            (owner,))}
        media = list(db.execute(
            """SELECT m.album_id,m.drive_folder_id,m.media_type,COUNT(*) FROM media m
               JOIN events e ON e.id=m.event_id JOIN albums a ON a.id=m.album_id AND a.event_id=e.id
               WHERE e.owner_id=? GROUP BY m.album_id,m.drive_folder_id,m.media_type""", (owner,)))
    if not events and not mapped and not legacy:
        return
    anchors = set(legacy)
    by_event = {}
    by_album = {}
    seen = set()
    for kind in ("event", "album"):
        query = f"mimeType='{FOLDER}' and appProperties has {{ key='quickevent_type' and value='{kind}' }}"
        for item in listing(service, query):
            props = item.get("appProperties") or {}
            eid = props.get("quickevent_event_id")
            if eid not in events or len(item.get("parents") or []) != 1:
                continue
            parent = item["parents"][0]
            expected = dict(quickevent_type=kind, quickevent_event_id=eid)
            logical = eid
            root = parent
            if kind == "album":
                logical = props.get("quickevent_album_id")
                if albums.get(logical) != eid or (parent, eid) not in by_event:
                    continue
                expected["quickevent_album_id"] = logical
                root = by_event[parent, eid]
            if root not in review.candidates:
                continue
            try:
                validate(item, parent, expected, FOLDER)
            except (MappingConflict, UnsafeFolder):
                continue
            key = kind, logical
            row = mapped.get(key)
            if row:
                if (row["drive_id"] != item["id"] or row["parent_id"] != parent
                        or row["event_id"] != eid or row["album_id"] != (logical if kind == "album" else "")):
                    continue
                seen.add(key)
                if row["state"] == "ready":
                    anchors.add(root)
            candidate = review.candidates[root]
            if kind == "event":
                by_event[item["id"], eid] = root
                candidate.events.add(eid)
            else:
                candidate.albums.add(logical)
                by_album[item["id"], logical] = root
    # A media row points at Photos/Videos, never directly at the root.
    # Trace its exact ID through both validated ancestors before counting it.
    refs = {(r[0], r[1], r[2]): r[3] for r in media if r[1]}
    if refs:
        query = f"mimeType='{FOLDER}' and appProperties has {{ key='quickevent_type' and value='album_subfolder' }}"
        for item in listing(service, query):
            props = item.get("appProperties") or {}
            aid = props.get("quickevent_album_id")
            sub = props.get("quickevent_subfolder")
            key = (aid, item.get("id"), {"Photos": "image", "Videos": "video"}.get(sub))
            if key not in refs or len(item.get("parents") or []) != 1:
                continue
            parent = item["parents"][0]
            root = by_album.get((parent, aid))
            if not root:
                continue
            try:
                validate(item, parent, dict(quickevent_type="album_subfolder",
                         quickevent_event_id=albums[aid], quickevent_album_id=aid,
                         quickevent_subfolder=sub), FOLDER)
            except (MappingConflict, UnsafeFolder):
                continue
            count = refs.pop(key)
            anchors.add(root)
            if sub == "Photos":
                review.candidates[root].photos += count
    # Incomplete, moved or inaccessible historical anchors must never authorize
    # a different root. A single event tag alone can have been copied.
    if (refs or any(k not in seen for k, row in mapped.items() if row["state"] == "ready")
            or not legacy.issubset(review.candidates) or len(legacy) > 1):
        raise MappingConflict("Unverified historical mappings", "missing_history")
    if len(legacy) == 1:
        review.selected = next(iter(legacy))
    elif len(anchors) == 1 and not any(c.events for fid, c in review.candidates.items() if fid not in anchors):
        review.selected = next(iter(anchors))


def inspect_roots(service, parent):
    review = RootReview(service._qe_owner, parent)
    # Keep the broad scan so that a trashed or moved original cannot look absent.
    matches = list(listing(service, "appProperties has { key='quickevent_type' and value='root' }"))
    members = _root_members(service) if parent == "root" and matches else None
    failure = None
    for item in matches:
        try:
            if (item.get("trashed") is True and item.get("ownedByMe") is True
                    and item.get("mimeType") == FOLDER and item.get("appProperties") == ROOT_PROPS):
                raise MappingConflict("Original root in Trash", "trashed")
            verified = _verified_parent(service, item, parent, members)
            validate(item, verified, ROOT_PROPS, FOLDER, root_membership=parent == "root")
        except (MappingConflict, UnsafeFolder) as exc:
            if getattr(failure, "reason", None) != "trashed":
                failure = exc
            continue
        review.candidates[item["id"]] = RootCandidate(item.get("name") or "QuickEvent",
                                                      item.get("createdTime") or "")
    try:
        if not review.candidates and failure:
            raise failure
        if review.candidates:
            _history(service, review)
            if len(review.candidates) == 1:
                review.selected = next(iter(review.candidates))
        return review
    finally:
        if len(matches) > 1 or failure:
            logger.warning("drive_root candidates=%d verified=%d mapped=false manual=%s resolved=false",
                           len(matches), len(review.candidates), review.manual)


def commit_root(db, review, chosen, verified):
    """Caller holds a short write transaction. Never replace another worker's decision."""
    if chosen not in review.candidates or not review.manual:
        raise MappingConflict("Review changed")
    key = review.owner, "root", "root"
    now = int(time.time())
    db.execute("""INSERT INTO qe_drive_objects
        (owner_id,kind,logical_id,event_id,album_id,drive_id,parent_id,state,created_at,updated_at)
        VALUES (?,?,?,?,?,?,?,?,?,?) ON CONFLICT(owner_id,kind,logical_id) DO NOTHING""",
        (*key, "", "", chosen, verified, "ready", now, now))
    row = _mapping(db, key)
    if (row["drive_id"] != chosen or row["state"] != "ready" or row["event_id"] or row["album_id"]
            or row["parent_id"] not in (verified, review.parent)):
        raise MappingConflict("Another request already established the mapping")
    for fid, candidate in review.candidates.items():
        if fid == chosen or not candidate.events:
            continue
        # Only record roots containing existing organizer events. This is
        # additive and never changes a previous legacy association.
        db.execute("""INSERT INTO qe_drive_legacy(owner_id,drive_id,canonical_id,parent_id,kind,logical_id)
                   VALUES (?,?,?,?,'root','root') ON CONFLICT DO NOTHING""",
                   (review.owner, fid, chosen, review.parent))
        link = db.execute("""SELECT canonical_id,kind,logical_id FROM qe_drive_legacy
                          WHERE owner_id=? AND drive_id=?""", (review.owner, fid)).fetchone()
        if tuple(link[i] for i in range(3)) != (chosen, "root", "root"):
            raise MappingConflict("A prior legacy association conflicts with this review")
