
from flask import Flask, Response, abort, jsonify, redirect, render_template, request, session, url_for

import os
import socket
import re
import secrets
import gzip
from functools import lru_cache
import time
import threading
from flask import g
from dotenv import load_dotenv
from flask.sessions import SecureCookieSessionInterface
from pathlib import Path
from urllib.parse import urlsplit
from werkzeug.serving import WSGIRequestHandler
load_dotenv(Path(__file__).resolve().with_name(".env"))
import transfer
import support
from config import publishing, seo_manager as seo
from config.guides import HOME_GUIDES, article_dates, is_published
from quickevent import (
    EVENT_VIDEO_LIMIT_GB,
    init_quickevent_db,
    cleanup_expired_upload_sessions,
    quickevent_home,
    organizer_logout, guest_access,
    create_event,
    event_gallery,
    unlock_event,
    upload_media,
    serve_media,
    event_qr,
    album_qr,
    event_media_api,
    admin_login,
    admin_logout,
    quickevent_admin,
    archive_event,
    restore_event,
    delete_event,
    create_album,
    update_album,
    create_photographer_token,
    move_media,
    delete_media,
    photographer_dashboard,
    quickevent_upload_session,
    quickevent_upload_complete,
    quickevent_upload_stream,
    quickevent_upload_status,
    quickevent_upload_chunk,
    quickevent_upload_cancel,
    photographer_pair_api,
)
from google_drive import google_drive_bp
from quickevent_workspace import dashboard, workspace_bp
from security import WindowLimits
from quickevent_accounts import check_login, login_status, IDLE_SECONDS
from config.quickevent_urls import public_origin
from qr_api import api as qr_api
import qr_store
from quickevent_accounts import csrf_token as qr_csrf
from config.qr_tools import EXTRA, GROUPS, PUBLIC
from quickevent_accounts import current_organizer
from config.tools import TOOLS, MENU, QR_PAGES, directory
from config.transfer import TRANSFER_LIMIT_MB, DEFAULT_MINUTES, STORAGE_MB, transfer_origin

from config.seo_config import (
    HOME_PAGE,
    SITE_NAME,
    SEO_GUIDES,
    SEO_INFO_PAGES,
    SEO_TOOL_PAGES,
    SOCIAL_IMAGE_PATH,
    get_site_base_url,
    indexing_enabled,
)

class QuickShareApp(Flask):
    def log_exception(self, exc_info):
        # Flask's default error includes the raw path, which can contain a file name.
        self.logger.error("Unhandled %s in %s", exc_info[0].__name__, request.endpoint or "unmatched")


app = QuickShareApp(__name__)
# A running local launcher can otherwise mix old shared macros with newly edited pages.
if __name__ == "__main__" and os.getenv("APP_ENV", "development") == "development":
    app.config["TEMPLATES_AUTO_RELOAD"] = True


def _load_flask_secret():
    """Use a stable signing key so OAuth state and sessions survive restarts."""
    configured = (os.environ.get("FLASK_SECRET_KEY", "").strip()
                  or os.environ.get("QUICKSHARE_SECRET_KEY", "").strip())
    if configured:
        return configured
    secret_path = os.path.join(os.path.dirname(__file__), "quickevent-storage", "flask_secret.key")
    os.makedirs(os.path.dirname(secret_path), exist_ok=True)
    try:
        with open(secret_path, "x", encoding="ascii") as secret_file:
            secret_file.write(secrets.token_urlsafe(48))
    except FileExistsError:
        pass
    try:
        os.chmod(secret_path, 0o600)
    except OSError:
        pass
    with open(secret_path, "r", encoding="ascii") as secret_file:
        key = secret_file.read().strip()
    if len(key) < 32:
        raise RuntimeError("FLASK_SECRET_KEY or a valid quickevent-storage/flask_secret.key is required")
    return key


app.secret_key = _load_flask_secret()
init_quickevent_db()
seo.install(app)
qr_store.migrate()
app.register_blueprint(qr_api)
app.register_blueprint(google_drive_bp)
app.register_blueprint(workspace_bp)
app.register_blueprint(support.support)
app.jinja_env.globals["report_code"] = support.report_code
app.jinja_env.globals["site_name"] = SITE_NAME
app.jinja_env.globals["transfer_limit_mb"] = TRANSFER_LIMIT_MB
app.jinja_env.globals["event_video_limit_gb"] = EVENT_VIDEO_LIMIT_GB
app.jinja_env.globals["quickevent_idle_seconds"] = IDLE_SECONDS

PUBLIC_URL = public_origin() or os.environ.get(
    "QUICKSHARE_PUBLIC_URL", ""
).strip().rstrip("/")


class QuickShareSessionInterface(SecureCookieSessionInterface):
    def get_cookie_secure(self, app):
        return request.is_secure or super().get_cookie_secure(app)


class QuickShareRequestHandler(WSGIRequestHandler):
    def log_request(self, code="-", size="-"):
        # Never log raw URLs, query parameters, identifiers or upload names.
        method = getattr(self, "command", "")
        method = method if method in {"GET", "HEAD", "POST", "PUT", "OPTIONS"} else "OTHER"
        self.log("info", "%s %s", method, code)

    def log_error(self, *args):
        self.log("error", "HTTP request failed")


class QuickShareTunnel:
    def __init__(self, wsgi_app, host):
        self.wsgi_app = wsgi_app
        self.host = host.lower()

    def __call__(self, environ, start_response):
        if (
            environ.get("REMOTE_ADDR") in {"127.0.0.1", "::1"}
            and environ.get("HTTP_HOST", "").lower() in {self.host, self.host + ":443"}
            and environ.get("HTTP_X_FORWARDED_PROTO", "").rsplit(",", 1)[-1].strip() == "https"
        ):
            environ["wsgi.url_scheme"] = "https"
        return self.wsgi_app(environ, start_response)


