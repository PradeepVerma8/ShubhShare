"""Audit signed-out rendered HTML via local Flask dispatch only."""
from collections import defaultdict
from html.parser import HTMLParser
from urllib.parse import urljoin, urlsplit
import json
import re
import time
import threading

from werkzeug.exceptions import HTTPException
from werkzeug.routing import RequestRedirect
from config import seo_store as store


class Document(HTMLParser):
    def __init__(self, text):
        super().__init__()
        self.tags = defaultdict(list)
        self.links = set()
        self.images = []
        self.capture = None
        self.feed(text)
        self.close()

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "meta":
            self.tags[a.get("name", "")].append(a.get("content") or "")
        if tag == "link" and a.get("rel") == "canonical":
            self.tags["canonical"].append(a.get("href") or "")
        if tag == "title" or (tag == "script" and a.get("type") == "application/ld+json"):
            self.capture = tag
            self.tags[tag].append("")
        if tag == "a" and a.get("href"):
            self.links.add(a["href"])
        if tag == "img" and (a.get("src") or "").startswith("/static/"):
            src = a["src"].split("?")[0]
            alt = a.get("alt")
            if alt == "" or a.get("role") == "presentation" or a.get("aria-hidden") == "true":
                return
            issue = ""
            if not alt or not alt.strip():
                issue = "Missing alt"
            elif re.fullmatch(r"image|photo|picture|logo|img|.*\.(png|webp|jpe?g)", alt.strip(), re.I):
                issue = "Generic alt"
            self.images.append(dict(src=src, alt=alt or "", issue=issue))

    def handle_endtag(self, tag):
        if tag == self.capture:
            self.capture = None

    def handle_data(self, text):
        if self.capture:
            self.tags[self.capture][-1] += text


def schema_errors(graph, text):
    required = {"WebSite": ["url", "name"], "WebApplication": ["url", "name", "description"],
                "WebPage": ["url", "name"], "Article": ["headline", "mainEntityOfPage", "dateModified"],
                "BreadcrumbList": ["itemListElement"], "Organization": ["name", "url"], "FAQPage": ["mainEntity"]}
    if not isinstance(graph, dict) or graph.get("@context") != "https://schema.org" or not graph.get("@graph"):
        return ["Missing JSON-LD graph"]
    errors = []
    for entry in graph["@graph"]:
        kind = entry.get("@type")
        if kind not in required or any(not entry.get(k) for k in required[kind]):
            errors.append("Missing schema fields for " + str(kind))
        if kind == "FAQPage":
            from html import unescape
            visible = unescape(re.sub("<[^>]+>", "", text.split("</head>")[-1]))
            for item in entry.get("mainEntity", []):
                if item.get("name") not in visible or item["acceptedAnswer"]["text"] not in visible:
                    errors.append("FAQ does not match visible content")
                    break
    return errors


def link_status(url, base, results, adapter, static):
    from config.seo_manager import PRIVATE
    seen = set()
    for hop in range(7):
        try:
            parsed = urlsplit(url)
        except ValueError:
            return "Invalid URL"
        if parsed.scheme not in ("https", "http") or parsed.netloc != urlsplit(base).netloc:
            return "Invalid redirect" if hop else None
        path = parsed.path or "/"
        if path in seen:
            return "Redirect loop"
        seen.add(path)
        if path.startswith(PRIVATE + ("/quickevent/",)) or parsed.query:
            return None
        if path in results:
            code, target = results[path]
            if code in (301, 302, 303, 307, 308) and target:
                url = urljoin(url, target)
                continue
            if code != 200:
                return str(code)
        elif path.startswith("/static/"):
            from pathlib import Path
            root = Path(static).resolve()
            file = (root / path[8:]).resolve()
            if not file.is_relative_to(root) or not file.is_file():
                return "404"
        else:
            try:
                endpoint, args = adapter.match(path, method="GET")
                if endpoint in ("seo_guide", "qr_page"):
                    return "404"
            except RequestRedirect as exc:
                url = exc.new_url
                continue
            except HTTPException as exc:
                return str(exc.code)
        return "Redirect chain" if hop > 1 else ("Redirect" if hop else "200")
    return "Too many redirects"


