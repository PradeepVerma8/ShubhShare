"""MultiScan admission and receipts. All mutations use the transfer store's writer lock."""
import json
import re
import secrets
import time

from flask import Response, abort, jsonify, render_template, request, session
from werkzeug.security import check_password_hash, generate_password_hash

import transfer as t

INVITE = re.compile(r"[a-zA-Z0-9_-]{43}")
QUEUE = 20
MAX_LIFE = 3600
JOIN_LIFE = 1800


def identity(room):
    if not session.get("ms_device"):
        abort(403)
    return t.digest(room + session["ms_device"])


def owner(room):
    if not session.get("transfer_owner"):
        abort(403)
    return t.digest(room + session["transfer_owner"])


def staging(db, room):
    row = db.execute("""SELECT r.*, m.payload FROM ss1_rooms r JOIN ss_multi m ON m.room=r.id
                        WHERE r.id=? AND r.owner=?""",
                     (room, owner(room))).fetchone()
    if not row:
        abort(403)
    if row["sent"] and "created" not in json.loads(row["payload"]):
        abort(409)
    return row


def failure(code):
    return jsonify(error=code)


def admission(s, now):
    if now >= s["expires"]:
        return "expired"
    if s["count"] >= s["limit"]:
        return "full"
    return s["mode"]


def update_queue(s, now):
    status = admission(s, now)
    position = 0
    for p in s["people"]:
        if p["state"] not in ("pending", "queued"):
            continue
        if status in ("full", "expired"):
            p["state"] = status
        elif now - p["seen"] > 60:
            p["state"] = "away"
        else:
            position += 1
            p["position"] = max(0, position - (s["limit"] - s["count"]))
            p["state"] = "queued" if p["position"] else "pending"
        if p["state"] not in ("pending", "queued"):
            p.pop("publicKey", None)


def approve(s, p):
    if p["state"] != "pending" or s["count"] >= s["limit"]:
        abort(409)
    s["count"] += 1
    p["state"] = "approved"


def manifest(db, root, room, start=0):
    result = []
    rows = db.execute("""SELECT * FROM ss1_objects
                         WHERE room=? AND ordinal>=? ORDER BY ordinal""",
                      (room, start)).fetchall()
    for row in rows:
        length = t.object_size(root, root / row["disk"])
        parts = (length + row["size"] - 1) // row["size"]
        result.append(dict(id=row["id"], length=length - parts * t.OVERHEAD, parts=parts))
    return result


def append_files(db, root, row, start):
    # Publish with the final part. Existing receivers keep their file cursor and key.
    s = json.loads(row["payload"])
    fresh = not s["files"]
    s["files"].extend(manifest(db, root, row["id"], start))
    for person in s["people"]:
        if person["state"] == "complete":
            if fresh:
                person.update(index=0, part=0, bytes=0)
                person.pop("receipt", None)
            person["state"] = "approved"
    db.execute("UPDATE ss_multi SET payload=? WHERE room=?", (json.dumps(s), row["id"]))


def clear_delivered(db, root, row, s):
    if not s.get("files") or not any(p["state"] == "complete" for p in s["people"]):
        return
    if any(p["state"] in ("approved", "pending", "queued") for p in s["people"]):
        return
    # Retire only published objects. A new upload may already be staging parts.
    db.execute("UPDATE ss1_objects SET deadline=0 WHERE room=? AND ordinal>=0", (row["id"],))
    t.purge(db, root)
    s["files"] = []
    s["cleared"] = row["sent"]


