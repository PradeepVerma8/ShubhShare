"""One-time, operator-only import of the original single-user installation."""
import argparse
import json
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from dotenv import load_dotenv
load_dotenv(ROOT / ".env")
import google_drive as drive
from quickevent_accounts import connect
from quickevent import init_quickevent_db


def migrate(legacy_token_file=None):
    init_quickevent_db()
    with connect() as db:
        if db.execute("SELECT 1 FROM qe_migrations WHERE name='legacy_drive'").fetchone():
            print("Original account was already imported. No changes.")
            return
        if db.execute("SELECT 1 FROM organizers").fetchone():
            raise RuntimeError("Run before opening the new installation to users")
        events = db.execute("SELECT COUNT(*) FROM events WHERE owner_id IS NULL").fetchone()[0]
        files = db.execute(
            "SELECT m.drive_file_id FROM media m JOIN events e ON e.id=m.event_id "
            "WHERE e.owner_id IS NULL AND m.drive_file_id IS NOT NULL"
        ).fetchall()
    if not events:
        print("No unassigned events. No Drive connection needed.")
        return
    if legacy_token_file is None:
        raise RuntimeError("Select the encrypted legacy export explicitly")
    stored = json.loads(legacy_token_file.read_text(encoding="utf-8"))
    tokens = json.loads(drive.decrypt_sensitive(stored["encrypted_tokens"]))
    credentials = drive._credentials(tokens)
    # Verify the refresh grant too, before associating any old data.
    credentials.refresh(drive.Request())
    service = drive._service(credentials)
    user, _ = drive._account(service)
    if user["emailAddress"].casefold() != tokens["account_email"].casefold():
        raise RuntimeError("Legacy account mismatch")
    for row in files:
        item = service.files().get(fileId=row["drive_file_id"], fields="ownedByMe,trashed").execute()
        if not item.get("ownedByMe") or item.get("trashed"):
            raise RuntimeError("Cannot confirm ownership of existing media")
    with connect() as db:
        db.execute("BEGIN IMMEDIATE")
        if db.execute("SELECT 1 FROM organizers").fetchone():
            raise RuntimeError("Account list changed during migration")
        drive.save_account(db, user, credentials)
        changed = db.execute("UPDATE events SET owner_id=? WHERE owner_id IS NULL", (user["permissionId"],))
        if changed.rowcount != events:
            raise RuntimeError("Catalog changed during migration")
        db.execute("INSERT INTO qe_migrations VALUES('legacy_drive',?)", (int(time.time()),))
    print(f"Verified and linked {events} events and {len(files)} original files. No Drive files changed.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--legacy-token-file", type=Path, help="Encrypted export of the original account")
    args = parser.parse_args()
    try:
        migrate(args.legacy_token_file)
    except Exception as exc:
        sys.exit(f"Owner import stopped ({type(exc).__name__}). Verify the legacy grant and catalog before launch.")
