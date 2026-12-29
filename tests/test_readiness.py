"""Offline publishing matrix. Never connect to a real seller, mailbox or CMP."""
import os
import json
import re
import unittest
import xml.etree.ElementTree as ET
from unittest.mock import patch

import test_publishing
from config import publishing


class Readiness(unittest.TestCase):
    origin = "https://xpradeepz.pythonanywhere.com"

    def setUp(self):
        self.site = site = test_publishing.PublicSite()
        self.addCleanup(site.doCleanups)
        site.setUp()
        self.env = patch.dict(os.environ, SITE_BASE_URL=self.origin, ADSENSE_ADS_TXT_ENABLED="0")
        self.env.start()
        self.addCleanup(self.env.stop)

    def get(self, path, headers=None):
        return self.site.app.test_client().get(path, base_url=self.origin, headers=headers)

    def test_seller_record_and_invalid_accounts(self):
        for value in ("", "ca-pub-"+"X"*16, "pub-"+"0"*16, "pub-1234567890123456", "pub-123"):
            with patch.dict(os.environ, ADSENSE_ADS_TXT_ENABLED="1", ADSENSE_PUBLISHER_ID=value,
                            ADSENSE_VERIFICATION_ENABLED="1"):
                self.assertEqual(self.get("/ads.txt").status_code, 404)
                self.assertNotIn("google-adsense-account", self.get("/").text)
        source = self.site.root / "ads.txt"
        source.write_text("seller.example, local, RESELLER\nseller.example,local,RESELLER # duplicate\n"
                          "google.com, pub-XXXXX, DIRECT, f08c47fec0942fa0\n")
        with patch.object(publishing,"publisher",return_value="ca-offline-marker"), \
                patch.object(publishing,"ROOT",self.site.root), \
                patch.dict(os.environ,ADSENSE_ADS_TXT_ENABLED="1"):
            response = self.get("/ads.txt")
            self.assertEqual((response.status_code,response.mimetype),(200,"text/plain"))
            self.assertEqual(response.text, "seller.example, local, RESELLER\ngoogle.com, offline-marker, DIRECT, f08c47fec0942fa0\n")
            self.assertNotIn("Set-Cookie", response.headers)

    def test_boolean_config_and_independent_seller_check(self):
        with patch.dict(os.environ, ADSENSE_VERIFICATION_ENABLED="true", ADSENSE_ENABLED="false",
                        ADSENSE_ADS_TXT_ENABLED="TRUE"), patch.object(publishing, "publisher", return_value="ca-offline"):
            self.assertEqual(publishing.verification_account(),"ca-offline")
            self.assertFalse(publishing.manual_configured())
            self.assertEqual(publishing.seller_record(),"google.com, offline, DIRECT, f08c47fec0942fa0")
            with patch.dict(os.environ, ADSENSE_ADS_TXT_RECORD="unmatched"):
                self.assertEqual(publishing.seller_record(),"")
        source = self.site.root / "ads.txt"
        source.write_text("google.com, pub-" + "0"*16 + ", RESELLER\n")
        self.assertEqual(publishing.ads_text(source),"")

    def test_parameterized_pages_and_method_errors(self):
        for path in ["/?code=sample", "/guides?token=sample", "/quickevent?invite=sample"]:
            response = self.get(path)
            self.assertIn("noindex",response.headers["X-Robots-Tag"])
            self.assertIn("private",response.headers["Cache-Control"])
        error = self.site.client.post("/guides",headers={"Accept":"text/html"})
        self.assertEqual(error.status_code,405)
        self.assertIn("GET",error.headers["Allow"])
        self.assertIn("Back to Home",error.text)

    def test_production_rendering_and_exclusions(self):
        for path in ("/privacy-policy", "/cookies"):
            notice = self.get(path).text
            self.assertIn("Advertising is off.", notice)
            self.assertRegex(notice, r"Google Analytics is (?:off|inactive)")
        bridge = self.site.root / "static" / publishing.CMP_ADAPTER
        bridge.parent.mkdir(parents=True)
        bridge.write_text("// Offline only")
        flags = dict(APP_ENV="", PYTHONANYWHERE_PUBLISHING="1", SHUBH_HTTPS_ONLY="1", ADSENSE_ENABLED="1",
                     ADSENSE_MANUAL_ENABLED="1", ADSENSE_SITE_READY="1", CERTIFIED_CMP_VERIFIED="1",
                     ADSENSE_TRANSFER_GUIDE_SLOT="1", ADSENSE_COMPRESSION_GUIDE_SLOT="2",
                     GA4_MEASUREMENT_ID="G-TESTONLY")
        guide = "/guides/transfer-phone-to-laptop"
        facts = dict(publishing.notice(), ready=True)
        with patch.dict(os.environ,flags), patch.object(publishing,"ROOT",self.site.root), \
                patch.object(publishing,"notice",return_value=facts), \
                patch.dict(self.site.app.config,TESTING=False,SESSION_COOKIE_SECURE=True,SECRET_KEY="t"*48):
            self.site.clean_page(self.get("/send"))
            self.assertNotIn("guide-ad.js",self.get(guide).text)
            with patch.object(publishing,"publisher",return_value="offline-marker"):
                for path in ("/privacy-policy", "/cookies"):
                    notice = self.get(path).text
                    self.assertIn("Google AdSense is configured for selected public guides", notice)
                    self.assertIn("Manage advertising consent", notice)
                    self.assertNotIn("Advertising is off.", notice)
                    self.assertNotRegex(notice, r"Google Analytics is (?:off|inactive)")
                    self.assertNotIn("guide-ad.js", notice)
                for slug in self.site.mod.SEO_GUIDES:
                    page = self.get("/guides/"+slug)
                    self.assertEqual(page.status_code,200)
                    self.assertEqual("guide-ad.js" in page.text,slug in publishing.MANUAL_GUIDES,slug)
                    self.assertEqual("G-TESTONLY" in page.text,slug not in publishing.MANUAL_GUIDES,slug)
                    if slug in publishing.MANUAL_GUIDES:
                        self.assertLess(page.text.index('id="guide-unit"'),page.text.index("Privacy and safety"))
                        self.assertGreater(page.text.index('id="guide-privacy"'),page.text.index("Privacy and safety"))
                    self.assertEqual(page.text.count("googlesyndication.com"), 0)
                for path in ["/", "/guides", "/guides/missing"]:
                    self.assertNotIn("G-TESTONLY",self.get(path).text)
                for key in ("Sec-GPC","DNT","Authorization","Sec-Purpose"):
                    self.site.clean_page(self.get(guide,{key:"1"}))
                for path in ["/send","/receive","/pair","/connect","/download/sample","/scanner","/qr-generator",
                             "/passport","/converter","/quickevent","/quickevent/admin/login","/quickevent/dashboard",
                             "/quickevent/photographer","/quickevent/google/callback","/quickevent/admin/support",
                             "/guides/missing",guide+"?code=private"] + ["/"+s for s in self.site.mod.SEO_TOOL_PAGES]:
                    result = self.get(path)
                    self.assertLess(result.status_code,500,path)
                    self.site.clean_page(result)
                    self.assertNotIn("G-TESTONLY",result.text)
                for slug in self.site.mod.SEO_INFO_PAGES:
                    if slug != "guides":
                        self.site.clean_page(self.get("/"+slug))
                session_client = self.site.app.test_client()
                session_client.get("/contact",base_url=self.origin)
                self.site.clean_page(session_client.get(guide,base_url=self.origin))
                with patch.dict(os.environ, ADSENSE_AUTO_ADS_ENABLED="1"):
                    self.assertNotIn("guide-ad.js",self.get(guide).text)

    def production_fixture(self):
        for patcher in (patch.dict(os.environ, APP_ENV="production"), patch.dict(self.site.app.config, TESTING=False)):
            patcher.start()
            self.addCleanup(patcher.stop)

    def test_publication_boundaries(self):
        from urllib.robotparser import RobotFileParser
        self.production_fixture()
        with patch.dict(os.environ, ADSENSE_PUBLISHER_ID="pub-9876543210987654",
                        ADSENSE_VERIFICATION_ENABLED="1", ADSENSE_ADS_TXT_ENABLED="1",
                        ADSENSE_ENABLED="0", ADSENSE_ADS_TXT_RECORD=""), patch.object(publishing, "ROOT", self.site.root):
            self.assertEqual(self.get("/").text.count('name="google-adsense-account" content="ca-pub-9876543210987654"'), 1)
            self.assertEqual(self.get("/").text.count("adsbygoogle.js"), 0)
            seller = self.get("/ads.txt")
            self.assertEqual((seller.status_code, seller.mimetype), (200, "text/plain"))
            self.assertEqual(seller.text, "google.com, pub-9876543210987654, DIRECT, f08c47fec0942fa0\n")
            for environment in ("development", "staging", "test"):
                with patch.dict(os.environ, APP_ENV=environment):
                    page = self.get("/")
                    self.assertEqual(page.headers.getlist("X-Robots-Tag"), ["noindex, nofollow"])
                    self.assertIn('name="robots" content="noindex,nofollow"', page.text)
                    self.assertNotIn('rel="canonical"', page.text)
                    self.assertNotIn("google-adsense-account", page.text)
                    self.assertNotIn("<loc>", self.get("/sitemap.xml").text)
            for origin in ("http://localhost", "https://preview.ngrok-free.dev", "https://staging.example.org"):
                page = self.site.app.test_client().get("/", base_url=origin)
                self.assertIn("noindex", page.headers["X-Robots-Tag"])
                self.assertNotIn("google-adsense-account", page.text)
                self.assertNotIn('rel="canonical"', page.text)
        tracked = self.get("/?utm_source=demo")
        self.assertIn('rel="canonical" href="' + self.origin + '/"', tracked.text)
        for path in ("/?token=private", "/quickevent?invite=private", "/send", "/receive",
                     "/converter?token=private", "/passport?email=private", "/missing-page"):
            page = self.get(path)
            self.assertEqual(page.headers.getlist("X-Robots-Tag"), ["noindex, nofollow, noarchive"], path)
            self.assertIn('name="robots" content="noindex,nofollow,noarchive"', page.text, path)
            self.assertNotIn('rel="canonical"', page.text)
        robots = RobotFileParser()
        lines = self.get("/robots.txt").text.splitlines()
        # This crawler ignores wildcard-only rules, unlike RobotFileParser.
        self.assertIn("User-agent: Mediapartners-Google", lines)
        robots.parse(lines)
        self.assertEqual(robots.site_maps(), [self.origin + "/sitemap.xml"])
        for agent in ("Googlebot", "Mediapartners-Google", "Google-Display-Ads-Bot"):
            for path in ("/", "/quickevent", "/guides", "/static/js/quickqr.js", "/static/css/style.css", "/static/images/app-192.png"):
                self.assertTrue(robots.can_fetch(agent, path), path)
            for path in ("/send", "/receive", "/pair", "/transfer/private", "/quickevent/event/private", "/quickevent/admin", "/api/private"):
                self.assertFalse(robots.can_fetch(agent, path), path)

    def test_metadata_and_public_origin(self):
        self.production_fixture()
        with patch.object(publishing,"notice",return_value=dict(publishing.notice(),ready=True)):
            sitemap = self.get("/sitemap.xml")
            self.assertEqual((sitemap.status_code, sitemap.mimetype), (200, "application/xml"))
            root = ET.fromstring(sitemap.data)
            locations = [node.text for node in root.findall(".//{*}loc")]
            self.assertEqual(len(locations),len(set(locations)))
            for path in self.site.mod.PUBLIC:
                self.assertIn(self.origin + path, locations)
            for path in ("/qr/access", "/qr/dashboard", "/qr/analytics"):
                self.assertNotIn(self.origin + path, locations)
            self.assertEqual(len(locations), 2 + len(self.site.mod.PUBLIC) + len(self.site.mod.SEO_TOOL_PAGES) +
                             len(self.site.mod.SEO_INFO_PAGES) + len(self.site.mod.SEO_GUIDES))
            titles, summaries = set(), set()
            for url in locations:
                self.assertTrue(url.startswith(self.origin+"/") and "?" not in url)
                response = self.get(url[len(self.origin):])
                self.assertEqual(response.status_code,200,url)
                self.assertEqual(response.text.count('rel="canonical"'), 1, url)
                self.assertEqual(response.headers.getlist("X-Robots-Tag"), ["index, follow"], url)
                self.assertEqual(response.text.count('name="robots"'), 1, url)
                self.assertIn('name="robots" content="index,follow', response.text, url)
                self.assertIn('rel="canonical" href="'+url+'"',response.text,url)
                self.assertEqual(response.text.count("<h1"),1,url)
                ids = re.findall(r'\sid="([^"]+)"',response.text)
                self.assertEqual(len(ids),len(set(ids)),url)
                for element in re.findall(r"<img\b[^>]*>",response.text):
                    self.assertIn("alt=",element,url)
                graph = json.loads(re.search(r'<script type="application/ld\+json">(.*?)</script>',
                                             response.text, re.S)[1])["@graph"]
                if "/guides/" in url:
                    article = next(entry for entry in graph if entry["@type"] == "Article")
                    self.assertEqual(article["mainEntityOfPage"], url)
                    self.assertTrue(any(entry["@type"]=="BreadcrumbList" for entry in graph))
                    self.assertNotIn("<h2></h2>",response.text)
                for pattern, seen in (("<title>(.*?)</title>",titles), ('name="description" content="([^"]+)"',summaries)):
                    value = re.search(pattern,response.text)[1]
                    self.assertNotIn(value,seen,url)
                    seen.add(value)
        for origin in ("https://127.0.0.1","http://localhost","https://example..org","https://foo.localhost"):
            with patch.dict(os.environ,SITE_BASE_URL=origin):
                self.assertNotIn("<loc>",self.get("/sitemap.xml").text)
                self.assertNotIn("Sitemap:",self.get("/robots.txt").text)

    def test_transfer_limits_and_operator_copy(self):
        from transfer import MAX_FILES
        for path in ("/", "/send", "/about", "/file-transfer", "/help",
                     "/guides/transfer-phone-to-laptop", "/guides/resolve-transfer-problems"):
            page = self.get(path).text
            if path == "/send":
                self.assertIn(f"up to {MAX_FILES:,} files per upload", page, path)
                self.assertNotIn('id="liveMode"', page)
                self.assertIn('id="uploadedCount"', page)
                self.assertIn('id="liveMode"', self.get("/send?mode=direct").text)
            else:
                self.assertIn(f"up to {MAX_FILES:,} files per upload", page, path)
            self.assertNotIn("transfer batches are limited to", page, path)
        self.assertIn("/contact#support-form", self.get("/about").text)
        with patch.dict(os.environ, SITE_OPERATOR="Example & Team", POLICIES_REVIEWED="0"):
            self.assertNotIn("Example &amp; Team", self.get("/about").text)
            os.environ["POLICIES_REVIEWED"] = "1"
            self.assertIn("Example &amp; Team operates SHUBH SHARE", self.get("/about").text)

    def test_public_links_and_saved_tool_presets(self):
        self.production_fixture()
        aliases = {t["route"]: t["public_url"] for t in self.site.mod.TOOLS.values()
                   if t["route"] != t["public_url"]}
        aliases["/converter?tool=pdf-merge"] = "/merge-pdf"
        for path in ("/", "/all-tools", "/guides", "/about"):
            links = set(test_publishing.Page(self.get(path).text).links)
            self.assertFalse(links.intersection(aliases), path)
        for guide in self.site.mod.SEO_GUIDES.values():
            self.assertNotIn(guide["tool_url"], aliases)
        for alias, preferred in aliases.items():
            legacy, public = self.get(alias), self.get(preferred)
            self.assertEqual(legacy.status_code, 200, alias)
            self.assertIn('rel="canonical" href="' + self.origin + preferred + '"', legacy.text, alias)
            preset = r'data-(?:qr-key|initial-tool|initial-tab)="[^"]+"'
            self.assertRegex(public.text, preset)
            self.assertEqual(re.findall(preset, legacy.text), re.findall(preset, public.text), alias)
        for tool in self.site.mod.TOOLS.values():
            if "?" in tool["public_url"]:
                page = self.get(tool["public_url"]).text
                self.assertIn('data-qr-key="' + tool["key"] + '"', page)
                self.assertNotIn('rel="canonical"', page)

    def test_guide_captures_and_how_to_sections(self):
        from PIL import Image
        from pathlib import Path
        headings=set()
        for guide in self.site.mod.SEO_GUIDES.values():
            self.assertTrue(guide["task_heading"] and guide["steps"] and guide["faqs"])
            self.assertNotIn(guide["task_heading"],headings)
            headings.add(guide["task_heading"])
            if "picture" in guide:
                file,width,height,caption=guide["picture"]
                self.assertTrue(caption)
                with Image.open(Path(self.site.app.static_folder)/"images"/"guides"/(file+".webp")) as image:
                    self.assertEqual(image.size,(width,height),file)
