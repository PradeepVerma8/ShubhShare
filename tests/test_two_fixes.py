"""Rendered regression checks against disposable local storage."""
import unittest
from html.parser import HTMLParser

import test_publishing
from config.seo_config import PASSPORT_PRIVACY, SEO_TOOL_PAGES


class Controls(HTMLParser):
    def __init__(self):
        super().__init__()
        self.checkboxes = []

    def handle_starttag(self, tag, attrs):
        attributes = dict(attrs)
        if tag == "input" and attributes.get("type") == "checkbox":
            self.checkboxes.append(attributes)


class PrivacyControls(unittest.TestCase):
    def setUp(self):
        site = test_publishing.PublicSite()
        self.addCleanup(site.doCleanups)
        site.setUp()
        self.client = site.client

    def test_manual_download_default(self):
        for path in ("/receive", "/connect", "/transfer/live"):
            response = self.client.get(path, base_url="https://example.org")
            self.assertEqual(response.status_code, 200)
            controls = Controls()
            controls.feed(response.text)
            choice, = [c for c in controls.checkboxes if c.get("id") in {"msAuto", "autoDownload"}]
            self.assertNotIn("checked", choice)
            self.assertEqual(choice["autocomplete"], "off")
            self.assertIn('id="' + choice["aria-describedby"] + '"', response.text)
            self.assertNotIn("adsbygoogle", response.text)
        guide = self.client.get("/guides/transfer-phone-to-laptop").text
        self.assertIn("Downloads are manual by default", guide)
        self.assertNotIn("Automatic download is on by default", guide)

    def test_passport_disclosures(self):
        pages = [slug for slug, page in SEO_TOOL_PAGES.items() if page.get("module") == "passport"]
        self.assertEqual(len(pages), 8)
        for slug in pages:
            with self.subTest(slug=slug):
                page = self.client.get("/" + slug)
                self.assertEqual(page.status_code, 200)
                self.assertIn(PASSPORT_PRIVACY, page.text)
                for phrase in ("third-party CDNs", "external host", "third-party hosts", "third-party services"):
                    self.assertNotIn(phrase, page.text)
        self.assertIn("from SHUBH SHARE", self.client.get("/guides/remove-photo-background").text)
        self.assertIn("QuickEvent tries local face matching assets", self.client.get("/privacy-policy").text)

    def test_local_model_assets(self):
        for asset in ("index.js", "utils.js", "face.tflite", "selfie.tflite",
                      "litert_wasm_compat_internal.js", "litert_wasm_compat_internal.wasm"):
            with self.client.get("/static/vendor/passport-vision/" + asset) as response:
                self.assertEqual(response.status_code, 200)
                self.assertGreater(len(response.data), 100)
                if asset.endswith(".wasm"):
                    self.assertEqual(response.mimetype, "application/wasm")
                    self.assertTrue(response.data.startswith(b"\x00asm"))
                if asset.endswith(".tflite"):
                    self.assertEqual(response.data[4:8], b"TFL3")
