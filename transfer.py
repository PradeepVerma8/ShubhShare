"""Temporary transfer v1. Only public identifiers, capabilities and opaque COSE objects."""
from contextlib import contextmanager
from hashlib import sha256
import errno
import os
import logging
import re
import secrets
import shutil
import time

from flask import (Response, abort, current_app, jsonify, render_template,
                   request, session, url_for)
from werkzeug.exceptions import HTTPException
from itsdangerous import BadSignature, URLSafeTimedSerializer

from config.transfer import TRANSFER_LIMIT_BYTES, DEFAULT_MINUTES, EXPIRY_MINUTES, STORAGE_MB, transfer_origin
from transfer_store import store
from support import report_code, restricted

FILE_EXPIRY = DEFAULT_MINUTES * 60
PAIR_LIFETIME = 300
EXCHANGE_LIFETIME = 120
# A public RSA-3072 modulus or an opaque OAEP ciphertext, base64url encoded.
PAIR_VALUE = re.compile(r"[A-Za-z0-9_-]{512}")
SESSION_LIFETIME = 1800
# ss1_objects.confirmed stores the outcome. Existing rows use 0 for pending
# and 1 for a verified receipt. A receiver cancellation is never a receipt.
CANCELLED = 2
MAX_STORAGE = STORAGE_MB * 1024 ** 2
# V2 encrypts each part independently. The HTTP budget is not a file size limit.
PART_BYTES = min(4 * 1024 ** 2, TRANSFER_LIMIT_BYTES)
DISK_RESERVE = 2 * 1024 ** 3
ROOM_DEADLINE = 253402300799  # Published parts expire with their room, not mid-download.
MAX_FILES = 1000  # Flask's existing multipart part limit
# Reserve a range of ordinals for each upload in the same encrypted batch.
# Both database backends must be able to store the last ordinal in a signed INT.
MAX_UPLOAD_NUMBER = (2 ** 31) // MAX_FILES
META_SIZE = 2048
COSE = bytes.fromhex("d08343a10103a1054c")  # tag 16, Encrypt0, protected alg 3, IV
HEADER = len(COSE) + 12 + 5
OVERHEAD = HEADER + META_SIZE + 16
MAX_REQUEST = TRANSFER_LIMIT_BYTES + MAX_FILES * OVERHEAD + 1024 ** 2
ID = re.compile(r"[0-9a-f]{32}")
CAP = re.compile(r"[A-Za-z0-9_-]{32}")
SEALED_NAME = re.compile(r"[A-Za-z0-9_-]{123,2600}")


def digest(text):
    return sha256(text.encode()).hexdigest()


def object_size(root, path):
    return root.length(path.name) if hasattr(root, "retire") else path.stat().st_size


class InsufficientStorage(HTTPException):
    code = 507
    description = "Storage full"


def check_local_capacity(root, required):
    if hasattr(root, "retire"):
        return
    # Staged rows store a stride, not the number of bytes on disk.
    if os.getenv("SHUBH_TRANSFER_FILES") == "local":
        used = sum(path.stat().st_size for path in root.iterdir()
                   if path.suffix in (".parts", ".cose") and path.is_file())
        if used + required > MAX_STORAGE:
            logging.warning("Transfer quota exceeded: used=%d required=%d limit=%d", used, required, MAX_STORAGE)
            raise InsufficientStorage()
    free = shutil.disk_usage(root).free
    if free < DISK_RESERVE + required:
        logging.warning("Transfer disk reserve reached: free=%d required=%d reserve=%d", free, required, DISK_RESERVE)
        raise InsufficientStorage()


def save_part(root, path, stream, size, index=0, stride=0):
    if hasattr(root, "retire"):
        data = stream.read(size + 1)
        if len(data) != size:
            abort(400)
        root.write(path.name, index, data)
        return
    try:
        with path.open("ab" if index else "xb") as output:
            shutil.copyfileobj(stream, output, length=128 * 1024)
            if output.tell() != index * stride + size:
                abort(400)
    except OSError as error:
        if error.errno in (errno.ENOSPC, getattr(errno, "EDQUOT", None)):
            logging.warning("Transfer filesystem full: errno=%d", error.errno)
            raise InsufficientStorage()
        raise


def remove_copy(path):
    try:
        path.unlink(missing_ok=True)
    except OSError:
        # Revoke access even if the filesystem is briefly unavailable. The sweeper retries.
        logging.getLogger(__name__).warning("Temporary transfer cleanup will retry")


def status_marker(db, key, value, lifetime):
    # Reuse the expiring marker store used for batch operations. These events
    # carry no file content or authority to access a room.
    db.execute("DELETE FROM ss1_limits WHERE bucket=?", (key,))
    db.execute("INSERT INTO ss1_limits VALUES(?,?,?)", (key, value, time.time() + lifetime))


