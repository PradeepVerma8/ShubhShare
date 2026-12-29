"""Loopback-only, temporary HTTPS fixture for transfer_browser.cjs. Synthetic data only."""
import hashlib
import re
import io
import json
import logging
import os
from pathlib import Path
import sys
import threading

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
os.environ["PYTHON_DOTENV_DISABLED"] = "1"
from flask import request
from werkzeug.serving import make_server
from werkzeug.wrappers import Response
from test_publishing import PublicSite


def run():
    if os.environ.get("TEST_SEO_ADMIN") == "1":
        os.environ["QUICKEVENT_ADMIN_PASSWORD"] = "fixture-only-admin"
    site = PublicSite()
    site.setUp()
    app = site.app
    app.config["LEGACY_TRANSFER_FIXTURE"] = os.getenv("TEST_LEGACY_TRANSFER") == "1"

    @app.context_processor
    def local_transfer_destination():
        if request.is_secure:
            return {}
        # Exercise both configured and unconfigured HTTP visits without leaving loopback.
        target = "" if request.headers.get("X-Fixture-No-HTTPS") else local_https
        return {"transfer_origin": target}

    if os.environ.get("TEST_QR_OWNER") == "1":
        from database import connect
        from quickevent_accounts import start_session
        from flask import redirect
        with connect() as db:
            db.execute("INSERT INTO organizers VALUES(?,?,?,?,?)", ("fixture", "qr@local.invalid", "Fixture", "", 1))

        @app.get("/fixture-qr")
        def fixture_qr():
            start_session("fixture")
            return redirect("/qr/dashboard")

    local_https = ""
    if os.environ.get("TEST_LOCAL_OCR") == "1":
        os.environ["QR_OCR_DIR"] = str(Path(app.root_path) / "local/cache/ocr-test-20261218")
        from flask import send_from_directory
        @app.get("/fixture-ocr/<name>")
        def fixture_ocr(name):
            return send_from_directory(Path(app.root_path) / "local/cache/ocr-test-20261218", name)

    if os.environ.get("TEST_EVENT_GALLERY") == "1":
        from flask import redirect
        from test_quickevent import QuickEventTest
        event_fixture = QuickEventTest()
        event_fixture.setUp()
        site.addCleanup(event_fixture.doCleanups)
        @app.get("/fixture-gallery")
        def fixture_gallery():
            return redirect("/quickevent/event/" + event)

        @app.get("/fixture-empty-gallery")
        def fixture_empty_gallery():
            from quickevent_accounts import start_session
            start_session("alice")
            response = owner.post("/quickevent/events/create", headers=event_fixture.csrf(owner),
                                  data={"name":"Celebration","privacy":"link"})
            return redirect(response.location)

        @app.get("/fixture-organizer")
        def fixture_organizer():
            from quickevent_accounts import start_session
            start_session("alice")
            return redirect("/quickevent/dashboard#albums")

    if os.environ.get("TEST_PUBLIC_PAGES") == "1":
        os.environ["SUPPORT_EMAIL"] = "inbox@local.invalid"  # isolated mock below
        from unittest.mock import patch
        mock_mail = patch("config.publishing.support_email", return_value="inbox@local.invalid")
        mock_mail.start()
        site.addCleanup(mock_mail.stop)
    wire = []
    uploads = []
    log = io.StringIO()
    logging.getLogger("werkzeug").addHandler(logging.StreamHandler(log))
    app.logger.addHandler(logging.StreamHandler(log))

    @app.before_request
    def observe():
        if request.path.startswith(("/transfer/multi", "/transfer/live")):
            # MultiScan has no fixture wire audit. Avoid retaining chunks and PINs.
            return
        if request.path.startswith("/quickevent/"):
            return  # Leave raw resumable upload streams untouched.
        body = request.get_data(cache=True)
        wire.extend([request.url.encode(), str(request.headers).encode(), body])
        if request.endpoint == "upload":
            uploads.append(body)
        cookie = request.cookies.get(app.config["SESSION_COOKIE_NAME"])
        if cookie:
            wire.append(json.dumps(app.session_interface.get_signing_serializer(app).loads(cookie)).encode())

    @app.after_request
    def observe_response(response):
        wire.append(str(response.headers).encode())
        return response

    if os.environ.get("TEST_EVENT_GALLERY") == "1":
        owner = event_fixture.login("alice")
        event, album = event_fixture.create(owner, download=False)
        permission = owner.post("/quickevent/manage/event/"+event+"/edit",
                                headers=event_fixture.csrf(owner),
                                data={"name":"Wedding","ai_search":"on","face_permission":"on"})
        assert permission.status_code == 200
        for _ in range(2):
            event_fixture.upload(owner, event, album, "alice")

    class FixtureHandler(site.mod.QuickShareRequestHandler):
        def run_wsgi(self):
            # Simulate real network loss for the page AND service worker. A tab
            # network override alone can leave the worker connected.
            if os.environ.get("TEST_OFFLINE") == "1" and self.path in {
                "/help", "/image-converter", "/passport-size-photo-maker", "/qr-code-generator"
            }:
                self.close_connection = True
                return
            # Werkzeug closes every socket. The cold-cache directory sweep can
            # otherwise create thousands of short-lived TLS connections on Windows.
            # Route every request through Flask, including the normal wire audit.
            if (os.environ.get("TEST_STATIC_KEEPALIVE") == "1" and not self.close_connection
                    and self.command == "GET" and self.path.startswith("/static/")
                    and not any(h in self.headers for h in ("Content-Length", "Transfer-Encoding", "Expect"))):
                self.environ = self.make_environ()
                with Response.from_app(self.server.app, self.environ) as response:
                    self.send_response(response.status_code)
                    for name, value in response.headers:
                        self.send_header(name, value)
                    if response.content_length is None or "Transfer-Encoding" in response.headers:
                        self.send_header("Connection", "close")
                        self.close_connection = True
                    self.end_headers()
                    for chunk in response.iter_encoded():
                        self.wfile.write(chunk)
                    self.wfile.flush()
                return
            return super().run_wsgi()

    with make_server("127.0.0.1", 0, app, threaded=True, request_handler=FixtureHandler) as http, \
            make_server("127.0.0.1", 0, app, threaded=True, ssl_context="adhoc",
                     request_handler=FixtureHandler) as server:
        local_https = f"https://127.0.0.1:{server.server_port}"
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        plain = threading.Thread(target=http.serve_forever, daemon=True)
        plain.start()
        print(json.dumps([server.server_port, http.server_port]), flush=True)
        try:
            # A private test pipe, never an HTTP route. Do not print the test keys.
            for line in sys.stdin:
                if line.strip() == "stop":
                    break
                data = json.loads(line)
                if data.get("live"):
                    from transfer_live import rooms, lock
                    with lock:
                        if data.get("expire"):
                            for room in rooms.values():
                                room["expires"] = 0
                        active = len(rooms)
                    logs = log.getvalue().encode()
                    print(json.dumps({"active": active, "uploads": len(uploads),
                                      "leak": any(x.encode() in logs for x in data["markers"]),
                                      "files": sum(f.is_file() for f in (site.root / "transfer").rglob("*"))}),
                          flush=True)
                    continue
                buffers = wire + [log.getvalue().encode()]
                # Use the transfer publication lock while auditing files. The receiver
                # may still be confirming and unlinking them on another thread.
                from transfer_store import store
                with store(site.root / "transfer") as (_, root):
                    buffers.extend(p.read_bytes() for p in root.rglob("*") if p.is_file())
                assert uploads
                for payload in uploads:
                    assert b"Content-Type: application/octet-stream" in payload
                    assert bytes.fromhex("d08343a10103a1054c") in payload
                leaked = any(hashlib.sha256(match[1]).hexdigest() in data["hashes"]
                             for chunk in buffers for match in re.finditer(rb"(?=([A-Za-z0-9_-]{43}))", chunk))
                if leaked or any(value.encode() in chunk for value in data["markers"] for chunk in buffers):
                    print("FAIL", flush=True)
                else:
                    print("OK", flush=True)
        finally:
            http.shutdown()
            plain.join()
            server.shutdown()
            thread.join()
            site.doCleanups()


if __name__ == "__main__":
    run()
