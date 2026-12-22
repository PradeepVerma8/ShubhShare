"""Owner-bound hosted codes and limited capability sessions."""
import base64
import binascii
import hashlib
import json
import re
import secrets
import time
from flask import Blueprint, abort, jsonify, request, Response
from werkzeug.exceptions import HTTPException
from werkzeug.security import check_password_hash, generate_password_hash

from database import connect
from quickevent_accounts import require_organizer, valid_csrf
from security import WindowLimits
from qr_validation import STAGES, check, config, document, number, text

api = Blueprint("qr_api", __name__, url_prefix="/qr/api")
limits = WindowLimits()
TEMP = ("one-time", "smart-form")
CATEGORIES = ("Hardware", "Network", "Software", "Printer", "Other")
ROLES = ("IT Manager", "Senior Engineer", "Junior Engineer")
STATES = ("Open", "Assigned", "In Progress", "Waiting for User", "Resolved", "Closed", "Reopened")


def now():
    return int(time.time())


def digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


@api.before_request
def guard():
    if not request.is_secure and request.host.split(":")[0] not in ("localhost", "127.0.0.1"):
        abort(403)
    request.max_content_length = {"qr_api.upload": 2097152, "qr_api.save": 2900000}.get(request.endpoint, 49152)
    if request.method == "OPTIONS":
        return
    if (request.headers.get("Sec-Fetch-Site") == "cross-site" or
            request.headers.get("Origin", request.host_url.rstrip("/")) != request.host_url.rstrip("/") or
            not request.headers.get("X-CSRF-Token") or not valid_csrf()):
        abort(403)
    if not limits.allowed((request.remote_addr, request.endpoint), 75):
        abort(429)


@api.errorhandler(HTTPException)
def invalid(error):
    return jsonify(error=error.description), error.code


def body():
    obj = request.get_json()
    check(isinstance(obj, dict))
    return obj


def active(row):
    return row and row["enabled"] and not row["blocked"] and (not row["expires"] or row["expires"] > now()) and (
        not row["cap"] or row["visits"] < row["cap"])


def owned(db, key, owner):
    row = db.execute("SELECT * FROM qr_records WHERE id=? AND owner=?", (key, owner)).fetchone()
    if not row:
        abort(404)
    return row


def available(db, key, token):
    if token:
        row = db.execute("SELECT * FROM qr_records WHERE secret=?", (digest(token),)).fetchone()
    else:
        row = db.execute("SELECT * FROM qr_records WHERE id=? AND secret IS NULL", (key,)).fetchone()
    if not active(row):
        abort(410, "This code has expired, was used up or is unavailable.")
    return row


def summary(row):
    return {k: row[k] for k in ("id", "kind", "title", "created", "updated", "expires", "enabled",
                                "cap", "visits", "blocked")} | {"active": bool(active(row))}


