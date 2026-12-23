"""Private support queue. No Drive access, file uploads or public case lookups."""
import base64
from contextlib import closing, contextmanager
from datetime import date, datetime, timedelta, timezone
import hashlib
import hmac
import json
import os
import re
import secrets
import smtplib
import sqlite3
import ssl
import time
from email.message import EmailMessage

from cryptography.fernet import Fernet, InvalidToken
from flask import Blueprint, abort, current_app, redirect, render_template, request, session, url_for
from itsdangerous import BadSignature, URLSafeTimedSerializer

from config import publishing
from database import storage_root
from quickevent_accounts import csrf_token, valid_csrf

support = Blueprint("support", __name__)
CONTACT = ("General Inquiry", "Technical Support", "File Transfer Issue", "QuickEvent Issue",
           "Privacy Request", "Account Deletion Request", "Copyright Complaint", "Report Abuse", "Feedback")
REPORT = ("Copyright infringement", "Unauthorized file sharing", "Privacy violation", "Harmful content",
          "Malware or suspicious files", "Unauthorized event gallery", "Impersonation", "Spam",
          "Misleading advertisement", "Account Deletion Request", "Technical Support", "Other concerns")
FORMS = {"contact": CONTACT, "report-abuse": REPORT, "copyright": REPORT[:1],
         "data-deletion": ("Account Deletion Request", "Privacy Request")}
STATUSES = ("Pending", "Read", "Under Review", "Resolved", "Rejected")
CODE = re.compile(r"(?:EV|FT)-[A-F0-9]{20}")
SCHEMA = """
CREATE TABLE IF NOT EXISTS tickets(
 ref TEXT PRIMARY KEY, created INTEGER NOT NULL, changed INTEGER NOT NULL, kind TEXT NOT NULL,
 status TEXT NOT NULL, payload BLOB, fingerprint TEXT NOT NULL, submission TEXT UNIQUE NOT NULL);
CREATE INDEX IF NOT EXISTS tickets_by_time ON tickets(created);
CREATE INDEX IF NOT EXISTS tickets_by_fingerprint ON tickets(fingerprint);
CREATE TABLE IF NOT EXISTS intake(bucket TEXT PRIMARY KEY, hits INTEGER, expires INTEGER);
CREATE TABLE IF NOT EXISTS restrictions(code TEXT PRIMARY KEY, ticket TEXT NOT NULL, applied INTEGER);
CREATE TABLE IF NOT EXISTS reviews(ref TEXT NOT NULL, action TEXT NOT NULL, reviewed INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS ticket_status_time ON tickets(status, created);
CREATE INDEX IF NOT EXISTS restriction_ticket ON restrictions(ticket);
CREATE INDEX IF NOT EXISTS reviews_ticket ON reviews(ref);
"""


def private_key(label):
    secret = os.getenv("SUPPORT_SECRET_KEY", "").strip() or current_app.secret_key
    return hmac.digest(secret.encode(), label.encode(), "sha256")


def digest(label, value):
    return hmac.new(private_key(label), value.encode(), hashlib.sha256).hexdigest()


def cipher():
    return Fernet(base64.urlsafe_b64encode(private_key("ticket-content-v1")))


def report_code(kind, identifier):
    # Cannot be exchanged for an invitation, pairing credential or media ID.
    return kind + "-" + digest("moderation-" + kind, identifier)[:20].upper()


def path():
    return storage_root() / "support.sqlite3"


@contextmanager
def ticket_connection():
    if os.getenv("SHUBH_SUPPORT_BACKEND") == "postgres":
        from aws_store import tickets
        with tickets() as db:
            yield db
        return
    file = path()
    with closing(sqlite3.connect(file, timeout=4, isolation_level=None)) as db:
        if os.name != "nt":
            file.chmod(0o600)
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA secure_delete=ON")
        if db.execute("PRAGMA user_version").fetchone()[0] < 2:
            db.executescript("BEGIN IMMEDIATE;" + SCHEMA + "PRAGMA user_version=2;COMMIT;")
        db.execute("BEGIN IMMEDIATE")
        yield db
        db.commit()


@contextmanager
def queue():
    with ticket_connection() as db:
        now = int(time.time())
        db.execute("DELETE FROM intake WHERE expires<=?", (now,))
        # Redact closed correspondence after 90 days. Keep only administrative metadata.
        db.execute("""UPDATE tickets SET payload=NULL, fingerprint='' WHERE payload IS NOT NULL
                   AND status IN ('Resolved','Rejected') AND changed<=?""", (now-90*86400,))
        yield db


