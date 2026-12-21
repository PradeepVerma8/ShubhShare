"""Check the local platform independently of the optional live Drive acceptance test."""
import argparse
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from dotenv import load_dotenv
load_dotenv(ROOT / ".env")

import google_drive as drive
from quickevent_accounts import connect


def check(*, verify_two_drives=False):
    with connect() as db:
        if db.execute("PRAGMA integrity_check").fetchone()[0] != "ok" or db.execute("PRAGMA foreign_key_check").fetchone():
            raise RuntimeError("Database check failed")
        if db.execute("SELECT 1 FROM events WHERE owner_id IS NULL").fetchone():
            raise RuntimeError("Unlinked events")
        if db.execute(
            "SELECT 1 FROM media m LEFT JOIN albums a ON a.id=m.album_id AND a.event_id=m.event_id "
            "WHERE a.id IS NULL LIMIT 1"
        ).fetchone():
            raise RuntimeError("Media and album do not belong to the same event")
        print("Database integrity and event ownership passed.")
        if not verify_two_drives:
            print("Local check complete. No personal Drive connection required.")
            return 0
        owners = db.execute(
            "SELECT o.id, c.connected_at FROM organizers o "
            "LEFT JOIN drive_connections c ON c.owner_id=o.id"
        ).fetchall()
        connected = verified = samples = 0
        failed = False
        for row in owners:
            if not row["connected_at"]:
                continue
            connected += 1
            uid = row["id"]
            try:
                service = drive.get_service(uid)
                user, quota = drive._account(service)
                if user["permissionId"] != uid or "usage" not in quota:
                    raise RuntimeError("Wrong Drive account or missing quota")
                verified += 1
                media = db.execute(
                    "SELECT m.id, m.event_id, m.drive_file_id, m.size_bytes FROM media m "
                    "JOIN events e ON m.event_id=e.id JOIN albums a ON a.id=m.album_id AND a.event_id=e.id "
                    "WHERE e.owner_id=? AND m.upload_status='completed' AND m.drive_file_id IS NOT NULL "
                    "ORDER BY m.uploaded_at DESC LIMIT 1", (uid,),
                ).fetchone()
                if not media:
                    continue
                item = service.files().get(
                    fileId=media["drive_file_id"], fields="size,ownedByMe,trashed,shared,appProperties",
                ).execute()
                props = item.get("appProperties", {})
                if (not item.get("ownedByMe") or item.get("trashed") or item.get("shared")
                        or int(item.get("size", -1)) != media["size_bytes"]
                        or props.get("quickevent_event_id") != media["event_id"]
                        or props.get("quickevent_media_id") != media["id"]):
                    raise RuntimeError("Failed file association check")
                samples += 1
            except Exception as exc:
                failed = True
                print("A connection or file could not be verified.", type(exc).__name__)
    print(f"Organizers {len(owners)}, connected {connected}, verified grants {verified}.")
    print(f"Separate Drives with a verified private media sample {samples}.")
    if verified != connected or failed:
        return 1
    if samples < 2:
        print("Two-account live upload check is still pending.")
        return 2
    return 0


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--verify-two-drives", action="store_true",
                        help="Check live Google grants and require private uploads in two distinct Drives.")
    args = parser.parse_args()
    try:
        sys.exit(check(verify_two_drives=args.verify_two_drives))
    except Exception as exc:
        sys.exit(f"Check stopped ({type(exc).__name__}). Check the installation and database.")