def purge(db, root, sweep=False):
    now = time.time()
    # Inaccessible even if an unlink fails. A subsequent sweep retries orphaned files.
    dead = db.execute("""SELECT disk FROM ss1_objects WHERE disk IS NOT NULL AND
        (deadline<=? OR confirmed<>0 OR room IN (SELECT id FROM ss1_rooms WHERE expires<=?))""",
                      (now, now)).fetchall()
    for row in dead:
        if hasattr(root, "retire"):
            root.retire(row["disk"])
        else:
            remove_copy(root / row["disk"])
    db.execute("UPDATE ss1_objects SET disk=NULL WHERE confirmed<>0 AND disk IS NOT NULL")
    db.execute("DELETE FROM ss1_objects WHERE deadline<=?", (now,))
    for room in db.execute("SELECT id, owner, expires FROM ss1_rooms WHERE expires<=?", (now,)).fetchall():
        # Distinguish explicit revocation from timeout after cascading deletion.
        holders = [room["owner"]] + [g["token"] for g in db.execute(
            "SELECT token FROM ss1_grants WHERE room=?", (room["id"],)).fetchall()]
        for token in holders:
            status_marker(db, "closed:" + digest(room["id"] + token), int(room["expires"] == 0), SESSION_LIFETIME)
    db.execute("DELETE FROM ss1_rooms WHERE expires<=?", (now,))
    db.execute("DELETE FROM ss1_limits WHERE until_time<=?", (now,))
    db.execute("DELETE FROM ss1_pairings WHERE until_time<=?", (now,))
    if sweep and not hasattr(root, "retire"):
        live = {row["disk"] for row in db.execute("SELECT disk FROM ss1_objects WHERE disk IS NOT NULL")}
        for path in root.iterdir():
            if re.fullmatch(r"[0-9a-f]{48}\.(?:cose|parts)", path.name) and path.name not in live:
                remove_copy(path)


def cleanup(folder):
    with store(folder) as (db, root):
        purge(db, root, sweep=True)


def keep_active(db, room):
    """Refresh activity and return the deadline for published parts."""
    # Only transfer actions count. An unattended page polls status every two seconds.
    idle = time.time() + SESSION_LIFETIME
    tid = room["id"]
    if room["expires"] == ROOM_DEADLINE:
        # Pre-upgrade rooms promised to keep existing files until confirmation.
        # Give only new uploads in those rooms an independent idle deadline.
        legacy = db.execute("SELECT 1 FROM ss1_objects WHERE room=? AND deadline=? AND confirmed=0",
                            (tid, ROOM_DEADLINE)).fetchone()
        db.execute("""UPDATE ss1_objects SET deadline=? WHERE room=? AND ordinal>=0
                      AND deadline<>? AND disk LIKE ?""", (idle if legacy else ROOM_DEADLINE, tid, ROOM_DEADLINE, "%.parts"))
        if legacy:
            return idle
    db.execute("UPDATE ss1_rooms SET expires=? WHERE id=?", (idle, tid))
    return ROOM_DEADLINE


def csrf():
    return session.setdefault("transfer_csrf", secrets.token_urlsafe(24))


def checked(value, pattern=ID):
    if not isinstance(value, str) or not pattern.fullmatch(value):
        abort(400)
    return value


def body():
    value = request.get_json(silent=True)
    if not isinstance(value, dict):
        abort(400)
    return value


def authorized(db, receiver=False):
    credential = session.get("transfer_receiver" if receiver else "transfer_owner")
    if not credential:
        abort(403)
    if receiver:
        room = db.execute("""SELECT ss1_rooms.* FROM ss1_rooms JOIN ss1_grants ON ss1_rooms.id=ss1_grants.room
                             WHERE ss1_grants.token=?""", (digest(credential),)).fetchone()
    else:
        room = db.execute("SELECT * FROM ss1_rooms WHERE owner=?", (digest(credential),)).fetchone()
    if not room or room["expires"] <= time.time():
        abort(403)
    if receiver and restricted("FT", room["id"]):
        abort(403)
    if request.headers.get("X-Transfer-ID") != room["id"]:
        abort(403)
    return room


def limited(db, action, limit, seconds, *, check_only=False):
    # Never accept an arbitrary forwarded-for header as a rate-limit identity.
    key = action + digest(request.remote_addr or "")
    row = db.execute("SELECT hits FROM ss1_limits WHERE bucket=?", (key,)).fetchone()
    if check_only or (row and row["hits"] >= limit):
        return bool(row and row["hits"] >= limit)
    if row:
        db.execute("UPDATE ss1_limits SET hits=hits+1 WHERE bucket=?", (key,))
    else:
        db.execute("INSERT INTO ss1_limits VALUES(?,1,?)", (key, time.time()+seconds))
    return False


def unpack(parts):
    if not parts or len(parts) > MAX_FILES:
        abort(400)
    total, seen, items = 0, set(), []
    for item in parts:
        match = re.fullmatch(r"([0-9a-f]{32})\.([0-9a-f]{64})", item.filename or "")
        if not match or item.content_type != "application/octet-stream":
            abort(400)
        fid, proof = match.groups()
        # Werkzeug has already spooled multipart files. Validate the fixed-size
        # prefix and copy the ciphertext from that stream after admission.
        stream = item.stream
        size = stream.seek(0, 2)
        stream.seek(0)
        prefix = stream.read(HEADER)
        stream.seek(0)
        total += size - OVERHEAD
        if size < OVERHEAD or not prefix.startswith(COSE) or prefix[21] != 0x5a:
            abort(400)
        if total > TRANSFER_LIMIT_BYTES:
            abort(413)
        if int.from_bytes(prefix[22:26], "big") != size - HEADER:
            abort(400)
        iv = prefix[9:21]
        if iv in seen or fid in seen:
            abort(400)
        seen.update((iv, fid))
        items.append((fid, proof, size, stream))
    return items


