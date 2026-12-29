"""Public registry, publication policy, SEO overrides and owner-only management."""
import re
import time
from functools import lru_cache
from pathlib import Path
from xml.etree import ElementTree as ET

from flask import (Blueprint, abort, current_app, g, has_app_context, jsonify, redirect,
                   render_template, request, session, url_for)
from markupsafe import escape
from quickevent_accounts import valid_csrf, csrf_token
from quickevent import _require_admin
from security import WindowLimits
from werkzeug.exceptions import HTTPException
from config import publishing, seo_store as store
from config.seo_config import (HOME_PAGE, SEO_TOOL_PAGES, SEO_INFO_PAGES, SEO_GUIDES,
    SITE_NAME, SOCIAL_IMAGE_PATH, get_site_base_url, indexing_enabled)
from config.guides import article_dates
from config.tools import TOOLS
from config.qr_tools import PUBLIC

bp = Blueprint("seo", __name__, url_prefix="/quickevent/admin/seo")
DEFAULT = Path(__file__).with_name("seo_robots.txt").read_text(encoding="utf8").strip()
BASE = "https://shubhshare.online"
limits = WindowLimits()
ASSETS = Path(__file__).resolve().parents[1] / "static" / "images"
PRIVATE = tuple(line.split(": ", 1)[1] for line in DEFAULT.splitlines() if line.startswith("Disallow:"))
PATH = re.compile(r"/[a-z0-9_-]+(?:/[a-z0-9_-]+)*\Z")
FIELDS = {"title": 180, "description": 400, "focus": 100, "secondary": 500,
          "og_title": 180, "og_description": 400, "image": 300, "canonical": 300}
FLAGS = ("index", "sitemap", "schema", "linking")


def origin():
    return get_site_base_url() or BASE


def registry():
    pages = {"/": dict(HOME_PAGE, kind="home"), "/quickevent": dict(
        h1="QuickEvent", kind="tool", title=f"QuickEvent – Share Event Photos and Videos | {SITE_NAME}",
        description="Create an event gallery with your own albums. Invite guests by link or QR code and choose whether to require an event PIN.")}
    pages.update({p: TOOLS[p.split("/")[-1]]["seo"] for p in PUBLIC})
    for prefix, group in (("/", SEO_TOOL_PAGES), ("/", SEO_INFO_PAGES), ("/guides/", SEO_GUIDES)):
        for slug, item in group.items():
            path = prefix + slug
            if (PATH.fullmatch(path) and not path.startswith(PRIVATE + ("/quickevent/", "/scanner", "/qr-generator"))
                    and item.get("published") is not False and item.get("status") not in ("draft", "private")):
                pages[path] = item
    return pages


def eligible(path, ready, config):
    item = config["pages"].get(path, {})
    if not ready and path[1:] in publishing.POLICIES:
        return "Policy review pending"
    if not item.get("index", True):
        return "Noindex"
    if item.get("canonical", path) != path:
        return "Alternate canonical"
    if not item.get("sitemap", True):
        return "Excluded by administrator"
    return ""


def images():
    return sorted("/static/images/" + f.relative_to(ASSETS).as_posix()
                  for f in ASSETS.rglob("*") if f.is_file() and not f.is_symlink()
                  and f.suffix.lower() in {".png", ".jpg", ".webp", ".jpeg"})


def clean(value, limit):
    if not isinstance(value, str) or len(value) > limit or any(ord(c) < 32 for c in value):
        raise ValueError(f"Enter plain text up to {limit} characters.")
    return value.strip()


def validate_rules(value):
    if not isinstance(value, str) or len(value) > 16000 or "\x00" in value:
        raise ValueError("Invalid rules.")
    # One shared group. No extra Allow or agent groups that could bypass a restriction.
    lines = [x.strip() for x in value.splitlines() if x.strip() and not x.strip().startswith("#")]
    required = DEFAULT.splitlines()
    if lines[:4] != required[:4] or lines[-1:] != ["Allow: /"] or not set(required) <= set(lines):
        raise ValueError("Keep both agents, public assets, private restrictions and the final Allow: /.")
    if len(set(lines)) != len(lines):
        raise ValueError("Duplicate rule.")
    protected = [*registry(), "/static/", "/robots.txt", "/sitemap.xml", "/ads.txt"]
    for line in lines[4:-1]:
        if not re.fullmatch(r"Disallow: /[A-Za-z0-9_./-]+", line) or ".." in line:
            raise ValueError("Only plain Disallow paths before Allow: / and comments can be added.")
        if any(p.startswith(line[10:]) or line[10:].startswith("/static/") for p in protected):
            raise ValueError("Rule blocks public content or static assets.")
    return value.strip()