def sender(db, root, row, s, data, now):
    room, op = row["id"], data["op"]
    if op == "publish":
        if not row["sent"] or "created" in s:
            abort(409)
        s.update(files=manifest(db, root, room), created=now, expires=now+s["duration"],
                 version=1, mode="open", count=0, people=[], invite=t.digest(t.checked(data.get("invite"), INVITE)))
        db.execute("UPDATE ss1_rooms SET expires=? WHERE id=?", (now+MAX_LIFE, room))
    elif op == "stop":
        db.execute("UPDATE ss1_rooms SET expires=0 WHERE id=?", (room,))
        t.purge(db, root)
        return jsonify(stopped=True)
    elif "created" not in s:
        abort(409)
    update_queue(s, now)
    status = admission(s, now)
    if op == "regenerate":
        end = min(s["created"]+JOIN_LIFE, now+s["duration"])
        if end <= now or status == "full":
            return failure("closed")
        s.update(expires=end, version=s["version"]+1, mode="open",
                 invite=t.digest(t.checked(data.get("invite"), INVITE)))
        for p in s["people"]:
            if p["state"] in ("pending", "queued"):
                p["state"] = "invalid"
                p.pop("publicKey", None)
    elif op == "extend":
        if status in ("expired", "full") or s["expires"]+300 > s["created"]+JOIN_LIFE:
            return failure("closed")
        s["expires"] += 300
    elif op in ("locked", "paused", "open"):
        if status in ("expired", "full"):
            return failure(status)
        s["mode"] = op
    elif op in ("approve", "approveAll", "reject", "rejectAll", "remove", "wrap"):
        if op.startswith("approve") and status != "open":
            return failure(status)
        for p in s["people"]:
            if not op.endswith("All") and p["id"] != data.get("id"):
                continue
            if op.startswith("approve") and p["state"] == "pending":
                approve(s, p)
            elif op.startswith("reject") and p["state"] in ("pending", "queued"):
                p["state"] = "rejected"
                p.pop("publicKey", None)
            elif op == "remove" and p["state"] in ("approved", "complete"):
                p["state"] = "removed"
                p.pop("envelope", None)
                p.pop("publicKey", None)
            elif op == "wrap" and p["state"] == "approved" and p.get("publicKey") == data.get("publicKey"):
                p["envelope"] = t.checked(data.get("envelope"), t.PAIR_VALUE)
                del p["publicKey"]
    elif op not in ("publish", "watch"):
        abort(400)
    update_queue(s, now)
    clear_delivered(db, root, row, s)
    # Heartbeats only need to be fresh within the 15-second presence window.
    if now - s.get("online", 0) >= 5:
        s["online"] = now
    people = [{k: p[k] for k in ("id", "device", "seen", "state", "bytes", "failed", "publicKey",
                                 "position", "index") if k in p} for p in s["people"]]
    for item, p in zip(people, s["people"]):
        item["active"] = p.get("until", 0) > now
    return jsonify(now=now, expires=s["expires"], version=s["version"], count=s["count"],
                   limit=s["limit"], status=admission(s, now), people=people, batch=row["batch"],
                   auto=s["auto"], uploads=row["sent"], cleared=s.get("cleared", 0),
                   end=s["created"]+JOIN_LIFE)


def pin_error(db, room, who, s, pin, now):
    if not s["pin"]:
        return None
    if not pin:
        return failure("pin")
    if not isinstance(pin, str):
        return failure("incorrect")
    key = "msfail:" + who
    row = db.execute("SELECT hits,until_time FROM ss1_limits WHERE bucket=?", (key,)).fetchone()
    hits = row["hits"] if row else 0
    if hits >= 3 and now < row["until_time"]-1800+min(300, 10*2**min(5, hits-3)):
        return failure("cooldown")
    if t.limited(db, "pin"+room[:10], 24, 60):
        return failure("cooldown")
    if not re.fullmatch("[0-9]{6}", str(pin)) or not check_password_hash(s["pin"], str(pin)):
        t.status_marker(db, key, hits+1, 1800)
        return failure("cooldown" if hits >= 2 else "incorrect")