@api.post("/save")
def save():
    owner = require_organizer()
    data = body()
    kind = text(data, "kind", 24, True)
    key = text(data, "id", 64)
    title = text(data, "title", 90, True)
    stamp = now()
    expires = number(data, "expires")
    cap = number(data, "cap", 0, 10000000)
    check(not expires or expires > stamp, "Choose a future expiry.")
    secret = pin = attachment = None
    if kind in TEMP:
        check(not key)
        secret = secrets.token_urlsafe(24)
        if kind == "smart-form":
            expires, cap = stamp + 1800, 0
        else:
            expires = stamp + number(data, "minutes", 1, 1440, 10) * 60
            cap = number(data, "cap", 1, 20, 1)
            if data.get("attachment"):
                fmt = text(data, "format", 8)
                check(fmt in ("PDF", "JPEG", "PNG"))
                try:
                    attachment = base64.b64decode(text(data, "attachment", 2800000), validate=True)
                except (ValueError, binascii.Error):
                    abort(400)
                document(attachment, dict(format=fmt, min=0, max=2048, width=0, height=0, pages=30))
            code = text(data, "pin", 12)
            if code:
                check(re.fullmatch(r"[0-9]{4,12}", code), "Use a PIN of 4–12 digits.")
                pin = generate_password_hash(code)
    with connect() as db:
        db.execute("BEGIN IMMEDIATE")
        cfg = config(db, owner, kind, data)
        if key:
            old = owned(db, key, owner)
            check(old["kind"] == kind and not old["blocked"])
            db.execute("UPDATE qr_records SET title=?,config=?,updated=?,expires=?,cap=? WHERE id=?",
                       (title, json.dumps(cfg), stamp, expires, cap, key))
        else:
            count = db.execute("SELECT COUNT(*) FROM qr_records WHERE owner=? AND (expires=0 OR expires>?)",
                               (owner, stamp)).fetchone()[0]
            check(count < 200, "Account limit reached.")
            key = secrets.token_urlsafe(18)
            db.execute("INSERT INTO qr_records(id,owner,kind,title,config,created,updated,expires,cap,secret,pin) "
                       "VALUES(?,?,?,?,?,?,?,?,?,?,?)", (key, owner, kind, title, json.dumps(cfg), stamp, stamp,
                                                        expires, cap, digest(secret) if secret else None, pin))
        if attachment:
            db.execute("INSERT INTO qr_documents VALUES(?,0,1,'Private','',?,?)", (key, attachment, stamp))
        if kind == "dynamic":
            db.execute("INSERT INTO qr_versions SELECT ?,COUNT(*)+1,?,? FROM qr_versions WHERE record=?",
                       (key, cfg["url"], stamp, key))
        if kind == "smart-form":
            for i in range(len(cfg["rows"])):
                db.execute("INSERT INTO qr_documents VALUES(?,?,0,'Waiting','',NULL,?)", (key, i, stamp))
    return jsonify(id=key, token=secret, expires=expires)


def documents(db, key):
    return [dict(row) for row in db.execute(
        "SELECT slot,version,status,feedback FROM qr_documents WHERE record=? ORDER BY slot", (key,)).fetchall()]


