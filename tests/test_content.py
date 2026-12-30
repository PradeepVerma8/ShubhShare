"""Content contracts using the disposable publishing fixture."""
import os
import unittest
from unittest.mock import patch
from xml.etree import ElementTree

import test_publishing


class Content(unittest.TestCase):
    def setUp(self):
        site = test_publishing.PublicSite()
        self.addCleanup(site.doCleanups)
        site.setUp()
        self.get = site.client.get

    def test_examples(self):
        examples = {
            "smart-form": ("training institute", "2,048 KB"),
            "doctor": ("café menu", "eight passes"),
            "safety-scanner": ("example.com.pay.invalid", "payee ID"),
            "smart-event": ("college fair", "16:00 IST"),
            "one-time": ("Collect envelope B", "two colleagues"),
            "multi-action": ("workshop menu", "1–12 actions"),
            "dynamic": ("example.com/arrival", "0 means unlimited"),
            "print-studio": ("library shelf", "210 × 297 mm"),
            "it-support": ("Paper jam", "Service history"),
            "digital-card": ("Mira Example", "contact.vcf"),
        }
        for slug, pair in examples.items():
            with self.subTest(slug=slug):
                page = self.get("/qr/" + slug)
                self.assertEqual(page.status_code, 200)
                for fragment in pair:
                    self.assertIn(fragment, page.text)
                self.assertNotRegex(page.text, r"·\s*·")
                guides = [p for p in test_publishing.Page(page.text).links if p.startswith("/guides/")]
                self.assertTrue(guides)
                for path in guides:
                    self.assertEqual(self.get(path).status_code, 200)

    def test_help_and_modes(self):
        import transfer, transfer_live, multiscan
        help_page = self.get("/help").text
        for phrase in ("Sign in with QuickEvent to save or manage hosted QR", "replace printed copies",
                       "existing printed code", "/qr/dynamic", "/qr/dashboard", "/qr-code-generator", "/qr-code-scanner"):
            self.assertIn(phrase, help_page)
        table = self.get("/how-it-works").text.split('id="transfer-modes"')[1]
        for phrase in ("Single Share", "MultiScan", "Direct Live", "WebRTC",
                       f"Pair within {transfer.PAIR_LIFETIME // 60} minutes",
                       f"{transfer.SESSION_LIFETIME // 60} minutes of inactivity",
                       f"{multiscan.JOIN_LIFE // 60} minutes from publication",
                       f"{transfer_live.GRACE} seconds"):
            self.assertIn(phrase, table)
        self.assertEqual(multiscan.MAX_LIFE, 3600)

    def test_publication(self):
        from config import publishing
        with patch.dict(os.environ, ADSENSE_VERIFICATION_ENABLED="1", ADSENSE_PUBLISHER_ID="pub-1435470932355467"), patch.object(publishing, "production_origin", return_value=True):
            home = self.get("/").text
            self.assertIn('name="google-adsense-account" content="ca-pub-1435470932355467"', home)
            self.assertNotIn("adsbygoogle.js", home)
            self.assertIn("pub-1435470932355467", self.get("/ads.txt").text)
            urls = [n.text for n in ElementTree.fromstring(self.get("/sitemap.xml").data).iter() if n.tag.endswith("}loc")]
            self.assertEqual(len(urls), len(set(urls)))
            self.assertTrue(any(url.endswith("/help") for url in urls))
            for path in ("/qr/dashboard", "/transfer/multi"):
                self.assertFalse(any(url.endswith(path) for url in urls))
                self.assertIn("noindex", self.get(path).headers.get("X-Robots-Tag", ""))
            self.assertIn('rel="canonical"', self.get("/help").text)
            self.assertIn("Advertising is off", self.get("/cookies").text)