TUNNEL_HOST = os.getenv("QUICKSHARE_TUNNEL_HOST", "").strip() or urlsplit(public_origin()).netloc
app.jinja_env.globals.update(transfer_origin=transfer_origin(), transfer_minutes=DEFAULT_MINUTES,
                             transfer_storage_mb=STORAGE_MB)
if TUNNEL_HOST:
    app.wsgi_app = QuickShareTunnel(app.wsgi_app, TUNNEL_HOST)
app.session_interface = QuickShareSessionInterface()
app.config.update(
    DEBUG=False,
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SECURE=(os.getenv("APP_ENV") == "production" or
                           os.getenv("SHUBH_HTTPS_ONLY", "").strip() == "1"),
    SESSION_COOKIE_SAMESITE="Lax",
    MAX_CONTENT_LENGTH=5 * 1024 ** 3,
    MAX_FORM_MEMORY_SIZE=512 * 1024
)


auth_limits = WindowLimits()


@app.before_request
def protect_quickevent_media_requests():
    if TUNNEL_HOST and request.host.lower() == TUNNEL_HOST.lower() and not request.is_secure:
        if request.endpoint in TRANSFER_ENDPOINTS:
            return  # The secure page clears fragments immediately and refuses HTTP.
        if request.endpoint == "google_drive.google_callback":
            return render_template(
                "quickevent_error.html", title="Restart Google sign-in",
                message="The return address must use HTTPS. Start again from the secure QuickEvent page.",
                return_url=f"https://{TUNNEL_HOST}/quickevent", return_label="Open QuickEvent",
            ), 400
        return redirect(f"https://{TUNNEL_HOST}{request.path}", code=308)
    if request.endpoint == "ads_txt":
        return
    if request.method == "POST" and request.path.strip("/") in support.FORMS:
        request.max_content_length = 64 * 1024
        if request.headers.get("Sec-Fetch-Site") in {"cross-site","same-site"}:
            abort(403)
    if request.endpoint == "google_drive.google_connect" or (
        request.method == "POST" and request.endpoint in {"quickevent_admin_login", "quickevent_photographer_pair"}
    ):
        limit = 60 if request.method == "GET" else 15
        if not auth_limits.allowed((request.endpoint, request.remote_addr), limit):
            abort(429)
    if request.endpoint == "support.inbox" and not auth_limits.allowed(("support", request.remote_addr), 60):
        abort(429)
    if (request.path.startswith("/quickevent/") or request.endpoint == "support.inbox") and request.method in (
            "POST", "PUT", "PATCH", "DELETE"):
        # Reject cross-origin browser mutations, including requests from sibling subdomains.
        # The existing organizer form tokens and photographer bearer checks still apply.
        origin = request.headers.get("Origin")
        # With Referrer-Policy no-referrer, same-origin HTML POSTs can send Origin: null.
        if origin == "null" and request.headers.get("Sec-Fetch-Site") == "same-origin":
            origin = None
        if (request.headers.get("Sec-Fetch-Site") in {"cross-site", "same-site"} or
                (origin and origin != request.host_url.rstrip("/"))):
            abort(403)
        if request.endpoint not in {"quickevent_upload_stream", "quickevent_upload_chunk"}:
            is_cover = request.path.endswith("/cover") and request.method == "PUT"
            request.max_content_length = (10 if is_cover else 1) * 1024 ** 2
        if request.mimetype.startswith("multipart/"):
            return jsonify(success=False, error="Use the resumable upload API."), 415
    if request.path.startswith("/quickevent/event/") and "/upload" in request.path:
        if request.mimetype.startswith("multipart/") or request.mimetype == "application/x-www-form-urlencoded":
            return jsonify(success=False, error="Use QuickEvent's resumable upload API."), 415

app.before_request(check_login)

FILE_EXPIRY = transfer.FILE_EXPIRY
CLEANUP_INTERVAL = 1
UPLOAD_FOLDER = os.getenv("SHUBH_TRANSFER_DIR") or os.path.join(app.root_path, "uploads")
TRANSFER_ENDPOINTS = transfer.register(app, lambda: UPLOAD_FOLDER)

PRIVATE_INDEX_PATHS = {
    "/send",
    "/receive",
    "/connect",
    "/pair",
    "/upload",
    "/confirm-download",
    "/file-status",
    "/disconnect",
    "/scanner",
    "/qr-generator",
}

PRIVATE_INDEX_PREFIXES = ("/q/", "/qr/api/", "/qr/dashboard", "/qr/analytics", "/qr/access", "/download/", "/transfer/")


def public_indexing():
    return indexing_enabled() and publishing.production_origin(app, request)


def private_page():
    if request.endpoint == "static":
        return False
    path = request.path.rstrip("/") or "/"
    return (request.endpoint == "support.inbox" or path in PRIVATE_INDEX_PATHS or path.startswith(PRIVATE_INDEX_PREFIXES)
            or path.startswith("/quickevent/") or (path == "/quickevent" and bool(session.get("qe_sid")))
            or request.method not in {"GET", "HEAD"}
            or bool(request.query_string and not tracking_only()))


def tracking_only():
    return bool(request.args) and all(key.startswith("utm_") or key in {"gclid", "fbclid"}
                                      for key in request.args)


def public_robots(enabled):
    return "index,follow" if enabled else "noindex,nofollow"

SEO_CATEGORY_SLUGS = {
    "File Transfer Tools": "file-transfer-tools",
    "Document Scanner": "document-scanner",
    "QR Code Tools": "qr-code-tools",
    "Image Tools": "image-tools",
    "PDF Tools": "pdf-tools",
    "Passport Photo Tools": "passport-photo-tools",
    "Information": "information",
    "Event Galleries": "event-galleries",
    "File Transfer Guides": "file-transfer-guides",
    "Image Guides": "image-guides",
}


