"""Use isolated site fixtures and synthetic submissions only."""
import os
import re
import sqlite3
import time
import unittest
from unittest.mock import patch
import test_publishing
import test_quickevent
import support


class Tickets(unittest.TestCase):
    def setUp(self):
        self.site = site = test_publishing.PublicSite()
        self.addCleanup(site.doCleanups)
        site.setUp()
        self.app = site.app
        self.client = site.client
        mail = patch.dict(os.environ, MAIL_ENABLED="0", SUPPORT_SECRET_KEY="")
        mail.start()
        self.addCleanup(mail.stop)
        self.inbox = "/quickevent/admin/support"

    def form(self, slug="contact", **changes):
        page = self.client.get("/" + slug)
        self.assertEqual(page.status_code,200)
        token = re.search(r'name="ticket_token" value="([^"]+)"', page.text)[1]
        fields = dict(ticket_token=token,name="Sample User",email="demo@example.org",
                      subject="Sample question",category=support.FORMS[slug][0],
                      message="My <script>example</script> is text only.",reference="",
                      incident="2026-01-20",incident_time="10:20",zone="Asia/Kolkata")
        fields.update(changes)
        return fields

    def test_endpoints_and_duplicate_receipts(self):
        for slug in support.FORMS:
            fields = self.form(slug)
            for attempt in range(2):
                result = self.client.post("/"+slug, data=fields,follow_redirects=True)
                self.assertEqual(result.status_code,200)
                self.assertRegex(result.text,r"SS-[A-F0-9]{16}")
                self.assertNotIn(fields["email"],result.text)
                self.assertNotIn("guide-ad.js",result.text)
                self.assertNotIn("email was sent",result.text)
        with support.queue() as db:
            tickets=db.execute("SELECT * FROM tickets").fetchall()
        self.assertEqual(len(tickets),4)
        self.assertNotIn(b"demo@example.org",support.path().read_bytes())
        self.assertNotIn(b"Sample User",support.path().read_bytes())
        self.assertEqual(self.client.get(self.inbox).status_code,403)
        self.assertEqual(self.client.post(self.inbox,data={"status":"Resolved"}).status_code,403)

    def test_invalid_spam_and_storage_failure(self):
        for changes, status in (({"name":"1"},400), ({"email":"bad"},400),
                                ({"message":"x"},400),({"subject":"x"},400),
                                ({"category":"wrong"},400),({"website":"spam"},400),
                                ({"ticket_token":"bad"},403),({"message":"Do not store PIN: 1234"},400)):
            self.assertEqual(self.client.post("/contact",data=self.form(**changes)).status_code,status)
        self.assertEqual(self.client.post("/report-abuse",data=self.form("report-abuse",incident="wrong")).status_code,400)
        self.assertEqual(self.app.test_client().post("/contact",data=self.form()).status_code,403)
        private = self.client.post("/contact",data=self.form(message="Remove the link https://example.org/private-token"))
        self.assertNotIn("private-token",private.text)
        self.assertEqual(self.client.post("/contact",data=self.form(subject=["First","Second"])).status_code,400)
        with patch.object(support,"queue",side_effect=sqlite3.OperationalError("private path")):
            response=self.client.post("/contact",data=self.form())
            self.assertEqual(response.status_code,503)
            self.assertNotIn("private path",response.text)
            self.assertNotIn("Request saved",response.text)

    def test_edited_resubmission_and_private_references(self):
        fields = self.form()
        first = self.client.post("/contact", data=fields, follow_redirects=True)
        self.assertIn("Request saved", first.text)
        fields["subject"] = "Another question"
        retry = self.client.post("/contact", data=fields)
        self.assertEqual(retry.status_code, 409)
        self.assertIn("already used", retry.text)
        self.assertNotIn("Request saved", retry.text)
        fields["ticket_token"] = re.search(r'name="ticket_token" value="([^"]+)"', retry.text)[1]
        self.assertEqual(self.client.post("/contact", data=fields).status_code, 303)
        for key, value in (("reference","pin 1234"), ("message","My OTP is 123456"), ("incident_time","1260")):
            result = self.client.post("/report-abuse", data=self.form("report-abuse", **{key:value}))
            self.assertEqual(result.status_code, 400)
            self.assertIn('aria-invalid="true"', result.text)
        with support.queue() as db:
            self.assertEqual(db.execute("SELECT count(*) FROM tickets").fetchone()[0], 2)

    def test_rate_limit_and_optional_mail(self):
        with patch.dict(os.environ, MAIL_ENABLED="1",SMTP_HOST="local.invalid"), \
                patch.object(support.publishing,"support_email",return_value="test@example.org"), \
                patch.object(support.smtplib,"SMTP",side_effect=OSError("disabled")) as mail:
            for i in range(5):
                response=self.client.post("/contact",data=self.form(subject=f"Technical issue {i}"))
                self.assertEqual(response.status_code,303 if i<4 else 429)
                if i==4:
                    self.assertEqual(response.headers["Retry-After"],"900")
                if i<4:
                    self.client.get(response.location)
            self.assertEqual(mail.call_count,4)
        with support.queue() as db:
            self.assertEqual(db.execute("SELECT count(*) FROM tickets").fetchone()[0],4)

    def test_support_categories_do_not_require_an_incident(self):
        for category in ("Account Deletion Request","Technical Support"):
            fields=self.form("report-abuse", category=category, incident="", incident_time="", zone="")
            self.assertEqual(self.client.post("/report-abuse",data=fields).status_code,303)
            self.client.get("/report-abuse")

    def test_duplicate_receipts_are_private_to_the_form_session(self):
        def submit():
            saved=self.client.post("/contact",data=self.form(),follow_redirects=True)
            return re.search(r"SS-[A-F0-9]{16}",saved.text)[0]
        first=submit()
        self.assertEqual(first,submit())
        self.client=self.app.test_client()
        self.assertNotEqual(first,submit())

    def test_search_pagination(self):
        fixture = test_quickevent.QuickEventTest()
        self.addCleanup(fixture.doCleanups)
        fixture.setUp()
        admin = fixture.super_admin()
        with self.app.app_context(), support.queue() as db:
            payload = support.cipher().encrypt(b'{"subject":"Sample","message":"Synthetic message","email":"demo@example.org"}')
            for i in range(25):
                db.execute("INSERT INTO tickets VALUES (?,?,?,?,?,?,?,?)",
                           (f"ticket-{i:02}", i, i, "contact", "Pending", payload, str(i), str(i)))
        def page(n):
            return admin.post("/admin/support", headers=fixture.csrf(admin),
                              data=dict(action="search", q="synthetic", page=n)).text
        self.assertNotIn("ticket-04", page(1))
        self.assertIn("ticket-04", page(2))
        self.assertNotIn("ticket-05", page(2))

    def test_owner_search_and_status(self):
        fixture = test_quickevent.QuickEventTest()
        self.addCleanup(fixture.doCleanups)
        fixture.setUp()
        url = "/admin/support"
        self.assertEqual(self.client.get(url).status_code, 403)
        saved = self.client.post("/contact", data=self.form(), follow_redirects=True)
        ref = re.search(r"SS-[A-F0-9]{16}", saved.text)[0]
        admin = fixture.super_admin()
        page = admin.get(url)
        self.assertIn("1 unread", page.text)
        self.assertIn("IST", page.text)
        self.assertIn("mailto:demo%40example.org", page.text)
        self.assertIn("no-store", page.headers["Cache-Control"])
        self.assertEqual(admin.post(url, data=dict(action="search")).status_code, 403)
        def submit(**data):
            return admin.post(url, data=data, headers=fixture.csrf(admin))
        self.assertNotIn(ref, submit(action="search", q="absent").text)
        self.assertIn(ref, submit(action="search", q="SAMPLE USER").text)
        for status in ("Read", "Under Review", "Resolved"):
            self.assertEqual(submit(ticket=ref, status=status).status_code, 303)
            self.assertIn(ref, submit(action="search", status=status).text)
        self.assertIn("0 unread", admin.get(url).text)
        with support.ticket_connection() as db:
            self.assertEqual(db.execute("SELECT status FROM tickets WHERE ref=?", (ref,)).fetchone()[0], "Resolved")

    def test_review_and_reversible_guest_restrictions(self):
        fixture=test_quickevent.QuickEventTest()
        self.addCleanup(fixture.doCleanups)
        fixture.setUp()
        owner=fixture.login("alice")
        event, album=fixture.create(owner)
        media=fixture.upload(owner,event,album,"alice")
        guest=self.app.test_client()
        gallery="/quickevent/event/"+event
        locked=guest.get(gallery)
        self.assertNotIn("Wedding",locked.text)
        self.assertIn("Unexpected invitation?",locked.text)
        guest.post(gallery+"/unlock",data={"pin":"4719"})
        code=re.search(r"EV-[A-F0-9]{20}",guest.get(gallery).text)[0]
        self.assertIn(code,locked.text)
        result=self.client.post("/report-abuse",data=self.form("report-abuse",reference=code),follow_redirects=True)
        ref=re.search(r"SS-[A-F0-9]{16}",result.text)[0]
        admin=fixture.super_admin()
        self.assertEqual(owner.get(self.inbox).status_code,403)
        page=admin.get(self.inbox)
        self.assertIn(ref,page.text)
        self.assertIn("&lt;script&gt;example",page.text)
        self.assertIn("no-store",page.headers["Cache-Control"])
        change=dict(ticket=ref,status="Under Review",action="restrict",confirm=code)
        self.assertEqual(admin.post(self.inbox,data=change).status_code,403)
        def update(**kwargs):
            return admin.post(self.inbox,data={**change,**kwargs},headers=fixture.csrf(admin)).status_code
        self.assertEqual(update(),409)
        self.assertEqual(update(action="save"),303)
        self.assertNotIn(ref,admin.get(self.inbox+"?status=Pending").text)
        self.assertIn(ref,admin.get(self.inbox+"?status=Under+Review").text)
        self.assertEqual(update(previous="Pending",action="save"),409)
        self.assertEqual(update(action="restore"),409)
        self.assertEqual(update(confirm="invalid"),400)
        self.assertEqual(update(),303)
        self.assertEqual(update(),409)
        self.assertEqual(update(status="Rejected",action="save"),409)
        self.assertEqual(guest.get(gallery).status_code,404)
        self.assertEqual(guest.get("/quickevent/media/"+media).status_code,403)
        self.assertEqual(owner.get("/quickevent/media/"+media).status_code,200)
        self.assertEqual(update(action="restore"),303)
        self.assertEqual(guest.get("/quickevent/media/"+media).status_code,200)
        self.assertEqual(update(action="save",status="Resolved"),303)
        with patch.object(time,"time",return_value=time.time()+91*86400),support.queue() as db:
            self.assertIsNone(db.execute("SELECT payload FROM tickets WHERE ref=?",(ref,)).fetchone()[0])
