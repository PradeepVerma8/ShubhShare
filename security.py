"""Edge policy for the single-worker QuickShare deployment."""
import hashlib
import ipaddress
import json
import logging
import os
import secrets
import threading
import time
from collections import OrderedDict
from datetime import timedelta
from urllib.parse import urlsplit

from flask import abort, g, jsonify, redirect, request, session
from werkzeug.middleware.proxy_fix import ProxyFix
from werkzeug.wrappers import Response

from database import connect, db_url, production
from quickevent_accounts import csrf_token, valid_csrf


def configure_environment():
    if not production():
        return
    url = (os.getenv("PUBLIC_BASE_URL") or os.getenv("RENDER_EXTERNAL_URL") or "").strip().rstrip("/")
    parsed = urlsplit(url)
    if (parsed.scheme != "https" or not parsed.hostname or parsed.username is not None
            or parsed.path or parsed.query or parsed.fragment or parsed.hostname in {"localhost", "127.0.0.1"}
            or parsed.netloc != parsed.hostname):
        raise RuntimeError("Production requires a public HTTPS origin without a path or port")
    db_url()
    if len(os.getenv("FLASK_SECRET_KEY", "").strip()) < 32:
        raise RuntimeError("Set a unique FLASK_SECRET_KEY with at least 32 random bytes")
    from cryptography.fernet import Fernet
    key = os.getenv("QUICKEVENT_TOKEN_ENCRYPTION_KEY", "")
    try:
        Fernet(key.encode("ascii"))
    except Exception:
        raise RuntimeError("Set a persistent QUICKEVENT_TOKEN_ENCRYPTION_KEY") from None
    if key == os.getenv("FLASK_SECRET_KEY"):
        raise RuntimeError("Use separate session and token encryption keys")
    for name in ("GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"):
        if not os.getenv(name, "").strip():
            raise RuntimeError(f"Set {name} for the application OAuth client")
    if os.getenv("OAUTHLIB_INSECURE_TRANSPORT") or os.getenv("FLASK_DEBUG") in {"true", "1"}:
        raise RuntimeError("Insecure OAuth transport and debug mode are forbidden")
    os.environ.update(
        QUICKSHARE_PUBLIC_URL=url, QUICKEVENT_PUBLIC_URL=url, SITE_BASE_URL=url,
        GOOGLE_PUBLIC_REDIRECT_URI=url + "/quickevent/google/callback",
        GOOGLE_REDIRECT_URI=url + "/quickevent/google/callback",
    )


class PublicOrigin:
    """Only the canonical hostname may reach the application. Probes contain no user data."""
    def __init__(self, app, host):
        self.app = app
        self.host = host

    def __call__(self, env, start_response):
        if env.get("PATH_INFO") == "/healthz" and env.get("REQUEST_METHOD") in {"GET", "HEAD"}:
            return Response('{"status":"ok"}', mimetype="application/json",
                            headers={"Cache-Control":"no-store"})(env, start_response)
        if env.get("HTTP_HOST", "").lower() not in {self.host, self.host + ":443"}:
            return Response("Invalid host", status=400)(env, start_response)
        return self.app(env, start_response)


class WindowLimits:
    def __init__(self):
        self.entries = OrderedDict()
        self.lock = threading.Lock()

    def allowed(self, key, limit, seconds=60):
        now = time.monotonic()
        with self.lock:
            deadline, total = self.entries.get(key, (0, 0))
            if deadline <= now:
                total, deadline = 0, now + seconds
            self.entries[key] = deadline, total + 1
            self.entries.move_to_end(key)
            while len(self.entries) > 12000:
                self.entries.popitem(last=False)
            return total < limit


def _policy():
    endpoint = request.endpoint
    if endpoint in {"static", "health"}:
        return None
    if endpoint in {"quickevent_admin_login", "connect", "quickevent_unlock", "quickevent_photographer_pair"} and request.method == "POST":
        return ("authentication", 15)
    if endpoint == "google_drive.google_connect":
        return ("oauth", 15)
    if endpoint in {"sender", "scanner", "qr_generator"}:
        return ("init", 35)
    if endpoint == "quickevent_create":
        return ("events", 6)
    if endpoint in {"upload", "quickevent_upload_session"}:
        return ("uploads", 90)
    if endpoint == "ready":
        return ("readiness", 12)
    if request.method in {"POST", "PUT", "DELETE", "PATCH"}:
        return ("write", 360)
    return ("read", 720)


def _script_policy(nonce):
    script = ["'self'", f"'nonce-{nonce}'"]
    connect_to = ["'self'", "blob:"]
    supplemental = {
        "scanner": ["https://cdn.jsdelivr.net", "https://docs.opencv.org"],
        "passport": ["https://cdn.jsdelivr.net", "https://storage.googleapis.com"],
        "quickevent_gallery": ["https://cdn.jsdelivr.net", "https://unpkg.com"],
    }
    if request.endpoint == "qr_page" and (request.view_args or {}).get("slug") == "smart-form":
        script.append("'wasm-unsafe-eval'")
    if request.endpoint in supplemental:
        script += ["'wasm-unsafe-eval'"] + supplemental[request.endpoint]
        connect_to += supplemental[request.endpoint]
    if request.endpoint == "scanner":
        connect_to += ["https://tessdata.projectnaptha.com"]
    if os.getenv("GA4_MEASUREMENT_ID") and not request.path.startswith("/quickevent/"):
        script.append("https://www.googletagmanager.com")
        connect_to += ["https://*.google-analytics.com", "https://*.analytics.google.com"]
    return "; ".join((
        "default-src 'self'", "base-uri 'none'", "object-src 'none'", "frame-ancestors 'none'",
        "form-action 'self'", "script-src " + " ".join(script), "script-src-attr 'none'",
        "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob: https://*.googleusercontent.com",
        "font-src 'self' data:", "media-src 'self' blob: data:", "worker-src 'self' blob:",
        "connect-src " + " ".join(connect_to),
    ))