def _footer_profiles():
    # Only accept HTTPS profile paths on the intended service. Drop tracking parameters.
    profiles = {
        "LinkedIn": r"linkedin\.com/in/[A-Za-z0-9_-]{3,100}",
        "GitHub": r"github\.com/[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?",
        "Instagram": r"instagram\.com/(?!.*\.\.)[A-Za-z0-9_](?:[A-Za-z0-9_.]{0,28}[A-Za-z0-9_])?",
    }
    links = {}
    for name, path in profiles.items():
        url = os.environ.get(f"QUICKSHARE_{name.upper()}_URL", "").strip().partition("?")[0]
        if re.fullmatch(r"https://(?:www\.)?" + path + r"/?", url, re.IGNORECASE | re.ASCII):
            links[name] = url
    return links


def _page_path(slug, kind=None):
    if kind == "article":
        return "/guides/" + slug
    return "/" + slug


def _build_structured_data(page, canonical_url, breadcrumbs, base_url):
    site_url = base_url + "/"
    graph = [{
        "@type": "WebSite",
        "@id": site_url + "#website",
        "name": SITE_NAME,
        "url": site_url,
    }]

    if page.get("kind") == "tool":
        graph.append({
            "@type": "WebApplication",
            "name": page["h1"],
            "url": canonical_url,
            "description": page["description"],
            "applicationCategory": "UtilitiesApplication",
            "operatingSystem": "Web",
        })
    elif page.get("kind") == "article":
        graph.append({
            "@type": "Article",
            "headline": page["h1"],
            "description": page["description"],
            "mainEntityOfPage": canonical_url,
            "image": page["og_image"],
            "dateModified": page["updated"],
            **({"datePublished": page["published"]} if page["published"] else {}),
        })
    else:
        graph.append({
            "@type": "WebPage",
            "name": page["h1"],
            "description": page["description"],
            "url": canonical_url,
        })

    if breadcrumbs:
        graph.append({
            "@type": "BreadcrumbList",
            "itemListElement": [
                {
                    "@type": "ListItem",
                    "position": position,
                    "name": crumb["label"],
                    "item": base_url + crumb["url"],
                }
                for position, crumb in enumerate(breadcrumbs, start=1)
            ],
        })

    if page.get("faqs"):
        graph.append({
            "@type": "FAQPage",
            "mainEntity": [
                {
                    "@type": "Question",
                    "name": question,
                    "acceptedAnswer": {
                        "@type": "Answer",
                        "text": answer,
                    },
                }
                for question, answer in page["faqs"]
            ],
        })

    return {"@context": "https://schema.org", "@graph": graph}


def _decorate_seo_page(slug, page, path=None, canonical_path=None):
    result = dict(page)
    page_path = path or _page_path(slug, page.get("kind"))
    canonical_path = canonical_path or page_path
    base_url = get_site_base_url()
    if page.get("kind") == "article":
        result.update(article_dates(slug, page))
    private = private_page()
    settings = seo.apply_page(result, canonical_path) if not private else {}
    enabled = public_indexing() and settings.get("index", True)
    if slug in publishing.POLICIES and not publishing.public_notice_indexing():
        enabled = False

    result["robots"] = public_robots(enabled)
    if private:
        result["robots"] = "noindex,nofollow,noarchive"
        # Saved tool presets may reference their clean public landing page.
        presets = {"/converter": {"tool"}, "/passport": {"tab"}, "/qr-generator": {"tab", "type"}}
        if request.path not in presets or set(request.args) - presets[request.path]:
            enabled = False
    result["canonical_url"] = base_url + settings.get("canonical", canonical_path) if enabled else ""
    # Allow a branded homepage preview on the configured public URL even with indexing off.
    image_origin = base_url if enabled else ""
    if not image_origin and page.get("kind") == "home" and request.is_secure:
        if request.host_url.rstrip("/") == public_origin():
            image_origin = public_origin()
    result["og_image"] = image_origin + settings.get("image", SOCIAL_IMAGE_PATH) if image_origin else ""
    result["og_type"] = "article" if page.get("kind") == "article" else "website"
    crumbs = [{"label": "Home", "url": "/"}]
    if page.get("kind") == "article":
        crumbs.append({"label": "Guides", "url": "/guides"})
    elif page.get("kind") == "tool":
        category = page["category"]
        crumbs.extend([{"label": "All Tools", "url": "/all-tools"},
                       {"label": category, "url": "/all-tools#" + SEO_CATEGORY_SLUGS[category]}])
    if page.get("kind") != "home":
        crumbs.append({"label": page["h1"], "url": canonical_path})
    result["breadcrumbs"] = crumbs if len(crumbs) > 1 else []

    related_pages = []
    for related_slug in page.get("related", []):
        # Preserve the guide > info > tool precedence without copying the catalogs.
        related = SEO_GUIDES.get(related_slug, SEO_INFO_PAGES.get(related_slug, SEO_TOOL_PAGES.get(related_slug)))
        # Merge and Split link to the compressor itself, even though the
        # compression guide now shares the tool's slug.
        if related_slug == "compress-pdf" and page.get("kind") == "tool":
            related = SEO_TOOL_PAGES[related_slug]
        if not related:
            continue
        related_pages.append({
            "title": related["h1"],
            "description": related["description"],
            "url": _page_path(related_slug, related.get("kind")),
        })
    result["related_pages"] = seo.related(canonical_path, settings, related_pages) if not private else related_pages
    result["structured_data"] = (
        _build_structured_data(result, result["canonical_url"], result["breadcrumbs"], base_url)
        if enabled and result["canonical_url"] and settings.get("schema", True)
        else None
    )
    seo.finalize(result)
    return result


