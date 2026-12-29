"""Isolated owner, signed-out publication and offline provider tests."""
import os
import unittest
from unittest.mock import patch
from xml.etree import ElementTree as ET
from cryptography.fernet import Fernet
from test_publishing import PublicSite as _PublicSite
from config import seo_google as google, seo_store as store, seo_scan as audit


# Keep unittest discovery from collecting the imported test case twice.
def fixture(cls=_PublicSite):
    return cls()


del _PublicSite


class Manager(unittest.TestCase):
    base = "https://shubhshare.online"
    url = "/quickevent/admin/seo"

    def setUp(self):
        self.site = fixture()
        self.addCleanup(self.site.doCleanups)
        self.site.setUp()
        self.app = self.site.app
        self.client = self.app.test_client()
        self.enterContext(patch.dict(os.environ, PUBLIC_BASE_URL=self.base,
                                     SEO_GSC_TOKEN_KEY="", SEO_GSC_CLIENT_ID="", SEO_GSC_CLIENT_SECRET=""))
        from config import seo_manager
        self.seo = seo_manager

    def test_sitemap_reuses_supplied_registry(self):
        with self.app.test_request_context("/", base_url=self.base):
            with patch.object(self.seo, "origin", wraps=self.seo.origin) as origin:
                expected = self.seo.sitemap()
                origin.assert_called_once_with()
            pages = self.seo.registry()
            with patch.object(self.seo, "registry", side_effect=AssertionError("duplicate registry build")):
                self.assertEqual(self.seo.sitemap(pages), expected)
                self.assertEqual(self.seo.sitemap({})["count"], 0)

    def get(self, path):
        return self.client.get(path, base_url=self.base)

    def login(self):
        from quickevent_accounts import start_admin_session
        from flask import session
        with self.app.test_request_context("/", base_url=self.base):
            start_admin_session("admin")
            saved = dict(session)
        self.csrf = saved["quickevent_csrf"]
        with self.client.session_transaction(base_url=self.base) as s:
            s.update(saved)

    def post(self, action, **kwargs):
        return self.client.post(self.url+"/action", base_url=self.base,
            json=dict(action=action, version=store.config()["version"], **kwargs),
            headers={"X-CSRF-Token": self.csrf})

    def production(self):
        self.enterContext(patch.dict(os.environ, APP_ENV="production"))
        self.enterContext(patch.dict(self.app.config, TESTING=False))

    def test_owner_and_csrf(self):
        for suffix in ["", "/state", "/progress", "/callback"]:
            response = self.get(self.url+suffix)
            self.assertIn(response.status_code, [401, 302])
            self.assertIn("noindex", response.headers["X-Robots-Tag"])
        self.login()
        self.assertEqual(self.get(self.url).status_code, 200)
        self.assertTrue(self.get(self.url+"/state").json["pages"])
        self.csrf = "wrong"
        self.assertEqual(self.post("page", path="/", settings={}).status_code, 403)

    def test_publication(self):
        self.assertNotIn("<loc>", self.get("/sitemap.xml").text)
        self.assertIn("noindex", self.get("/").headers["X-Robots-Tag"])
        self.production()
        self.assertEqual(store.config()["pages"], {})
        response = self.get("/")
        self.assertEqual(response.text.count('rel="canonical" href="'+self.base+'/"'), 1)
        self.assertEqual(response.headers["X-Robots-Tag"], "index, follow")
        self.assertIn('name="robots" content="index,follow"', response.text)
        self.assertEqual(self.get("/robots.txt").text.count("Sitemap: "+self.base+"/sitemap.xml"), 1)
        xml = ET.fromstring(self.get("/sitemap.xml").data)
        paths = {n.text.removeprefix(self.base) for n in xml.findall(".//{*}loc")}
        self.assertEqual(len(paths), len(xml))
        self.assertIn("/how-it-works", paths)
        self.assertTrue({"/guides/"+x for x in self.seo.SEO_GUIDES} <= paths)
        self.assertFalse(any(x.startswith(self.seo.PRIVATE) for x in paths))
        with patch.dict(os.environ, APP_ENV="staging"):
            self.assertNotIn('rel="canonical"', self.get("/").text)
            self.assertNotIn("<loc>", self.get("/sitemap.xml").text)

    def test_history_cache_and_private_safety(self):
        self.login()
        self.assertEqual(self.post("page", path="/send", settings={"index": True}).status_code, 400)
        for bad in ["/quickevent/admin", "https://malicious.invalid/", "/?token=test"]:
            self.assertEqual(self.post("page", path="/help", settings={"canonical": bad}).status_code, 400)
        before = self.seo.sitemap()
        self.assertEqual(self.post("page", path="/help", settings={"index": False}).status_code, 200)
        self.assertEqual(self.seo.sitemap()["count"], before["count"]-1)
        self.assertEqual(self.post("restore", revision=0, path="/help").status_code, 200)
        self.assertEqual(self.seo.sitemap()["xml"], before["xml"])
        self.assertEqual(self.post("page", path="/help", settings={"title": "Test <title>", "focus": "Help"}).status_code, 200)
        self.assertIn("Test &lt;title&gt;", self.get("/help").text)
        self.assertEqual(store.read("config")["pages"]["/help"]["focus"], "Help")
        self.assertEqual(len(store.history()), 4)

    def test_rules_and_metadata(self):
        self.login()
        self.assertEqual(self.post("robots", robots="User-agent: *\nDisallow: /").status_code, 400)
        self.assertEqual(self.post("test", robots=self.seo.DEFAULT, url="/send").json["message"], "Blocked")
        self.assertEqual(self.post("test", robots=self.seo.DEFAULT, url="/help").json["message"], "Allowed")
        data = self.seo.metadata({"h1":"Public tool", "intro":"Example content"}, "/tool", {})
        self.assertIn("Public tool", data["title"])
        self.assertEqual(data["description"], "Example content")
        self.assertTrue(audit.schema_errors({}, ""))
        self.assertFalse(audit.schema_errors({"@context":"https://schema.org", "@graph":[
            {"@type":"WebSite", "name":"Website","url":self.base}]}, ""))

    def test_scan(self):
        doc = audit.Document('<img src="/static/a"><img src="/static/b" alt=""><img src="/static/c" alt="photo">')
        self.assertEqual([x["issue"] for x in doc.images], ["Missing alt", "Generic alt"])
        for path, expected in [("/unregistered-page", "404"), ("/loop", "Redirect loop"), ("/bad", "500")]:
            self.assertEqual(audit.link_status(self.base+path, self.base,
                {"/loop":(302,"/loop"), "/bad":(500,None)}, self.app.url_map.bind("shubhshare.online"),
                self.app.static_folder), expected)
        self.production()
        data = audit.scan(self.app)
        self.assertEqual(len(data["pages"]), len(self.seo.registry()))
        self.assertEqual(data["pages"]["/"]["actual"], [self.base+"/"])
        self.assertNotIn("/send", data["pages"])
        self.assertFalse(data["pages"]["/"]["errors"])

    def test_google_failure_and_grant_isolation(self):
        self.login()
        self.assertEqual(self.post("google_connect").status_code, 400)
        self.assertFalse(google.configured())
        with patch.dict(os.environ, SEO_GSC_TOKEN_KEY=Fernet.generate_key().decode(),
                        SEO_GSC_CLIENT_ID="test", SEO_GSC_CLIENT_SECRET="secret"):
            self.assertIn("webmasters.readonly", self.post("google_connect").json["redirect"])
            value = google.encrypt({"refresh":"sample-refresh-token", "write":False})
            self.assertNotIn("sample-refresh-token", value)
            store.put("grant", value)
            with patch("requests.request", side_effect=google.requests.Timeout()):
                self.assertEqual(self.post("google_properties").status_code, 400)
            self.assertEqual(self.post("google_disconnect").status_code, 200)
            self.assertIsNone(store.read("grant"))
            self.assertNotIn("sample-refresh-token", self.get(self.url+"/state").text)

    def test_social_keywords_and_public_links(self):
        self.login()
        item = dict(focus="sample", secondary="first, second", og_title="Public help",
                    og_description="Read the guide", image="/static/images/app-512.png",
                    pin=["/merge-pdf", "/split-pdf"], exclude=["/split-pdf"])
        self.assertEqual(self.post("page", path="/", settings=item).status_code, 200)
        self.assertIn('name="twitter:title" content="Public help"', self.get("/").text)
        self.assertIn('property="og:description" content="Read the guide"', self.get("/").text)
        text = self.get("/").text.partition('aria-label="Related tools and guides"')[2].partition("</nav>")[0]
        self.assertIn('href="/merge-pdf"', text)
        self.assertNotIn('href="/split-pdf"', text)
        self.assertEqual(self.post("page", path="/", settings={"image":"/uploads/sample.png"}).status_code, 400)
        self.assertEqual(self.post("page", path="/", settings={"pin":["/quickevent/admin"]}).status_code, 400)
        self.assertEqual(self.post("page", path="/", settings={"canonical":"/help"}).status_code, 400)

    def test_image_escaping_and_decorative_preservation(self):
        from flask import g, Response
        with self.app.test_request_context("/"):
            g.seo_alts = {"/static/images/app-192.png":'A "logo" <test>'}
            resp = Response('<img src="/static/images/app-192.png"><img alt="" src="/static/images/app-192.png">',
                            mimetype="text/html")
            self.seo.apply_images(resp)
            self.assertIn("&lt;test&gt;", resp.get_data(as_text=True))
            self.assertIn('<img alt=""', resp.get_data(as_text=True))

    def test_google_readonly_and_analytics(self):
        self.login()
        with patch.dict(os.environ, SEO_GSC_TOKEN_KEY=Fernet.generate_key().decode(),
                        SEO_GSC_CLIENT_ID="client", SEO_GSC_CLIENT_SECRET="test-secret"):
            import urllib.parse
            url = self.post("google_connect").json["redirect"]
            args = urllib.parse.parse_qs(urllib.parse.urlsplit(url).query)
            self.assertIn("code_challenge", args)
            with patch.object(google, "exchange", return_value={"scope": google.READ, "refresh_token": "private"}):
                self.assertIn("#connected", self.get(self.url+"/callback?code=fixture&state="+args["state"][0]).location)
            self.assertIn("#failed", self.get(self.url+"/callback?code=fixture&state="+args["state"][0]).location)
            prop = self.base+"/"
            with patch.object(google, "exchange", side_effect=[{"access_token":"value"},
                    {"siteEntry":[{"siteUrl":prop,"permissionLevel":"siteOwner"}]}]):
                self.assertEqual(self.post("google_properties").status_code, 200)
            self.assertEqual(self.post("google_select", property=prop).status_code, 200)
            with patch.object(google, "exchange", return_value={"access_token":"value"}) as api, patch.object(store, "throttle"):
                self.assertEqual(self.post("google_sync", days=7).status_code, 200)
                self.assertEqual(store.read("rank7")["current"]["total"], [])
                self.assertFalse(any(c.args[0]=="PUT" for c in api.call_args_list))
                with self.assertRaises(ValueError):
                    google.action("submit", {"confirm":True}, {"/"})
                self.assertFalse(any(c.args[0]=="PUT" for c in api.call_args_list))

    def test_revision_conflicts_and_rules_restore(self):
        self.login()
        rules = self.seo.DEFAULT.replace("Allow: /static/", "# Owner notes\nAllow: /static/")
        self.assertEqual(self.post("robots", robots=rules).status_code, 200)
        self.assertIn("Owner notes", self.get("/robots.txt").text)
        self.assertEqual(self.post("restore", only="robots", revision=0).status_code, 200)
        self.assertNotIn("Owner notes", self.get("/robots.txt").text)
        with self.assertRaises(ValueError):
            store.commit({"pages":{}}, 0, "admin", "stale")

    def test_failure_cache_and_new_guide(self):
        import time
        self.production()
        guide = next(iter(self.seo.SEO_GUIDES.values()))
        with patch.dict(self.seo.SEO_GUIDES, {"fixture-guide": dict(guide, title="Fresh guide")}):
            self.assertIn(self.base+"/guides/fixture-guide", self.get("/sitemap.xml").text)
            self.assertIn('href="'+self.base+'/guides/fixture-guide"', self.get("/guides/fixture-guide").text)
        store.put("scan_failures", dict(origin=self.base, version=0, until=time.time()+60,
                                        paths={"/help":"HTTP 500"}))
        self.assertNotIn("<loc>"+self.base+"/help</loc>", self.get("/sitemap.xml").text)
        store.put("scan_failures", {})
        self.assertIn("<loc>"+self.base+"/help</loc>", self.get("/sitemap.xml").text)



