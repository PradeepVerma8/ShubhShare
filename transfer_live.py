"""Single-process, volatile MultiScan signaling. File data never enters this API."""
import base64
import hmac
import os
import re
import secrets
import threading
import time

from flask import abort, jsonify, render_template, request, session

import multiscan as ms
import transfer as t

rooms = {}
rates = {}
lock = threading.Lock()
pepper = secrets.token_bytes(32)
sweeper = None
GRACE = 90
RECOVERY = 120
MAX_ROOMS = 128


def limited(key, maximum, now, window=60):
    until, n = rates.get(key, (0, 0))
    if until <= now:
        if len(rates) >= 4096:
            return True
        until, n = now + window, 0
    rates[key] = until, n + 1
    return n >= maximum


def pin_hash(room, pin):
    return hmac.digest(pepper, (room + pin).encode(), "sha256")


def clear_signal(p):
    for key in ("offer", "answer", "attempt"):
        p.pop(key, None)


def sweep(now):
    for key, (until, _) in list(rates.items()):
        if now >= until:
            del rates[key]
    for room, s in list(rooms.items()):
        ms.update_queue(s, now)
        for p in s["people"]:
            if p["state"] == "approved" and now - p["seen"] >= RECOVERY:
                clear_signal(p)
                p["state"] = "removed"
        if now >= s["expires"]:
            s["invite"] = s["pin"] = None
        active = any(p["state"] == "approved" for p in s["people"])
        # Filling the room closes admission, not follow-up sends to its members.
        closed = now >= s["expires"] or ("batches" not in s and s["count"] == 10)
        if (now - s["seen"] >= GRACE or now >= s["created"] + ms.MAX_LIFE
                or (closed and not active and now >= s["receiptUntil"])):
            del rooms[room]


def reap():
    global sweeper
    while True:
        time.sleep(5)
        with lock:
            sweep(time.time())
            if not rooms and not rates:
                sweeper = None
                return


def ice_servers():
    # Optional operator-owned endpoints. Never send a static TURN secret to clients.
    servers = []
    stun = os.getenv("SHUBH_STUN_URL", "")
    if re.fullmatch(r"stuns?:[a-zA-Z0-9.-]+(?::[0-9]+)?", stun):
        servers.append({"urls": stun})
    turn = os.getenv("SHUBH_TURN_URL", "")
    secret = os.getenv("SHUBH_TURN_SECRET", "")
    if secret and re.fullmatch(r"turns?:[a-zA-Z0-9.-]+(?::[0-9]+)?(?:[?]transport=(?:tcp|udp))?", turn):
        username = str(int(time.time()) + ms.MAX_LIFE + 60) + ":" + secrets.token_hex(8)
        credential = base64.b64encode(hmac.digest(secret.encode(), username.encode(), "sha1")).decode()
        servers.append(dict(urls=turn, username=username, credential=credential))
    return servers


def page():
    session.setdefault("ms_device", secrets.token_urlsafe(32))
    return render_template("transfer/join.html", live=True, csrf=t.csrf(), step=t.PART_BYTES)


def public(p):
    return {k: p[k] for k in ("id", "state", "position", "attempt", "offer", "done") if k in p}


def invitation(s):
    # Reconstruct only for the signed owner. Refresh never rotates the invitation.
    return base64.urlsafe_b64encode(
        hmac.digest(pepper, s["seed"], "sha256")).decode().rstrip("=")


def renew_code(s):
    existing = {v.get("code") for v in rooms.values()}
    while True:
        code = f"{secrets.randbelow(1000000):06d}"
        if code not in existing:
            s["code"] = code
            return


def issue(s):
    s["seed"] = secrets.token_bytes(32)
    s["invite"] = t.digest(invitation(s))
    s["tickets"] = {}
    renew_code(s)


def snapshot(room, s, now):
    return jsonify(room=room, created=s["created"], expires=s["expires"], now=now,
                   code=s.get("code"), ready=s.get("ready", True), batches=s.get("batches", 0),
                   token=invitation(s) if "seed" in s and s["invite"] else None,
                   ice=ice_servers() if any("offer" in v for v in s["people"]) else [],
                   count=s["count"], manual=not s["auto"], protected=bool(s["pin"]),
                   status=ms.admission(s, now),
                   people=[dict(public(p), online=now-p["seen"] < 15) for p in s["people"]])