def restricted(kind, identifier):
    try:
        if os.getenv("SHUBH_SUPPORT_BACKEND") == "postgres":
            with ticket_connection() as db:
                return bool(db.execute("SELECT 1 FROM restrictions WHERE code=?",
                                       (report_code(kind, identifier),)).fetchone())
        file = path()
        if not file.is_file():
            return False
        with closing(sqlite3.connect(file.resolve().as_uri() + "?mode=ro", uri=True, timeout=3)) as db:
            return bool(db.execute("SELECT 1 FROM restrictions WHERE code=?",
                                   (report_code(kind, identifier),)).fetchone())
    except (sqlite3.Error, OSError):
        abort(503)


def signer():
    return URLSafeTimedSerializer(current_app.secret_key, salt="support-form-v1")


def form_context(slug):
    token = session.setdefault("support_csrf", secrets.token_urlsafe(24))
    return dict(form_kind=slug, categories=FORMS[slug], reporting=slug in ("report-abuse", "copyright"),
                today=(date.today()+timedelta(days=1)).isoformat(), fields={}, errors={},
                ticket_token=signer().dumps([slug,token,secrets.token_urlsafe(16)]))


def validate(slug):
    fields = {key: request.form.get(key, "").strip() for key in
              ("name", "email", "subject", "category", "message", "reference", "incident", "incident_time", "zone")}
    errors = {}
    for key, minimum, maximum in (("name", 2, 100), ("subject", 4, 140), ("message", 15, 4000)):
        value = fields[key]
        if not minimum <= len(value) <= maximum or re.search(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", value):
            errors[key] = f"Enter {minimum} to {maximum} characters."
    if not any(c.isalpha() for c in fields["name"]):
        errors["name"] = "Enter your name."
    mail = fields["email"]
    if (len(mail)>254 or not re.fullmatch(r"[\w%+-]+(?:\.[\w%+-]+)*@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}",
                                         mail, re.ASCII | re.I)):
        errors["email"] = "Enter a valid reply email address."
    if fields["category"] not in FORMS[slug]:
        errors["category"] = "Choose a category from the list."
    if CODE.fullmatch(fields["reference"].upper()):
        fields["reference"] = fields["reference"].upper()
    if fields["reference"] and not re.fullmatch(r"[\w .-]{1,70}", fields["reference"]):
        errors["reference"] = "Use a report code or short description, without private links."
    for key in ("name", "subject", "message", "reference", "zone"):
        value = fields[key]
        if (key != "message" and re.search(r"[\r\n]",value)) or re.search(
                r"(?i)(?:https?://|#(?:v1|p1)\.|/quickevent/event/|[?&](?:code|token|invite)=|"
                r"\b(?:password|otp|pin|secret key|access token)\s*[:=]\s*\S+|"
                r"\b(?:pin|otp|pairing code)\s+(?:is\s+)?\d{4,8}\b|"
                r"(?<![\w-])[A-Za-z0-9_-]{43}(?![\w-]))", value):
            errors[key] = "Remove links, passwords, codes and other private details."
            fields[key] = ""  # Do not echo a detected credential into the correction form.
    if slug in ("report-abuse", "copyright") and fields["category"] not in (
            "Account Deletion Request", "Technical Support"):
        try:
            day = date.fromisoformat(fields["incident"])
            if day < date(1990,1,1) or day > date.today() + timedelta(days=1):
                raise ValueError
        except ValueError:
            errors["incident"] = "Enter the incident date."
        if not re.fullmatch(r"(?:[01]\d|2[0-3]):[0-5]\d", fields["incident_time"]):
            errors["incident_time"] = "Enter the approximate local time."
        if not re.fullmatch(r"[A-Za-z0-9+:/ ._-]{2,50}",fields["zone"]):
            errors["zone"] = "Include the time zone or city."
    else:
        fields.update(incident="", incident_time="", zone="")
    return fields, errors


def notify_admin(ref):
    inbox = publishing.support_email()
    host = publishing.setting("SMTP_HOST")
    if publishing.setting("MAIL_ENABLED") != "1" or not host or not inbox:
        return
    try:
        port = int(publishing.setting("SMTP_PORT") or "587")
        msg = EmailMessage()
        msg["From"] = msg["To"] = inbox
        msg["Subject"] = f"SHUBH SHARE ticket {ref}"
        msg.set_content("A ticket is ready for review. Sign in to the private support queue.")
        context = ssl.create_default_context()
        with (smtplib.SMTP_SSL(host, port, timeout=5, context=context) if port == 465
              else smtplib.SMTP(host, port, timeout=5)) as smtp:
            if port != 465:
                smtp.starttls(context=context)
            if publishing.setting("SMTP_USERNAME"):
                smtp.login(publishing.setting("SMTP_USERNAME"), publishing.setting("SMTP_PASSWORD"))
            smtp.send_message(msg)
    except (OSError, ValueError, smtplib.SMTPException):
        current_app.logger.warning("Ticket saved. Support notification unavailable.")


def accept(slug, fields, token):
    now = int(time.time())
    payload = json.dumps(fields, ensure_ascii=False, sort_keys=True)
    # Duplicate receipts belong only to this form session. Another person's
    # submission must never disclose a case reference, even for identical text.
    fingerprint = digest("duplicate-" + slug, session["support_csrf"] + "\n" + payload)
    nonce = digest("submission",token)
    with queue() as db:
        previous = db.execute("SELECT ref, fingerprint FROM tickets WHERE submission=?", (nonce,)).fetchone()
        if previous and not hmac.compare_digest(previous["fingerprint"], fingerprint):
            # A history-restored form can contain a different request. Never issue
            # a receipt for edits that were not stored.
            return None, False
        if not previous:
            previous = db.execute("SELECT ref FROM tickets WHERE fingerprint=? AND created>?",
                                  (fingerprint, now-900)).fetchone()
        if previous:
            return previous["ref"], False
        for category, value, limit in (("ip",request.remote_addr or "",8),("reply",fields["email"].casefold(),4)):
            key = digest("limit-"+category,value)
            db.execute("""INSERT INTO intake VALUES (?,1,?) ON CONFLICT(bucket)
                       DO UPDATE SET hits=intake.hits+1""",(key,now+900))
            if db.execute("SELECT hits FROM intake WHERE bucket=?", (key,)).fetchone()[0] > limit:
                abort(429, retry_after=900)
        ref = "SS-" + secrets.token_hex(8).upper()
        db.execute("INSERT INTO tickets VALUES (?,?,?,?,?,?,?,?)",
                   (ref,now,now,slug,"Pending",cipher().encrypt(payload.encode()),fingerprint,nonce))
    return ref, True


def handle_form(slug, page):
    context = form_context(slug)
    if request.method != "POST":
        receipt = session.get("support_receipt")
        if receipt and receipt[0] == slug:
            request.ticket_receipt = True
            page = dict(page, robots="noindex,nofollow,noarchive", structured_data=None, canonical_url="")
            context["receipt"] = session.pop("support_receipt")[1]
        return render_template("seo_landing.html",seo_page=page,**context)
    if "support_receipt" in session:
        session.pop("support_receipt")
    if (request.mimetype != "application/x-www-form-urlencoded" or request.form.get("website")
            or any(len(values) != 1 for _, values in request.form.lists())):
        abort(400)
    token = request.form.get("ticket_token","")
    try:
        kind, csrf, _ = signer().loads(token, max_age=3600)
    except (BadSignature, ValueError):
        abort(403)
    if kind != slug or not secrets.compare_digest(csrf,session["support_csrf"]):
        abort(403)
    fields, errors = validate(slug)
    if errors:
        context.update(fields=fields,errors=errors)
        return render_template("seo_landing.html",seo_page=page,**context), 400
    try:
        ref, created = accept(slug, fields, token)
    except (sqlite3.Error, OSError):
        abort(503)
    if not ref:
        context.update(fields=fields, errors={"form": "This form was already used. Check your edits and submit this new request again."})
        return render_template("seo_landing.html", seo_page=page, **context), 409
    if created:
        notify_admin(ref)
    session["support_receipt"] = [slug, ref]
    return redirect(url_for(request.endpoint, _anchor="support-form"), code=303)


def update_ticket(db):
    ref = request.form.get("ticket","")
    status = request.form.get("status","")
    action = request.form.get("action","save")
    row = db.execute("SELECT * FROM tickets WHERE ref=?", (ref,)).fetchone()
    if not row or status not in STATUSES or action not in ("save", "restrict", "restore"):
        abort(400)
    if request.form.get("previous", row["status"]) != row["status"]:
        abort(409)
    now = int(time.time())
    if action != "save":
        if row["status"] != "Under Review" or status != "Under Review":
            abort(409)
        block = db.execute("SELECT code FROM restrictions WHERE ticket=?", (ref,)).fetchone()
        fields = json.loads(cipher().decrypt(row["payload"])) if row["payload"] else {}
        code = block["code"] if block else fields.get("reference","")
        if not CODE.fullmatch(code) or code != request.form.get("confirm",""):
            abort(400)
        if action == "restrict":
            if not db.execute("INSERT INTO restrictions VALUES (?,?,?) ON CONFLICT DO NOTHING",(code,ref,now)).rowcount:
                abort(409)
        else:
            if not db.execute("DELETE FROM restrictions WHERE code=? AND ticket=?", (code,ref)).rowcount:
                abort(409)
    if status == "Rejected" and db.execute("SELECT 1 FROM restrictions WHERE ticket=?", (ref,)).fetchone():
        abort(409)
    db.execute("UPDATE tickets SET status=?, changed=? WHERE ref=?",(status,now,ref))
    db.execute("INSERT INTO reviews VALUES (?,?,?)",(ref,action+" / "+status,now))


@support.route("/quickevent/admin/support", methods=["GET", "POST"])
@support.route("/admin/support", methods=["GET", "POST"])
def inbox():
    if session.get("quickevent_admin") != "admin" or not session.get("qe_admin_sid") or session.get("qe_sid"):
        abort(403)
    if request.method == "POST" and not valid_csrf():
        abort(403)
    try:
        with queue() as db:
            if request.method == "POST" and request.form.get("action") != "search":
                update_ticket(db)
                return redirect(url_for("support.inbox"),303)
            filters = request.form if request.method == "POST" else request.args
            query = request.form.get("q", "").strip()
            if len(query) > 120:
                abort(400)
            page = max(1,filters.get("page",1,type=int))
            if page>1000000:
                abort(400)
            selected = filters.get("status", "")
            if selected and selected not in STATUSES:
                abort(400)
            # SQLite has a built-in rowid. PostgreSQL uses the unique ticket reference.
            tie_breaker = "t.ref" if os.getenv("SHUBH_SUPPORT_BACKEND") == "postgres" else "t.rowid"
            unread = db.execute("SELECT COUNT(*) FROM tickets WHERE status='Pending'").fetchone()[0]
            sql = f"""SELECT t.*, r.code FROM tickets t LEFT JOIN restrictions r
                ON r.ticket=t.ref WHERE (?='' OR t.status=?)
                ORDER BY t.created DESC, {tie_breaker} DESC LIMIT ? OFFSET ?"""
            # Search encrypted fields in bounded batches. Never put correspondence in URLs.
            offset = 0 if query else (page-1)*20
            skip = (page-1)*20 if query else 0
            batch = 100 if query else 21
            cases = []
            while len(cases) < 21:
                rows = db.execute(sql, (selected, selected, batch, offset)).fetchall()
                for row in rows:
                    fields = json.loads(cipher().decrypt(row["payload"])) if row["payload"] else {}
                    if query and not any(query.casefold() in str(value).casefold()
                                         for value in (row["ref"], row["kind"], *fields.values())):
                        continue
                    if skip:
                        skip -= 1
                        continue
                    if row["code"]:
                        fields["reference"] = row["code"]
                    ist = timezone(timedelta(hours=5, minutes=30))
                    cases.append(dict(ref=row["ref"], kind=row["kind"], status=row["status"], fields=fields,
                                      created=datetime.fromtimestamp(row["created"], ist).strftime("%Y-%m-%d %H:%M IST"),
                                      blocked=bool(row["code"]), can_restrict=CODE.fullmatch(fields.get("reference",""))))
                    if len(cases) == 21:
                        break
                if len(rows) < batch or not query:
                    break
                offset += batch
    except (InvalidToken, OSError, sqlite3.Error):
        abort(503)
    return render_template("support_inbox.html", cases=cases[:20], page_number=page, more=len(cases)>20,
                           unread=unread, query=query, labels={"Pending": "New", "Under Review": "In Progress"},
                           statuses=STATUSES, selected=selected, csrf_token=csrf_token())
