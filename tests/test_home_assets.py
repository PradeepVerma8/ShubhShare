"""Homepage delivery contract, including Gunicorn-style wsgi.file_wrapper."""
import gzip
import hashlib
import re
import unittest

import test_publishing


class FileWrapper:
    def __init__(self, filelike, block_size):
        self.filelike = filelike
        self.close = filelike.close

    def __iter__(self):
        return iter(lambda: self.filelike.read(8192), b"")


class HomeAssets(unittest.TestCase):
    def test_only_public_cards_are_reused(self):
        site = test_publishing.PublicSite()
        self.addCleanup(site.doCleanups)
        site.setUp()
        cards = site.mod._public_tool_cards
        cards.cache_clear()
        self.addCleanup(cards.cache_clear)
        first = site.client.get("/")
        with site.client.session_transaction() as state:
            state["fixture_marker"] = "private-marker"
        second = site.client.get("/?q=other-marker")
        self.assertEqual(first.status_code, 200)
        self.assertEqual(second.status_code, 200)
        self.assertIn("private", second.headers["Cache-Control"])
        self.assertEqual(cards.cache_info().hits, 1)
        self.assertEqual(cards.cache_info().currsize, 1)
        for page in (first, second):
            destinations = {tool["public_url"] for tool in site.mod.TOOLS.values()}
            cards = re.findall(r'class="qs-item tone-[^"]+" href="([^"]+)"', page.text)
            self.assertEqual(len(cards), len(destinations))
            self.assertSetEqual(set(cards), destinations)
            self.assertNotIn("private-marker", page.text)
        self.assertNotIn("other-marker", site.app.test_client().get("/").text)

    def test_delivery(self):
        site = test_publishing.PublicSite()
        self.addCleanup(site.doCleanups)
        site.setUp()
        client = site.client
        home = client.get("/")
        self.assertIn("no-store", home.headers["Cache-Control"])
        paths = re.findall(r'/static/(?:css|js)/home[.][a-f0-9]{16}[.](?:css|js)', home.text)
        self.assertEqual(len(paths), 2)
        for path in paths:
            with client.get(path) as plain:
                data = plain.data
                self.assertIn(hashlib.sha256(data.replace(b"\r\n", b"\n")).hexdigest()[:16], path)
                self.assertIn("immutable", plain.headers["Cache-Control"])
            with client.get(path, headers={"Accept-Encoding": "gzip"},
                            environ_overrides={"wsgi.file_wrapper": FileWrapper}) as encoded:
                self.assertEqual(gzip.decompress(encoded.data), data)
                self.assertIn("Accept-Encoding", encoded.vary)
                self.assertTrue(encoded.get_etag()[1])
                conditional = {"If-None-Match": encoded.headers["ETag"], "Accept-Encoding": "gzip"}
            with client.get(path, headers=conditional) as cached:
                self.assertEqual(cached.status_code, 304)
            with client.get(path, headers={"Range": "bytes=0-9", "Accept-Encoding": "gzip"}) as part:
                self.assertEqual(part.status_code, 206)
                self.assertEqual(part.data, data[:10])
        with client.get("/static/js/theme.js?v=3") as ordinary:
            self.assertNotIn("immutable", ordinary.headers["Cache-Control"])

    def test_workspace_delivery(self):
        site = test_publishing.PublicSite()
        self.addCleanup(site.doCleanups)
        site.setUp()
        for url, family in (("/merge-pdf", "converter"), ("/image-converter", "converter"),
                            ("/passport-size-photo-maker", "passport"), ("/scanner", "scanner"),
                            ("/qr-code-generator", "qr")):
            with self.subTest(path=url):
                html = site.client.get(url).text
                assets = re.findall(r"/static/(?:css|js)/tools-\w+[.][0-9a-f]{16}[.](?:css|js)", html)
                self.assertEqual(len(assets), 2)
                for path in assets:
                    self.assertIn("/tools-" + family + ".", path)
                    with site.client.get(path) as asset:
                        self.assertEqual(asset.status_code, 200)
                        digest = hashlib.sha256(asset.data.replace(b"\r\n", b"\n")).hexdigest()
                        self.assertIn(digest[:16], path)
                        self.assertIn("immutable", asset.headers["Cache-Control"])
                script = assets[1]
                self.assertIn('<script defer src="' + script + '" data-transfer-mb=', html)
                self.assertLess(html.index(script), html.index("/static/js/navigation.js"))
                if family in ("converter", "passport"):
                    self.assertLess(html.index("/cropper.min.js"), html.index(script))
                if family == "qr":
                    self.assertLess(html.index("/qr-code-styling.js"), html.index(script))

    def test_transfer_script_policy(self):
        site = test_publishing.PublicSite()
        self.addCleanup(site.doCleanups)
        site.setUp()
        for path in ("/send", "/receive"):
            with self.subTest(path=path):
                page = site.client.get(path, base_url="https://localhost")
                self.assertEqual(page.status_code, 200)
                self.assertIn("script-src 'self';", page.headers["Content-Security-Policy"])
                scripts = re.findall(r'<script\b[^>]*\bsrc="([^"]+)"', page.text)
                self.assertEqual(scripts[0].split("?")[0], "/static/js/transfer/session.js")
                self.assertIn("/static/js/theme.js", [s.split("?")[0] for s in scripts])
                self.assertNotIn("setQuickShareTheme", page.text)

    def test_public_compression_boundaries(self):
        site = test_publishing.PublicSite()
        self.addCleanup(site.doCleanups)
        site.setUp()
        headers = {"Accept-Encoding": "gzip"}
        for path in ("/all-tools", "/merge-pdf", "/passport", "/guides", "/how-it-works"):
            with self.subTest(path=path):
                client = site.app.test_client()
                with client.get(path, headers=headers) as response:
                    self.assertIn("no-store", response.headers["Cache-Control"])
                    self.assertIn("Accept-Encoding", response.vary)
                    self.assertEqual(gzip.decompress(response.data), client.get(path).data)
                with client.session_transaction() as state:
                    state["fixture_marker"] = "secret"
                self.assertNotIn("Content-Encoding", client.get(path, headers=headers).headers)
        for path in ("/all-tools?utm_source=a", "/contact", "/receive", "/qr-code-generator",
                     "/quickevent", "/scanner", "/merge-pdf?file=private"):
            with self.subTest(path=path):
                response = site.app.test_client().get(path, headers=headers)
                self.assertEqual(response.status_code, 200)
                self.assertNotIn("Content-Encoding", response.headers)
                self.assertIn("no-store", response.headers["Cache-Control"])

    def test_alias_metadata_prepared_once(self):
        from unittest.mock import patch
        site = test_publishing.PublicSite()
        self.addCleanup(site.doCleanups)
        site.setUp()
        for path in ("/converter", "/converter?tool=merge", "/passport", "/passport?tab=resize"):
            with self.subTest(path=path), patch.object(
                    site.mod, "_decorate_seo_page", wraps=site.mod._decorate_seo_page) as decorate:
                result = site.client.get(path)
                self.assertEqual(result.status_code, 200)
                self.assertEqual(decorate.call_count, 1)
                self.assertIn("noindex", result.headers["X-Robots-Tag"])
