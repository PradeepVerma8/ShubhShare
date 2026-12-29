"""Transfer metadata and the publication lock. No QuickEvent database access."""
from contextlib import contextmanager, closing
import os
from pathlib import Path
import sqlite3

# Use the same schema and case-sensitive IDs for both backends.
SCHEMA = """
CREATE TABLE IF NOT EXISTS ss1_rooms(
    id CHAR(32) PRIMARY KEY, owner CHAR(64) UNIQUE, ticket CHAR(32) UNIQUE, code CHAR(6) UNIQUE,
    pair_until DOUBLE, expires DOUBLE, batch CHAR(32), sent INTEGER);
CREATE TABLE IF NOT EXISTS ss_multi(
    room CHAR(32) PRIMARY KEY, payload MEDIUMTEXT NOT NULL,
    FOREIGN KEY(room) REFERENCES ss1_rooms(id) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS ss1_grants(
    token CHAR(64) PRIMARY KEY, room CHAR(32), seen DOUBLE,
    FOREIGN KEY(room) REFERENCES ss1_rooms(id) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS ss1_pairings(
    token CHAR(64) PRIMARY KEY, request_id CHAR(32) UNIQUE NOT NULL, batch CHAR(32) NOT NULL,
    public_key VARCHAR(512) NOT NULL, envelope VARCHAR(512), until_time DOUBLE NOT NULL,
    FOREIGN KEY(token) REFERENCES ss1_grants(token) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS ss1_objects(
    id CHAR(32) PRIMARY KEY, room CHAR(32), batch CHAR(32), disk VARCHAR(60) UNIQUE,
    proof CHAR(64), size INTEGER, deadline DOUBLE, confirmed INTEGER, ordinal INTEGER,
    FOREIGN KEY(room) REFERENCES ss1_rooms(id) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS ss1_names(
    id CHAR(32) PRIMARY KEY, sealed VARCHAR(2600) NOT NULL,
    FOREIGN KEY(id) REFERENCES ss1_objects(id) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS ss1_limits(bucket VARCHAR(80) PRIMARY KEY, hits INTEGER, until_time DOUBLE);
"""


SCHEMA = SCHEMA.replace("MEDIUMTEXT", "TEXT") if os.getenv("SHUBH_TRANSFER_BACKEND") != "mysql" else SCHEMA


def backend():
    name = os.environ.get("SHUBH_TRANSFER_BACKEND", "sqlite")
    if name not in ("sqlite", "mysql", "postgres"):
        raise ValueError("Unknown temporary transfer backend")
    return name


def mysql_connection():
    # Optional for shared hosting. No fallback to another backend on connection failure.
    import pymysql
    return pymysql.connect(
        host=os.environ["SHUBH_TRANSFER_HOST"], port=int(os.environ.get("SHUBH_TRANSFER_PORT", 3306)),
        user=os.environ["SHUBH_TRANSFER_USER"], password=os.environ["SHUBH_TRANSFER_PASSWORD"],
        database=os.environ["SHUBH_TRANSFER_DATABASE"], cursorclass=pymysql.cursors.DictCursor,
        charset="ascii", autocommit=False, connect_timeout=5, read_timeout=15, write_timeout=15,
    )


def initialize_mysql():
    if backend() != "mysql":
        raise ValueError("Set SHUBH_TRANSFER_BACKEND=mysql to initialize hosted storage")
    with closing(mysql_connection()) as db, db.cursor() as cursor:
        for statement in (SCHEMA + "CREATE TABLE IF NOT EXISTS ss1_guard(id INTEGER PRIMARY KEY)").split(";"):
            cursor.execute(statement + " ENGINE=InnoDB DEFAULT CHARSET=ascii COLLATE=ascii_bin")
        cursor.execute("INSERT IGNORE INTO ss1_guard VALUES(1)")
        db.commit()


class MySQLSession:
    def __init__(self, cursor):
        self.cursor = cursor

    def execute(self, statement, params=()):
        self.cursor.execute(statement.replace("?", "%s"), params)
        return self.cursor


@contextmanager
def store(folder):
    """Serialize admission, revocation, cleanup and publication across workers."""
    driver = backend()
    if driver == "postgres":
        if os.getenv("SHUBH_TRANSFER_FILES") == "local":
            from aws_store import connection
            root = Path(folder) / "sealed-v1" / "postgres"
            root.mkdir(mode=0o700, parents=True, exist_ok=True)
            with connection() as db:
                db.execute("SELECT pg_advisory_xact_lock(48171524)")
                yield db, root
            return
        from aws_store import parts
        with parts() as objects:
            yield objects.db, objects
        return
    root = Path(folder) / "sealed-v1" / driver
    root.mkdir(mode=0o700, parents=True, exist_ok=True)
    if driver == "mysql":
        with closing(mysql_connection()) as db, db.cursor() as cursor:
            # Every writer, including the cleaner, acquires this InnoDB row first.
            cursor.execute("SELECT id FROM ss1_guard WHERE id=1 FOR UPDATE")
            if not cursor.fetchone():
                raise RuntimeError("Missing transfer guard")
            yield MySQLSession(cursor), root
            db.commit()
        return

    with closing(sqlite3.connect(root / "state.sqlite3", timeout=8, isolation_level=None)) as db:
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA foreign_keys=ON")
        db.execute("PRAGMA secure_delete=ON")
        if db.execute("PRAGMA user_version").fetchone()[0] < 4:
            db.executescript("BEGIN IMMEDIATE;" + SCHEMA + """
                CREATE INDEX IF NOT EXISTS objects_room ON ss1_objects(room);
                CREATE INDEX IF NOT EXISTS grants_room ON ss1_grants(room);
                PRAGMA user_version=4;
                COMMIT;
            """)
        db.execute("BEGIN IMMEDIATE")
        yield db, root
        db.commit()
