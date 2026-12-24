"""Additive, versioned SEO configuration. No user content or OAuth grants in exports."""
import json
import time
from contextlib import contextmanager
from datetime import datetime, timezone
from flask import g, has_request_context
import database

# Use the backend selected at startup, including when a local audit simulates production.
_sqlite = False


def migrate(db):
    global _sqlite
    _sqlite = not isinstance(db, database.Postgres)
    db.execute("CREATE TABLE IF NOT EXISTS seo_documents (name TEXT PRIMARY KEY, body TEXT NOT NULL)")
    db.execute("""CREATE TABLE IF NOT EXISTS seo_revisions (
        version INTEGER PRIMARY KEY, created TEXT NOT NULL, actor TEXT NOT NULL,
        action TEXT NOT NULL, body TEXT NOT NULL)""")


def connect():
    return database.sqlite_connect() if _sqlite else database.connect()


def now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def read(name, default=None, db=None):
    if db is None:
        with connect() as conn:
            return read(name, default, conn)
    row = db.execute("SELECT body FROM seo_documents WHERE name=?", (name,)).fetchone()
    return json.loads(row[0]) if row else default


def put(name, value, db=None):
    if db is None:
        with connect() as conn:
            return put(name, value, conn)
    db.execute("""INSERT INTO seo_documents(name,body) VALUES(?,?)
        ON CONFLICT(name) DO UPDATE SET body=excluded.body""", (name, json.dumps(value)))


def config():
    if has_request_context() and "seo_config" in g:
        return g.seo_config
    value = read("config", {"pages": {}, "version": 0})
    if has_request_context():
        g.seo_config = value
    return value


@contextmanager
def transaction():
    with connect() as db:
        db.execute("BEGIN IMMEDIATE")
        yield db


def commit(value, version, actor, action):
    with transaction() as db:
        current = read("config", {"pages": {}, "version": 0}, db)
        if version != current["version"]:
            raise ValueError("Settings changed in another tab. Reload first.")
        if not version:
            db.execute("INSERT INTO seo_revisions VALUES(?,?,?,?,?)",
                       (0, now(), actor, "Original defaults", json.dumps(current)))
        value["version"] = version + 1
        value["updated"] = now()
        db.execute("INSERT INTO seo_revisions VALUES(?,?,?,?,?)",
                   (version + 1, now(), actor, action, json.dumps(value)))
        put("config", value, db)
    if has_request_context():
        g.seo_config = value


def history():
    with connect() as db:
        return [dict(r) for r in db.execute(
            "SELECT version,created,actor,action FROM seo_revisions ORDER BY version DESC").fetchall()]


def restore(version):
    with connect() as db:
        row = db.execute("SELECT body FROM seo_revisions WHERE version=?", (version,)).fetchone()
        if not row:
            raise ValueError("Revision not found.")
        return json.loads(row[0])


def throttle(key, interval):
    with transaction() as db:
        if time.time() - read(key, 0, db) < interval:
            raise ValueError("Please wait before retrying this operation.")
        put(key, time.time(), db)