@api.post("/manage")
def manage():
    owner = require_organizer()
    data = body()
    action = text(data, "action")
    with connect() as db:
        if action == "staff-assets":
            rows = db.execute("SELECT r.id,r.title,s.role FROM qr_records r JOIN qr_staff s ON s.record=r.id "
                              "WHERE s.member=? AND r.kind='it-support' AND r.blocked=0 ORDER BY r.title LIMIT 200",
                              (owner,)).fetchall()
            return jsonify(items=[dict(r) for r in rows])
        if action == "list":
            page = number(data, "page", 0, 10000)
            term = text(data, "term", 90)
            order = "title" if data.get("sort") == "Name" else "created DESC,id"
            rows = db.execute("SELECT * FROM qr_records WHERE owner=? AND (lower(title) LIKE lower(?) OR kind LIKE ?) "
                              "ORDER BY " + order + " LIMIT 21 OFFSET ?", (owner, "%"+term+"%", "%"+term+"%", page*20)).fetchall()
            return jsonify(items=[summary(r) for r in rows[:20]], more=len(rows)>20)
        key = text(data, "id", 64, True)
        db.execute("BEGIN IMMEDIATE")
        role = "Administrator"
        if action in ("details","assign"):
            member = db.execute("SELECT role FROM qr_staff WHERE record=? AND member=?", (key, owner)).fetchone()
            if member:
                role = member["role"]
                row = db.execute("SELECT * FROM qr_records WHERE id=? AND kind='it-support' AND blocked=0", (key,)).fetchone()
                if not row:
                    abort(404)
            else:
                row = owned(db,key,owner)
        else:
            row = owned(db, key, owner)
        if action == "staff":
            check(row["kind"] == "it-support" and not row["blocked"])
            email = text(data, "email", 254, True)
            level = text(data, "role")
            check(level in (*ROLES, "Remove"))
            matches = db.execute("SELECT id FROM organizers WHERE lower(email)=lower(?)", (email,)).fetchall()
            check(len(matches) == 1 and matches[0]["id"] != owner, "Choose another registered organizer.")
            uid = matches[0]["id"]
            db.execute("DELETE FROM qr_staff WHERE record=? AND member=?", (key, uid))
            if level != "Remove":
                db.execute("INSERT INTO qr_staff VALUES(?,?,?,?)", (key, uid, level, now()))
        elif action == "delete":
            db.execute("DELETE FROM qr_records WHERE id=?", (key,))
        elif action in ("pause", "resume"):
            db.execute("UPDATE qr_records SET enabled=?,updated=? WHERE id=?", (int(action=="resume"), now(), key))
        elif action == "details":
            info = summary(row)
            if row["kind"] != "one-time":
                info["config"] = json.loads(row["config"])
            if row["kind"] == "smart-form":
                if not active(row):
                    abort(410)
                info["docs"] = documents(db, key)
            elif row["kind"] == "dynamic":
                info["versions"] = [dict(r) for r in db.execute(
                    "SELECT * FROM qr_versions WHERE record=? ORDER BY version DESC LIMIT 30", (key,)).fetchall()]
            elif row["kind"] == "smart-event":
                info["photos"] = [dict(r) for r in db.execute(
                    "SELECT * FROM qr_photos WHERE record=? ORDER BY created DESC LIMIT 100", (key,)).fetchall()]
            elif row["kind"] == "it-support":
                info["role"] = role
                if role == "Administrator":
                    info["staff"] = [dict(r) for r in db.execute(
                        "SELECT email,role FROM qr_staff JOIN organizers ON organizers.id=qr_staff.member WHERE record=?",
                        (key,)).fetchall()]
                elif role != "IT Manager":
                    info["config"].pop("serial", None)
                info["tickets"] = [dict(r) for r in db.execute(
                    "SELECT * FROM qr_tickets WHERE record=? ORDER BY updated DESC LIMIT 100", (key,)).fetchall()]
                if role not in ("IT Manager","Administrator"):
                    email = db.execute("SELECT email FROM organizers WHERE id=?", (owner,)).fetchone()[0]
                    info["tickets"] = [t for t in info["tickets"] if t["agent"].casefold() == email.casefold()]
            return jsonify(info)
        elif action in ("approve", "correct", "download"):
            if row["kind"] != "smart-form" or not active(row):
                abort(410)
            slot = number(data, "slot", 0, 7)
            doc = db.execute("SELECT * FROM qr_documents WHERE record=? AND slot=?", (key, slot)).fetchone()
            check(doc and doc["version"] == number(data, "version") and doc["content"], "Refresh the document list.")
            if action == "download":
                return Response(bytes(doc["content"]), mimetype="application/octet-stream",
                                headers={"Content-Disposition":"attachment; filename=document.bin"})
            status = "Approved" if action == "approve" else "Correction Requested"
            db.execute("UPDATE qr_documents SET status=?,feedback=?,updated=? WHERE record=? AND slot=?",
                       (status, text(data, "feedback", 300, action=="correct"), now(), key, slot))
        elif action == "photo-status":
            status = text(data, "status")
            check(status in ("Processing", "Completed"))
            result = db.execute("UPDATE qr_photos SET status=?,updated=? WHERE id=? AND record=?",
                                (status, now(), text(data, "photo", 64), key))
            check(result.rowcount == 1)
        elif action == "assign":
            ticket = text(data, "ticket", 64)
            old = db.execute("SELECT * FROM qr_tickets WHERE id=? AND record=?", (ticket, key)).fetchone()
            status, agent = text(data, "status"), text(data, "agent", 80)
            check(old and status in STATES)
            if role not in ("IT Manager","Administrator"):
                if agent != old["agent"] or status in ("Assigned","Closed"):
                    abort(403)
                email = db.execute("SELECT email FROM organizers WHERE id=?", (owner,)).fetchone()[0]
                if agent.casefold() != email.casefold():
                    abort(403)
            history = json.loads(old["history"])
            history.append(dict(time=now(), status=status, agent=agent, note=text(data, "note", 400)))
            db.execute("UPDATE qr_tickets SET status=?,agent=?,history=?,updated=? WHERE id=?",
                       (status, agent, json.dumps(history), now(), ticket))
        else:
            abort(400)
    return jsonify(ok=True)


