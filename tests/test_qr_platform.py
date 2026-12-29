import io
import time
import unittest
from concurrent.futures import ThreadPoolExecutor
from unittest.mock import patch
from PIL import Image
import test_publishing
from database import connect
import qr_store
import qr_api


class QRPlatform(unittest.TestCase):
    def setUp(self):
        self.site = test_publishing.PublicSite()
        self.addCleanup(self.site.doCleanups)
        self.site.setUp()
        qr_store.migrate()
        qr_store.migrate()
        self.app = self.site.app
        self.origin = "https://example.org"
        self.user = "alpha"
        with connect() as db:
            for uid in ("alpha", "beta"):
                db.execute("INSERT INTO organizers VALUES(?,?,?,?,?)", (uid, uid+"@example.org", uid, "", 1))
        mock = patch.object(qr_api, "require_organizer", side_effect=lambda: self.user)
        mock.start()
        self.addCleanup(mock.stop)

    def post(self, endpoint, code=200, raw=None, **data):
        c = self.app.test_client()
        page = c.get("/qr/access", base_url=self.origin)
        import re
        csrf = re.search('name="qr-csrf" content="([^"]+)',page.text)[1]
        headers = {"X-CSRF-Token":csrf}
        if raw:
            headers.update({"X-QR-Code":data["token"], "X-QR-Slot":str(data["slot"])})
            args = dict(data=raw, content_type="application/octet-stream")
        else:
            args = dict(json=data)
        r = c.post("/qr/api/"+endpoint, base_url=self.origin, headers=headers, **args)
        if code:
            self.assertEqual(r.status_code, code, r.data[:250])
        else:
            return r.status_code
        return r.json if r.is_json else r.data

    def test_routes(self):
        for key in self.site.mod.EXTRA:
            r = self.site.client.get("/qr/"+key, base_url=self.origin)
            self.assertEqual(r.status_code, 200, key)
        self.assertEqual(self.site.client.post("/qr/api/save",base_url=self.origin,json={}).status_code,403)
        with patch.object(qr_api,"require_organizer",__import__("quickevent_accounts").require_organizer):
            self.post("manage",401,action="list")

    def test_dynamic(self):
        args = dict(kind="dynamic", title="Menu", url="https://example.org/")
        key = self.post("save",**args)["id"]
        self.post("save",id=key,**dict(args,url="https://example.com"))
        self.assertEqual(self.post("open",id=key,action="visit")["url"],"https://example.com")
        self.assertEqual(len(self.post("manage",action="details",id=key)["versions"]),2)
        self.post("save",400,**dict(args,url="https://bad@evil.example"))
        period=dict(start=int(time.time())-60,end=int(time.time())+60)
        self.assertEqual(self.post("stats",**period)["rows"][0]["total"],1)
        self.user="beta"
        self.post("manage",404,action="delete",id=key)
        self.assertEqual(self.post("stats",**period)["rows"],[])
        self.user="alpha"
        self.post("manage",action="pause",id=key)
        self.post("open",410,id=key)
        self.post("manage",action="resume",id=key)
        self.post("save",id=key,expires=int(time.time())+30,**args)
        with patch.object(qr_api,"now",return_value=int(time.time())+31):
            self.post("open",410,id=key)

    def test_schedule_and_cap(self):
        obj = self.post("save", kind="dynamic",title="Shop",url="https://example.org",cap=2,
                        switch=300,later="https://example.org/menu",
                        schedule=[dict(at=600,url="https://example.org/dinner")])
        with patch.object(qr_api, "now", return_value=400):
            self.assertEqual(self.post("open",id=obj["id"])["url"],"https://example.org/menu")
        with patch.object(qr_api, "now", return_value=601):
            self.assertEqual(self.post("open",id=obj["id"])["url"],"https://example.org/dinner")
        self.post("open",410,id=obj["id"])

    def test_deep_destinations(self):
        url = "https://example.org/menu?q=1#today"
        args = dict(kind="dynamic", title="Menu", url=url, later=url, switch=300)
        for bad in ("http://example.org", "invalid demo", "https://user:pass@example.org",
                    "https://-bad.example", url+"\n", "https://example.org:", "https://example.org/%0d"):
            for key in ("fallback", "later", "url"):
                self.post("save", 400, **dict(args, **{key: bad}))
            self.post("save", 400, **args, schedule=[dict(at=500, url=bad)])
        result = self.post("save", **args)
        self.assertEqual(self.post("open", id=result["id"])["url"], url)

    def test_deep_private_limits(self):
        args = dict(kind="one-time", title="Preview limits", message="sample", minutes=15, cap=5)
        for key, values in (("cap", (0, 21)), ("minutes", (0, 1441)), ("pin", ("1", "1234567890123")), ("message", ("",))):
            for value in values:
                self.post("save", 400, **dict(args, **{key: value}))
        result = self.post("save", **args)
        with connect() as db:
            row = db.execute("SELECT cap, expires-created FROM qr_records WHERE id=?", (result["id"],)).fetchone()
            self.assertEqual((row[0], row[1]), (5, 900))
        for _ in range(5):
            self.post("open", token=result["token"], action="reveal")
        self.post("open", 410, token=result["token"], action="reveal")

    def test_once(self):
        result=self.post("save",kind="one-time",title="Private",message="Only once")
        token=result["token"]
        self.post("open",410,id=result["id"])
        self.assertNotIn("message",self.post("open",token=token))
        with ThreadPoolExecutor(4) as pool:
            codes=list(pool.map(lambda _: self.post("open",0,token=token,action="reveal"),range(4)))
        self.assertEqual(sorted(codes),[200,410,410,410])
        with connect() as db:
            self.assertEqual(db.execute("SELECT config FROM qr_records WHERE id=?",(result["id"],)).fetchone()[0],"{}")

    def test_limited_file_and_pin(self):
        import base64
        from pypdf import PdfWriter
        writer = PdfWriter()
        writer.add_blank_page(width=160, height=100)
        data = io.BytesIO()
        writer.write(data)
        encoded = base64.b64encode(data.getvalue()).decode()
        form = self.post("save", kind="one-time", title="Ticket", attachment=encoded, format="PDF", pin="4571")
        args = dict(token=form["token"], action="reveal")
        self.post("open", 403, **args, pin="7890")
        self.assertEqual(self.post("open", **args, pin="4571"), data.getvalue())
        self.post("open", 410, **args, pin="4571")
        self.post("save", 400, kind="one-time", title="Wrong type", attachment=encoded, format="PNG")

    def test_private_requests(self):
        with connect() as db:
            db.execute("INSERT INTO events(id,name,created_at,owner_id) VALUES('test','Sample','2026','alpha')")
        key = self.post("save", kind="smart-event", title="Stage", event="test", day=10, start=20, end=30,
                        override="During", **{s:s for s in qr_api.STAGES})["id"]
        args = dict(id=key, action="photo", category="Family", approximate="17:00")
        self.post("open",403,**args)
        with patch("quickevent._check_guest_pin",return_value=True):
            self.post("open",**args)
        photo = self.post("manage",action="details",id=key)["photos"][0]
        self.post("manage",action="photo-status",photo=photo["id"],status="Completed",id=key)
        self.assertNotIn("photos",self.post("open",id=key))
        self.user="beta"
        self.post("manage",404,action="details",id=key)

    def test_format_specific_rules(self):
        from qr_validation import requirements
        photo = dict(name="Photo", format="JPEG", min=10, max=50, width=200, height=230, pages=0)
        sheet = dict(name="Marksheet", format="PDF", min=0, max=200, pages=2, width=-1, height=9000)
        image_rule, pdf_rule = requirements([photo, sheet])
        self.assertEqual((image_rule["width"], image_rule["height"]), (200, 230))
        self.assertEqual((pdf_rule["width"], pdf_rule["height"], pdf_rule["pages"]), (0, 0, 2))
        for invalid in (dict(photo, min=51), dict(photo, format="BMP"), dict(sheet, pages=31),
                        dict(photo, max=2049), dict(photo, width=-1)):
            self.post("save", 400, kind="smart-form", title="Desk", rows=[invalid])

    def test_form(self):
        rule=dict(name="Photo",format="PNG",width=20,max=100)
        form=self.post("save",kind="smart-form",title="Desk",rows=[rule,rule])
        token,key=form["token"],form["id"]
        self.post("document",400,raw=b"bad",token=token,slot=0)
        buf=io.BytesIO()
        Image.new("RGB",(20,10),"blue").save(buf,"PNG")
        for i in (0,1):
            self.post("document",raw=buf.getvalue(),token=token,slot=i)
        self.post("manage",action="approve",id=key,version=1,slot=0)
        self.post("manage",action="correct",id=key,version=1,slot=1,feedback="Please rotate")
        self.post("document",400,raw=buf.getvalue(),token=token,slot=0)
        self.post("document",raw=buf.getvalue(),token=token,slot=1)
        docs=self.post("open",token=token)["docs"]
        self.assertEqual((docs[0]["status"],docs[1]["version"]),("Approved",2))
        self.assertEqual(self.post("manage",action="download",id=key,version=2,slot=1),buf.getvalue())
        with patch.object(qr_api,"now",return_value=int(time.time())+2000):
            self.post("open",410,token=token)
        with patch("qr_store.time.time",return_value=time.time()+2000):
            qr_store.cleanup()
        self.post("manage",404,action="details",id=key)

    def test_team_permissions(self):
        key=self.post("save",kind="it-support",title="Printer",serial="internal")["id"]
        ticket=self.post("open",id=key,action="report",note="Error",category="Printer",priority="Low")["ticket"]
        grant=dict(action="staff",id=key,email="beta@example.org")
        self.post("manage",**grant,role="Junior Engineer")
        self.user="beta"
        info=self.post("manage",action="details",id=key)
        self.assertNotIn("serial",info["config"])
        self.assertFalse(info["tickets"])
        self.post("manage",404,action="delete",id=key)
        self.post("manage",404,**grant,role="IT Manager")
        self.user="alpha"
        assignment=dict(id=key,ticket=ticket,agent=grant["email"],action="assign")
        self.post("manage",**assignment,status="Assigned")
        self.user="beta"
        self.assertEqual(len(self.post("manage",action="details",id=key)["tickets"]),1)
        self.post("manage",**assignment,status="Resolved")
        self.post("manage",403,**assignment,status="Closed")
        self.user="alpha"
        self.post("manage",**grant,role="Remove")
        self.user="beta"
        self.post("manage",404,action="details",id=key)

    def test_assets_cards_events(self):
        key=self.post("save",title="Desk",kind="it-support",serial="hidden")["id"]
        self.assertNotIn("serial",self.post("open",id=key))
        report=dict(id=key,action="report",category="Printer",priority="Normal",note="Jam")
        ticket=self.post("open",**report)["ticket"]
        self.assertTrue(self.post("open",**report)["duplicate"])
        self.assertEqual(self.post("open",id=key,action="status",ticket=ticket),{"status":"Open"})
        self.post("manage",action="assign",id=key,ticket=ticket,status="Assigned",agent="Pat")
        self.assertEqual(self.post("manage",action="details",id=key)["tickets"][0]["agent"],"Pat")
        for kind in ("digital-card","multi-action"):
            key=self.post("save",kind=kind,title="Test",actions=[dict(label="Call",url="tel:1234567890")])["id"]
            self.assertEqual(self.post("open",id=key)["actions"][0]["label"],"Call")
        key=self.post("save",kind="smart-event",title="Event",day=10,start=20,end=30,override="Auto",
                      **{s:s for s in qr_api.STAGES})["id"]
        for i,stage in enumerate(qr_api.STAGES):
            with patch.object(qr_api,"now",return_value=i*10+1):
                self.assertEqual(self.post("open",id=key)["stage"],stage)
