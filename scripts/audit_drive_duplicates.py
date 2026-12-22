"""Read-only Drive inventory. No Flask import, schema initialization or grant persistence."""
import argparse
from collections import defaultdict
import hashlib
import json
import os
from pathlib import Path
import sqlite3
import sys
import uuid

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import database
import google_drive as google
from quickevent_drive_store import FOLDER, SUBFOLDERS, identity, listing, execute, validate


def readonly():
    if database.db_url():
        db = database.connect()
        db.execute("SET TRANSACTION READ ONLY")
        return db
    path = Path(os.getenv("QUICKEVENT_STORAGE_DIR") or ROOT / "quickevent-storage") / "quickevent.db"
    db = sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True, factory=database.SQLiteConnection)
    db.row_factory = sqlite3.Row
    return db


def account(owner):
    with readonly() as db:
        row = db.execute("SELECT encrypted_tokens FROM drive_connections WHERE owner_id=?", (owner,)).fetchone()
    credentials = google._credentials(google._unpack(owner, row[0]))
    service = google._service(credentials)
    if google._account(service)[0]["permissionId"] != owner:
        raise RuntimeError("Wrong account")
    return service


def inventory(db, service, owner):
    root = execute(service.files().get(fileId="root", fields="id"))["id"]
    events = {r[0] for r in db.execute("SELECT id FROM events WHERE owner_id=?", (owner,))}
    albums = {r[0]: r[1] for r in db.execute(
        "SELECT a.id,a.event_id FROM albums a JOIN events e ON e.id=a.event_id WHERE owner_id=?", (owner,))}
    mappings = {(r["kind"], r["logical_id"]): dict(r) for r in db.execute(
        "SELECT * FROM qe_drive_objects WHERE owner_id=?", (owner,))}
    refs = defaultdict(list)
    for row in db.execute("""SELECT m.id,m.drive_folder_id,m.manifest_file_id,m.thumbnail_file_id,m.drive_file_id
                         FROM media m JOIN events e ON m.event_id=e.id WHERE owner_id=?""", (owner,)):
        for col in ("drive_folder_id", "manifest_file_id", "thumbnail_file_id", "drive_file_id"):
            if row[col]:
                refs[row[col]].append([row["id"], col])
    items = {f["id"]: f for f in listing(service, "trashed=false")}
    children = defaultdict(list)
    groups = defaultdict(list)
    expected = {("root", "root"): (root, "", "")}
    for eid in sorted(events):
        expected["event", eid] = (("root", "root"), eid, "")
        expected["event_metadata", eid] = (("event", eid), eid, "")
    for aid, eid in sorted(albums.items()):
        expected["album", aid] = (("event", eid), eid, aid)
        for sub in SUBFOLDERS:
            expected[sub, aid] = (("album", aid), eid, aid)
        expected["album_metadata", aid] = (("Metadata", aid), eid, aid)
    orphans = []
    names = defaultdict(list)
    for f in items.values():
        for parent in f.get("parents", []):
            children[parent].append(f["id"])
        if f["mimeType"] == FOLDER or f["name"] in ("album.json", "event.json"):
            names[tuple(f.get("parents", [])), f["name"]].append(f)
        props = f.get("appProperties") or {}
        if props.get("quickevent_type"):
            try:
                key = identity(props)[:2]
            except KeyError:
                orphans.append(f["id"])
                continue
            groups[key].append(f)
            if key not in expected and f["mimeType"] == FOLDER:
                orphans.append(f["id"])
        elif f["mimeType"] == FOLDER or f["name"] in ("album.json", "event.json"):
            orphans.append(f["id"])

    def describe(f):
        seen = set()
        stack = [f["id"]]
        files = []
        while stack:
            fid = stack.pop()
            if fid in seen:
                continue
            seen.add(fid)
            if items[fid]["mimeType"] == FOLDER:
                stack.extend(children[fid])
            else:
                files.append(items[fid])
        return dict(id=f["id"], name=f["name"], parents=f.get("parents", []), created=f.get("createdTime"),
                    photos=sum(x["mimeType"].startswith("image/") and
                               (x.get("appProperties") or {}).get("quickevent_type") != "thumbnail" for x in files),
                    videos=sum(x["mimeType"].startswith("video/") for x in files),
                    files=len(files), bytes=sum(int(x.get("size", 0)) for x in files),
                    references=sorted(refs[f["id"]]), properties=f.get("appProperties"),
                    integrity=hashlib.sha256(json.dumps(sorted((x["id"], x.get("size"), x.get("md5Checksum"),
                                        x.get("parents")) for x in files)).encode()).hexdigest())

    chosen = {}
    report = []
    for key, (parent, eid, aid) in expected.items():
        kind, logical = key
        parent_id = chosen.get(parent) if isinstance(parent, tuple) else parent
        props = {"quickevent_type": "album_subfolder" if kind in SUBFOLDERS else kind}
        if kind in SUBFOLDERS:
            props["quickevent_subfolder"] = kind
        if eid:
            props["quickevent_event_id"] = eid
        if aid:
            props["quickevent_album_id"] = aid
        if kind == "root" or kind.endswith("_metadata"):
            props["quickevent_app"] = "QuickShare"
        mapping = mappings.get(key)
        valid = []
        warnings = []
        for f in sorted(groups[key], key=lambda x:x["id"]):
            try:
                validate(f, parent_id, props, "application/json" if kind.endswith("_metadata") else FOLDER)
                valid.append(f["id"])
            except RuntimeError:
                warnings.append("Unverified ownership, identity or parent: " + f["id"])
                orphans.append(f["id"])
        referenced = [fid for fid in valid if refs[fid]]
        selected = None
        reason = "Manual review required"
        if mapping:
            if (mapping["drive_id"] in valid and mapping["parent_id"] == parent_id
                    and mapping["event_id"] == eid and mapping["album_id"] == aid):
                selected, reason = mapping["drive_id"], "Verified database mapping"
            else:
                warnings.append("Mapping missing or inconsistent on Drive")
        elif len(referenced) == 1:
            selected, reason = referenced[0], "Verified identity with media references"
        elif len(valid) == 1:
            selected, reason = valid[0], "Only verified identity under canonical parent"
        if selected:
            chosen[key] = selected
        else:
            warnings.append("No unambiguous canonical ID")
        report.append(dict(kind=kind, logical_id=logical, event_id=eid, album_id=aid,
                           parent_id=parent_id, mapping=mapping, missing_mapping=not mapping,
                           duplicate=len(groups[key]) > 1, candidates=sorted(map(describe, groups[key]), key=lambda x:x["id"]),
                           verified=sorted(valid), recommended=selected, reason=reason, warnings=warnings))
    extra = [dict(kind=k[0], logical_id=k[1], candidates=list(map(describe, g)), mapping=mappings.get(k),
                  warnings=["Outside expected hierarchy. Review manually."])
             for k, g in groups.items() if k not in expected and len(g) > 1]
    collisions = [dict(name=name, candidates=list(map(describe, group)), recommended=None,
                       reason="Same name only. Never merge without verified logical identity.")
                  for (_, name), group in names.items() if len(group) > 1]
    return dict(owner=owner, groups=report, additional_duplicates=extra, name_collisions=collisions,
                orphans=[describe(items[f]) for f in sorted(set(orphans))],
                missing_on_drive=sorted(r["drive_id"] for r in mappings.values() if r["drive_id"] not in items))


def write_private(data, prefix):
    base = Path(os.environ.get("QUICKEVENT_STORAGE_DIR") or ROOT / "quickevent-storage").resolve()
    directory = (base / ".drive-audit").resolve()
    if directory.is_relative_to((ROOT / "static").resolve()):
        raise ValueError("Unsafe directory")
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    path = directory / (prefix + "-" + uuid.uuid4().hex + ".drive-audit.json")
    with os.fdopen(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "w", encoding="utf8") as file:
        json.dump(data, file, indent=2, sort_keys=True)
    return path


def snapshot(owner):
    service = account(owner)
    with readonly() as db:
        return inventory(db, service, owner)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--owner", required=True)
    parser.add_argument("--dry-run", action="store_true", help="Always read-only. Only a private local report is written.")
    args = parser.parse_args()
    try:
        print(write_private(snapshot(args.owner), "inventory"))
    except Exception:
        sys.exit("Audit incomplete. Check account access and database schema privately.")