@api.post("/document")
def upload():
    key = request.headers.get("X-QR-Code", "")
    check(1 <= len(key) <= 64)
    slot = request.headers.get("X-QR-Slot", "")
    check(re.fullmatch("[0-7]", slot))
    slot = int(slot)
    with connect() as db:
        row = available(db, "", key)
        check(row["kind"] == "smart-form")
        rules = json.loads(row["config"])["rows"]
        check(slot < len(rules))
    raw = request.get_data()
    document(raw, rules[slot])
    with connect() as db:
        db.execute("BEGIN IMMEDIATE")
        row = available(db, "", key)
        result = db.execute("UPDATE qr_documents SET content=?,version=version+1,status='Received',feedback='',updated=? "
                            "WHERE record=? AND slot=? AND status IN ('Waiting','Correction Requested')",
                            (raw, now(), row["id"], slot))
        check(result.rowcount == 1, "This document is already under review.")
        db.execute("UPDATE qr_records SET updated=?,expires=? WHERE id=?", (now(), now()+1800, row["id"]))
    return jsonify(ok=True)


def visit(db, key):
    ua = request.headers.get("User-Agent", "")[:500]
    device = "Mobile" if re.search("Mobile|Android|iPhone", ua) else "Other"
    platform = next((k for k in ("Android", "iPhone", "Windows", "Mac", "Linux") if k in ua), "Other")
    browser = next((k for k in ("Edg", "Firefox", "Chrome", "Safari") if k in ua), "Other")
    db.execute("INSERT INTO qr_visits VALUES(?,?,?,?,?)", (key, now(), device, browser, platform))