def _shared_seo_page():
    path = request.path.rstrip("/") or "/"
    if path == "/":
        page = dict(HOME_PAGE)
        page.update({"kind": "home", "category": SITE_NAME})
        return _decorate_seo_page("home", page, path="/", canonical_path="/")
    if path == "/quickevent":
        page = {
            "kind": "tool",
            "category": "Event Galleries",
            "title": f"QuickEvent – Share Event Photos and Videos | {SITE_NAME}",
            "description": "Create a private event gallery with your own albums and event details. Share a guest link or QR code and choose whether to enable selfie search and downloads.",
            "h1": "QuickEvent",
            "related": [],
        }
        return _decorate_seo_page("quickevent", page, path=path, canonical_path=path)
    # Converter and passport routes already supply the selected preset as
    # seo_page. Decorating a default here would also overwrite its SEO flags.
    if path in PRIVATE_INDEX_PATHS or any(path.startswith(prefix) for prefix in PRIVATE_INDEX_PREFIXES):
        title = {
            "/send": "Send Files",
            "/receive": "Receive Files",
            "/connect": "Connect a Device",
            "/pair": "Pair a Receiving Device",
            "/scanner": "QuickScan Document Scanner",
            "/qr-generator": "QuickQR Generator and Scanner",
        }.get(path, "Temporary File Transfer")
        return {
            "title": f"{title} | {SITE_NAME}",
            "description": f"{title} on {SITE_NAME}. Open the tool in your browser to start a private session.",
            "h1": title,
            "robots": "noindex,nofollow,noarchive",
            "canonical_url": "",
            "og_type": "website",
            "og_image": "",
            "structured_data": None,
        }

    if path.startswith("/quickevent/") or request.endpoint == "support.inbox":
        label = {
            "quickevent_admin_login": "Administrator sign-in", "quickevent_admin": "Administration",
            "support.inbox": "Support tickets",
            "quickevent_dashboard": "Organizer dashboard", "quickevent_gallery": g.get("qe_gallery_title", "Event gallery"),
            "quickevent_unlock": "Guest access", "quickevent_photographer": "Photographer access",
        }.get(request.endpoint, "Event workspace")
        return dict(title=f"{label} | QuickEvent | {SITE_NAME}", h1=label, canonical_url="",
                    robots="noindex,nofollow,noarchive", description="Private QuickEvent access for authorized participants.",
                    og_type="website", og_image="", structured_data=None)
    return {
        "title": f"{SITE_NAME} Online Tools",
        "description": "Browser-based file transfer, scanning, QR, image, and passport photo tools.",
        "h1": f"{SITE_NAME} Online Tools",
        "robots": "noindex,nofollow",
        "canonical_url": "",
        "og_type": "website",
        "og_image": "",
        "structured_data": None,
    }


@lru_cache(maxsize=2)
def _menu_links(icons, visible_keys):
    # Only startup registry fields and SVGs belong here. Keep the restricted
    # transfer registry separate and render request-dependent links in site_nav.
    render = icons.module.menu_links
    registry = {key: TOOLS[key] for key in visible_keys}
    return {heading: render(keys, registry) for heading, keys in MENU.items()}


def _public_menu_links(registry):
    return _menu_links(app.jinja_env.get_template("components/ui.html"), tuple(registry))


@app.context_processor
def inject_seo_context():
    policy = publishing.notice()
    # Measurement is independent of advertising. Exclude search inputs, recent
    # tools, unknown articles and any guide with a potential advertising unit.
    slug = (request.view_args or {}).get("slug")
    public = (request.endpoint == "seo_guide" and slug in SEO_GUIDES
              and not publishing.guide_placement(app, request, session, policy, slug))
    analytics = public and publishing.production_page(app, request, session, policy)
    production_site = publishing.public_installation(app, request, policy)
    return {
        "policy": policy,
        "analytics_available": bool(production_site and publishing.analytics_id()),
        "ads_configured": production_site and publishing.manual_configured(),
        "adsense_account": publishing.verification_account() if (
            request.endpoint == "home" and publishing.production_origin(app, request)
            and not request.query_string and request.method in {"GET","HEAD"}) else "",
        "private_seo": private_page(),
        "seo_meta": _shared_seo_page(),
        "registry": {k:v for k,v in TOOLS.items() if k != "analytics"} if request.endpoint in TRANSFER_ENDPOINTS else TOOLS,
        "tool_menu": MENU,
        "public_menu_links": _public_menu_links,
        "current_key": next((k for k, t in TOOLS.items() if request.path in (t["route"], t["public_url"])), ""),
        "google_site_verification": os.environ.get("GOOGLE_SITE_VERIFICATION", "").strip(),
        "bing_site_verification": os.environ.get("BING_SITE_VERIFICATION", "").strip(),
        "ga4_measurement_id": publishing.analytics_id() if analytics else "",
        "contact_email": policy["support"],
        "footer_profiles": _footer_profiles(),
        "copyright_year": time.localtime().tm_year,
    }


def _render_tool_page(slug):
    page = SEO_TOOL_PAGES[slug]
    tool = next((item for item in TOOLS.values() if item["directory_url"] == "/" + slug), None)
    if tool:
        page = dict(page, related=tool["related"])
    seo_page = _decorate_seo_page(slug, page)
    if "/" + slug in QR_PAGES:
        return _qr_workspace(QR_PAGES["/" + slug], seo_page)
    if page["module"] == "converter":
        return render_template(
            "converter.html",
            seo_page=seo_page,
            initial_tool=page["mode"],
            initial_format=page.get("output_format", ""),
            initial_target_size=page.get("target_size", ""),
        )
    if page["module"] == "passport":
        return render_template(
            "passport.html",
            seo_page=seo_page,
            initial_tab=page["mode"],
            initial_quantity="8" if slug == "8-passport-size-photos" else "",
        )
    return render_template("seo_landing.html", seo_page=seo_page)


def _make_seo_tool_view(slug):
    def view():
        return _render_tool_page(slug)
    view.__name__ = "seo_tool_" + slug.replace("-", "_")
    return view