def robots(enabled):
    rules = store.config().get("robots", DEFAULT)
    try:
        rules = validate_rules(rules)
    except ValueError:
        rules = DEFAULT
    return rules + "\n" + ("\nSitemap: " + origin() + "/sitemap.xml\n" if enabled else "")


def validate(value):
    pages = registry()
    if type(value) != dict or type(value.get("pages")) != dict:
        raise ValueError("Invalid settings.")
    result = {"pages": {}, "robots": validate_rules(value.get("robots", DEFAULT))}
    for key, default in [("auto_links", False), ("organization", False)]:
        result[key] = value.get(key, default)
        if type(result[key]) != bool:
            raise ValueError("Invalid switch.")
    assets = set(images())
    for path, obj in value["pages"].items():
        if path not in pages or type(obj) != dict:
            raise ValueError("Unknown public page.")
        item = {}
        for key, size in FIELDS.items():
            text = clean(obj.get(key, ""), size)
            if not text:
                continue
            if key == "canonical":
                text = text.removeprefix(origin()) if text.startswith(origin() + "/") else text
                if text not in pages or (path == "/" and text != "/"):
                    raise ValueError("Use a registered public canonical on the same origin. Home must point to /.")
            if key == "image" and text not in assets:
                raise ValueError("Choose a public branding asset.")
            item[key] = text
        for key in FLAGS:
            if type(obj.get(key, True)) != bool:
                raise ValueError("Invalid setting.")
            if not obj.get(key, True):
                item[key] = False
        for key in ["pin", "exclude"]:
            seq = obj.get(key, [])
            if not isinstance(seq, list) or len(seq) > 100 or any(
                    not isinstance(x, str) or x not in pages or x == path for x in seq):
                raise ValueError("Use other registered paths for related links.")
            if seq:
                item[key] = list(dict.fromkeys(seq))
        alts = obj.get("alts", {})
        if type(alts) != dict or len(alts) > 100:
            raise ValueError("Invalid image settings.")
        for src, alt in alts.items():
            if src not in assets:
                raise ValueError("Only public images are editable.")
            if clean(alt, 180):
                item.setdefault("alts", {})[src] = alt.strip()
        if item:
            result["pages"][path] = item
    ready = publishing.notice()["ready"]
    for path, item in result["pages"].items():
        target = item.get("canonical", path)
        if target != path and eligible(target, ready, result):
            raise ValueError("Canonical destination must be indexable, included and self-canonical.")
    if not any(not eligible(p, ready, result) for p in pages):
        raise ValueError("The sitemap cannot be empty.")
    return result


def metadata(page, path, item):
    heading = page.get("h1") or path.strip("/").replace("-", " ").title() or SITE_NAME
    title = item.get("title") or (page.get("title") or "").strip() or f"{heading} | {SITE_NAME}"
    desc = item.get("description") or (page.get("description") or "").strip()
    if not desc:
        content = page.get("intro") or page.get("summary") or " ".join(page.get("instructions", []))
        desc = (str(content).strip() or f"Explore {heading} on {SITE_NAME}.")[:180]
    return dict(title=title, description=desc, og_title=item.get("og_title", title),
                og_description=item.get("og_description", desc))


def apply_page(page, path):
    config = store.config()
    item = config["pages"].get(path, {})
    pages = registry()
    if path not in pages:
        g.seo_noindex = True
        return {"index": False}
    if item.get("canonical") and (item["canonical"] not in pages or
                                  eligible(item["canonical"], publishing.notice()["ready"], config)):
        item = {**item, "canonical": path}
    page.update(metadata(page, path, item))
    if item.get("index") is False:
        g.seo_noindex = True
    g.seo_alts = item.get("alts")
    return item


def finalize(page):
    data = page.get("structured_data")
    if not data:
        return
    if store.config().get("organization"):
        notice = publishing.notice()
        if notice.get("ready") and notice.get("operator"):
            data["@graph"].append({"@type": "Organization", "name": notice["operator"], "url": origin() + "/"})
    if page.get("faqs") and request.path.startswith("/qr/"):
        data["@graph"] = [n for n in data["@graph"] if n["@type"] != "FAQPage"]


def words(page):
    return set(re.findall("[a-z0-9]{2,}", (page.get("h1", "") + " " + page.get("category", "")).lower())) - {
        "to", "the", "for", "and", "how", "tools", "online", "with", "from", "your"}


def suggestions(path, pages):
    terms = words(pages[path])
    return sorted((x for x in pages if x != path and pages[x].get("kind") in ("article", "tool")
                   and terms & words(pages[x])), key=lambda x: -len(terms & words(pages[x])))[:6]


