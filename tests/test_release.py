"""Isolated registry and production gate tests. No live connections."""
import os
import secrets
import tempfile
import unittest
from unittest.mock import patch

from config.seo_config import get_site_base_url, SEO_TOOL_PAGES
from config.tools import TOOLS, directory
from wsgi import validate


class ReleaseTest(unittest.TestCase):
    def test_registry(self):
        pages = list(directory())
        urls = {entry["url"] for entry in pages}
        self.assertEqual(len(urls), len(pages))
        for tool in TOOLS.values():
            self.assertIn(tool["directory_url"], urls)
            for field in ("name", "description", "category", "icon", "route", "keywords", "formats"):
                self.assertTrue(tool[field], (tool["key"], field))
        for action in ("merge", "split", "compress"):
            slug = action + "-pdf"
            self.assertIn("/" + slug, urls)
            self.assertEqual(SEO_TOOL_PAGES[slug]["mode"], "pdf-" + action)
            self.assertEqual(TOOLS["pdf-" + action]["route"], "/" + slug)

    def test_publish_origin(self):
        for value in ("", "https://preview.ngrok-free.dev", "https://preview.trycloudflare.com",
                      "https://localhost", "https://user@example.org", "http://example.org"):
            with patch.dict(os.environ, SITE_BASE_URL=value):
                self.assertFalse(get_site_base_url())

    def test_production_gate(self):
        origin = "https://example.org"
        with tempfile.TemporaryDirectory() as root, patch.dict(os.environ, {
            "SITE_BASE_URL":origin, "QUICKSHARE_PUBLIC_URL":origin, "QUICKEVENT_PUBLIC_URL":origin,
            "GOOGLE_PUBLIC_REDIRECT_URI":origin + "/quickevent/google/callback",
            "SHUBH_HTTPS_ONLY":"1", "APP_ENV":"production", "FLASK_SECRET_KEY":secrets.token_hex(32),
            "SHUBH_TRANSFER_DIR":root, "QUICKEVENT_STORAGE_DIR":root, "QUICKSHARE_TUNNEL_HOST":"",
            "FLASK_DEBUG":"0",
        }), patch("database.db_url") as db:
            self.assertEqual(validate(), origin)
            db.assert_called_once()
            for key in ("SITE_BASE_URL","SHUBH_HTTPS_ONLY","QUICKSHARE_PUBLIC_URL",
                        "GOOGLE_PUBLIC_REDIRECT_URI","FLASK_SECRET_KEY","SHUBH_TRANSFER_DIR"):
                with patch.dict(os.environ, {key:""}), self.assertRaises(RuntimeError):
                    validate()
