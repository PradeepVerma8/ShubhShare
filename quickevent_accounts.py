"""Persistent QuickEvent organizers, browser sessions and ownership constraints."""
import hashlib
import secrets
import time
from database import connect

from flask import abort, g, jsonify, request, session
from werkzeug.security import generate_password_hash


IDLE_SECONDS = 2 * 60 * 60


def _now():
    return int(time.time())


def init_login_sessions(db):
    db.execute("CREATE TABLE IF NOT EXISTS admin_sessions (digest TEXT PRIMARY KEY, expires BIGINT NOT NULL)")
    # The old 14-day sessions have no record of the user's last interaction.
    db.execute("DELETE FROM organizer_sessions WHERE expires>?", (_now() + IDLE_SECONDS,))


def init_accounts(db):
    db.executescript("""
        CREATE TABLE IF NOT EXISTS organizers (
            id TEXT PRIMARY KEY NOT NULL,
            email TEXT NOT NULL, display_name TEXT NOT NULL, picture TEXT NOT NULL,
            created_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS drive_connections (
            owner_id TEXT PRIMARY KEY NOT NULL REFERENCES organizers(id),
            encrypted_tokens TEXT NOT NULL, connected_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS organizer_sessions (
            digest TEXT PRIMARY KEY, owner_id TEXT NOT NULL REFERENCES organizers(id),
            expires INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS oauth_attempts (
            digest TEXT PRIMARY KEY, verifier TEXT NOT NULL, callback TEXT NOT NULL,
            owner_id TEXT REFERENCES organizers(id), expires INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS qe_migrations (name TEXT PRIMARY KEY, applied_at INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS pin_attempts (
            event_id TEXT REFERENCES events(id) ON DELETE CASCADE,
            client TEXT NOT NULL, count INTEGER NOT NULL, expires INTEGER NOT NULL,
            PRIMARY KEY(event_id,client)
        );
    """)
    cols = {row["name"] for row in db.execute("PRAGMA table_info(events)")}
    for field, spec in (
        ("owner_id", "TEXT REFERENCES organizers(id)"),
        ("guest_enabled", "INTEGER NOT NULL DEFAULT 1"),
        ("guest_version", "INTEGER NOT NULL DEFAULT 1"),
    ):
        if field not in cols:
            db.execute(f"ALTER TABLE events ADD COLUMN {field} {spec}")
    db.executescript("""
        CREATE INDEX IF NOT EXISTS idx_owner_events ON events(owner_id,created_at);
        CREATE TRIGGER IF NOT EXISTS event_requires_owner BEFORE INSERT ON events
        WHEN NEW.owner_id IS NULL OR NOT EXISTS (SELECT 1 FROM organizers WHERE id=NEW.owner_id)
        BEGIN SELECT RAISE(ABORT, 'Event owner required'); END;
        CREATE TRIGGER IF NOT EXISTS event_owner_immutable BEFORE UPDATE OF owner_id ON events
        WHEN OLD.owner_id IS NOT NULL AND NEW.owner_id IS NOT OLD.owner_id
        BEGIN SELECT RAISE(ABORT, 'Cannot transfer event ownership'); END;
        CREATE TRIGGER IF NOT EXISTS drive_owner_immutable BEFORE UPDATE OF owner_id ON drive_connections
        WHEN NEW.owner_id IS NOT OLD.owner_id
        BEGIN SELECT RAISE(ABORT, 'Cannot transfer a Drive connection'); END;
        CREATE TRIGGER IF NOT EXISTS album_event_immutable BEFORE UPDATE OF event_id ON albums
        WHEN NEW.event_id IS NOT OLD.event_id
        BEGIN SELECT RAISE(ABORT, 'Cannot transfer an album to another event'); END;
        CREATE TRIGGER IF NOT EXISTS media_album_event_insert BEFORE INSERT ON media
        WHEN NOT EXISTS (SELECT 1 FROM albums WHERE id=NEW.album_id AND event_id=NEW.event_id)
        BEGIN SELECT RAISE(ABORT, 'Album does not belong to this event'); END;
        CREATE TRIGGER IF NOT EXISTS media_album_event_update BEFORE UPDATE OF album_id,event_id ON media
        WHEN NEW.event_id IS NOT OLD.event_id
          OR NOT EXISTS (SELECT 1 FROM albums WHERE id=NEW.album_id AND event_id=NEW.event_id)
        BEGIN SELECT RAISE(ABORT, 'Cannot transfer media to another event'); END;
    """)
    # Legacy PINs remain usable. Never send the PIN or hash to a browser.
    if not db.execute("SELECT 1 FROM qe_migrations WHERE name='pin_hash'").fetchone():
        for row in db.execute("SELECT id,access_pin FROM events WHERE access_pin IS NOT NULL"):
            if row["access_pin"] and not row["access_pin"].startswith(("scrypt:", "pbkdf2:")):
                db.execute("UPDATE events SET access_pin=? WHERE id=?",
                           (generate_password_hash(str(row["access_pin"])), row["id"]))
        db.execute("INSERT INTO qe_migrations VALUES('pin_hash',?)", (int(time.time()),))


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