def related(path, settings, existing):
    config = store.config()
    if not settings.get("linking", True):
        return []
    if not (settings.get("pin") or settings.get("exclude") or config.get("auto_links") or config["pages"]):
        return existing
    pages = registry()
    if path not in pages:
        return existing
    ready = publishing.notice()["ready"]
    urls = settings.get("pin", []) + [x["url"] for x in existing]
    if config.get("auto_links"):
        urls += suggestions(path, pages)
    result = [dict(url=p, title=pages[p]["h1"], description=pages[p].get("description", ""))
              for p in dict.fromkeys(urls) if p in pages and p != path and p not in settings.get("exclude", [])
              and not eligible(p, ready, config)][:8]
    if (settings.get("pin") or config.get("auto_links")) and path in ("/", "/quickevent", "/how-it-works", *PUBLIC):
        g.seo_related = result
    return result


def apply_images(response):
    alts = g.get("seo_alts")
    if not alts or response.mimetype != "text/html" or response.status_code != 200 or request.method != "GET":
        return

    def update(match):
        tag = match[0]
        src = re.search(r"""\ssrc=["']([^"'?]+)""", tag, re.I)
        alt = re.search(r"""(\s)alt=(["'])(.*?)\2""", tag, re.I | re.S)
        if not src or src[1] not in alts or (alt and not alt[3].strip()):
            return tag
        label = ' alt="' + str(escape(alts[src[1]])) + '"'
        return tag[:alt.start()] + label + tag[alt.end():] if alt else tag[:4] + label + tag[4:]

    response.set_data(re.sub(r"<img\b[^>]*>", update, response.get_data(as_text=True), flags=re.I))


def xml_bytes(entries):
    root = ET.Element("urlset", xmlns="http://www.sitemaps.org/schemas/sitemap/0.9")
    for url, date in entries:
        node = ET.SubElement(root, "url")
        ET.SubElement(node, "loc").text = url
        if date:
            ET.SubElement(node, "lastmod").text = date
    return ET.tostring(root, encoding="utf-8", xml_declaration=True)


@lru_cache(maxsize=8)
def serialize(entries, version):
    data = xml_bytes(entries)
    errors = []
    if not entries or len(entries) > 50000 or len(data) > 52428800:
        errors.append("Sitemap is empty or exceeds the XML sitemap limits.")
    parsed = ET.fromstring(data)
    urls = [x.text for x in parsed.findall(".//{*}loc")]
    if len(set(urls)) != len(entries) or any(not x.startswith("https://") for x in urls):
        errors.append("Invalid or duplicate URL.")
    return data, errors, store.now()


def sitemap(pages=None):
    base_url = origin()
    ready = publishing.notice()["ready"]
    config = store.config()
    excluded = {p: "Restricted route or prefix" for p in PRIVATE}
    excluded.update({p: "Alias or private workspace" for p in ["/scanner", "/qr-generator", "/converter", "/passport"]})
    entries = []
    failures = store.read("scan_failures", {})
    if (failures.get("origin") == base_url and failures.get("version") == config["version"]
            and failures.get("until", 0) > time.time()):
        excluded.update(failures.get("paths", {}))
    adapter = current_app.url_map.bind(base_url[8:], url_scheme="https") if has_app_context() else None
    if pages is None:
        pages = registry()
    for p, page in pages.items():
        if adapter:
            try:
                endpoint, _ = adapter.match(p, method="GET")
            except HTTPException:
                excluded[p] = "Unavailable route or redirect"
                continue
            if not (endpoint in {"home", "how_it_works", "seo_guide", "quickevent_home", "qr_page"}
                    or endpoint.startswith(("seo_tool_", "seo_info_"))):
                excluded[p] = "Not a public content endpoint"
                continue
        reason = eligible(p, ready, config) or excluded.get(p)
        if reason:
            excluded[p] = reason
        else:
            date = article_dates(p[8:], page)["updated"] if p.startswith("/guides/") else ""
            entries.append((base_url + p, date))
    xml, errors, generated = serialize(tuple(entries), config["version"])
    return dict(xml=xml, errors=errors, generated=generated, excluded=excluded, count=len(entries))


@bp.before_request
def owner():
    _require_admin()
    if not limits.allowed((request.endpoint, session["quickevent_admin"]), 90):
        abort(429)
    if request.method == "POST":
        if not valid_csrf():
            abort(403)
        if request.content_length is None or request.content_length > 600000:
            abort(413)


@bp.get("")
def dashboard():
    return render_template("seo_manager.html", csrf=csrf_token())


