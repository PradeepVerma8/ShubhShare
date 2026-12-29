"""Validate data before persistence. Public outputs are separately allowlisted."""
import io
import re
from urllib.parse import urlsplit

from PIL import Image
from werkzeug.exceptions import BadRequest


def check(ok, message="Check the supplied fields."):
    if not ok:
        raise BadRequest(message)


def text(obj, key, limit=160, required=False):
    value = obj.get(key, "")
    check(isinstance(value, str) and len(value) <= limit and "\0" not in value)
    check(not required or value.strip(), "Enter " + key + ".")
    return value.strip()


def number(data, key, low=0, high=2147483647, default=0):
    value = data.get(key, default)
    check(type(value) is int and low <= value <= high, "Check " + key + ".")
    return value


def destination(value):
    try:
        url = urlsplit(value)
        host = url.hostname or ""
        check(url.scheme == "https" and url.port in (443, None) and url.username is None
              and len(host) <= 253 and url.netloc.lower() in (host, host + ":443")
              and re.fullmatch(r"(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}", host)
              and not host.endswith((".local", ".internal", ".localhost", ".lan"))
              and not re.search(r"[\s\\\x00-\x1f\x7f]|%0[ad]", value, re.I),
              "Use a public HTTPS domain without credentials or custom ports.")
    except ValueError:
        raise BadRequest("Invalid destination.") from None
    return value


def action_url(value):
    if re.fullmatch(r"tel:\+?\d{5,15}|mailto:[a-zA-Z0-9._+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}", value):
        return value
    return destination(value)


def requirements(rows):
    check(isinstance(rows, list) and 1 <= len(rows) <= 8, "Specify 1 to 8 documents.")
    result = []
    for row in rows:
        check(isinstance(row, dict))
        fmt = text(row, "format")
        check(fmt in ("JPEG", "PNG", "PDF"))
        maximum = number(row, "max", 1, 2048)
        result.append(dict(name=text(row, "name", 70, True), format=fmt, max=maximum,
                           min=number(row, "min", 0, maximum), required=row.get("required") is True,
                           width=0 if fmt == "PDF" else number(row, "width", 0, 4000),
                           height=0 if fmt == "PDF" else number(row, "height", 0, 4000),
                           pages=number(row, "pages", 1, 30, 10) if fmt == "PDF" else 10,
                           instructions=text(row, "instructions", 400),
                           filename=text(row, "filename", 70)))
    return result


def document(data, rule):
    check(rule["min"] * 1024 <= len(data) <= rule["max"] * 1024, "File size outside requested range.")
    try:
        if rule["format"] == "PDF":
            from pypdf import PdfReader
            check(data.startswith(b"%PDF-") and data.rstrip().endswith(b"%%EOF"))
            pdf = PdfReader(io.BytesIO(data), strict=True)
            check(not pdf.is_encrypted and 1 <= len(pdf.pages) <= rule["pages"])
            check(all(k not in pdf.root_object for k in ("/OpenAction", "/AA", "/Names", "/AcroForm")))
            check(not any("/AA" in page or "/Annots" in page for page in pdf.pages))
        else:
            with Image.open(io.BytesIO(data), formats=["PNG", "JPEG"]) as image:
                check(image.format == rule["format"] and image.width * image.height <= 12000000)
                for key in ("width", "height"):
                    check(not rule[key] or getattr(image, key) == rule[key])
                image.verify()
            with Image.open(io.BytesIO(data)) as image:
                image.load()
    except Exception:
        raise BadRequest("File damaged, unsupported, active or outside document limits.") from None


STAGES = ("Before", "Event day", "During", "After")


def config(db, owner, kind, data):
    if kind == "smart-form":
        return {"rows": requirements(data.get("rows"))}
    if kind == "one-time":
        if data.get("attachment"):
            return {"format": text(data, "format", 8)}
        return {"message": text(data, "message", 4000, True)}
    if kind == "dynamic":
        def address(obj, key, required=False):
            value = text(obj, key, 1800, required)
            check(value == obj.get(key, ""), "Remove spaces or control characters from the address.")
            return destination(value) if value else ""

        fallback = address(data, "fallback")
        later = address(data, "later")
        switch = number(data, "switch")
        check(bool(later) == bool(switch), "Set both the scheduled URL and time.")
        schedule = data.get("schedule", [])
        check(isinstance(schedule, list) and len(schedule) <= 15)
        changes = []
        previous = switch
        for change in schedule:
            check(isinstance(change, dict))
            when = number(change, "at", 1)
            check(previous and when > previous, "Enter destinations in chronological order.")
            changes.append(dict(at=when, url=address(change, "url", True)))
            previous = when
        return dict(url=address(data, "url", True), schedule=changes,
                    fallback=fallback, later=later, switch=switch)
    if kind == "smart-event":
        event = text(data, "event", 100)
        if event:
            check(db.execute("SELECT 1 FROM events WHERE id=? AND owner_id=?", (event, owner)).fetchone(),
                  "Use one of your QuickEvent event IDs.")
        times = [number(data, key, 1) for key in ("day", "start", "end")]
        check(times[0] <= times[1] < times[2], "Check the event timeline.")
        override = text(data, "override")
        check(override in ("Auto", *STAGES))
        return dict(event=event, times=times, override=override,
                    notes=[text(data, key, 1200, True) for key in STAGES])
    if kind == "it-support":
        return dict(serial=text(data, "serial"), location=text(data, "location"), model=text(data, "model"))
    check(kind in ("multi-action", "digital-card"))
    actions = data.get("actions", [])
    check(isinstance(actions, list) and len(actions) <= 12 and (actions or kind == "digital-card"))
    links = []
    for item in actions:
        check(isinstance(item, dict))
        links.append(dict(label=text(item, "label", 60, True), url=action_url(text(item, "url", 1500, True))))
    card = dict(about=text(data, "about", 1000), actions=links)
    if kind == "digital-card":
        for key in ("company", "role", "phone", "email", "address", "hours", "website"):
            card[key] = text(data, key)
        if card["website"]:
            destination(card["website"])
        for key, prefix in (("phone", "tel:"), ("email", "mailto:")):
            if card[key]:
                action_url(prefix + card[key])
    return card