def join(db, room, s, data, who, p, now):
    if t.limited(db, "msjoin", 100, 60):
        return failure("slow")
    if not secrets.compare_digest(t.digest(t.checked(data.get("invite"), INVITE)), s["invite"]):
        return failure("invalid")
    status = admission(s, now)
    if status != "open":
        return failure(status)
    if p and p["state"] == "rejected":
        return failure("rejected")
    if len(s["people"]) >= 150 or sum(x["state"] in ("pending","queued") for x in s["people"]) >= QUEUE+s["limit"]-s["count"]:
        return failure("busy")
    error = pin_error(db, room, who, s, data.get("pin"), now)
    if error is not None:
        return error
    now = time.time()
    if admission(s, now) != "open":
        return failure("expired")
    if p:
        s["people"].remove(p)
    ua = request.user_agent.string
    device = next((label for label in ("iPhone", "iPad", "Android", "Windows", "Macintosh", "Linux")
                   if label in ua), "Browser")
    p = dict(who=who, id=secrets.token_hex(16), state="pending", device=device,
             seen=now, bytes=0, index=0, part=0, publicKey=t.checked(data.get("publicKey"), t.PAIR_VALUE))
    s["people"].append(p)
    if s["auto"]:
        approve(s, p)
    update_queue(s, now)
    return p

def download(db, root, room, s, p, data, now):
    op = data["op"]
    index = p["index"]
    if data.get("index") != index:
        return failure("changed")
    file = s["files"][index]
    lease = t.digest(t.checked(data.get("lease")))
    if p.get("lease") != lease and now < p.get("until", 0):
        return failure("connected")
    if op == "failed":
        p.update(failed=True, until=0)
        return jsonify(ok=True)
    part = data.get("part")
    if type(part) != int or part < 0 or part >= file["parts"] or part > p["part"]:
        abort(409)
    row = db.execute("SELECT * FROM ss1_objects WHERE room=? AND id=?", (room, file["id"])).fetchone()
    if not row or not row["disk"]:
        return failure("gone")
    if op == "chunk":
        p.update(lease=lease, until=now+45, failed=False, issued=part)
        path = root / row["disk"]
        if hasattr(root, "retire"):
            payload = root.read(path.name, part)
        else:
            with path.open("rb") as stream:
                stream.seek(part * row["size"])
                payload = stream.read(row["size"])
        return Response(payload, mimetype="application/octet-stream")
    if p.get("lease") != lease or p.get("issued") != part:
        abort(409)
    last = part+1 == file["parts"]
    if last and not secrets.compare_digest(row["proof"], t.digest(t.checked(data.get("proof"), t.CAP))):
        abort(403)
    p.update(until=now+45, part=max(part+1, p["part"]))
    p["bytes"] = sum(f["length"] for f in s["files"][:index]) + min(file["length"], p["part"]*t.PART_BYTES)
    if last:
        p.update(index=index+1, part=0, issued=None, until=0, receipt=lease)
        if p["index"] == len(s["files"]):
            p["state"] = "complete"
    return jsonify(ok=True)


def receiver(db, root, row, s, data, now):
    if "created" not in s or t.restricted("FT", row["id"]):
        return failure("gone")
    room, op = row["id"], data["op"]
    who = identity(room)
    update_queue(s, now)
    p = next((x for x in s["people"] if x["who"] == who), None)
    if op == "preview":
        if t.limited(db, "mspreview", 150, 60):
            return failure("slow")
        if not secrets.compare_digest(t.digest(t.checked(data.get("invite"), INVITE)), s["invite"]):
            return failure("invalid")
        if p and p["state"] in ("approved", "complete", "pending", "queued"):
            return jsonify(known=True)
        status = admission(s, now)
        if status != "open":
            return failure(status)
        return jsonify(pin=bool(s["pin"]))
    if op == "join" and not secrets.compare_digest(
            t.digest(t.checked(data.get("invite"), INVITE)), s["invite"]):
        return failure("invalid")
    duplicate = bool(p and op == "join")
    if op == "join" and (not p or p["state"] in ("invalid", "expired", "away", "rejected")):
        p = join(db, room, s, data, who, p, now)
        if isinstance(p, Response):
            return p
    if not p:
        return failure("invalid")
    if op != "poll" or now - p["seen"] >= 5:
        p["seen"] = now
    result = dict(duplicate=duplicate, state=p["state"], position=p.get("position"), online=now-s.get("online",0)<15)
    if p["state"] in ("approved", "pending", "queued", "complete"):
        result.update(id=p["id"], batch=row["batch"])
        if op == "rekey":
            if now < p.get("until", 0):
                return failure("connected")
            p["publicKey"] = t.checked(data.get("publicKey"), t.PAIR_VALUE)
            p.pop("envelope", None)
    if (op == "ack" and p["state"] in ("complete","approved") and data.get("index") == p["index"]-1
            and p.get("receipt") == t.digest(t.checked(data.get("lease")))):
        return jsonify(ok=True)
    if p["state"] == "approved" and p.get("envelope"):
        if not s["files"]:
            return jsonify(**result, waiting=True, envelope=p["envelope"])
        if op in ("chunk", "ack", "failed"):
            response = download(db, root, room, s, p, data, now)
            if op == "ack":
                clear_delivered(db, root, row, s)
            return response
        # Keep encrypted names in ss1_names, outside the frequently written room state.
        current = s["files"][p["index"]].copy()
        if "sealedName" not in current:
            label = db.execute("SELECT sealed FROM ss1_names WHERE id=?", (current["id"],)).fetchone()
            current["sealedName"] = label["sealed"] if label else None
        result.update(envelope=p["envelope"], file=current,
                      total=len(s["files"]), index=p["index"])
    return jsonify(result)