@bp.get("/callback")
def callback():
    from config import seo_google
    try:
        seo_google.finish()
        status = "connected"
    except (KeyError, ValueError, TypeError, AttributeError):
        status = "failed"
    return redirect(url_for("seo.dashboard") + "#" + status)


def state(days):
    from config import seo_google
    pages = registry()
    config = store.config()
    report = sitemap(pages)
    report["xml"] = report["xml"].decode()
    result = {}
    for path, page in pages.items():
        item = config["pages"].get(path, {})
        result[path] = dict(**metadata(page, path, item), heading=page["h1"],
            kind=page.get("kind", "info"), defaults=metadata(page, path, {}),
            blocked=report["excluded"].get(path, ""), suggested=suggestions(path, pages),
            keywords=list(dict.fromkeys([page["h1"], *sorted(words(page))])),
            existing=[x for x in ("/" + slug for slug in page.get("related", [])) if x in pages])
    return jsonify(config=config, pages=result, scan=store.read("scan"), progress=store.read("scan_state"),
                   history=store.history(), sitemap=report, defaultRules=DEFAULT, assets=images(),
                   google=seo_google.state(days), origin=origin(), social=SOCIAL_IMAGE_PATH,
                   production=publishing.production_origin(current_app, request),
                   indexing=indexing_enabled(), reviewed=publishing.notice()["ready"])


@bp.get("/state")
def get_state():
    days = request.args.get("days", 28, type=int)
    return state(days if days in (7, 28, 90) else 28)


@bp.get("/progress")
def progress():
    return jsonify(store.read("scan_state", {}))


@bp.post("/action")
def action():
    from config import seo_google, seo_scan
    from urllib.robotparser import RobotFileParser
    data = request.get_json()
    if not isinstance(data, dict):
        abort(400)
    try:
        name = clean(data.get("action"), 40)
        config = store.config()
        path = data.get("path", "")
        if name == "scan":
            seo_scan.start(current_app._get_current_object())
            return jsonify(ok=True)
        if name == "regenerate":
            serialize.cache_clear()
            result = sitemap()
            if result["errors"]:
                raise ValueError(" ".join(result["errors"]))
            return jsonify(ok=True)
        if name.startswith("google_"):
            if name == "google_submit" and not (indexing_enabled() and publishing.production_origin(current_app, request)):
                raise ValueError("Enable and validate the production sitemap first.")
            pages = registry()
            report = sitemap(pages)
            if name == "google_submit" and report["errors"]:
                raise ValueError("Enable and validate the production sitemap first.")
            paths = set(pages) - set(report["excluded"])
            if name == "google_inspect" and not (indexing_enabled() and publishing.production_origin(current_app, request)):
                raise ValueError("Inspection requires the published production origin.")
            return jsonify(seo_google.action(name[7:], data, paths))
        if name == "test":
            rules = validate_rules(data["robots"])
            parser = RobotFileParser()
            parser.parse(rules.splitlines())
            target = clean(data["url"], 500)
            if not target.startswith("/") or target.startswith("//") or "\\" in target:
                raise ValueError("Enter a local path starting with /.")
            return jsonify(message="Allowed" if parser.can_fetch("Googlebot", origin()+target) else "Blocked")
        if name == "page":
            if path not in registry() or type(data["settings"]) != dict:
                raise ValueError("Select a public page.")
            if str(data["settings"].get("canonical", "")).removeprefix(origin()) in {
                    route for route, reason in sitemap()["excluded"].items() if reason.startswith("HTTP ")}:
                raise ValueError("Choose an available destination.")
            config["pages"][path] = data["settings"]
        elif name == "robots":
            config["robots"] = data["robots"]
        elif name == "settings":
            for key in ["auto_links", "organization"]:
                config[key] = data[key]
        elif name == "restore":
            old = store.restore(int(data["revision"]))
            if path:
                if path not in registry():
                    raise ValueError("Unknown page.")
                config["pages"][path] = old["pages"].get(path, {})
            elif data.get("only") == "robots":
                config["robots"] = old.get("robots", DEFAULT)
            else:
                config = old
        elif name == "import":
            config = data["config"]
        else:
            raise ValueError("Unknown action.")
        store.commit(validate(config), data["version"], session["quickevent_admin"], name + (" "+path if path in registry() else ""))
        serialize.cache_clear()
        return jsonify(ok=True)
    except ValueError as error:
        return jsonify(error=str(error)[:250]), 400
    except (TypeError, KeyError, AttributeError, OverflowError):
        return jsonify(error="Invalid request or provider response."), 400


def install(app):
    app.register_blueprint(bp)
