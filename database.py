"""QuickEvent storage. Local installs retain SQLite, production requires a PostgreSQL URL."""
import os
import sqlite3
from pathlib import Path

def production():
    return os.getenv("APP_ENV", "development").lower() == "production"


def storage_root():
    root = Path(os.environ.get("QUICKEVENT_STORAGE_DIR") or Path(__file__).resolve().parent / "quickevent-storage")
    root.mkdir(parents=True, exist_ok=True)
    return root


def db_url():
    source = os.getenv("DATABASE_URL", "").strip()
    if not source:
        if production():
            raise RuntimeError("Production requires DATABASE_URL")
        return None
    if not source.startswith(("postgresql://", "postgres://")):
        raise RuntimeError("DATABASE_URL must use PostgreSQL")
    try:
        from psycopg.conninfo import conninfo_to_dict
        settings = conninfo_to_dict(source)
    except Exception:
        raise RuntimeError("Invalid DATABASE_URL") from None
    if production() and (settings.get("sslmode") != "verify-full" or not settings.get("host")):
        raise RuntimeError("Use a PostgreSQL hostname and sslmode=verify-full in production")
    return source


class Record(dict):
    """Support both row['name'] and single-column row[0] used by the existing queries."""
    def __getitem__(self, name):
        if isinstance(name, int):
            return tuple(self.values())[name]
        return super().__getitem__(name)


class Postgres:
    def __init__(self, url):
        from psycopg import connect as pg_connect
        from psycopg.rows import dict_row
        import certifi
        options = {}
        if production():
            options.update(sslmode="verify-full", sslrootcert=os.getenv("PGSSLROOTCERT") or certifi.where())
        self.db = pg_connect(url, connect_timeout=7, row_factory=dict_row,
                             prepare_threshold=None, **options)

    def __enter__(self):
        self.db.__enter__()
        return self

    def __exit__(self, *args):
        return self.db.__exit__(*args)

    def execute(self, statement, params=()):
        # Statements are static application SQL. Values always travel as driver parameters.
        if statement == "BEGIN IMMEDIATE":
            # Serialize short read-modify-write sections, including quota and PIN counters.
            return self.db.execute("SELECT pg_advisory_xact_lock(48171522)")
        sql = statement.replace("?", "%s")
        cursor = self.db.cursor(row_factory=_record_factory)
        return cursor.execute(sql, params or None)

    def commit(self):
        self.db.commit()

    def close(self):
        self.db.close()


def _record_factory(cursor):
    from psycopg.rows import dict_row
    factory = dict_row(cursor)
    return lambda values: Record(factory(values))


class SQLiteConnection(sqlite3.Connection):
    """Release the file handle after committing or rolling back the request."""
    def __exit__(self, *args):
        try:
            return super().__exit__(*args)
        finally:
            self.close()


def connect():
    url = db_url()
    if url:
        return Postgres(url)
    return sqlite_connect()


def sqlite_connect():
    db = sqlite3.connect(storage_root() / "quickevent.db", timeout=15, factory=SQLiteConnection)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys = ON")
    db.execute("PRAGMA journal_mode = WAL")
    return db


def init_postgres(conn):
    conn.execute("SELECT pg_advisory_xact_lock(48171521)")
    conn.execute("CREATE TABLE IF NOT EXISTS schema_revisions (version INTEGER PRIMARY KEY)")
    if not conn.execute("SELECT 1 FROM schema_revisions WHERE version=1").fetchone():
        conn.db.execute(Path(__file__).with_name("postgres.sql").read_text(encoding="utf-8"))
        conn.execute("INSERT INTO schema_revisions VALUES (1)")
    if not conn.execute("SELECT 1 FROM schema_revisions WHERE version=2").fetchone():
        conn.execute("ALTER TABLE events ADD COLUMN IF NOT EXISTS custom_details TEXT NOT NULL DEFAULT '[]'")
        conn.execute("INSERT INTO schema_revisions VALUES (2)")