def _make_info_view(slug):
    def view():
        page = SEO_INFO_PAGES[slug]
        seo_page = _decorate_seo_page(slug, page)
        if slug in support.FORMS:
            return support.handle_form(slug, seo_page)
        groups = []
        if slug == "all-tools":
            items = list(directory())
            for category, anchor in SEO_CATEGORY_SLUGS.items():
                entries = [item for item in items if item["category"] == category]
                if entries:
                    groups.append(dict(label=category, slug=anchor, pages=entries))
        elif slug == "guides":
            categories = {}
            for key, guide in SEO_GUIDES.items():
                if not is_published(guide):
                    continue
                categories.setdefault(guide["category"], []).append({
                    **guide, "url": _page_path(key, "article"), **article_dates(key, guide)
                })
            groups = [{"label": label, "slug": "guides-" + str(i), "pages": pages}
                      for i, (label, pages) in enumerate(categories.items(), 1)]
        return render_template(
            "seo_landing.html",
            seo_page=seo_page,
            tool_groups=groups,
        )
    view.__name__ = "seo_info_" + slug.replace("-", "_")
    return view


@app.get("/favicon.ico")
def favicon():
    return redirect(url_for("static", filename="images/favicon.svg"))


@app.get("/sw.js")
def service_worker():
    response = app.send_static_file("sw.js")
    response.mimetype = "application/javascript"
    return response


@app.route("/ads.txt")
def ads_txt():
    content = publishing.ads_text()
    return Response(content, status=200 if content else 404, mimetype="text/plain")


@app.route("/robots.txt")
def robots_txt():
    return Response(seo.robots(public_indexing()), mimetype="text/plain")


@app.route("/sitemap.xml")
def sitemap_xml():
    if not public_indexing():
        return Response(seo.xml_bytes(()), mimetype="application/xml")
    result = seo.sitemap()
    if result["errors"]:
        return Response("Sitemap temporarily unavailable", status=503, headers={"Retry-After": "300"})
    return Response(result["xml"], mimetype="application/xml")


def get_ip():
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
        try:
            s.connect(("8.8.8.8", 80))
            return s.getsockname()[0]
        except OSError:
            return "127.0.0.1"


def cleanup():
    transfer.cleanup(UPLOAD_FOLDER)


# WSGI hosts do not start the local development worker. Purge abandoned uploads
# periodically on traffic as well as inside each transfer transaction.
_next_sweep = 0.0
_sweep_lock = threading.Lock()


@app.before_request
def hosted_cleanup():
    global _next_sweep
    if (app.testing or request.endpoint == "static" or time.monotonic() < _next_sweep
            or not _sweep_lock.acquire(blocking=False)):
        return
    try:
        if time.monotonic() >= _next_sweep:
            _next_sweep = time.monotonic() + 60
            if (Path(UPLOAD_FOLDER) / "sealed-v1").is_dir():
                cleanup()
            qr_store.cleanup()
    except Exception:
        app.logger.warning("Temporary storage cleanup deferred")
    finally:
        _sweep_lock.release()


def worker():
    next_upload_cleanup = 0
    while True:
        try:
            cleanup()
        except Exception:
            app.logger.error("Cleanup failed")

        now = time.monotonic()
        if now >= next_upload_cleanup:
            next_upload_cleanup = now + 60
            try:
                cleanup_expired_upload_sessions()
            except Exception:
                app.logger.error("QuickEvent upload cleanup failed")

        time.sleep(CLEANUP_INTERVAL)