def routes(transaction, upload_part):
    def page():
        if not request.is_secure:
            abort(403)
        session.setdefault("ms_device", secrets.token_urlsafe(32))
        return render_template("receive.html", sending=False, transfer_csrf=t.csrf(),
                               part_bytes=t.PART_BYTES, limit=t.TRANSFER_LIMIT_BYTES)

    def api():
        data = t.body()
        op = data.get("op")
        if not isinstance(op, str):
            abort(400)
        with transaction() as (db, root):
            now = time.time()
            if op == "create":
                if t.limited(db, "mscreate", 12, 60):
                    return failure("slow")
                limit, minutes, pin = data.get("limit"), data.get("minutes"), data.get("pin")
                if (type(limit) != int or not 2 <= limit <= 10 or type(minutes) != int or
                        minutes not in (2,5,10) or not isinstance(pin, str) or
                        (pin and not re.fullmatch("[0-9]{6}", pin))):
                    abort(400)
                room, batch = secrets.token_hex(16), secrets.token_hex(16)
                s = dict(limit=limit, duration=minutes*60, autoClose=data.get("autoClose") is True, auto=data.get("manual") is False,
                         pin=generate_password_hash(pin) if pin else "")
                db.execute("INSERT INTO ss1_rooms(id,owner,expires,batch,sent) VALUES(?,?,?,?,0)",
                           (room, owner(room), now+t.SESSION_LIFETIME, batch))
                db.execute("INSERT INTO ss_multi VALUES(?,?)", (room, json.dumps(s)))
                return jsonify(room=room, batch=batch)
            room = t.checked(data.get("room"))
            row = db.execute("""SELECT r.*, m.payload FROM ss1_rooms r JOIN ss_multi m
                                ON m.room=r.id WHERE r.id=?""", (room,)).fetchone()
            if not row:
                return failure("gone")
            s = json.loads(row["payload"])
            if op in ("preview", "join", "poll", "rekey", "chunk", "ack", "failed"):
                response = receiver(db, root, row, s, data, now)
            else:
                if row["owner"] != owner(room):
                    abort(403)
                response = sender(db, root, row, s, data, now)
            if (op in ("ack", "watch") and s.get("autoClose") and s["count"] and
                    admission(s, now) in ("expired", "full") and
                    sum(p["state"] == "complete" for p in s["people"]) == s["count"]):
                # Leave a short window to retry a lost final acknowledgment.
                db.execute("UPDATE ss1_rooms SET expires=? WHERE id=?", (min(now+60, row["expires"]), room))
            if op != "stop":
                payload = json.dumps(s)
                if payload != row["payload"]:
                    db.execute("UPDATE ss_multi SET payload=? WHERE room=?", (payload, room))
            return response

    return [("/transfer/multi", "multi_page", page, "GET"),
            ("/transfer/multi/api", "multi_api", api, "POST"),
            ("/transfer/multi/upload", "multi_upload", lambda: upload_part(True), "POST")]