def current_organizer():
    if "organizer" not in g:
        g.organizer = None
        sid = session.get("qe_sid")
        if sid:
            with connect() as db:
                g.organizer = db.execute(
                    "SELECT u.*,s.expires AS session_expires FROM organizer_sessions s "
                    "JOIN organizers u ON s.owner_id=u.id WHERE s.digest=? AND s.expires>?",
                    (digest(sid), _now()),
                ).fetchone()
    return g.organizer


def owner_id():
    user = current_organizer()
    return user["id"] if user else None


def require_organizer():
    uid = owner_id()
    if not uid:
        abort(401)
    return uid


def csrf_token():
    if not session.get("quickevent_csrf"):
        session["quickevent_csrf"] = secrets.token_urlsafe(32)
    return session["quickevent_csrf"]


def valid_csrf():
    expected = session.get("quickevent_csrf", "")
    supplied = request.headers.get("X-CSRF-Token", "") or request.form.get("csrf_token", "")
    return bool(expected and supplied.isascii() and secrets.compare_digest(expected, supplied))


def _login_key():
    if session.get("qe_sid"):
        return "organizer_sessions", digest(session["qe_sid"])
    if session.get("qe_admin_sid"):
        return "admin_sessions", digest(session["qe_admin_sid"])
    return None, None


def _forget_login():
    for key in ("qe_sid", "qe_admin_sid", "quickevent_admin", "quickevent_csrf"):
        session.pop(key, None)
    g.pop("organizer", None)
    g.pop("qe_expires", None)


def end_session():
    table, key = _login_key()
    if table:
        with connect() as db:
            db.execute(f"DELETE FROM {table} WHERE digest=?", (key,))
    _forget_login()
    for key in list(session):
        if key.startswith(("quickevent_", "qe_", "google_drive_oauth")):
            session.pop(key)


def start_session(uid):
    end_session()
    sid = secrets.token_urlsafe(32)
    now = _now()
    with connect() as db:
        db.execute("DELETE FROM organizer_sessions WHERE expires<=?", (now,))
        db.execute("INSERT INTO organizer_sessions VALUES(?,?,?)", (digest(sid), uid, now + IDLE_SECONDS))
    session["qe_sid"] = sid
    csrf_token()


def start_admin_session(username):
    end_session()
    sid = secrets.token_urlsafe(32)
    now = _now()
    with connect() as db:
        db.execute("DELETE FROM admin_sessions WHERE expires<=?", (now,))
        db.execute("INSERT INTO admin_sessions VALUES(?,?)", (digest(sid), now + IDLE_SECONDS))
    session["quickevent_admin"] = username
    session["qe_admin_sid"] = sid
    csrf_token()


def _touch_login():
    table, key = _login_key()
    if not table:
        return False
    now = _now()
    expires = now + IDLE_SECONDS
    with connect() as db:
        updated = db.execute(
            f"UPDATE {table} SET expires=? WHERE digest=? AND expires>?", (expires, key, now)
        )
    if not updated.rowcount:
        _forget_login()
        return False
    g.qe_expires = expires
    return True


def check_login():
    """Check the deadline before rendering navigation or accepting a protected request."""
    if request.endpoint in {"static", "ads_txt", "robots_txt", "sitemap_xml", "service_worker", "favicon"}:
        return
    if session.get("qe_sid"):
        user = current_organizer()
        if not user:
            _forget_login()
            return
        g.qe_expires = user["session_expires"]
    elif session.get("quickevent_admin"):
        sid = session.get("qe_admin_sid")
        if not sid:
            _forget_login()
            return
        with connect() as db:
            row = db.execute("SELECT expires FROM admin_sessions WHERE digest=? AND expires>?",
                             (digest(sid), _now())).fetchone()
        if not row:
            _forget_login()
            return
        g.qe_expires = row["expires"]
    else:
        return

    # Gallery polling, thumbnails and status checks are not interactions.
    navigation = request.method == "GET" and request.endpoint in {
        "quickevent_home", "quickevent_dashboard", "quickevent_admin", "quickevent_gallery", "support.inbox",
    } and request.headers.get("Sec-Fetch-Mode", "navigate") == "navigate"
    action = (request.method in {"POST", "PUT"} and (request.path.startswith("/quickevent/") or request.endpoint == "support.inbox")
              and request.endpoint != "quickevent_session" and not request.headers.get("X-QuickEvent-Token")
              and valid_csrf())
    if navigation or action:
        _touch_login()


def login_status():
    if not g.get("qe_expires"):
        return jsonify(active=False), 401
    if not valid_csrf():
        abort(403)
    if request.method == "POST" and not _touch_login():
        return jsonify(active=False), 401
    return jsonify(active=True, remaining=max(0, g.qe_expires - _now()))
