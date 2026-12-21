"""Opt-in PostgreSQL metadata and private, immutable S3 ciphertext parts."""
from contextlib import contextmanager, closing
from functools import lru_cache
import os
from pathlib import PurePosixPath
import secrets
import time

from database import Postgres, db_url


def connection():
    url = db_url()
    if not url:
        raise RuntimeError("PostgreSQL is required for AWS storage")
    return Postgres(url)


def initialize():
    from support import SCHEMA as support_schema
    from transfer_store import SCHEMA as transfer_schema
    with connection() as db:
        db.execute("SELECT pg_advisory_xact_lock(48171525)")
        db.execute(support_schema.replace("BLOB", "BYTEA").replace("INTEGER", "BIGINT"))
        db.execute(transfer_schema.replace("DOUBLE", "DOUBLE PRECISION").replace(" CHAR(", " VARCHAR("))
        db.execute("""CREATE TABLE IF NOT EXISTS ss1_parts(
            disk TEXT, ordinal BIGINT, object_key TEXT UNIQUE NOT NULL,
            bytes INTEGER NOT NULL, PRIMARY KEY(disk,ordinal));
            CREATE TABLE IF NOT EXISTS ss1_garbage(object_key TEXT PRIMARY KEY)""")


@contextmanager
def tickets():
    with connection() as db:
        db.execute("SELECT pg_advisory_xact_lock(48171523)")
        yield db


@contextmanager
def parts():
    with connection() as db:
        db.execute("SELECT pg_advisory_xact_lock(48171524)")
        yield Objects(db)


@lru_cache(maxsize=1)
def client():
    import boto3
    from botocore.config import Config
    return boto3.client("s3", config=Config(connect_timeout=3, read_timeout=15,
                                            retries={"total_max_attempts": 2}))


class Objects:
    def __init__(self, db):
        self.db = db
        self.bucket = os.environ["SHUBH_TRANSFER_BUCKET"]

    def __truediv__(self, name):
        # Existing transfer code generates opaque logical filenames.
        return PurePosixPath(name)

    def length(self, disk):
        return self.db.execute("SELECT COALESCE(SUM(bytes),0) FROM ss1_parts WHERE disk=?", (disk,)).fetchone()[0]

    def write(self, disk, index, data):
        key = "sealed/" + secrets.token_hex(32)
        client().put_object(Bucket=self.bucket, Key=key, Body=data, IfNoneMatch="*",
                            ServerSideEncryption="AES256", ContentType="application/octet-stream")
        self.db.execute("INSERT INTO ss1_parts VALUES(?,?,?,?)", (disk, index, key, len(data)))

    def read(self, disk, index):
        row = self.db.execute("SELECT object_key,bytes FROM ss1_parts WHERE disk=? AND ordinal=?",
                              (disk, index)).fetchone()
        if not row:
            raise OSError("Missing transfer part")
        with closing(client().get_object(Bucket=self.bucket, Key=row[0])["Body"]) as body:
            data = body.read(row[1] + 1)
            if len(data) != row[1]:
                raise OSError("Invalid transfer part length")
            return data

    def retire(self, disk):
        # Delete physical data only after revocation commits.
        self.db.execute("""WITH removed AS (DELETE FROM ss1_parts WHERE disk=? RETURNING object_key)
                           INSERT INTO ss1_garbage SELECT object_key FROM removed""", (disk,))


def collect(scan=False):
    bucket = os.environ["SHUBH_TRANSFER_BUCKET"]
    if scan:
        # A crash between PUT and commit can leave an unreferenced object.
        for page in client().get_paginator("list_objects_v2").paginate(Bucket=bucket, Prefix="sealed/"):
            old = [o["Key"] for o in page.get("Contents", []) if o["LastModified"].timestamp() < time.time()-3600]
            if old:
                with parts() as objects:
                    objects.db.execute("""INSERT INTO ss1_garbage
                        SELECT k FROM unnest(?::text[]) AS k WHERE NOT EXISTS
                        (SELECT 1 FROM ss1_parts WHERE object_key=k) ON CONFLICT DO NOTHING""", (old,))
    with connection() as db:
        keys = [r[0] for r in db.execute("SELECT object_key FROM ss1_garbage LIMIT 1000 FOR UPDATE SKIP LOCKED")]
        if keys:
            result = client().delete_objects(Bucket=bucket, Delete={"Objects": [{"Key": k} for k in keys]})
            deleted = [item["Key"] for item in result.get("Deleted", [])]
            if deleted:
                db.execute("DELETE FROM ss1_garbage WHERE object_key=ANY(?::text[])", (deleted,))
            if result.get("Errors"):
                raise OSError("S3 cleanup incomplete")