app.add_url_rule("/quickevent", endpoint="quickevent_home", view_func=quickevent_home, strict_slashes=False)
app.add_url_rule("/quickevent/dashboard", endpoint="quickevent_dashboard", view_func=dashboard)
app.add_url_rule("/quickevent/session", endpoint="quickevent_session", view_func=login_status, methods=["GET", "POST"])
app.add_url_rule("/quickevent/logout", endpoint="quickevent_logout", view_func=organizer_logout, methods=["POST"])
app.add_url_rule("/quickevent/event/<event_id>/guests", endpoint="quickevent_guests", view_func=guest_access, methods=["POST"])
app.add_url_rule("/quickevent/events/create", endpoint="quickevent_create", view_func=create_event, methods=["POST"])
app.add_url_rule("/quickevent/event/<event_id>", endpoint="quickevent_gallery", view_func=event_gallery)
app.add_url_rule("/quickevent/event/<event_id>/unlock", endpoint="quickevent_unlock", view_func=unlock_event, methods=["POST"])
app.add_url_rule("/quickevent/event/<event_id>/upload", endpoint="quickevent_upload", view_func=upload_media, methods=["POST"])
app.add_url_rule("/quickevent/event/<event_id>/upload/session", endpoint="quickevent_upload_session", view_func=quickevent_upload_session, methods=["POST"])
app.add_url_rule("/quickevent/event/<event_id>/upload/<media_id>/complete", endpoint="quickevent_upload_complete", view_func=quickevent_upload_complete, methods=["POST"])
app.add_url_rule("/quickevent/event/<event_id>/upload/<media_id>/stream", endpoint="quickevent_upload_stream", view_func=quickevent_upload_stream, methods=["PUT"])
app.add_url_rule("/quickevent/event/<event_id>/upload/<media_id>/status", endpoint="quickevent_upload_status", view_func=quickevent_upload_status, methods=["GET"])
app.add_url_rule("/quickevent/event/<event_id>/upload/<media_id>/chunk", endpoint="quickevent_upload_chunk", view_func=quickevent_upload_chunk, methods=["PUT"])
app.add_url_rule("/quickevent/event/<event_id>/upload/<media_id>/cancel", endpoint="quickevent_upload_cancel", view_func=quickevent_upload_cancel, methods=["POST"])
app.add_url_rule("/quickevent/media/<media_id>", endpoint="quickevent_media", view_func=serve_media)
app.add_url_rule("/quickevent/event/<event_id>/qr", endpoint="quickevent_event_qr", view_func=event_qr)
app.add_url_rule("/quickevent/event/<event_id>/album/<album_id>/qr", endpoint="quickevent_album_qr", view_func=album_qr)
app.add_url_rule("/quickevent/event/<event_id>/api/media", endpoint="quickevent_media_api", view_func=event_media_api)
app.add_url_rule("/quickevent/admin/login", endpoint="quickevent_admin_login", view_func=admin_login, methods=["GET", "POST"])
app.add_url_rule("/quickevent/admin/logout", endpoint="quickevent_admin_logout", view_func=admin_logout, methods=["POST"])
app.add_url_rule("/quickevent/admin", endpoint="quickevent_admin", view_func=quickevent_admin)
app.add_url_rule("/quickevent/manage/event/<event_id>/archive", endpoint="quickevent_archive_event", view_func=archive_event, methods=["POST"])
app.add_url_rule("/quickevent/manage/event/<event_id>/restore", endpoint="quickevent_restore_event", view_func=restore_event, methods=["POST"])
app.add_url_rule("/quickevent/manage/event/<event_id>/delete", endpoint="quickevent_delete_event", view_func=delete_event, methods=["POST"])
app.add_url_rule("/quickevent/manage/event/<event_id>/album", endpoint="quickevent_create_album", view_func=create_album, methods=["POST"])
app.add_url_rule("/quickevent/manage/album/<album_id>/update", endpoint="quickevent_update_album", view_func=update_album, methods=["POST"])
app.add_url_rule("/quickevent/manage/event/<event_id>/photographer-token", endpoint="quickevent_photographer_token", view_func=create_photographer_token, methods=["POST"])
app.add_url_rule("/quickevent/manage/media/<media_id>/move", endpoint="quickevent_move_media", view_func=move_media, methods=["POST"])
app.add_url_rule("/quickevent/manage/media/<media_id>/delete", endpoint="quickevent_delete_media", view_func=delete_media, methods=["POST"])
app.add_url_rule("/quickevent/photographer", endpoint="quickevent_photographer", view_func=photographer_dashboard)
app.add_url_rule("/quickevent/api/photographer/pair", endpoint="quickevent_photographer_pair", view_func=photographer_pair_api, methods=["POST"])


@app.errorhandler(401)
def quickevent_unauthorized(error):
    if not request.path.startswith("/quickevent"):
        return error
    if request.path == "/quickevent/admin":
        return redirect(url_for("quickevent_admin_login"))
    if request.path == "/quickevent/dashboard" and request.method == "GET":
        return redirect(url_for("quickevent_home"))
    return jsonify(success=False, error="Sign in to QuickEvent first."), 401


@app.errorhandler(403)
def quickevent_forbidden(error):
    if not request.path.startswith("/quickevent"):
        return public_error(error)
    if (request.is_json or "/upload/" in request.path or "/api/" in request.path
            or request.path.startswith(("/quickevent/manage/", "/quickevent/google/"))):
        return jsonify(success=False, error="Access denied. Check your account or reload the page."), 403
    return render_template(
        "quickevent_error.html", title="QuickEvent access denied",
        message="Check your invitation or sign in with the account that owns this event.",
        return_url=url_for("quickevent_home"), return_label="Back to QuickEvent",
    ), 403


@lru_cache(maxsize=1)
def _public_tool_cards(template, icons):
    # Only the startup registry and SVG macro enter this fragment. No request
    # context, session, SEO settings or surrounding page HTML is retained.
    module = template.make_module({"tools": TOOLS, "icon": icons.module.icon}, shared=True)
    return module.cards(), module.cards(True)


@app.route("/")
def home():
    # Template identity changes when the Jinja loader reloads either file.
    get_template = app.jinja_env.get_template
    primary, extra = _public_tool_cards(
        get_template("components/home_tools.html"), get_template("components/ui.html")
    )
    guides = [
        (slug, symbol, guide, article_dates(slug, guide)["updated"])
        for slug, symbol in HOME_GUIDES
        if (guide := SEO_GUIDES.get(slug)) and is_published(guide)
    ]
    return render_template("home.html", tools=TOOLS, primary_cards=primary, extra_cards=extra,
                           featured_guides=guides)


@app.route("/how-it-works")
def how_it_works():
    page = SEO_INFO_PAGES["how-it-works"]
    featured = ("transfer-phone-to-laptop", "scans-to-pdf", "compress-image-to-target-size",
                "generate-test-qr", "create-passport-photo-sheet", "share-event-photos-privately")
    return render_template("how_it_works.html", tools=TOOLS,
                           seo_page=_decorate_seo_page("how-it-works", page, path=request.path),
                           featured=[(slug, SEO_GUIDES[slug]) for slug in featured])


@app.route("/scanner")
def scanner():
    return render_template("scanner.html")


app.jinja_env.globals.update(qr_groups=GROUPS, csrf_value=qr_csrf)


QR_OCR_FILES = ("tesseract.min.js", "worker.min.js", "tesseract-core-simd-lstm.wasm.js", "eng.traineddata.gz")


def qr_ocr_root():
    directory = os.getenv("QR_OCR_DIR", "")
    if directory and all((Path(directory) / name).is_file() for name in QR_OCR_FILES):
        return Path(directory).resolve()
    return None


@app.get("/qr/ocr/<name>")
def qr_ocr_asset(name):
    from flask import send_from_directory
    root = qr_ocr_root()
    if not root or name not in QR_OCR_FILES:
        abort(404)
    return send_from_directory(root, name, max_age=604800)