def install(app):
    prod = production()
    if prod:
        host = urlsplit(os.environ["QUICKSHARE_PUBLIC_URL"]).hostname
        hops = int(os.getenv("TRUSTED_PROXY_HOPS", "1"))
        if hops not in (0, 1, 2):
            raise RuntimeError("Set the exact number of trusted proxy hops")
        wrapped = ProxyFix(app.wsgi_app, x_for=hops, x_proto=hops, x_host=0, x_port=0, x_prefix=0)
        app.wsgi_app = PublicOrigin(wrapped, host)
        app.config.update(SESSION_COOKIE_NAME="__Host-quickshare", SESSION_COOKIE_SECURE=True,
                          TRUSTED_HOSTS=[host], PREFERRED_URL_SCHEME="https", DEBUG=False)
    app.config.update(MAX_FORM_PARTS=110, MAX_FORM_MEMORY_SIZE=256 * 1024,
                      PERMANENT_SESSION_LIFETIME=timedelta(hours=12), RATE_LIMIT_ENABLED=True)
    app.jinja_env.globals.update(csrf_value=csrf_token, csp_nonce=lambda: g.csp_nonce)
    limits = WindowLimits()
    app.extensions["quickshare_limits"] = limits
    audit = logging.getLogger("quickshare.audit")
    if not audit.handlers:
        audit.addHandler(logging.StreamHandler())
    audit.setLevel(logging.INFO)
    audit.propagate = False

    @app.get("/healthz")
    def health():
        return jsonify(status="ok")

    @app.get("/readyz")
    def ready():
        try:
            with connect() as db:
                db.execute("SELECT 1 FROM events LIMIT 1").fetchone()
            return jsonify(status="ready")
        except Exception:
            return jsonify(status="unavailable"), 503

    @app.before_request
    def enforce_security():
        g.csp_nonce = secrets.token_urlsafe(20)
        if prod and not request.is_secure:
            if request.method not in {"GET", "HEAD"} or request.args:
                abort(400)
            return redirect(os.environ["QUICKSHARE_PUBLIC_URL"] + request.path, 308)
        policy = _policy()
        if policy and app.config["RATE_LIMIT_ENABLED"]:
            category, maximum = policy
            try:
                address = str(ipaddress.ip_address(request.remote_addr or "127.0.0.1"))
            except ValueError:
                address = "unknown"
            if not limits.allowed((category, address), maximum):
                return jsonify(error="Too many requests. Try again in a minute."), 429, {"Retry-After":"60"}
        if request.method not in {"POST", "PUT", "DELETE", "PATCH"}:
            return
        if request.headers.get("Sec-Fetch-Site") == "cross-site":
            abort(403)
        origin = request.headers.get("Origin")
        if origin and origin != request.host_url.rstrip("/"):
            abort(403)
        endpoint = request.endpoint or ""
        binary = endpoint in {"quickevent_upload_chunk", "quickevent_upload_stream"}
        if endpoint == "upload":
            request.max_content_length = 96 * 1024**2
        elif endpoint == "qr_api.save" and request.is_json:
            request.max_content_length = 2900000
        elif endpoint == "qr_api.upload":
            request.max_content_length = 2097152
            if request.mimetype != "application/octet-stream":
                abort(415)
        elif binary:
            request.max_content_length = 8 * 1024**2 if endpoint.endswith("_chunk") else app.config["MAX_EVENT_BYTES"]
            if request.mimetype.startswith("multipart/") or request.mimetype == "application/x-www-form-urlencoded":
                abort(415)
            if not request.content_length:
                abort(411)
        else:
            request.max_content_length = 128 * 1024
            if request.mimetype.startswith("multipart/"):
                abort(415)
        if request.content_length and request.content_length > request.max_content_length:
            abort(413)
        # Invitation credentials are explicit bearer proofs, never ambient cookies.
        if endpoint == "quickevent_photographer_pair" and request.is_json:
            return
        if endpoint.startswith("quickevent_upload") and request.headers.get("X-QuickEvent-Token"):
            return  # _authorize_upload checks the token or requires the organizer's CSRF token.
        if not valid_csrf():
            abort(403)

    @app.after_request
    def secure_response(response):
        if response.mimetype == "text/html":
            response.headers["Content-Security-Policy"] = _script_policy(getattr(g, "csp_nonce", ""))
        if prod and request.is_secure:
            response.headers["Strict-Transport-Security"] = "max-age=31536000"
        response.headers["Permissions-Policy"] = "camera=(self), microphone=(), geolocation=(self)"
        if request.endpoint != "static" and (response.status_code >= 400 or request.method in {"POST", "PUT"}
                or request.endpoint == "google_drive.google_callback"):
            actor = session.get("qe_sid", "")
            audit.info(json.dumps({"action": request.endpoint or "unknown", "method": request.method,
                                   "status": response.status_code,
                                   "session": hashlib.sha256(actor.encode()).hexdigest()[:12] if actor else None}))
        return response
