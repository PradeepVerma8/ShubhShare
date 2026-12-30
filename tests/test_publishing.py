"""Local-only public content, privacy and transfer regressions."""
import gc
import io
import os
import tempfile
import unittest
import xml.etree.ElementTree as ET
from contextlib import ExitStack
from html.parser import HTMLParser
from pathlib import Path
from unittest.mock import patch
from urllib.parse import urljoin, urlsplit
from cryptography.fernet import Fernet

from config import publishing


class Page(HTMLParser):
    def __init__(self, text):
        super().__init__()
        self.ids = set()
        self.links = []
        self.footer = set()
        self.in_footer = False
        self.feed(text)

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "footer":
            self.in_footer = True
        if "id" in attrs:
            self.ids.add(attrs["id"])
        if tag in ("a", "link", "script", "img"):
            href = attrs.get("href") or attrs.get("src")
            if href:
                self.links.append(href)
                if self.in_footer:
                    self.footer.add(href)

    def handle_endtag(self, tag):
        if tag == "footer":
            self.in_footer = False


class PublicSite(unittest.TestCase):
    def setUp(self):
        stack = ExitStack()
        self.addCleanup(stack.close)
        self.root = Path(stack.enter_context(tempfile.TemporaryDirectory()))
        stack.callback(gc.collect)
        stack.enter_context(patch.dict(os.environ, {
            "PYTHON_DOTENV_DISABLED": "1", "SHUBH_TRANSFER_BACKEND": "sqlite", "APP_ENV": "development", "FLASK_SECRET_KEY": "test-only",
            "MAIL_ENABLED":"0", "SUPPORT_SECRET_KEY":"test-only", "ADSENSE_CLIENT_ID":"",
            "ADSENSE_AUTO_ADS_ENABLED":"0", "PYTHONANYWHERE_PUBLISHING":"0", "SHUBH_HTTPS_ONLY":"0",
            "DATABASE_URL": "", "QUICKEVENT_STORAGE_DIR": str(self.root), "SITE_BASE_URL": "https://example.org",
            "SEO_INDEXING_ENABLED": "1", "QUICKSHARE_PUBLIC_URL": "", "QUICKEVENT_PUBLIC_URL": "https://example.org",
            "GOOGLE_PUBLIC_REDIRECT_URI": "https://example.org/quickevent/google/callback",
            "QUICKSHARE_TUNNEL_HOST": "", "GA4_MEASUREMENT_ID": "", "CONTACT_EMAIL": "", "SUPPORT_EMAIL": "", "REPORT_EMAIL": "",
            "GOOGLE_CLIENT_ID": "test.apps.googleusercontent.com", "GOOGLE_CLIENT_SECRET": "test-only",
            "GOOGLE_REDIRECT_URI": "http://localhost/quickevent/google/callback",
            "QUICKEVENT_TOKEN_ENCRYPTION_KEY": Fernet.generate_key().decode(),
            "POLICIES_REVIEWED": "", "ADSENSE_PUBLISHER_ID": "", "ADSENSE_ENABLED": "0", "ADSENSE_VERIFICATION_ENABLED": "0", "ADSENSE_ADS_TXT_RECORD": "",
        }))
        import app
        self.mod = app
        self.app = app.app
        stack.enter_context(patch.dict(self.app.config, TESTING=True, SECRET_KEY="test-only"))
        stack.enter_context(patch.object(app, "UPLOAD_FOLDER", str(self.root / "transfer")))
        app.init_quickevent_db()
        self.client = self.app.test_client()

    def clean_page(self, response):
        self.assertEqual(response.headers.get("Referrer-Policy"), "no-referrer")
        source = response.text
        for marker in ("95 MB", "adsbygoogle", "googlesyndication.com", "googletagmanager.com", "guide-ad.js",
                       "doubleclick.net", "certified-cmp.js", "[[operator]]", "[[support-email]]", "[[date]]"):
            self.assertNotIn(marker, source)
        self.assertNotIn("google-adsense-account", response.text)

    def test_disclosure_matches_manual_gate(self):
        from config import publishing
        for enabled in (False, True):
            with patch.object(publishing, "production_origin", return_value=True), \
                    patch.object(publishing, "notice", return_value=dict(publishing.notice(), ready=True)), \
                    patch.object(publishing, "manual_configured", return_value=enabled):
                for path in ("/cookies", "/disclaimer", "/privacy-policy"):
                    response = self.client.get(path, base_url="https://example.org")
                    self.clean_page(response)
                    self.assertEqual("Advertising is off." in response.text, not enabled, path)
                    self.assertEqual("Google AdSense is configured" in response.text, enabled, path)

    def test_qr_and_guest_help(self):
        expected = {
            "one-time": "temporary-file-sharing protect-documents-online",
            "multi-action": "generate-test-qr",
            "doctor": "generate-test-qr read-qr-screenshot",
            "smart-form": "protect-documents-online",
            "smart-event": "organize-quickevent share-event-photos-privately",
            "safety-scanner": "upi-qr-safety read-qr-screenshot",
            "print-studio": "bulk-qr-labels pixels-resolution-dpi",
            "dynamic": "generate-test-qr",
            "digital-card": "generate-test-qr",
            "it-support": "bulk-qr-labels",
        }
        for mode, guides in expected.items():
            response = self.client.get("/qr/" + mode)
            for slug in guides.split():
                self.assertIn(f'href="/guides/{slug}"', response.text, mode)
                self.assertEqual(self.client.get("/guides/" + slug).status_code, 200)
            self.assertEqual('href="/guides/read-qr-screenshot"' in response.text,
                             mode in ("doctor", "safety-scanner"))
            self.clean_page(response)
        self.assertIn("Link-only invitations need no PIN", self.client.get("/about").text)
        policy = self.client.get("/privacy-policy").text
        self.assertIn("Missing-photo requests", policy)
        self.assertIn("permanent records", policy)

    def test_adsense_verification(self):
        for path in ("/", "/about", "/guides", "/quickevent", "/send", "/quickevent/admin/login"):
            with self.subTest(path=path):
                response = self.client.get(path)
                self.assertEqual(response.status_code, 200)
                self.assertNotIn("googlesyndication.com", response.text)
                self.assertNotIn("guide-unit", response.text)

    def test_routes_and_private_responses(self):
        # Exercise all registered methods against a fresh isolated guest, without
        # following external redirects or sending real credentials.
        import re
        for rule in self.app.url_map.iter_rules():
            path = re.sub(r"<[^>]+>", "invalid-sample", rule.rule)
            for method in rule.methods - {"HEAD", "OPTIONS"}:
                with self.subTest(path=path, method=method):
                    response = self.app.test_client().open(path, method=method,
                                                            base_url="https://example.org")
                    self.assertLess(response.status_code, 500)
                    if path.startswith(("/quickevent/", "/transfer/", "/download/")):
                        self.assertIn("no-store", response.cache_control.to_header())
                    response.close()

    def test_errors_security_and_pwa(self):
        from werkzeug.exceptions import default_exceptions
        from security import WindowLimits
        for code, title in self.mod.ERRORS.items():
            with self.app.test_request_context("/bad"):
                error = default_exceptions[code]()
                response = self.app.make_response(self.app.handle_http_exception(error))
                self.assertEqual(response.status_code, code)
                self.assertIn(title[0], response.get_data(as_text=True))
                self.assertIn("Back to Home", response.get_data(as_text=True))
        response = self.client.post("/quickevent/admin/login", base_url="https://example.org",
                                    headers={"Origin":"https://other.example.org"})
        self.assertEqual(response.status_code, 403)
        with patch.object(self.mod,"auth_limits", WindowLimits()):
            for _ in range(15):
                self.client.post("/quickevent/admin/login")
            response = self.client.post("/quickevent/admin/login")
            self.assertEqual(response.status_code, 429)
            self.assertEqual(response.headers["Retry-After"], "60")
        worker = self.client.get("/sw.js")
        self.assertEqual(worker.mimetype, "application/javascript")
        self.assertIn("no-store", worker.headers["Cache-Control"])
        worker.close()
        import json
        from PIL import Image
        manifest = self.client.get("/static/manifest.webmanifest")
        for icon in json.loads(manifest.data)["icons"]:
            asset = self.client.get(icon["src"])
            self.assertEqual(asset.status_code, 200)
            if icon["type"] == "image/png":
                with Image.open(io.BytesIO(asset.data)) as image:
                    self.assertEqual(icon["sizes"], "%dx%d" % image.size)
            asset.close()
        manifest.close()

    def test_public_compression_skips_private_and_ranges(self):
        import gzip
        client = self.app.test_client()
        headers = {"Accept-Encoding":"gzip"}
        for path in ("/", "/static/js/quickqr.js", "/static/css/platform.css"):
            plain = client.get(path, base_url="https://example.org")
            encoded = client.get(path, base_url="https://example.org", headers=headers)
            self.assertEqual(encoded.headers.get("Content-Encoding"), "gzip", path)
            self.assertEqual(gzip.decompress(encoded.data), plain.data)
            self.assertIn("Accept-Encoding", encoded.vary)
            plain.close()
            encoded.close()
        partial = client.get("/static/js/quickqr.js", headers={**headers, "Range":"bytes=0-2047"})
        self.assertEqual(partial.status_code, 206)
        self.assertNotIn("Content-Encoding", partial.headers)
        partial.close()
        for path in ("/send","/receive","/","/contact","/quickevent"):
            response = client.get(path, base_url="https://example.org", headers=headers)
            self.assertNotIn("Content-Encoding", response.headers)

    def test_registry_destinations(self):
        required = {"id", "name", "description", "category", "icon", "color", "public_url",
                    "keywords", "formats", "related", "seo_title", "meta_description"}
        for key, tool in self.mod.TOOLS.items():
            self.assertEqual(tool["id"], key)
            self.assertFalse(required.difference(tool), key)
            for url in {tool["route"], tool["directory_url"], tool["public_url"]}:
                with self.subTest(url=url):
                    with self.client.get(url, follow_redirects=True) as response:
                        self.assertEqual(response.status_code, 200)
                        self.assertIn("<h1", response.text)

    def test_every_public_page_link_and_asset(self):
        paths = {"/", "/quickevent", "/converter", "/passport", "/send", "/scanner", "/qr-generator", "/connect"}
        paths.update("/" + slug for slug in self.mod.SEO_INFO_PAGES)
        paths.update("/" + slug for slug in self.mod.SEO_TOOL_PAGES)
        paths.update("/guides/" + slug for slug in self.mod.SEO_GUIDES)
        pages = {}
        links = set()
        for path in sorted(paths):
            response = self.client.get(path)
            self.assertEqual(response.status_code, 200, path)
            self.clean_page(response)
            if path in ("/converter", "/passport", "/scanner", "/qr-generator"):
                self.assertIn('data-transfer-mb="10"', response.text, path)
                self.assertIn('10 MB', response.text, path)
            self.assertNotIn("100 MB", response.text, path)
            page = pages[path] = Page(response.text)
            self.assertTrue("<title>" in response.text and "<h1" in response.text, path)
            if path.strip("/") in publishing.POLICIES or path == "/" or path.startswith("/guides"):
                self.assertFalse({"/" + slug for slug in publishing.POLICIES} - page.footer, path)
            for href in page.links:
                dest = urlsplit(urljoin("https://example.org" + path, href))
                if dest.netloc == "example.org":
                    links.add((dest.path, dest.fragment))
        broken = []
        for dest, fragment in sorted(links):
            if dest == "/quickevent/google/connect":
                start = self.app.test_client().get(dest)
                self.assertEqual(start.status_code, 302)
                self.assertEqual(urlsplit(start.location).hostname, "accounts.google.com")
                continue
            if dest.startswith("/static/"):
                if not (Path(self.app.static_folder) / dest[8:]).is_file():
                    broken.append(dest)
                continue
            if dest not in pages:
                result = self.client.get(dest, follow_redirects=True)
                if result.status_code != 200:
                    broken.append((dest, result.status_code))
                pages[dest] = Page(result.text)
            if fragment and fragment not in pages[dest].ids:
                broken.append((dest, fragment))
        self.assertEqual(broken, [])
        self.assertIn("/privacy-policy#drive", pages["/quickevent"].links)
        self.assertIn("choices", pages["/cookies"].ids)

    def test_pending_and_reviewed_notices(self):
        environment = patch.dict(os.environ, APP_ENV="production")
        environment.start()
        self.addCleanup(environment.stop)
        config = patch.dict(self.app.config, TESTING=False)
        config.start()
        self.addCleanup(config.stop)
        def get(path):
            return self.client.get(path, base_url="https://example.org")
        def sitemap():
            doc = ET.fromstring(get("/sitemap.xml").data)
            return {urlsplit(n.text).path for n in doc.findall(".//{*}loc")}
        paths = {"/" + slug for slug in publishing.POLICIES}
        self.assertFalse(paths & sitemap())
        with patch.dict(os.environ, SEO_PUBLIC_NOTICES="1"):
            self.assertFalse(publishing.notice()["ready"])
            self.assertTrue(paths <= sitemap())
            for path in paths:
                response = get(path)
                self.assertEqual(response.headers["X-Robots-Tag"], "index, follow")
                self.assertIn('rel="canonical" href="https://example.org' + path + '"', response.text)
                self.assertNotIn("adsbygoogle", response.text)
            self.assertIn("noindex", get("/contact?receipt=private").headers["X-Robots-Tag"])
            self.assertIn("noindex", get("/qr/dashboard").headers["X-Robots-Tag"])
        for path in paths:
            response = get(path)
            self.assertIn("noindex", response.headers["X-Robots-Tag"])
            self.assertNotIn("mailto:", response.text)
        with patch.object(publishing, "notice", return_value=dict(publishing.notice(), ready=True)):
            public = sitemap()
            self.assertTrue(paths <= public)
            self.assertFalse({"/quickevent/dashboard", "/send", "/receive", "/connect"} & public)
            for path in paths:
                result = get(path)
                self.assertIn('rel="canonical" href="https://example.org' + path + '"', result.text)
                self.assertIn('application/ld+json', result.text)
        robots = get("/robots.txt").text
        self.assertIn("Disallow: /quickevent/media/", robots)
        self.assertIn("Sitemap: https://example.org/sitemap.xml", robots)

    def test_verification_is_separate_from_serving(self):
        os.environ.update(ADSENSE_PUBLISHER_ID='invalid"><script>', ADSENSE_SITE_READY="1",
                          ADSENSE_MANUAL_ENABLED="1", CERTIFIED_CMP_VERIFIED="1",
                          GA4_MEASUREMENT_ID="G-INVALID", ADSENSE_ADS_TXT_RECORD="bad\nline")
        self.assertFalse(publishing.publisher())
        self.assertEqual(self.client.get("/ads.txt").status_code, 404)
        for path in ("/", "/?key=test", "/send", "/connect", "/scanner", "/qr-generator", "/quickevent",
                     "/guides/transfer-phone-to-laptop", "/guides/compress-image-to-target-size",
                     "/quickevent/admin/login", "/guides/missing", "/download/missing", "/quickevent/dashboard"):
            self.clean_page(self.client.get(path))
        # Exercise template scoping without minting a publisher number.
        with patch.object(publishing, "publisher", return_value="test-marker"):
            self.clean_page(self.client.get("/"))
            os.environ["ADSENSE_VERIFICATION_ENABLED"] = "1"
            self.clean_page(self.client.get("/"))
            with patch.dict(os.environ, APP_ENV="production"), patch.dict(self.app.config, TESTING=False):
                response = self.client.get("/", base_url="https://example.org")
                self.assertEqual(response.text.count('name="google-adsense-account" content="test-marker"'), 1)
            self.clean_page(self.client.get("/guides/transfer-phone-to-laptop"))
        source = self.root / "ads.txt"
        source.write_text("# Existing seller\n# Existing seller\n", encoding="utf-8")
        self.assertEqual(publishing.ads_text(source), "# Existing seller\n")
        with patch.object(publishing, "ROOT", self.root):
            response = self.client.get("/ads.txt")
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.mimetype, "text/plain")
            self.assertEqual(response.text, "# Existing seller\n")

    # Authenticated, encrypted transfer limits and receipt tests live in test_transfer.py.

    def test_placement_requires_production_anonymous_guide_and_reviewed_adapter(self):
        # Only evaluate the server-side decision. No ad HTML or network activity.
        from flask import request, session
        slug = "transfer-phone-to-laptop"
        host = "https://example.org"
        guide = "/guides/" + slug
        facts = dict(ready=True, domain=host)

        def decision(path, personal=False, headers=None):
            with self.app.test_request_context(path, base_url=host, headers=headers):
                if personal:
                    session["receiver_token"] = "test"
                return publishing.guide_placement(self.app, request, session, facts, slug)

        with patch.dict(os.environ, APP_ENV="production", ADSENSE_ENABLED="1", ADSENSE_SITE_READY="1",
                        CERTIFIED_CMP_VERIFIED="1", ADSENSE_MANUAL_ENABLED="1",
                        ADSENSE_TRANSFER_GUIDE_SLOT="1"), patch.object(publishing, "ROOT", self.root), \
                patch.object(publishing, "publisher", return_value="test-marker"):
            self.assertIsNone(decision(guide))
            with patch.dict(self.app.config, TESTING=False):
                self.assertIsNone(decision(guide))
                bridge = self.root / "static" / publishing.CMP_ADAPTER
                bridge.parent.mkdir(parents=True)
                bridge.write_text("// Offline test", encoding="utf-8")
                self.assertEqual(decision(guide)["adapter"], publishing.CMP_ADAPTER)
                self.assertIsNone(decision(guide, personal=True))
                self.assertIsNone(decision(guide, headers={"Sec-GPC":"1"}))
                for path in ("/", guide+"?key=private", "/send", "/receive", "/quickevent",
                             "/quickevent/dashboard", "/quickevent/google/connect", "/download/sample",
                             "/guides/share-event-photos-privately", "/guides/unknown"):
                    self.assertIsNone(decision(path), path)
                for flag in ("ADSENSE_ENABLED", "ADSENSE_SITE_READY", "CERTIFIED_CMP_VERIFIED", "ADSENSE_MANUAL_ENABLED"):
                    with patch.dict(os.environ, {flag:"0"}):
                        self.assertIsNone(decision(guide))