def manage(room, s, d, now):
    op = d["op"]
    s["seen"] = now
    if op == "stop":
        del rooms[room]
        return jsonify(stopped=True)
    status = ms.admission(s, now)
    p = next((v for v in s["people"] if v["id"] == d.get("id")), None)
    if op == "watch":
        pass
    elif op == "publish" and "batches" in s:
        if now >= s["expires"]:
            return ms.failure("expired")
        # A new send never replaces a slower receiver's in-flight offer.
        if type(d.get("batch")) is not int or d["batch"] != s["batches"] + 1:
            return ms.failure("changed")
        s["batches"] += 1
        s["ready"] = True
        for v in s["people"]:
            if v["state"] == "complete":
                v["state"] = "approved" if now-v["seen"] < RECOVERY else "removed"
    elif op == "publish":
        if s.get("ready") and any(v["state"] == "approved" for v in s["people"]):
            return ms.failure("existing")
        approved = d.get("approve", [])
        if not isinstance(approved,list) or len(approved)>10 or not all(isinstance(i,str) for i in approved):
            abort(400)
        s["ready"] = True
        if status == "open":
            for v in s["people"]:
                if v["state"] == "pending" and v["id"] in approved:
                    ms.approve(s, v)
    elif op == "regenerate":
        if s["count"] >= 10 or now >= s["created"] + ms.JOIN_LIFE:
            return ms.failure("closed")
        if "seed" in s:
            issue(s)
        else:
            s["invite"] = t.digest(t.checked(d.get("token"), ms.INVITE))
        s["expires"] = min(now + 600, s["created"] + ms.JOIN_LIFE)
        s["mode"] = "open"
        for v in s["people"]:
            if v["state"] in ("pending", "queued"):
                v["state"] = "invalid"
    elif op == "remove" and p and p["state"] in ("approved", "complete"):
        clear_signal(p)
        p["state"] = "removed"
    elif op == "answer" and p and p["state"] == "approved" and p.get("attempt") and p["attempt"] == d.get("attempt"):
        p["answer"] = signal(d)
        p.pop("offer", None)
    elif op == "receipt" and p and p["state"] in ("approved", "complete"):
        # Only the owner posts this after checking the encrypted channel proof.
        if p["state"] == "complete":
            return snapshot(room, s, now)
        if not p.get("answer") or not p.get("attempt") or p["attempt"] != d.get("attempt"):
            return ms.failure("changed")
        clear_signal(p)
        if "batches" in s:
            p["done"] += 1
        p["state"] = "approved" if p["done"] < s.get("batches", 0) else "complete"
        s["receiptUntil"] = now + 30
    elif status in ("expired", "full"):
        return ms.failure(status)
    elif op == "extend":
        s["expires"] = min(s["expires"] + 300, s["created"] + ms.JOIN_LIFE)
    elif op in ("open", "locked", "paused"):
        s["mode"] = op
    elif op == "settings":
        pin = t.checked(d.get("pin"), re.compile(r"(?:[0-9]{6})?"))
        s["pin"] = pin_hash(room, pin) if pin else None
        for v in s["people"]:
            if v["state"] in ("pending", "queued"):
                v["state"] = "invalid"
    elif op == "manual" and isinstance(d.get("manual"), bool):
        s["auto"] = not d["manual"]
    elif op in ("approve", "approveAll", "reject", "rejectAll"):
        for v in s["people"]:
            if v is not p and not op.endswith("All"):
                continue
            if op.startswith("reject") and v["state"] in ("pending", "queued"):
                v["state"] = "rejected"
            elif op.startswith("approve") and v["state"] == "pending" and status == "open":
                ms.approve(s, v)
    else:
        return ms.failure("changed")
    ms.update_queue(s, now)
    return snapshot(room, s, now)


def signal(d):
    value = d.get("sdp")
    if not isinstance(value, str) or len(value) > 12288 or not value.startswith("v=0\r\n") or "m=application " not in value:
        abort(400)
    return value