@app.get("/qr/<slug>")
@app.get("/q/<slug>")
def qr_page(slug):
    public = request.path.startswith("/q/")
    mode = "access" if public else slug
    if mode not in EXTRA and mode != "access":
        abort(404)
    meta = TOOLS[mode]["seo"] if mode in EXTRA else dict(
        kind="tool", category="QR Code Tools", h1="Shared QR", title="Shared QR | SHUBH SHARE",
        description="Review a shared code before continuing.", related=[])
    page = _decorate_seo_page(mode, meta, path=request.path)
    return render_template("qr_studio.html", mode=mode, seo_page=page, ref=slug if public else "",
                           sign_in_required=mode in ("analytics", "dashboard") and not current_organizer(),
                           local_ocr=mode == "smart-form" and bool(qr_ocr_root()))


@app.route("/qr-generator")
def qr_generator():
    tab = request.args.get("tab")
    key = {"scan": "qr-scan", "bulk": "bulk-qr"}.get(tab)
    if not key:
        candidate = "qr-" + request.args.get("type", "")
        key = candidate if candidate in TOOLS and candidate != "qr-scan" else "qr"
    tool = TOOLS[key]
    page = _decorate_seo_page(tool["public_url"].split("?")[0][1:], tool["seo"],
                              canonical_path=tool["public_url"].split("?")[0])
    page["robots"] = "noindex,nofollow,noarchive"
    if "?" in tool["public_url"]:
        page.update(h1=tool["name"], title=tool["name"] + " | " + SITE_NAME,
                    description=tool["description"], intro=tool["description"], canonical_url="",
                    structured_data=None)
        page["breadcrumbs"][-1]["label"] = tool["name"]
    return _qr_workspace(tool, page)


def _qr_workspace(tool, page):
    return render_template("qr_generator.html", seo_page=page, qr_key=tool["key"],
                           transfer_csrf=transfer.csrf() if request.is_secure else "")


@app.route("/converter")
def converter():
    mode = request.args.get("tool", "image")
    tool = next((TOOLS[key] for key in MENU["Image tools"] + MENU["PDF tools"]
                 if TOOLS[key]["seo"].get("mode") == mode and mode), TOOLS["image-converter"])
    page = _decorate_seo_page(tool["public_url"][1:], tool["seo"])
    return render_template("converter.html", seo_page=page, initial_tool=tool["seo"]["mode"])


@app.route("/passport")
def passport():
    tab = request.args.get("tab", "passport")
    tool = next((TOOLS[key] for key in MENU["Passport tools"] if TOOLS[key]["seo"]["mode"] == tab), TOOLS["photo"])
    page = _decorate_seo_page(tool["public_url"][1:], tool["seo"])
    return render_template("passport.html", seo_page=page, initial_tab=tool["seo"]["mode"])


@app.route("/guides/<slug>")
def seo_guide(slug):
    page = SEO_GUIDES.get(slug)
    if not page or not is_published(page):
        abort(404)
    return render_template(
        "seo_landing.html",
        seo_page=_decorate_seo_page(slug, page),
        placement=publishing.guide_placement(app, request, session, publishing.notice(), slug),
    )


for seo_slug in SEO_TOOL_PAGES:
    app.add_url_rule(
        "/" + seo_slug,
        endpoint="seo_tool_" + seo_slug.replace("-", "_"),
        view_func=_make_seo_tool_view(seo_slug),
    )

for seo_slug in SEO_INFO_PAGES:
    if seo_slug == "how-it-works":
        continue  # Dedicated interactive guide template above.
    app.add_url_rule(
        "/" + seo_slug,
        endpoint="seo_info_" + seo_slug.replace("-", "_"),
        view_func=_make_info_view(seo_slug),
        methods=["GET", "POST"] if seo_slug in support.FORMS else ["GET"],
    )


ERRORS = {
    405: ("Method not allowed", "Open the page using the site navigation and use its form to submit a request."),
    400: ("Bad request", "Check the address and the information you entered, then try again."),
    403: ("Access denied", "Check your permissions or ask for a fresh invitation."),
    404: ("Page not found", "Check the address or choose a tool from the directory."),
    413: ("File too large", "Choose a smaller file or split your selection into smaller batches."),
    429: ("Too many requests", "Wait a minute before trying again."),
    500: ("Page unavailable", "Something went wrong. Please try again in a moment."),
    503: ("Service unavailable", "We could not confirm this request. Keep your original and try again later."),
    409: ("Review required", "The record changed or needs review. Reload and check the current status."),
}


@app.errorhandler(400)
@app.errorhandler(404)
@app.errorhandler(405)
@app.errorhandler(413)
@app.errorhandler(429)
@app.errorhandler(409)
@app.errorhandler(503)
@app.errorhandler(500)
def public_error(error):
    code = error.code
    title, message = ERRORS[code]
    headers = {}
    if code == 405 and error.valid_methods:
        headers["Allow"] = ", ".join(error.valid_methods)
    if code == 429 and getattr(error, "retry_after", None) == 900:
        headers["Retry-After"] = "900"
        message = "Too many support requests. Please wait 15 minutes before submitting again."
    if request.endpoint == "upload" and code == 413:
        message = "The transfer request was too large. Refresh Send files and try again."
    api = (request.is_json or request.path.startswith(("/static/", "/transfer/", "/download/"))
           or "/api/" in request.path or "/upload/" in request.path or "/media/" in request.path
           or request.endpoint in TRANSFER_ENDPOINTS and request.endpoint not in {"sender", "receive", "connect", "pair"}
           or (request.method not in {"GET", "HEAD"} and not request.accept_mimetypes.accept_html))
    if api:
        return jsonify(success=False, error=message), code, headers
    return render_template("status.html", status=code, heading=title, message=message), code, headers


@lru_cache(maxsize=48)
def _asset_gzip(filename, version):
    # Flask has already validated and opened this public asset. Invalidate by
    # its send_file ETag on each edit. Never cache a document or a session.
    return gzip.compress(Path(filename).read_bytes(), compresslevel=5, mtime=0)