def scan(app, progress=None):
    from config.seo_manager import registry, origin, eligible, images
    from config import publishing
    pages, base = registry(), origin()
    config = store.read("config", {"pages": {}, "version": 0})
    ready = publishing.notice()["ready"]
    assets = set(images())
    data, results, links = {}, {}, {}
    duplicates = defaultdict(list)
    client = app.test_client(use_cookies=False)
    started = time.monotonic()
    for i, (path, meta) in enumerate(pages.items()):
        if time.monotonic() - started > 480:
            raise TimeoutError()
        if progress and i % 10 == 0:
            progress(i, len(pages))
        response = client.get(path, base_url=base, follow_redirects=False)
        text = response.get_data(as_text=True)
        results[path] = response.status_code, response.location
        doc = Document(text)
        tags = doc.tags
        item = config["pages"].get(path, {})
        issues = []
        excluded = eligible(path, ready, config)
        withheld = excluded in ("Policy review pending", "Noindex")
        if response.status_code != 200:
            issues.append("HTTP " + str(response.status_code))
        for name in ("title", "description", "canonical"):
            if name == "canonical" and withheld and not tags[name]:
                continue
            values = tags[name]
            if not values or not values[0].strip():
                issues.append("Missing " + name)
            elif len(values) > 1:
                issues.append("Multiple " + name)
            else:
                duplicates[(name, values[0].casefold().strip())].append(path)
        if tags["canonical"] and tags["canonical"][0] != base + item.get("canonical", path):
            issues.append("Incorrect canonical host or destination")
        noindex = any("noindex" in x for x in tags["robots"] + [response.headers.get("X-Robots-Tag", "")])
        if noindex != withheld:
            issues.append("Noindex" if noindex else "Expected noindex missing")
        if not tags["robots"]:
            issues.append("Missing meta robots")
        try:
            graph = json.loads(tags["script"][0]) if tags["script"] else {}
            errors = schema_errors(graph, text) if item.get("schema", True) and not withheld else []
        except (TypeError, AttributeError, ValueError, KeyError):
            graph, errors = {}, ["Invalid JSON-LD"]
        if errors:
            issues.append("Schema error")
        for img in doc.images:
            img.update(editable=img["src"] in assets,
                       suggestion=meta["h1"] + " — " + img["src"].split("/")[-1].split(".")[0].replace("-", " "))
        if any(img["issue"] for img in doc.images):
            issues.append("Image alt issue")
        links[path] = sorted(doc.links)
        data[path] = dict(issues=issues, images=doc.images, schema=graph, errors=errors, links=[],
                          actual=tags["canonical"], excluded=excluded)
        response.close()
        if progress:
            time.sleep(.04)

    for (name, _), paths in duplicates.items():
        if len(paths) > 1:
            for path in paths:
                data[path]["issues"].append("Duplicate " + name)
    adapter = app.url_map.bind(urlsplit(base).netloc, url_scheme="https")
    for path, report in data.items():
        for href in links[path]:
            if href.startswith(("#", "mailto:", "tel:")):
                continue
            try:
                url = urljoin(base + path, href)
                status = link_status(url, base, results, adapter, app.static_folder)
            except (ValueError, OSError):
                status = "Invalid URL"
            if status and status != "200":
                report["links"].append({"destination": href.partition("?")[0][:300], "status": status})
        if report["links"]:
            report["issues"].append("Link issue")
        if report["actual"]:
            status = link_status(report["actual"][0], base, results, adapter, app.static_folder)
            if status != "200":
                report["issues"].append("Canonical destination " + (status or "not public"))
        checks = ("HTTP", "title", "description", "canonical", "Noindex", "robots", "Schema", "Image", "Link")
        report["passed"] = [key for key in checks if not any(key.lower() in x.lower() for x in report["issues"])]
        report["score"] = round(100 * len(report["passed"]) / len(checks))
    return dict(pages=data, date=store.now(), version=config["version"], origin=base)


def start(app):
    with store.transaction() as db:
        state = store.read("scan_state", {}, db)
        if time.time() - state.get("started", 0) < (540 if state.get("running") else 30):
            raise ValueError("Scan already running or completed recently.")
        state = {"started": time.time(), "running": True, "done": 0}
        store.put("scan_state", state, db)

    def run():
        def progress(done, total):
            store.put("scan_state", dict(state, done=done, total=total))
        try:
            result = scan(app, progress)
            failed = {p: issue for p, row in result["pages"].items()
                      for issue in row["issues"] if issue.startswith("HTTP ")}
            with store.transaction() as db:
                store.put("scan", result, db)
                store.put("scan_failures", dict(origin=result["origin"], version=result["version"],
                                                paths=failed, until=time.time()+3600), db)
        except Exception:
            app.logger.exception("SEO scan failed")
            state["error"] = "Scan failed. Check application logs."
        finally:
            state["running"] = False
            store.put("scan_state", state)
    threading.Thread(target=run, name="seo-audit", daemon=True).start()