@api.post("/open")
def open_code():
    data = body()
    token = text(data, "token", 64)
    key = text(data, "id", 64)
    action = text(data, "action")
    with connect() as db:
        db.execute("BEGIN IMMEDIATE")
        if not token:
            row = db.execute("SELECT * FROM qr_records WHERE secret IS NULL AND id=?", (key,)).fetchone()
            if row and row["enabled"] and not row["blocked"] and not active(row) and row["kind"] == "dynamic":
                fallback = json.loads(row["config"])["fallback"]
                if fallback:
                    return jsonify(kind="dynamic", title="Fallback", url=fallback)
        row = available(db, key, token)
        cfg = json.loads(row["config"])
        key, kind = row["id"], row["kind"]
        if kind == "smart-form":
            return jsonify(kind=kind, title=row["title"], rows=cfg["rows"], docs=documents(db,key), expires=row["expires"])
        if kind == "one-time":
            if action != "reveal":
                return jsonify(kind=kind, pin=bool(row["pin"]), expires=row["expires"], format=cfg.get("format"))
            if row["pin"]:
                if not limits.allowed(("pin", key), 6, 300):
                    abort(429)
                if not check_password_hash(row["pin"], text(data, "pin", 12)):
                    abort(403, "Incorrect PIN.")
            changed = db.execute("UPDATE qr_records SET visits=visits+1,config=CASE WHEN visits+1>=cap THEN '{}' ELSE config END "
                                 "WHERE id=? AND visits<cap AND expires>?", (key, now()))
            if changed.rowcount != 1:
                abort(410)
            if cfg.get("format"):
                file = db.execute("SELECT content FROM qr_documents WHERE record=? AND slot=0", (key,)).fetchone()
                if not file:
                    abort(410)
                if row["visits"]+1 >= row["cap"]:
                    db.execute("DELETE FROM qr_documents WHERE record=?", (key,))
                return Response(bytes(file["content"]), mimetype="application/octet-stream",
                                headers={"Content-Disposition":"attachment; filename=private.bin"})
            return jsonify(message=cfg["message"])
        if kind == "smart-event" and action == "photo":
            from quickevent import _check_guest_pin, _event_or_404
            event = _event_or_404(cfg["event"])
            if event["owner_id"] != row["owner"] or not _check_guest_pin(event):
                abort(403, "Open the gallery with the organizer's invitation and PIN first.")
            if not limits.allowed(("photo", request.remote_addr, key), 5, 3600):
                abort(429)
            db.execute("INSERT INTO qr_photos VALUES(?,?,?,?,?,?,'Requested',?,?)",
                       (secrets.token_urlsafe(18), key, cfg["event"], text(data,"category",80,True),
                        text(data,"note",400), text(data,"approximate",80,True), now(), now()))
            return jsonify(ok=True)
        if kind == "it-support" and action == "status":
            ticket = db.execute("SELECT status FROM qr_tickets WHERE record=? AND id=?",
                                (key, text(data, "ticket", 64))).fetchone()
            if not ticket:
                abort(404)
            return jsonify(status=ticket["status"])
        if kind == "it-support" and action == "report":
            category = text(data, "category")
            priority = text(data, "priority")
            check(category in CATEGORIES and priority in ("Normal","High","Low"))
            old = db.execute("SELECT id FROM qr_tickets WHERE record=? AND category=? AND status NOT IN ('Resolved','Closed')",
                             (key, category)).fetchone()
            if old:
                return jsonify(duplicate=True, ticket=old["id"])
            ticket = secrets.token_urlsafe(12)
            db.execute("INSERT INTO qr_tickets VALUES(?,?,?,?,?,?,'Open','[]',?,?)",
                       (ticket,key,category,text(data,"note",500,True),priority,"",now(),now()))
            return jsonify(ticket=ticket)
        result = dict(kind=kind, title=row["title"])
        if kind == "dynamic":
            stamp = now()
            result["url"] = cfg["later"] if cfg["switch"] and stamp >= cfg["switch"] else cfg["url"]
            for change in cfg.get("schedule", []):
                if stamp < change["at"]:
                    break
                result["url"] = change["url"]
        elif kind == "smart-event":
            stage = sum(now() >= t for t in cfg["times"]) if cfg["override"]=="Auto" else STAGES.index(cfg["override"])
            result.update(stage=STAGES[stage], note=cfg["notes"][stage], start=cfg["times"][1], event=cfg["event"])
            if cfg["event"]:
                entry = db.execute("SELECT guest_key FROM events WHERE id=? AND owner_id=?",
                                   (cfg["event"], row["owner"])).fetchone()
                result["invite_required"] = not entry or bool(entry["guest_key"])
        elif kind in ("digital-card","multi-action"):
            result.update(cfg)
        # Every response revealing public content counts, even without a client action flag.
        db.execute("UPDATE qr_records SET visits=visits+1 WHERE id=?", (key,))
        visit(db,key)
        return jsonify(result)


@api.post("/stats")
def stats():
    owner = require_organizer()
    data = body()
    start, end = number(data, "start"), number(data, "end")
    check(start < end <= start+366*86400)
    with connect() as db:
        codes = db.execute("SELECT id,title,expires,visits,cap,blocked,enabled FROM qr_records WHERE owner=? "
                           "AND kind NOT IN ('one-time','smart-form')", (owner,)).fetchall()
        rows = db.execute("SELECT r.id,r.title,v.stamp/3600 AS hour,v.device,v.browser,v.platform,COUNT(*) AS total "
                          "FROM qr_visits v JOIN qr_records r ON r.id=v.record WHERE r.owner=? AND v.stamp>=? AND v.stamp<? "
                          "GROUP BY r.id,r.title,v.stamp/3600,v.device,v.browser,v.platform ORDER BY hour",
                          (owner,start,end)).fetchall()
    return jsonify(rows=[dict(r) for r in rows],
                   codes=[dict(id=r["id"], title=r["title"], active=bool(active(r)),
                               expired=bool(r["expires"] and r["expires"] <= now())) for r in codes])