def compress_public(response):
    asset = request.endpoint == "static" and response.mimetype in {
        "text/css", "application/javascript", "text/javascript", "image/svg+xml"
    }
    # Only anonymous, clean URLs with public, token-free markup. In particular
    # exclude QR workspaces, support forms, transfer pages and event sessions.
    endpoint = request.endpoint or ""
    public_html = (
        response.mimetype == "text/html" and not request.query_string and not session
        and not response.cache_control.private and "Set-Cookie" not in response.headers
        and (endpoint in {"home", "how_it_works", "seo_guide", "converter", "passport"}
             or endpoint.startswith("seo_info_") and request.path.strip("/") not in support.FORMS
             or endpoint.startswith("seo_tool_") and request.path not in QR_PAGES)
    )
    if not (asset or public_html) or response.status_code not in (200, 304):
        return
    response.vary.add("Accept-Encoding")
    if (request.method != "GET" or response.status_code != 200 or request.headers.get("Range")
            or "Content-Encoding" in response.headers or not request.accept_encodings["gzip"]
            or not 1024 <= (response.content_length or 0) <= 2 * 1024 ** 2):
        return
    if asset:
        etag, _ = response.get_etag()
        file = getattr(response.response, "file", None)
        # Gunicorn wraps send_file streams in FileWrapper.filelike.
        if file is None:
            file = getattr(response.response, "filelike", None)
        filename = getattr(file, "name", None)
        if not etag or not isinstance(filename, str):
            return
        try:
            payload = _asset_gzip(filename, etag)
        except OSError:
            return
        response.response.close()
        response.direct_passthrough = False
        response.set_etag(etag, weak=True)
    else:
        payload = gzip.compress(response.get_data(), compresslevel=5, mtime=0)
    response.set_data(payload)
    response.headers["Content-Encoding"] = "gzip"


@app.after_request
def security_headers(response):
    response.headers.update({
        "X-Content-Type-Options": "nosniff",
        "X-Frame-Options": "DENY",
        "Referrer-Policy": "no-referrer",
        "Cache-Control": "no-store, no-transform"
    })

    if request.is_secure and app.config["SESSION_COOKIE_SECURE"]:
        response.headers["Strict-Transport-Security"] = "max-age=31536000"
    if response.status_code == 429:
        response.headers.setdefault("Retry-After", "300" if request.endpoint in {"connect", "quickevent_unlock"} else "60")
    response.headers["Permissions-Policy"] = "camera=(self), microphone=(), geolocation=(self)"
    path = request.path.rstrip("/") or "/"
    is_private = private_page()
    notice_excluded = path.strip("/") in publishing.POLICIES and not publishing.public_notice_indexing()
    if request.path.strip("/") in support.FORMS:
        response.headers["Cache-Control"] = "private, no-store, no-transform"
        if request.method == "POST" or getattr(request, "ticket_receipt", False):
            is_private = True
    if request.endpoint != "static" and response.mimetype == "text/html":
        response.headers.setdefault("Content-Security-Policy", "base-uri 'none'; frame-ancestors 'none'; object-src 'none'")
    if request.query_string and response.mimetype == "text/html":
        response.headers["Cache-Control"] = "private, no-store, no-transform"
    if is_private or response.status_code >= 400:
        response.headers["X-Robots-Tag"] = "noindex, nofollow, noarchive"
        response.headers["Cache-Control"] = "private, no-store, no-transform"
    elif response.mimetype == "text/html" or not public_indexing():
        endpoint = request.endpoint or ""
        public = (path in PUBLIC or endpoint in {"home", "quickevent_home", "seo_guide", "converter", "passport", "how_it_works"}
                  or endpoint.startswith(("seo_tool_", "seo_info_")))
        enabled = public and not g.get("seo_noindex") and response.status_code == 200 and not notice_excluded and public_indexing()
        response.headers["X-Robots-Tag"] = public_robots(enabled).replace(",", ", ")

    if request.endpoint == "static" and response.status_code in (200, 206, 304):
        long_lived = request.path.startswith(("/static/vendor/", "/static/quickevent/"))
        response.headers["Cache-Control"] = "public, max-age=604800" if long_lived else "public, max-age=300"

        if re.fullmatch(r"/static/(css|js)/(?:home|tools-[a-z]+)[.][0-9a-f]{16}[.]\1", request.path):
            response.headers["Cache-Control"] = "public, max-age=31536000, immutable"

    seo.apply_images(response)
    compress_public(response)
    return response


if __name__ == "__main__":
    threading.Thread(
        target=worker,
        daemon=True
    ).start()

    print("\n====================================")
    print(f"         {SITE_NAME} SERVER")
    print("====================================")
    print("Laptop: http://127.0.0.1:5000")
    bind_host = "127.0.0.1" if TUNNEL_HOST else os.environ.get("QUICKSHARE_BIND_HOST", "0.0.0.0")
    if bind_host == "0.0.0.0":
        print(f"Local Network: http://{get_ip()}:5000")

    if PUBLIC_URL:
        print(f"Configured public URL (availability unverified): {PUBLIC_URL}")
        if TUNNEL_HOST:
            print("For public access, run Start_Public_QuickShare.bat and keep it open.")
    else:
        print("Mode: LOCAL")
    print("File transfers require HTTPS.")

    print(f"Uploaded copies are removed on download confirmation, cancellation or after {transfer.SESSION_LIFETIME // 60} idle minutes.")
    print(f"Encrypted transfer parts: {transfer.PART_BYTES // 1024**2} MiB plus overhead")
    print(f"Disk space reserved: {transfer.DISK_RESERVE // 1024**3} GiB")
    print("====================================\n")

    app.run(
        host=bind_host,
        port=5000,
        debug=False,
        threaded=True,
        request_handler=QuickShareRequestHandler,
    )