def receive(room, s, d, now, address):
    who = ms.identity(room)
    p = next((v for v in s["people"] if v["who"] == who), None)
    op = d["op"]
    if op == "join":
        if limited(("join", address), 100, now):
            return ms.failure("slow")
        status = ms.admission(s, now)
        if status == "expired":
            return ms.failure(status)
        digest = t.digest(t.checked(d.get("token"), ms.INVITE))
        ticket = s.get("tickets", {}).get(digest, 0) > now
        if not ticket and not secrets.compare_digest(s["invite"], digest):
            return ms.failure("invalid")
        if not p or p["state"] in ("invalid", "away", "expired"):
            if status != "open":
                return ms.failure(status)
            if s["pin"]:
                if not d.get("pin"):
                    return ms.failure("pin")
                if limited(("pin", who), 5, now) or limited(("ip", address), 30, now):
                    return ms.failure("cooldown")
                if not hmac.compare_digest(s["pin"], pin_hash(room, t.checked(d["pin"], re.compile("[0-9]{6}")))):
                    return ms.failure("incorrect")
            if len(s["people"]) >= 150 or sum(v["state"] in ("pending","queued") for v in s["people"]) >= ms.QUEUE + 10 - s["count"]:
                return ms.failure("busy")
            if p:
                s["people"].remove(p)
            p = dict(id=secrets.token_hex(16), who=who, state="pending", seen=now, done=0)
            s["people"].append(p)
            ms.update_queue(s, now)
            if s["auto"] and p["state"] == "pending":
                ms.approve(s, p)
                ms.update_queue(s, now)
        if ticket:
            s["tickets"].pop(digest, None)
    if not p:
        return ms.failure("gone")
    if op == "offer":
        if p["state"] != "approved" or not s.get("ready", True):
            return ms.failure(p["state"])
        if "batches" in s and d.get("batch") != p["done"]+1:
            return ms.failure("changed")
        attempt = t.checked(d.get("attempt"))
        if p.get("attempt") and p["attempt"] != attempt and now-p["seen"] < 12:
            return ms.failure("connected")
        p.update(offer=signal(d), attempt=attempt)
        p.pop("answer", None)
    if op == "release" and p.get("attempt") == d.get("attempt"):
        clear_signal(p)
    if not p.get("attempt") or p["attempt"] == d.get("attempt"):
        p["seen"] = now
    return jsonify(id=p["id"], state=p["state"], ready=s.get("ready", True),
                   batch=p["done"]+1, position=p.get("position", 0),
                   ice=ice_servers() if p["state"] == "approved" and not d.get("attempt") else [],
                   answer=p.get("answer") if p.get("attempt") == d.get("attempt") else None)


def api():
    global sweeper
    d = t.body()
    op = d.get("op")
    if not isinstance(op, str):
        abort(400)
    with lock:
        now = time.time()
        sweep(now)
        if sweeper is None:
            sweeper = threading.Thread(target=reap, daemon=True)
            sweeper.start()
        address = t.digest(request.remote_addr or "")
        if op == "resume":
            for room, s in reversed(rooms.items()):
                if any(p["who"] == ms.identity(room) for p in s["people"]):
                    return jsonify(room=room)
            return ms.failure("gone")
        if op == "resolve":
            code = t.checked(d.get("code"), re.compile("[0-9]{6}"))
            key = ("pair", address)
            if limited(key, 5, now, 300):
                return jsonify(error="slow"), 429
            for room, s in rooms.items():
                if s.get("code") != code or ms.admission(s, now) != "open":
                    continue
                until, n = rates[key]
                rates[key] = (until, n-1)
                tickets = {k: v for k, v in s["tickets"].items() if v > now}
                if len(tickets) >= 30:
                    return ms.failure("busy")
                ticket = secrets.token_urlsafe(32)
                tickets[t.digest(ticket)] = now+60
                s["tickets"] = tickets
                renew_code(s)
                return jsonify(room=room, ticket=ticket)
            return jsonify(room=None)
        if op in ("restore", "create", "prepare"):
            for room, s in rooms.items():
                if s["owner"] == ms.owner(room):
                    if op == "create":
                        return ms.failure("existing")
                    return snapshot(room, s, now)
            if op == "restore":
                return jsonify(room=None)
            if len(rooms) >= MAX_ROOMS or limited(("create", address), 12, now):
                return ms.failure("slow")
            room = secrets.token_hex(16)
            rooms[room] = dict(owner=ms.owner(room), invite=None if op=="prepare" else t.digest(t.checked(d.get("token"), ms.INVITE)),
                               created=now, expires=now+600, seen=now, mode="open", count=0,
                               limit=10, people=[], auto=False, pin=None, receiptUntil=0)
            if op == "prepare":
                issue(rooms[room])
                rooms[room].update(ready=False, auto=True, batches=0)
            return snapshot(room, rooms[room], now)
        room = t.checked(d.get("room"))
        s = rooms.get(room)
        if not s:
            return ms.failure("gone")
        if op in ("join", "poll", "offer", "release"):
            return receive(room, s, d, now, address)
        if s["owner"] != ms.owner(room):
            abort(403)
        return manage(room, s, d, now)
