"""Additive QuickQR storage for the existing SQLite/PostgreSQL connection."""
import os
import time
from database import connect

SCHEMA = (
    """CREATE TABLE IF NOT EXISTS qr_records (
        id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES organizers(id) ON DELETE CASCADE,
        kind TEXT NOT NULL, title TEXT NOT NULL, config TEXT NOT NULL, created BIGINT NOT NULL,
        updated BIGINT NOT NULL, expires BIGINT NOT NULL, enabled INTEGER NOT NULL DEFAULT 1,
        cap INTEGER NOT NULL DEFAULT 0, visits INTEGER NOT NULL DEFAULT 0,
        secret TEXT UNIQUE, pin TEXT, blocked INTEGER NOT NULL DEFAULT 0)""",
    "CREATE INDEX IF NOT EXISTS qr_owner ON qr_records(owner,created)",
    "CREATE INDEX IF NOT EXISTS qr_expiry ON qr_records(expires)",
    """CREATE TABLE IF NOT EXISTS qr_versions (
        record TEXT REFERENCES qr_records(id) ON DELETE CASCADE,
        version INTEGER NOT NULL, destination TEXT NOT NULL, changed BIGINT NOT NULL,
        PRIMARY KEY(record,version))""",
    """CREATE TABLE IF NOT EXISTS qr_documents (
        record TEXT REFERENCES qr_records(id) ON DELETE CASCADE, slot INTEGER NOT NULL,
        version INTEGER NOT NULL, status TEXT NOT NULL, feedback TEXT NOT NULL,
        content BYTEA, updated BIGINT NOT NULL, PRIMARY KEY(record,slot))""",
    """CREATE TABLE IF NOT EXISTS qr_staff (
        record TEXT REFERENCES qr_records(id) ON DELETE CASCADE,
        member TEXT REFERENCES organizers(id) ON DELETE CASCADE,
        role TEXT NOT NULL, updated BIGINT NOT NULL, PRIMARY KEY(record,member))""",
    "CREATE INDEX IF NOT EXISTS qr_member ON qr_staff(member)",
    """CREATE TABLE IF NOT EXISTS qr_tickets (
        id TEXT PRIMARY KEY, record TEXT REFERENCES qr_records(id) ON DELETE CASCADE,
        category TEXT NOT NULL, note TEXT NOT NULL, priority TEXT NOT NULL, agent TEXT NOT NULL,
        status TEXT NOT NULL, history TEXT NOT NULL, created BIGINT NOT NULL, updated BIGINT NOT NULL)""",
    """CREATE TABLE IF NOT EXISTS qr_photos (
        id TEXT PRIMARY KEY, record TEXT REFERENCES qr_records(id) ON DELETE CASCADE,
        event TEXT REFERENCES events(id) ON DELETE CASCADE, category TEXT NOT NULL, note TEXT NOT NULL,
        approximate TEXT NOT NULL, status TEXT NOT NULL, created BIGINT NOT NULL, updated BIGINT NOT NULL)""",
    "CREATE INDEX IF NOT EXISTS qr_photos_record ON qr_photos(record,created)",
    "CREATE INDEX IF NOT EXISTS qr_ticket_asset ON qr_tickets(record,category,status)",
    """CREATE TABLE IF NOT EXISTS qr_visits (
        record TEXT REFERENCES qr_records(id) ON DELETE CASCADE, stamp BIGINT NOT NULL,
        device TEXT NOT NULL, browser TEXT NOT NULL, platform TEXT NOT NULL)""",
    "CREATE INDEX IF NOT EXISTS qr_visit_time ON qr_visits(record,stamp)",
    "CREATE INDEX IF NOT EXISTS qr_visit_cleanup ON qr_visits(stamp)",
)


def migrate():
    with connect() as db:
        db.execute("BEGIN IMMEDIATE")
        for statement in SCHEMA:
            db.execute(statement)


def cleanup():
    now = int(time.time())
    days = max(1, min(365, int(os.getenv("QR_RETENTION_DAYS", "30"))))
    with connect() as db:
        db.execute("BEGIN IMMEDIATE")
        db.execute("DELETE FROM qr_records WHERE kind IN ('one-time','smart-form') AND expires<=?", (now,))
        db.execute("DELETE FROM qr_photos WHERE updated<?", (now - 30 * 86400,))
        db.execute("DELETE FROM qr_visits WHERE stamp<?", (now - days * 86400,))


if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser()
    parser.add_argument("action", choices=["migrate", "cleanup", "disable", "enable"])
    parser.add_argument("record", nargs="?")
    args = parser.parse_args()
    if args.action == "migrate":
        migrate()
    elif args.action == "cleanup":
        cleanup()
    elif args.record:
        with connect() as db:
            db.execute("UPDATE qr_records SET blocked=? WHERE id=?", (int(args.action == "disable"), args.record))
    else:
        parser.error("Provide a record ID.")