def register(app, folder):
    # Do not share the QuickEvent database, session grants or cleanup paths.
    @contextmanager
    def transaction():
        with store(folder()) as (db, root):
            purge(db, root)
            yield db, root

    def page():
        sending = request.endpoint == "sender"
        # Bind the owner before the first POST, so losing its response cannot
        # strand a newly created room without its cookie.
        if sending and request.is_secure:
            session.setdefault("transfer_owner", secrets.token_urlsafe(32))
        elif request.is_secure:
            session.setdefault("ms_device", secrets.token_urlsafe(32))
        return render_template("index.html" if sending else "receive.html", sending=sending,
                               unified=sending and request.is_secure and request.args.get("mode") == "direct",
                               multiscan_enabled=sending and request.is_secure,
                               transfer_csrf=csrf() if request.is_secure else "",
                               part_bytes=PART_BYTES, limit=TRANSFER_LIMIT_BYTES)

    def bootstrap():
        # A concurrent first navigation can replace Flask's signed cookie.
        # Only an explicit same-origin script can read the new CSRF token.
        if (request.headers.get("X-Transfer-Bootstrap") != "1" or
                request.headers.get("Sec-Fetch-Site", "same-origin") != "same-origin"):
            abort(403)
        session.setdefault("transfer_owner", secrets.token_urlsafe(32))
        return jsonify(csrf=csrf())

    def start():
        data = body()
        operation = checked(data["operation"]) if "operation" in data else None
        with transaction() as (db, root):
            if limited(db, "start", 30, 60):
                return jsonify(error="Slow down and try again."), 429
            owner = session.setdefault("transfer_owner", secrets.token_urlsafe(32))
            room = db.execute("SELECT * FROM ss1_rooms WHERE owner=?", (digest(owner),)).fetchone()
            now = time.time()
            # Only reset the batch shown in the reloaded tab. A retry must
            # leave the newly issued room and its invitation intact.
            if (room and data.get("begin") is True and room["batch"]
                    and data.get("resetBatch") == room["batch"]):
                db.execute("UPDATE ss1_rooms SET expires=0 WHERE id=?", (room["id"],))
                purge(db, root)
                room = None
            if not room:
                if db.execute("SELECT COUNT(*) AS total FROM ss1_rooms").fetchone()["total"] >= 10000:
                    abort(503)
                tid = secrets.token_hex(16)
                db.execute("INSERT INTO ss1_rooms(id,owner,expires) VALUES(?,?,?)",
                           (tid, digest(owner), now + SESSION_LIFETIME))
            else:
                tid = room["id"]
                keep_active(db, room)
            # Retries after an ambiguous response must never invalidate a
            # newly issued key. Remember used operations until room expiry.
            replay = False
            if operation:
                marker = "op:" + digest(tid + operation)
                replay = db.execute("SELECT 1 FROM ss1_limits WHERE bucket=?", (marker,)).fetchone()
                if not replay:
                    db.execute("INSERT INTO ss1_limits VALUES(?,1,?)",
                               (marker, now + SESSION_LIFETIME))
                elif not room or (data.get("begin") is True and room["batch"] != digest(tid + operation)[:32]):
                    abort(409)
            # Keep an invitation issued by QuickQR before the first sender tab.
            # Each subsequent tab gets its own code and ticket.
            new_batch = data.get("begin") is True and not replay
            if (not room or room["pair_until"] <= now or
                    (new_batch and room["batch"]) or (data.get("renew") is True and not replay)):
                code = str(secrets.randbelow(900000) + 100000)
                while db.execute("SELECT 1 FROM ss1_rooms WHERE code=?", (code,)).fetchone():
                    code = str(secrets.randbelow(900000) + 100000)
                db.execute("UPDATE ss1_rooms SET code=?, ticket=?, pair_until=? WHERE id=?",
                           (code, secrets.token_urlsafe(24), now + PAIR_LIFETIME, tid))
            # QuickQR can issue a pairing-only invitation, never an encryption key.
            if new_batch:
                db.execute("DELETE FROM ss1_pairings WHERE token IN (SELECT token FROM ss1_grants WHERE room=?)", (tid,))
                batch_id = digest(tid + operation)[:32] if operation else secrets.token_hex(16)
                db.execute("UPDATE ss1_rooms SET batch=?, sent=0 WHERE id=?", (batch_id, tid))
            room = db.execute("SELECT * FROM ss1_rooms WHERE id=?", (tid,)).fetchone()
            return jsonify(receiverUrl=transfer_origin() + url_for("receive"), id=tid, code=room["code"], ticket=room["ticket"], batch=room["batch"],
                           sessionSeconds=room["expires"]-now,
                           pairSeconds=min(room["pair_until"], room["expires"])-now)

    def connect():
        if request.method == "GET":
            return page()
        data = body()
        ticket = data.get("ticket")
        bucket = ("ticket", 15, 300) if "ticket" in data else ("code", 5, 300)
        with transaction() as (db, _):
            if limited(db, "pair", 60, 60) or limited(db, *bucket, check_only=True):
                return jsonify(error="Too many attempts. Wait five minutes."), 429
            if set(data) == {"ticket"} and isinstance(ticket, str) and CAP.fullmatch(ticket):
                row = db.execute("SELECT * FROM ss1_rooms WHERE ticket=?", (ticket,)).fetchone()
            elif set(data) == {"code"} and isinstance(data["code"], str) and re.fullmatch(r"[0-9]{6}", data["code"]):
                row = db.execute("SELECT * FROM ss1_rooms WHERE code=?", (data["code"],)).fetchone()
            else:
                row = None
            if not row or row["pair_until"] <= time.time() or restricted("FT", row["id"]):
                limited(db, *bucket)
                # Return normally so the failed-attempt counter commits.
                return jsonify(error="Invalid or expired pairing. Ask for a new code or link."), 403
            if "code" in data:
                # Consume the code within the same transaction as the grant.
                used = db.execute("UPDATE ss1_rooms SET code=NULL WHERE id=? AND code=?",
                                  (row["id"], data["code"]))
                if used.rowcount != 1:
                    abort(403)
            grant = secrets.token_urlsafe(32)
            db.execute("DELETE FROM ss1_grants WHERE token=?", (digest(session.get("transfer_receiver", "")),))
            db.execute("INSERT INTO ss1_grants VALUES(?,?,?)", (digest(grant), row["id"], time.time()))
            session["transfer_receiver"] = grant
            # A previous recipient must not receive a new sender tab's key.
            session["transfer_scope"] = row["batch"] or digest(row["ticket"])
            keep_active(db, row)
            return jsonify(id=row["id"], batch=row["batch"], sessionSeconds=SESSION_LIFETIME)

    def resume():
        with transaction() as (db, _):
            row = db.execute("""SELECT ss1_rooms.id, batch, expires FROM ss1_rooms JOIN ss1_grants ON ss1_grants.room=ss1_rooms.id
                                WHERE ss1_grants.token=?""", (digest(session.get("transfer_receiver", "")),)).fetchone()
            if not row or restricted("FT", row["id"]):
                return jsonify({})
            return jsonify(id=row["id"], batch=row["batch"], sessionSeconds=row["expires"]-time.time())

    def request_access():
        data = body()
        batch = checked(data.get("batch"))
        public = checked(data.get("publicKey"), PAIR_VALUE)
        with transaction() as (db, _):
            room = authorized(db, True)
            if room["batch"] != batch:
                abort(409)
            if session.get("transfer_scope") not in (batch, digest(room["ticket"])):
                abort(403)
            token = digest(session["transfer_receiver"])
            if limited(db, "ask:" + token[:8], 6, PAIR_LIFETIME):
                return jsonify(error="Too many pairing requests"), 429
            # A page reload has a new browser key. Supersede only this receiver's request.
            ref = secrets.token_hex(16)
            db.execute("DELETE FROM ss1_pairings WHERE token=?", (token,))
            db.execute("INSERT INTO ss1_pairings(token,request_id,batch,public_key,until_time) VALUES(?,?,?,?,?)",
                       (token, ref, batch, public, time.time() + EXCHANGE_LIFETIME))
            return jsonify(id=ref)

    def complete_pairing():
        data = body()
        ref = checked(data.get("id"))
        batch = checked(data.get("batch"))
        envelope = checked(data.get("envelope"), PAIR_VALUE)
        with transaction() as (db, _):
            room = authorized(db)
            now = time.time()
            if room["batch"] != batch or restricted("FT", room["id"]):
                abort(403)
            updated = db.execute("""UPDATE ss1_pairings SET envelope=?, until_time=?
                WHERE request_id=? AND batch=? AND envelope IS NULL AND until_time>?
                AND token IN (SELECT token FROM ss1_grants WHERE room=?)""",
                (envelope, now + EXCHANGE_LIFETIME, ref, batch, now, room["id"]))
            if updated.rowcount != 1:
                abort(409)
            return jsonify(success=True)

    def upload_part(multi=False):
        """Stage sequential encrypted records. Publish all files in one transaction."""
        tid = checked(request.headers.get("X-Transfer-ID"))
        batch = checked(request.headers.get("X-Batch-ID"))
        # One batch per sender key. Older clients only send one upload per batch.
        upload_number = int(checked(request.headers.get("X-Upload-Number", "1"), re.compile(r"[1-9][0-9]{0,6}")))
        if upload_number > MAX_UPLOAD_NUMBER:
            abort(400)

        def check_upload(db):
            room = multiscan.staging(db, tid) if multi else authorized(db)
            if room["batch"] != batch or upload_number != room["sent"] + 1:
                abort(409)
            return room

        def number(header):
            return int(checked(request.headers.get(header), re.compile(r"[0-9]{1,16}")))

        position = number("X-File-Index")
        count = number("X-File-Count")
        index = number("X-Part-Index")
        sealed_name = request.headers.get("X-Encrypted-Name")
        if sealed_name is not None and (index or not SEALED_NAME.fullmatch(sealed_name)):
            abort(400)
        length = number("X-File-Size")
        if not position < count <= MAX_FILES or index * PART_BYTES >= length:
            abort(400)
        with transaction() as (db, _):
            check_upload(db)
            if not index and not position and limited(db, "upload", 90, 60):
                abort(429)
        if request.form or set(request.files) != {"files"} or len(request.files.getlist("files")) != 1:
            abort(400)
        fid, proof, size, stream = unpack([request.files["files"]])[0]
        remaining = length - index * PART_BYTES
        if size != min(remaining, PART_BYTES) + OVERHEAD:
            abort(400)
        last = remaining <= PART_BYTES
        publish = last and position + 1 == count
        stride = PART_BYTES + OVERHEAD
        with transaction() as (db, root):
            room = check_upload(db)
            # Reject files that cannot fit before uploading the rest. Check
            # again on each part because concurrent transfers share this volume.
            failure_key = "upload:" + digest(tid + batch)
            if not position and not index:
                db.execute("DELETE FROM ss1_limits WHERE bucket=?", (failure_key,))
            required = remaining + ((remaining + PART_BYTES - 1) // PART_BYTES) * OVERHEAD
            # Negative ordinals are private staging rows. A fresh attempt supersedes
            # the previous partial batch without touching published transfers.
            if not position and not index:
                db.execute("UPDATE ss1_objects SET deadline=0 WHERE room=? AND ordinal<0", (tid,))
                purge(db, root, sweep=True)
            row = db.execute("""SELECT * FROM ss1_objects WHERE room=? AND batch=? AND ordinal<0
                                ORDER BY ordinal LIMIT 1""", (tid, batch)).fetchone()
            if not index:
                if position and (not row or row["ordinal"] != -position or not row["proof"]):
                    abort(409)
                if db.execute("SELECT 1 FROM ss1_objects WHERE id=?", (fid,)).fetchone():
                    abort(409)
                path = root / (secrets.token_hex(24) + ".parts")
                # size stores the record stride, never a multi-GB value in an INT column.
                db.execute("INSERT INTO ss1_objects VALUES(?,?,?,?,?,?,?,0,?)",
                           (fid, tid, batch, path.name, "", stride, time.time()+SESSION_LIFETIME, -position-1))
                if sealed_name:
                    db.execute("INSERT INTO ss1_names(id,sealed) VALUES(?,?)", (fid, sealed_name))
            else:
                if (not row or row["id"] != fid or row["proof"] or
                        row["ordinal"] != -position-1 or row["size"] != stride):
                    abort(409)
                path = root / row["disk"]
                if object_size(root, path) != index * stride:
                    abort(409)
            try:
                check_local_capacity(root, required)
                save_part(root, path, stream, size, index, stride)
            except (OSError, HTTPException) as exc:
                # Commit revocation under the publication lock. Rolling back
                # would resurrect staging rows whose files were unlinked.
                if hasattr(root, "retire"):
                    raise
                db.execute("UPDATE ss1_objects SET deadline=0 WHERE room=? AND ordinal<0", (tid,))
                purge(db, root)
                status_marker(db, failure_key, 507 if isinstance(exc, InsufficientStorage) else 500,
                              SESSION_LIFETIME)
                if isinstance(exc, InsufficientStorage):
                    return jsonify(error="Storage full"), 507
                if isinstance(exc, HTTPException):
                    return exc
                logging.error("Transfer staging failed: errno=%s", exc.errno)
                return jsonify(error="Upload failed"), 500
            if last:
                db.execute("UPDATE ss1_objects SET proof=? WHERE id=?", (proof, fid))
            # Follow-up uploads must not reset the MultiScan room's fixed lifetime.
            deadline = room["expires"] if multi and room["sent"] else keep_active(db, room)
            if publish:
                base = (upload_number - 1) * MAX_FILES
                db.execute("""UPDATE ss1_objects SET ordinal=?-ordinal-1,deadline=?
                              WHERE room=? AND batch=? AND ordinal<0""", (base, deadline, tid, batch))
                db.execute("UPDATE ss1_rooms SET sent=? WHERE id=?", (upload_number, tid))
                if multi and upload_number > 1:
                    multiscan.append_files(db, root, room, base)
            else:
                idle = time.time() + SESSION_LIFETIME
                db.execute("UPDATE ss1_objects SET deadline=? WHERE room=? AND ordinal<0", (idle, tid))
        return jsonify(success=True, count=count, published=publish)

    def upload():
        if request.headers.get("X-Transfer-Version") == "2":
            return upload_part()

        minutes = request.headers.get("X-Expiry-Minutes", str(DEFAULT_MINUTES))
        if minutes not in {str(n) for n in EXPIRY_MINUTES}:
            abort(400)
        tid = checked(request.headers.get("X-Transfer-ID"))
        batch = checked(request.headers.get("X-Batch-ID"))
        if request.headers.get("X-Transfer-Version") != "1" or request.mimetype != "multipart/form-data":
            abort(415)
        with transaction() as (db, _):
            authorized(db)
            if limited(db, "upload", 90, 60):
                return jsonify(error="Upload rate exceeded."), 429
        # Do not hold a database lock while receiving a potentially slow request.
        if request.form or set(request.files) != {"files"}:
            abort(400)
        items = unpack(request.files.getlist("files"))
        if request.headers.get("X-File-Count", str(len(items))) != str(len(items)):
            abort(400)
        with transaction() as (db, root):
            room = authorized(db)
            if room["sent"] or room["batch"] != batch:
                abort(409)
            used = db.execute("SELECT COALESCE(SUM(size),0) AS total FROM ss1_objects WHERE disk IS NOT NULL").fetchone()["total"]
            check_local_capacity(root, sum(item[2] for item in items))
            if os.getenv("SHUBH_TRANSFER_FILES") != "local" and used + sum(item[2] for item in items) > MAX_STORAGE:
                raise InsufficientStorage()
            deadline = min(room["expires"], time.time() + int(minutes) * 60)
            paths = []
            try:
                for position, (fid, proof, size, stream) in enumerate(items):
                    if db.execute("SELECT 1 FROM ss1_objects WHERE id=?", (fid,)).fetchone():
                        abort(409)
                    path = root / (secrets.token_hex(24) + ".cose")
                    if not hasattr(root, "retire"):
                        paths.append(path)
                    save_part(root, path, stream, size)
                    db.execute("INSERT INTO ss1_objects VALUES(?,?,?,?,?,?,?,0,?)",
                               (fid, tid, batch, path.name, proof, size, deadline, position))
                if deadline <= time.time():
                    abort(410)
                db.execute("UPDATE ss1_rooms SET sent=1 WHERE id=?", (tid,))
            except Exception:
                for path in paths:
                    remove_copy(path)
                raise
        return jsonify(success=True, count=len(items), remaining=max(0, deadline - time.time()))

    def cancel_upload():
        # Serialize against publication so a late upload cannot reappear after cancellation.
        data = body()
        batch = checked(data.get("batch"))
        number = data.get("uploadNumber")
        with transaction() as (db, root):
            room = authorized(db)
            if room["batch"] != batch:
                abort(409)
            db.execute("DELETE FROM ss1_limits WHERE bucket=?", ("upload:" + digest(room["id"] + batch),))
            if "uploadNumber" in data:
                if type(number) is not int or not 1 <= number <= MAX_UPLOAD_NUMBER:
                    abort(400)
                if number == room["sent"] + 1:
                    # Consume the number so an interrupted request cannot publish later.
                    db.execute("UPDATE ss1_rooms SET sent=? WHERE id=?", (number, room["id"]))
                    db.execute("UPDATE ss1_objects SET deadline=0 WHERE room=? AND batch=? AND ordinal<0",
                               (room["id"], batch))
                elif number == room["sent"]:
                    # Publication won the race. Only revoke this upload.
                    db.execute("""UPDATE ss1_objects SET deadline=0 WHERE room=? AND batch=?
                                  AND ordinal>=? AND ordinal<?""",
                               (room["id"], batch, (number - 1) * MAX_FILES, number * MAX_FILES))
                else:
                    abort(409)
            else:
                db.execute("UPDATE ss1_rooms SET batch=NULL,sent=0 WHERE id=?", (room["id"],))
                db.execute("UPDATE ss1_objects SET deadline=0 WHERE room=? AND batch=?", (room["id"], batch))
            purge(db, root)
        return jsonify(success=True)

    def decline_file():
        data = body()
        batch = checked(data.get("batch"))
        fid = checked(data.get("id"))
        with transaction() as (db, root):
            room = authorized(db, True)
            # QuickQR can pair before the first batch exists. Its ticket only
            # authorizes that first batch, never a later sender tab.
            scope = session.get("transfer_scope")
            if scope != batch and not (batch == room["batch"] and scope == digest(room["ticket"])):
                abort(403)
            row = db.execute("""SELECT confirmed FROM ss1_objects
                                WHERE room=? AND batch=? AND id=? AND ordinal>=0""",
                             (room["id"], batch, fid)).fetchone()
            if not row:
                abort(410)
            # A lost response can be retried. Whichever outcome committed
            # first wins, including a download by another paired receiver.
            if not row["confirmed"]:
                db.execute("UPDATE ss1_objects SET confirmed=?, deadline=? WHERE id=?",
                           (CANCELLED, time.time() + SESSION_LIFETIME, fid))
                db.execute("DELETE FROM ss1_names WHERE id=?", (fid,))
                purge(db, root)
                keep_active(db, room)
        return jsonify(success=True)

    def file_status():
        receiving = request.args.get("receiver") == "1"
        with transaction() as (db, root):
            token = session.get("transfer_receiver" if receiving else "transfer_owner")
            requested = request.headers.get("X-Transfer-ID", "")
            if token and ID.fullmatch(requested):
                event = db.execute("SELECT hits FROM ss1_limits WHERE bucket=?",
                                   ("closed:" + digest(requested + digest(token)),)).fetchone()
                if event:
                    return jsonify(reason="ended" if event["hits"] else "expired"), 403
            room = authorized(db, receiving)
            tid = room["id"]
            # Only an explicitly opened older secure link requests another batch.
            # Always scope that lookup to the already authorized room.
            batch = room["batch"]
            if receiving and "X-Batch-ID" in request.headers:
                batch = checked(request.headers["X-Batch-ID"])
            now = time.time()
            if receiving:
                db.execute("UPDATE ss1_grants SET seen=? WHERE token=?", (now, digest(session["transfer_receiver"])))
            online = db.execute("SELECT 1 FROM ss1_grants WHERE room=? AND seen>?", (tid, now-5)).fetchone()
            files, completed, cancelled = [], [], []
            prefix = "read:" + tid + ":"
            started = {r["bucket"][len(prefix):] for r in db.execute(
                "SELECT bucket FROM ss1_limits WHERE bucket LIKE ?", (prefix + "%",))} if not receiving else set()
            for row in db.execute("""SELECT o.*, n.sealed FROM ss1_objects o
                                     LEFT JOIN ss1_names n ON n.id=o.id WHERE o.room=? AND o.batch=?
                                     AND o.ordinal>=0 AND o.deadline>? ORDER BY o.ordinal""", (tid, batch, now)):
                fid = row["id"]
                if row["confirmed"]:
                    events = cancelled if row["confirmed"] == CANCELLED else completed
                    events.append({"id": fid, "batch": row["batch"]})
                    continue
                item = dict(id=fid, batch=row["batch"], name="Encrypted file " + fid[:6],
                            url=url_for("download", filename=fid, receiver=int(receiving)))
                if receiving and row["sealed"]:
                    item["sealedName"] = row["sealed"]
                if row["disk"].endswith(".parts"):
                    size = object_size(root, root / row["disk"])
                    parts = (size + row["size"] - 1) // row["size"]
                    item.update(version=2, size=size, stride=row["size"], plainSize=size-parts*OVERHEAD)
                else:
                    item.update(version=1, size=row["size"], remaining=row["deadline"]-now)
                if fid in started:
                    item["started"] = True
                files.append(item)
            access = {}
            if receiving:
                row = db.execute("SELECT request_id,envelope FROM ss1_pairings WHERE token=? AND batch=?",
                                 (digest(session["transfer_receiver"]), batch)).fetchone()
                if row:
                    access["exchange"] = dict(id=row["request_id"], envelope=row["envelope"])
            else:
                access["codeUsed"] = room["code"] is None
                # Only exchange with a receiver still polling this batch.
                row = db.execute("""SELECT p.request_id,p.public_key FROM ss1_pairings p
                    JOIN ss1_grants g ON g.token=p.token WHERE g.room=? AND p.batch=?
                    AND p.envelope IS NULL AND g.seen>? ORDER BY p.until_time,p.request_id LIMIT 1""",
                    (tid, batch, now - 12)).fetchone()
                if row:
                    access["pending"] = dict(id=row["request_id"], publicKey=row["public_key"])
            failure = db.execute("SELECT hits FROM ss1_limits WHERE bucket=? AND until_time>?",
                                 ("upload:" + digest(tid + batch), now)).fetchone() if batch else None
            return jsonify(**access, uploadError=failure["hits"] if failure else None, reportCode=report_code("FT", tid), files=files, completed=completed,
                           cancelled=cancelled, batch=batch,
                           uploadNumber=room["sent"] if batch == room["batch"] else None,
                           sent=bool(files or completed or cancelled), connected=bool(online),
                           pairSeconds=max(0, min(room["expires"], room["pair_until"])-now))

    def signer():
        return URLSafeTimedSerializer(current_app.secret_key, salt="temporary-file-receipt-v1")

    def download(filename):
        receiving = request.args.get("receiver") == "1"
        with transaction() as (db, root):
            room = authorized(db, receiving)
            tid = room["id"]
            row = db.execute("SELECT * FROM ss1_objects WHERE room=? AND id=? AND ordinal>=0 AND confirmed=0",
                             (tid, checked(filename))).fetchone()
            if not row or row["deadline"] <= time.time():
                abort(410)
            # Snapshot bounded ciphertext under the lock. A slow response cannot pin a disk file.
            path = root / row["disk"]
            final = True
            if row["disk"].endswith(".parts"):
                index = int(checked(request.args.get("part", "0"), re.compile(r"[0-9]{1,12}")))
                offset = index * row["size"]
                length = object_size(root, path)
                if offset >= length:
                    abort(404)
                if hasattr(root, "retire"):
                    payload = root.read(path.name, index)
                else:
                    with path.open("rb") as source:
                        source.seek(offset)
                        payload = source.read(row["size"])
                final = offset + len(payload) == length
            else:
                payload = root.read(path.name, 0) if hasattr(root, "retire") else path.read_bytes()
            result = Response(payload, mimetype="application/octet-stream")
            result.headers["Content-Disposition"] = 'attachment; filename="encrypted.cose"'
            if receiving and request.method == "GET":
                keep_active(db, room)
                status_marker(db, "read:" + tid + ":" + filename, 1, 30)
            if final and receiving and request.method == "GET":
                result.headers["X-QuickShare-Receipt"] = signer().dumps(
                    [tid, filename, digest(session["transfer_receiver"])])
            return result

    def confirm_download():
        if request.headers.get("X-QuickShare-Confirm") != "1":
            abort(403)
        data = body()
        # The browser can save many files in one ZIP. Accept the original
        # single-file format too, and verify every receipt before removing any.
        items = data.get("receipts", [data])
        if not isinstance(items, list) or not 1 <= len(items) <= 48:
            abort(400)
        verified = []
        verifier = signer()
        try:
            for item in items:
                if not isinstance(item, dict) or not isinstance(item.get("receipt"), str):
                    abort(400)
                tid, fid, grant = verifier.loads(item["receipt"], max_age=max(EXPIRY_MINUTES) * 60)
                verified.append((tid, fid, grant, digest(checked(item.get("proof"), CAP))))
        except BadSignature:
            abort(403)
        with transaction() as (db, root):
            room = authorized(db, True)
            receiver = digest(session["transfer_receiver"])
            for tid, fid, grant, proof in verified:
                if tid != room["id"] or grant != receiver:
                    abort(403)
                row = db.execute("SELECT proof FROM ss1_objects WHERE room=? AND id=? AND confirmed<>?",
                                 (tid, fid, CANCELLED)).fetchone()
                if not row or not secrets.compare_digest(row["proof"], proof):
                    abort(403)
            ids = [item[1] for item in verified]
            slots = ",".join("?" for _ in ids)
            db.execute(f"UPDATE ss1_objects SET confirmed=1, deadline=? WHERE room=? AND id IN ({slots})",
                       (time.time()+SESSION_LIFETIME, room["id"], *ids))
            db.execute(f"DELETE FROM ss1_names WHERE id IN ({slots})", tuple(ids))
            purge(db, root)
            keep_active(db, room)
        return jsonify(success=True, pending=False)

    def disconnect():
        ending = request.endpoint == "end_transfer"
        with transaction() as (db, root):
            room = authorized(db, not ending)
            if ending:
                db.execute("UPDATE ss1_rooms SET expires=0 WHERE id=?", (room["id"],))
                purge(db, root)
            else:
                db.execute("DELETE FROM ss1_grants WHERE token=?", (digest(session["transfer_receiver"]),))
        if not ending:
            session.pop("transfer_scope", None)
        session.pop("transfer_owner" if ending else "transfer_receiver", None)
        return jsonify(success=True)

    import multiscan
    import transfer_live
    routes = multiscan.routes(transaction, upload_part) + [
        ("/transfer/live", "live_page", transfer_live.page, "GET"),
        ("/transfer/live/api", "live_api", transfer_live.api, "POST"),
        ("/send", "sender", page, "GET"), ("/receive", "receive", page, "GET"),
        ("/pair", "pair", page, "GET"), ("/connect", "connect", connect, "GET POST"),
        ("/transfer/session", "bootstrap_transfer", bootstrap, "GET"),
        ("/transfer/start", "start_transfer", start, "POST"),
        ("/transfer/resume", "resume_transfer", resume, "GET"),
        ("/transfer/request-access", "request_access", request_access, "POST"),
        ("/transfer/complete-pairing", "complete_pairing", complete_pairing, "POST"),
        ("/transfer/cancel", "cancel_upload", cancel_upload, "POST"),
        ("/transfer/decline", "decline_file", decline_file, "POST"),
        ("/transfer/end", "end_transfer", disconnect, "POST"),
        ("/upload", "upload", upload, "POST"), ("/file-status", "file_status", file_status, "GET"),
        ("/download/<filename>", "download", download, "GET"),
        ("/confirm-download", "confirm_download", confirm_download, "POST"),
        ("/disconnect", "disconnect", disconnect, "POST"),
    ]
    for path, endpoint, view, methods in routes:
        app.add_url_rule(path, endpoint, view, methods=methods.split())
    endpoints = {route[1] for route in routes}

    @app.before_request
    def transfer_guard():
        if request.endpoint not in endpoints:
            return
        if request.method in {"GET", "HEAD"} and request.endpoint in {"sender", "receive", "pair", "connect"}:
            return
        if not request.is_secure:
            abort(403)
        request.max_content_length = {"live_api": 16384, "multi_upload": MAX_REQUEST, "upload": MAX_REQUEST, "confirm_download": 16384}.get(request.endpoint, 4096)
        if request.method == "POST":
            expected = session.get("transfer_csrf")
            supplied = request.headers.get("X-Transfer-CSRF", "")
            if (not expected or not supplied.isascii() or not secrets.compare_digest(expected, supplied)
                    or request.headers.get("Sec-Fetch-Site", "same-origin") != "same-origin"
                    or request.headers.get("Origin", request.host_url.rstrip("/")) != request.host_url.rstrip("/")):
                abort(403)

    @app.after_request
    def transfer_headers(response):
        if request.endpoint == "sender" and request.is_secure:
            # A running Flask process can load newer templates without reloading Python.
            response.headers["X-Transfer-Uploads"] = "numbered-v1"
        if request.endpoint in endpoints:
            response.headers.update({
                "Content-Security-Policy": "default-src 'none'; script-src 'self'; connect-src 'self'; "
                    "media-src 'self'; style-src 'self'; img-src 'self' data: blob:; font-src 'self'; "
                    "base-uri 'none'; form-action 'none'; frame-ancestors 'none'; worker-src 'none'",
                "Cross-Origin-Opener-Policy": "same-origin",
                "Cross-Origin-Resource-Policy": "same-origin",
                "Referrer-Policy": "no-referrer", "Cache-Control": "private, no-store, no-transform",
                "X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY",
                "X-Robots-Tag": "noindex, nofollow, noarchive",
            })
        return response

    return endpoints
