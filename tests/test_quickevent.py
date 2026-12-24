"""QuickEvent integration tests. Only Google network calls use test doubles."""
import gc
import json
import base64
import hashlib
import io
import os
import tempfile
import sqlite3
from pathlib import Path
import unittest
from contextlib import ExitStack
from unittest.mock import Mock, patch
from urllib.parse import parse_qs, urlsplit

from cryptography.fernet import Fernet
from PIL import Image

import google_drive as drive
import quickevent as qe
from quickevent_accounts import connect
from scripts.check_quickevent import check as check_platform


def result(data):
    return Mock(execute=lambda: data)


class DriveDouble:
    def __init__(self, uid):
        self.uid = uid
        self.items = {}
        self.data = {}

    def about(self):
        return self

    def files(self):
        return self

    def get(self, fileId=None, **kw):
        if fileId == "root":
            return result({"id": self.uid + "-root"})
        if fileId:
            return result(self.items[fileId])
        return result({"user": {"permissionId": self.uid, "me": True,
                                "emailAddress": self.uid + "@example.org",
                                "displayName": self.uid.title(),
                                "photoLink": "https://lh3.googleusercontent.com/test"},
                       "storageQuota": {"limit": "21474836480", "usage": "7516192768"}})

    def list(self, q, **kw):
        import re
        matches = []
        for item in self.items.values():
            properties = item.get("appProperties", {})
            if any(properties.get(k) != v for k, v in re.findall(r"key='([^']+)' and value='([^']+)'", q)):
                continue
            if any(parent not in item.get("parents", []) for parent in re.findall(r"'([^']+)' in parents", q)):
                continue
            if "mimeType=" in q and item.get("mimeType") != "application/vnd.google-apps.folder":
                continue
            if "name=" in q and "name='" + item["name"] + "'" not in q:
                continue
            matches.append(item)
        return result({"files": matches})

    def generateIds(self, **kw):
        import uuid
        return result({"ids": [self.uid + uuid.uuid4().hex]})

    def create(self, body, media_body=None, **kw):
        file_id = body.get("id") or self.generateIds().execute()["ids"][0]
        for parent in body.get("parents", []):
            assert parent in self.items or parent == self.uid + "-root"
        self.items[file_id] = dict(body, id=file_id, ownedByMe=True, shared=False, trashed=False)
        if media_body:
            self.data[file_id] = media_body.getbytes(0, media_body.size())
        return result(self.items[file_id])

    def update(self, fileId, body=None, media_body=None, **kw):
        self.items[fileId].update(body or {})
        if media_body:
            self.data[fileId] = media_body.getbytes(0, media_body.size())
        return result(self.items[fileId])


class QuickEventTest(unittest.TestCase):
    def setUp(self):
        self.stack = ExitStack()
        self.addCleanup(self.stack.close)
        root = self.stack.enter_context(tempfile.TemporaryDirectory())
        self.stack.callback(gc.collect)
        self.stack.enter_context(patch.dict(os.environ, {
            "QUICKEVENT_STORAGE_DIR": root, "QUICKEVENT_ADMIN_PASSWORD": "test-admin",
            "FLASK_SECRET_KEY": "test-only", "GOOGLE_CLIENT_ID": "test.apps.googleusercontent.com",
            "GOOGLE_CLIENT_SECRET": "test-secret",
            "QUICKEVENT_TOKEN_ENCRYPTION_KEY": Fernet.generate_key().decode(),
            "GOOGLE_REDIRECT_URI": "http://localhost/quickevent/google/callback",
            "GOOGLE_PUBLIC_REDIRECT_URI": "https://example.org/quickevent/google/callback",
            "QUICKEVENT_PUBLIC_URL": "https://example.org", "DATABASE_URL": "", "APP_ENV": "development",
            "QUICKSHARE_TUNNEL_HOST": "", "QUICKSHARE_PUBLIC_URL": "",
        }))
        import app
        self.app = app.app
        self.stack.enter_context(patch.dict(self.app.config, TESTING=True, SECRET_KEY="test-only"))
        self.stack.enter_context(patch.object(app, "UPLOAD_FOLDER", root + "/transfer"))
        qe.init_quickevent_db()
        self.services = {k: DriveDouble(k) for k in ("original", "alice", "bob")}
        self.stack.enter_context(patch.object(drive, "_service", side_effect=lambda cred: self.services[cred.token]))
        self.stack.enter_context(patch.object(drive.requests, "post", side_effect=self.post))
        self.stack.enter_context(patch.object(drive.requests, "put", side_effect=self.put))
        self.stack.enter_context(patch.object(drive.requests, "get", side_effect=self.get))
        self.stack.enter_context(patch.object(qe, "_queue_drive_thumbnail", side_effect=qe._recover_drive_thumbnail))

    def post(self, url, **kw):
        if url.endswith("/revoke"):
            self.revoked = kw["data"]["token"]
            return Mock(status_code=200)
        service = self.services[kw["headers"]["Authorization"].split()[1]]
        file_id = service.create(kw["json"]).execute()["id"]
        return Mock(status_code=200, headers={"Location": "https://www.googleapis.com/test/" + file_id})

    def put(self, url, headers, data=None, **kw):
        service = self.services[headers["Authorization"].split()[1]]
        key = url.split("/")[-1]
        total = int(headers["Content-Range"].split("/")[-1])
        if data is not None:
            service.data[key] = service.data.get(key, b"") + data
        received = len(service.data.get(key, b""))
        if received < total:
            return Mock(status_code=308, headers={"Range": f"bytes=0-{received-1}"} if received else {})
        service.items[key]["size"] = received
        return Mock(status_code=200, json=lambda: service.items[key])

    def get(self, url, headers, **kw):
        service = self.services[headers["Authorization"].split()[1]]
        data = service.data[url.split("/")[-1]]
        response = drive.requests.Response()
        response.status_code = 200
        response._content = data
        response._content_consumed = True
        return response

    def login(self, uid, client=None, status=302, base_url="http://localhost"):
        client = client or self.app.test_client()
        start = client.get("/quickevent/google/connect", base_url=base_url)
        self.assertEqual(start.status_code, 302)
        params = parse_qs(urlsplit(start.location).query)
        self.assertEqual(params["scope"], drive.SCOPES)
        self.assertEqual(params["code_challenge_method"], ["S256"])
        callback = "/quickevent/google/callback?code=test&state=" + params["state"][0]
        def exchange(session, request, **kwargs):
            self.assertEqual(request.url, "https://oauth2.googleapis.com/token")
            fields = parse_qs(request.body)
            verifier = fields["code_verifier"][0].encode()
            challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier).digest()).decode().rstrip("=")
            self.assertEqual(challenge, params["code_challenge"][0])
            self.assertEqual(fields["redirect_uri"], params["redirect_uri"])
            response = drive.requests.Response()
            response.url = request.url
            response.request = request
            response.status_code = 200
            response.headers["Content-Type"] = "application/json"
            response._content = json.dumps({
                "access_token": uid, "refresh_token": "refresh-" + uid, "token_type": "Bearer",
                "expires_in": 3600, "scope": drive.SCOPES[0],
            }).encode()
            return response

        with patch.object(drive.requests.Session, "send", exchange):
            response = client.get(callback, base_url=base_url)
        self.assertEqual(response.status_code, status, response.data[:200])
        self.assertEqual(client.get(callback, base_url=base_url).status_code, 400)
        self.assertEqual(client.get("/quickevent/google/status", base_url=base_url).status_code, 200)
        return client

    def csrf(self, client):
        with client.session_transaction() as state:
            return {"X-CSRF-Token": state["quickevent_csrf"]}

    def create(self, client, title="Wedding", download=True):
        values = {"name": title, "access_pin": "4719", "album_name": "Photos"}
        if download:
            values["guest_download"] = "on"
        created = client.post("/quickevent/events/create", headers=self.csrf(client), data=values)
        self.assertEqual(created.status_code, 302, created.data[:300])
        event_id = created.location.split("/")[-1]
        with connect() as db:
            album_id = db.execute("SELECT id FROM albums WHERE event_id=?", (event_id,)).fetchone()[0]
        return event_id, album_id

    def upload(self, client, event_id, album_id, uid):
        data = io.BytesIO()
        Image.new("RGB", (10, 20), "blue").save(data, format="PNG")
        photo = data.getvalue()
        base = f"/quickevent/event/{event_id}/upload"
        headers = self.csrf(client)
        session = client.post(base + "/session", json={"filename": "test.png", "size": len(photo),
                              "album_id": album_id, "mime_type": "image/png"}, headers=headers)
        self.assertEqual(session.status_code, 200, session.data)
        media_id = session.json["media_id"]
        route = base + "/" + media_id
        response = client.put(route + "/chunk", data=photo, content_type="application/octet-stream",
                              headers={**headers, "Content-Range": f"bytes 0-{len(photo)-1}/{len(photo)}"})
        self.assertEqual(response.status_code, 200, response.data)
        file_id = response.json["completed_file"]["id"]
        self.assertEqual(self.services[uid].data[file_id], photo)
        done = client.post(route + "/complete", json={"drive_file_id": file_id}, headers=headers)
        self.assertEqual(done.status_code, 200, done.data)
        self.assertEqual(client.get("/quickevent/media/" + media_id).data, photo)
        with connect() as db:
            row = db.execute("SELECT * FROM media WHERE id=?", (media_id,)).fetchone()
            self.assertIn(row["manifest_file_id"], self.services[uid].data)
            self.assertIn(row["thumbnail_file_id"], self.services[uid].data)
            self.assertIsNone(row["original_path"])
        return media_id

    def super_admin(self):
        client = self.app.test_client()
        client.get("/quickevent/admin/login")
        response = client.post("/quickevent/admin/login", data={
            "username": "admin", "password": "test-admin",
        }, headers=self.csrf(client))
        self.assertEqual(response.status_code, 302)
        return client

    def test_idle_gallery_polling_does_not_extend_organizer_login(self):
        with patch("quickevent_accounts._now", return_value=10000) as now:
            owner = self.login("alice")
            event, _ = self.create(owner, "Private celebration")
            gallery = f"/quickevent/event/{event}"
            guest = self.app.test_client()
            guest.post(gallery + "/unlock", data={"pin": "4719"})
            headers = self.csrf(owner)
            self.assertIn(b'quickevent-session.js', owner.get(gallery).data)
            self.assertNotIn(b'quickevent-session.js', guest.get(gallery).data)
            with owner.session_transaction() as state:
                state["sender_token"] = "unrelated"
            for elapsed in (120, 3600, 7199):
                now.return_value = 10000 + elapsed
                self.assertEqual(owner.get(gallery + "/api/media?gallery=1").status_code, 200)
                self.assertEqual(owner.get("/quickevent/google/status").status_code, 200)
                self.assertEqual(owner.get("/quickevent/session", headers=headers).json["remaining"], 7200 - elapsed)
            now.return_value = 10000 + 7200
            self.assertEqual(owner.post("/quickevent/session", headers=headers).status_code, 401)
            self.assertEqual(owner.get("/quickevent/google/status").status_code, 401)
            self.assertEqual(owner.post("/quickevent/events/create", headers=headers).status_code, 401)
            self.assertEqual(owner.get("/quickevent/dashboard").location, "/quickevent")
            self.assertIn(b"Continue with Google", owner.get("/quickevent").data)
            self.assertNotIn(b"Private celebration", owner.get(gallery).data)
            with owner.session_transaction() as state:
                self.assertNotIn("qe_sid", state)
                self.assertNotIn("quickevent_csrf", state)
                self.assertEqual(state["sender_token"], "unrelated")
            self.assertTrue(drive.is_connected("alice"))
            self.assertIn(b"Private celebration", guest.get(gallery).data)
            self.login("alice", client=owner)
            self.assertIn(b"Private celebration", owner.get("/quickevent/dashboard").data)

    def test_activity_renews_only_the_active_browser(self):
        with patch("quickevent_accounts._now", return_value=20000) as now:
            a, b = self.login("alice"), self.login("alice")
            headers = self.csrf(a)
            now.return_value = 20000 + 7100
            self.assertEqual(b.post("/quickevent/session").status_code, 403)
            self.assertEqual(b.post("/quickevent/session", headers=headers).status_code, 403)
            self.assertEqual(a.post("/quickevent/session", headers=headers).json["remaining"], 7200)
            now.return_value = 20000 + 7200
            self.assertEqual(b.get("/quickevent/dashboard").location, "/quickevent")
            self.assertEqual(a.get("/quickevent/session", headers=headers).json["remaining"], 7100)
            now.return_value = 20000 + 7100 + 7199
            dashboard = a.get("/quickevent/dashboard")
            self.assertEqual(dashboard.status_code, 200)
            self.assertIn(b'data-timeout="7200"', dashboard.data)
            self.assertIn(b'2 hours of inactivity', dashboard.data)
            now.return_value += 7200
            self.assertEqual(a.get("/quickevent/dashboard").location, "/quickevent")
            self.assertNotIn(b"My events", a.get("/").data)

    def test_super_admin_idle_deadline_and_old_logins(self):
        with patch("quickevent_accounts._now", return_value=30000) as now:
            admin = self.super_admin()
            dashboard = admin.get("/quickevent/admin")
            self.assertIn(b'quickevent-session.js', dashboard.data)
            self.assertIn(b'data-timeout="7200"', dashboard.data)
            self.assertIn(b'2 hours of inactivity', dashboard.data)
            headers = self.csrf(admin)
            now.return_value = 30000 + 7199
            self.assertEqual(admin.post("/quickevent/session", headers=headers).json["remaining"], 7200)
            now.return_value += 7200
            self.assertEqual(admin.get("/quickevent/admin").location, "/quickevent/admin/login")
            self.assertEqual(admin.get("/quickevent/session", headers=headers).status_code, 401)
            with admin.session_transaction() as state:
                self.assertNotIn("quickevent_admin", state)
                state["quickevent_admin"] = "admin"
            self.assertEqual(admin.get("/quickevent/admin").location, "/quickevent/admin/login")
            user = self.login("alice")
            with connect() as db:
                db.execute("UPDATE organizer_sessions SET expires=expires+86400")
            qe.init_quickevent_db()
            self.assertEqual(user.get("/quickevent/google/status").status_code, 401)

    def test_event_with_organizer_albums_and_details(self):
        owner = self.login("alice")
        form = owner.get("/quickevent/dashboard")
        self.assertIn(b'name="album_name"', form.data)
        self.assertNotIn(b'Bride name', form.data)
        self.assertNotIn(b'Groom name', form.data)
        names = ["Countdown", "Dance", "Fireworks"]
        fields = {"name": "Happy New Year", "access_pin": "1357",
                  "album_name": [" Countdown ", "", "Dance", "Fireworks"],
                  "detail_label": ["Venue", "Host", "Theme", ""],
                  "detail_value": ["City Hall", "A <B>", "नया साल", ""]}
        result = owner.post("/quickevent/events/create", headers=self.csrf(owner), data=fields)
        self.assertEqual(result.status_code, 302)
        event_id = result.location.split("/")[-1]
        gallery = owner.get(result.location)
        self.assertIn("नया साल", gallery.text)
        self.assertIn("A &lt;B&gt;", gallery.text)
        self.assertNotIn("Wedding Gallery", gallery.text)
        self.assertIn("City Hall", owner.get("/quickevent/dashboard").text)
        with connect() as db:
            rows = db.execute("SELECT name FROM albums WHERE event_id=? ORDER BY sort_order", (event_id,))
            self.assertEqual([r["name"] for r in rows], names)
        drive_items = self.services["alice"].items
        self.assertEqual([item["name"] for item in drive_items.values()
                          if item["appProperties"].get("quickevent_type") == "album"], names)
        manifest_id = next(k for k, item in drive_items.items() if item["name"] == "event.json")
        manifest = json.loads(self.services["alice"].data[manifest_id])
        self.assertEqual(manifest["custom_details"][0], {"label": "Venue", "value": "City Hall"})
        self.assertEqual(len(manifest["custom_details"]), 3)
        guest = self.app.test_client()
        self.assertNotIn("City Hall", guest.get(result.location).text)
        guest.post(result.location + "/unlock", data={"pin":"1357"})
        self.assertIn("City Hall", guest.get(result.location).text)
        self.assertEqual([row["name"] for row in guest.get(result.location + "/api/media?gallery=1").json["albums"]], names)

    def test_blank_event_and_first_album(self):
        owner = self.login("alice")
        response = owner.post("/quickevent/events/create", headers=self.csrf(owner),
                              data={"name": "Party", "access_pin": "4928"})
        self.assertEqual(response.status_code, 302)
        path = response.location
        self.assertEqual(owner.get(path + "/api/media?gallery=1").json["albums"], [])
        self.assertNotIn("album", [item["appProperties"].get("quickevent_type")
                                   for item in self.services["alice"].items.values()])
        self.assertIn('id="firstAlbum"', owner.get(path).text)
        guest = self.app.test_client()
        guest.post(path + "/unlock", data={"pin":"4928"})
        self.assertNotIn('id="firstAlbum"', guest.get(path).text)
        added = owner.post(path.replace("/event/", "/manage/event/") + "/album",
                           headers=self.csrf(owner), data={"name":"Night", "return_to":"gallery"})
        self.assertTrue(added.location.startswith(path + "?album="))
        self.assertIn('id="openUpload"', owner.get(added.location).text)
        self.assertEqual([r["name"] for r in guest.get(path + "/api/media?gallery=1").json["albums"]], ["Night"])

    def test_link_album_qr_permissions(self):
        owner = self.login("alice")
        headers = self.csrf(owner)
        result = owner.post("/quickevent/events/create", headers=headers, data={
            "name": "Link gallery", "privacy": "link", "album_name": "Photos",
            "ai_search": "on", "face_permission": "on"})
        self.assertEqual(result.status_code, 302)
        base = result.location
        eid = base.split("/")[-1]
        with connect() as db:
            aid = db.execute("SELECT id FROM albums WHERE event_id=?", (eid,)).fetchone()[0]
        media = self.upload(owner, eid, aid, "alice")
        guest = self.app.test_client()
        self.assertEqual(guest.get(base).status_code, 404)
        self.assertEqual(guest.get(base + "/api/media").status_code, 403)
        with patch.object(qe, "_qr_response", side_effect=lambda data: data):
            for path in ("/qr", "/album/" + aid + "/qr"):
                url = urlsplit(owner.get(base + path).text)
                self.assertIn("invite", parse_qs(url.query))
                page = guest.get(url.path + "?" + url.query)
                self.assertEqual(page.status_code, 200)
                self.assertIn("qeSelfieFile", page.text)
                self.assertNotIn('id="mediaDownload"', page.text)
        original = "/quickevent/media/" + media
        self.assertEqual(guest.get(original).status_code, 403)
        owner.post(base + "/guests", headers=headers, data={"permission_only":"1", "guest_download":"on"})
        self.assertEqual(guest.get(original).status_code, 200)
        owner.post(base + "/guests", headers=headers, data={"enabled":"0"})
        self.assertEqual(owner.get(base + "/qr").status_code, 403)
        self.assertEqual(guest.get(original).status_code, 403)

    def test_face_permission_and_guest_choice(self):
        owner = self.login("alice")
        values = dict(name="Sample", access_pin="4719", album_name="Photos", ai_search="on")
        def create():
            return owner.post("/quickevent/events/create", headers=self.csrf(owner), data=values)
        self.assertEqual(create().status_code,400)
        values["face_permission"]="on"
        result = create()
        self.assertEqual(result.status_code,302)
        guest = self.app.test_client()
        gallery = result.location
        self.assertNotIn("qeSelfieFile",guest.get(gallery).text)
        guest.post(gallery+"/unlock",data={"pin":"4719"})
        page = guest.get(gallery)
        self.assertIn('id="qeSelfiePermission" type="checkbox" required', page.text)
        self.assertIn("qeClearPhotoSearch",page.text)
        edit="/quickevent/manage/event/"+gallery.split("/")[-1]+"/edit"
        self.assertEqual(owner.post(edit, headers=self.csrf(owner), data={"name":"Sample","ai_search":"on"}).status_code,400)
        self.assertEqual(owner.post(edit, headers=self.csrf(owner), data={"name":"Sample"}).status_code,200)
        self.assertNotIn("qeSelfieFile",guest.get(gallery).text)

    def test_invalid_event_options_and_resume(self):
        owner = self.login("alice")
        url = "/quickevent/events/create"
        fields = {"name":"Night", "access_pin":"1234"}
        for invalid in ({"album_name":["Countdown", " countdown "]},
                        {"detail_label":"Venue"}, {"detail_label":" ", "detail_value":"Hall"}):
            self.assertEqual(owner.post(url, headers=self.csrf(owner), data={**fields, **invalid}).status_code, 400)
        with connect() as db:
            self.assertEqual(db.execute("SELECT COUNT(*) FROM events").fetchone()[0], 0)
        with patch.object(qe, "create_or_update_json_file", side_effect=RuntimeError("offline")):
            failed = owner.post(url, headers=self.csrf(owner), data={**fields, "album_name":"Dinner",
                                "detail_label":"Venue", "detail_value":"Terrace"})
            self.assertEqual(failed.status_code, 503)
        resumed = owner.post(url, headers=self.csrf(owner), data=fields)
        self.assertEqual(resumed.status_code, 302)
        self.assertIn("Terrace", owner.get(resumed.location).text)
        self.assertEqual([row["name"] for row in owner.get(resumed.location + "/api/media?gallery=1").json["albums"]],
                         ["Dinner"])

    def test_platform_and_admin_with_zero_drive_grants(self):
        with patch.object(drive, "_connection") as lookup, patch.object(drive, "_service") as service:
            self.assertEqual(check_platform(), 0)
            client = self.super_admin()
            self.assertEqual(client.get("/quickevent/admin").status_code, 200)
            self.assertIn(b"Continue with Google", client.get("/quickevent").data)
            self.assertEqual(client.get("/quickevent/google/status").status_code, 401)
            self.assertEqual(client.get("/quickevent/dashboard").status_code, 302)
            self.assertEqual(client.post("/quickevent/events/create", headers=self.csrf(client)).status_code, 401)
            lookup.assert_not_called()
            service.assert_not_called()

    def test_new_organizers_after_original_drive_disconnect(self):
        original = self.login("original")
        event, album = self.create(original, "Saved wedding")
        photo = self.upload(original, event, album, "original")
        original_files = dict(self.services["original"].data)
        with connect() as db:
            encrypted = db.execute("SELECT encrypted_tokens FROM drive_connections").fetchone()[0]
        # Even a valid historical file left on disk must never be used by the app.
        old_export = Path(os.environ["QUICKEVENT_STORAGE_DIR"]) / "google_drive_tokens.json"
        old_export.write_text(json.dumps({"encrypted_tokens": encrypted}))
        result = original.post("/quickevent/google/disconnect", headers=self.csrf(original))
        self.assertEqual(result.status_code, 302)
        self.assertEqual(self.revoked, "refresh-original")
        qe.init_quickevent_db()
        with connect() as db:
            self.assertEqual(db.execute("SELECT COUNT(*) FROM drive_connections").fetchone()[0], 0)
        with self.assertRaises(RuntimeError):
            drive.get_credentials("original")
        self.assertEqual(check_platform(), 0)
        admin = self.super_admin()
        self.assertIn(b"Platform statistics", admin.get("/quickevent/admin").data)
        self.assertNotIn(b"Saved wedding", admin.get("/quickevent/admin").data)
        catalog = original.get("/quickevent/dashboard")
        self.assertIn(b"Saved wedding", catalog.data)
        self.assertIn(b"Reconnect to open gallery", catalog.data)
        self.assertNotIn(b"Create Album", catalog.data)
        self.assertEqual(original.get("/quickevent/media/" + photo).status_code, 503)

        with patch.dict(os.environ, {"GOOGLE_DRIVE_ROOT_FOLDER_ID": "original-private-root"}):
            a, b = self.login("alice"), self.login("bob")
            ea, aa = self.create(a, "Saved wedding")
            eb, ab = self.create(b, "Saved wedding")
            ma = self.upload(a, ea, aa, "alice")
            mb = self.upload(b, eb, ab, "bob")
        for client, owned_event, other_event, other_album, other_media in (
            (a, ea, eb, ab, mb), (b, eb, ea, aa, ma)
        ):
            page = client.get("/quickevent/dashboard").get_data(as_text=True)
            self.assertIn(owned_event, page)
            self.assertNotIn(event, page)
            self.assertNotIn(other_event, page)
            self.assertEqual(client.get("/quickevent/media/" + other_media).status_code, 403)
            self.assertEqual(client.get("/quickevent/media/" + photo).status_code, 403)
            response = client.post(f"/quickevent/event/{owned_event}/upload/session",
                                   headers=self.csrf(client), json={
                                       "filename":"foreign.jpg", "size":30, "album_id":other_album,
                                   })
            self.assertEqual(response.status_code, 404)
        self.assertEqual(original_files, self.services["original"].data)
        self.assertFalse(drive.is_connected("original"))
        self.assertEqual(check_platform(verify_two_drives=True), 0)
        self.login("original", client=original)
        self.assertEqual(original.get("/quickevent/media/" + photo).status_code, 200)

    def test_disconnect_scopes_pending_uploads_and_invitations(self):
        a, b = self.login("alice"), self.login("bob")
        pending = []
        for client in (a, b):
            e, album = self.create(client)
            headers = self.csrf(client)
            pairing = client.post(f"/quickevent/manage/event/{e}/photographer-token", headers=headers)
            response = client.post(f"/quickevent/event/{e}/upload/session", headers=headers, json={
                "album_id": album, "filename": "pending.mp4", "size": 512,
            })
            self.assertEqual(response.status_code, 200)
            pending.append((e, response.json["media_id"], pairing.json["token"]))
        a.post("/quickevent/google/disconnect", headers=self.csrf(a))
        guest = self.app.test_client()
        for (e, media, token), client, expected in zip(pending, (a, b), (503, 200)):
            response = client.get(f"/quickevent/event/{e}/upload/{media}/status")
            self.assertEqual(response.status_code, expected)
            pair = guest.post("/quickevent/api/photographer/pair", json={"token": token})
            self.assertEqual(pair.status_code, 403 if client is a else 200)
        with connect() as db:
            self.assertEqual([row[0] for row in db.execute("SELECT id FROM upload_sessions")], [pending[1][1]])

    def test_drive_event_visibility_and_trash_consent(self):
        owner = self.login("alice")
        headers = self.csrf(owner)
        eid, _ = self.create(owner)
        keep, _ = self.create(owner, title="Keep")
        service = self.services["alice"]
        folder = next(f for f in service.items.values()
                      if f.get("appProperties", {}).get("quickevent_event_id") == eid
                      and f["appProperties"]["quickevent_type"] == "event")
        def catalog():
            return {e["id"] for e in owner.get("/quickevent/dashboard/events").json["events"]}
        self.assertEqual(catalog(), {eid, keep})
        folder["trashed"] = True
        self.assertEqual(catalog(), {keep})
        self.assertEqual(owner.get("/quickevent/event/" + eid).status_code, 404)
        folder["trashed"] = False
        self.assertIn(eid, catalog())
        url = f"/quickevent/manage/event/{eid}/delete"
        data = {"confirm_delete": eid, "trash_drive":"on"}
        folder["shared"] = True
        self.assertEqual(owner.post(url, headers=headers, data=data).status_code, 409)
        self.assertFalse(folder["trashed"])
        self.assertIn(eid, catalog())
        folder["shared"] = False
        self.assertEqual(owner.post(url, headers=headers, data=data).status_code, 303)
        self.assertTrue(folder["trashed"])
        self.assertEqual(catalog(), {keep})

    def test_unmapped_event_after_root_replacement(self):
        owner = self.login("alice")
        eid, aid = self.create(owner)
        with connect() as db:
            db.execute("DELETE FROM qe_drive_objects WHERE event_id=?", (eid,))
        catalog = "/quickevent/dashboard/events"
        self.assertEqual(owner.get(catalog).json["events"][0]["id"], eid)
        service = self.services["alice"]
        for fid, item in list(service.items.items()):
            if item.get("appProperties", {}).get("quickevent_event_id") == eid:
                del service.items[fid]
        self.assertEqual(owner.get(catalog).json["events"], [])
        headers = self.csrf(owner)
        result = owner.post(f"/quickevent/event/{eid}/upload/session", headers=headers,
                            json={"filename":"quickevent-qr (1).png","size":1457,
                                  "album_id":aid,"mime_type":"image/png"})
        self.assertEqual(result.status_code,409)
        self.assertIn("Restore the original folder", result.json["error"])
        new = owner.post("/quickevent/events/create", headers=headers, data={
            "name":"Wedding", "privacy":"private", "creation_mode":"new", "album_name":"Engagement"})
        self.assertEqual(new.status_code,302)
        event = owner.get(catalog).json["events"][0]
        self.assertNotEqual(event["id"],eid)
        self.upload(owner,event["id"],event["albums"][0]["id"],"alice")

    def test_fresh_event_after_drive_trash(self):
        owner = self.login("alice")
        eid, _ = self.create(owner)
        for item in self.services["alice"].items.values():
            props = item.get("appProperties", {})
            if props.get("quickevent_event_id") == eid and props.get("quickevent_type") == "event":
                item["trashed"] = True
        result = owner.post("/quickevent/events/create", headers=self.csrf(owner),
                            data={"name":"Wedding", "privacy":"link", "creation_mode":"new"})
        self.assertEqual(result.status_code, 302)
        self.assertNotIn(eid, result.location)
        self.assertEqual(owner.get(result.location + "/api/media?gallery=1").json["albums"], [])

    def test_new_event_and_gallery_title(self):
        owner = self.login("alice")
        headers = self.csrf(owner)
        url = "/quickevent/events/create"
        for privacy, label in [("link","Public gallery"), ("private","Private gallery")]:
            result = owner.post(url, headers=headers, data={"name":privacy, "privacy":privacy, "creation_mode":"new"})
            self.assertIn("<title>" + label + " | QuickEvent", owner.get(result.location).text)
        data = {"name":"Unfinished", "privacy":"link", "creation_mode":"new"}
        with patch.object(qe, "create_or_update_json_file", side_effect=RuntimeError("offline")):
            self.assertEqual(owner.post(url, headers=headers, data={**data,"album_name":"Previous"}).status_code, 503)
        self.assertEqual(owner.post(url, headers=headers, data=data).status_code, 409)

    def test_delete_requires_confirmed_owner_and_preserves_drive(self):
        owner, other, guest = self.login("alice"), self.login("bob"), self.app.test_client()
        event, album = self.create(owner, "Celebration")
        keep, _ = self.create(owner, "Keep this event")
        media = self.upload(owner, event, album, "alice")
        base = "/quickevent/event/" + event
        manage = "/quickevent/manage/event/" + event
        url = manage + "/delete"
        confirm = {"confirm_delete": event}
        headers = self.csrf(owner)
        invitation = owner.post(manage + "/photographer-token", headers=headers).json["token"]
        guest.post(base + "/unlock", data={"pin": "4719"})
        self.assertEqual(guest.get(base).status_code, 200)
        self.assertEqual(owner.get(url).status_code, 405)
        self.assertEqual(guest.post(url, data=confirm).status_code, 401)
        self.assertEqual(other.post(url, data=confirm, headers=self.csrf(other)).status_code, 404)
        self.assertEqual(owner.post(url, data=confirm).status_code, 403)
        self.assertEqual(owner.post(url, headers=headers).status_code, 400)
        self.assertEqual(owner.post(url, headers=headers, data={"confirm_delete":keep}).status_code, 400)
        self.assertIn(url, owner.get("/quickevent/dashboard").text)
        files = dict(self.services["alice"].data)
        with patch.object(qe, "delete_drive_file") as remove:
            response = owner.post(url, headers=headers, data=confirm)
            remove.assert_not_called()
        self.assertEqual(response.status_code, 303)
        page = owner.get(response.location).text
        self.assertIn("Event deleted from QuickEvent", page)
        self.assertNotIn("Celebration", page)
        self.assertIn("Keep this event", page)
        self.assertEqual(owner.get("/quickevent/event/" + keep).status_code, 200)
        self.assertEqual(guest.get(base).status_code, 404)
        self.assertEqual(guest.get("/quickevent/media/" + media).status_code, 404)
        self.assertEqual(guest.post("/quickevent/api/photographer/pair", json={"token":invitation}).status_code, 403)
        self.assertEqual(owner.post(url, headers=headers, data=confirm).status_code, 404)
        self.assertEqual(files, self.services["alice"].data)
        with connect() as db:
            for table in ("albums", "media", "photographer_tokens", "upload_sessions", "pin_attempts"):
                self.assertIsNone(db.execute(f"SELECT 1 FROM {table} WHERE event_id=?", (event,)).fetchone())
        recreated, _ = self.create(owner, "Celebration")
        self.assertNotEqual(recreated, event)
        self.assertEqual(guest.get(base).status_code, 404)

    def test_delete_archived_and_pending_events_while_disconnected(self):
        owner = self.login("alice")
        archived, _ = self.create(owner, "Past event")
        headers = self.csrf(owner)
        owner.post(f"/quickevent/manage/event/{archived}/archive", headers=headers)
        with patch.object(qe, "ensure_event_folders", side_effect=RuntimeError("offline")):
            result = owner.post("/quickevent/events/create", headers=headers,
                                data={"name": "Pending event", "access_pin": "1234"})
            self.assertEqual(result.status_code, 503)
        with connect() as db:
            pending = db.execute("SELECT id FROM events WHERE drive_status='pending'").fetchone()[0]
        owner.post("/quickevent/google/disconnect", headers=headers)
        for event in (archived, pending):
            url = f"/quickevent/manage/event/{event}/delete"
            self.assertIn(url, owner.get("/quickevent/dashboard").text)
            self.assertEqual(owner.post(url, headers=headers, data={"confirm_delete":event}).status_code, 303)
        self.assertNotIn("data-delete-event aria-haspopup", owner.get("/quickevent/dashboard").text)

    def test_database_rejects_cross_event_associations(self):
        a, b = self.login("alice"), self.login("bob")
        ea, aa = self.create(a)
        eb, ab = self.create(b)
        media = self.upload(a, ea, aa, "alice")
        with connect() as db:
            for statement, values in (
                ("UPDATE albums SET event_id=? WHERE id=?", (eb, aa)),
                ("UPDATE media SET album_id=? WHERE id=?", (ab, media)),
                ("UPDATE media SET event_id=?,album_id=? WHERE id=?", (eb, ab, media)),
                ("UPDATE events SET owner_id=? WHERE id=?", ("bob", ea)),
            ):
                with self.assertRaises(sqlite3.IntegrityError):
                    db.execute(statement, values)

    def test_event_photo_size_depends_on_drive_space(self):
        client = self.login("alice")
        event, album = self.create(client)
        base = f"/quickevent/event/{event}/upload"
        headers = self.csrf(client)
        gb = 1024 ** 3

        def start(name, size):
            return client.post(base + "/session", headers=headers,
                               json={"album_id": album, "filename": name, "size": size})

        self.assertEqual(start("empty.jpg", 0).status_code, 400)
        self.assertEqual(start("too-large.mp4", 5 * gb + 1).status_code, 400)
        self.assertEqual(start("quota.jpg", 14 * gb).status_code, 507)
        self.assertEqual(start("large.jpg", 6 * gb).status_code, 200)

        # Exercise a genuine >10 MB photo across multiple Drive chunks.
        image = io.BytesIO()
        Image.new("RGB", (2048, 2048), "blue").save(image, "PNG", compress_level=0)
        photo = image.getvalue()
        self.assertGreater(len(photo), 10 * 1024 ** 2)
        session = start("event.png", len(photo))
        self.assertEqual(session.status_code, 200, session.data)
        media_id = session.json["media_id"]
        route = base + "/" + media_id
        chunk = 8 * 1024 ** 2
        for offset in range(0, len(photo), chunk):
            part = photo[offset:offset + chunk]
            end = offset + len(part)
            result = client.put(route + "/chunk", data=part, content_type="application/octet-stream",
                                headers={**headers, "Content-Range": f"bytes {offset}-{end-1}/{len(photo)}"})
            self.assertEqual(result.status_code, 200, result.data)
            self.assertEqual(result.json["next_offset"], end)
        file_id = result.json["completed_file"]["id"]
        done = client.post(route + "/complete", headers=headers, json={"drive_file_id": file_id})
        self.assertEqual(done.status_code, 200, done.data)
        self.assertEqual(self.services["alice"].data[file_id], photo)

    def test_independent_drives_and_disconnect(self):
        a, b = self.login("alice"), self.login("bob")
        e1, album1 = self.create(a)
        e2, album2 = self.create(b)
        self.assertNotEqual(e1, e2)
        for client, uid, event, other, album in [(a, "alice", e1, e2, album1), (b, "bob", e2, e1, album2)]:
            body = client.get("/quickevent/dashboard").get_data(as_text=True)
            self.assertIn(uid + "@example.org", body)
            self.assertIn(event, body)
            self.assertNotIn(other, body)
            self.assertNotIn("refresh-", body)
            self.assertIn("7.0 GB used", body)
            self.assertEqual(client.get("/quickevent/event/" + event).status_code, 200)
            self.upload(client, event, album, uid)
            self.assertTrue(any(v["name"] == "QuickEvent" for v in self.services[uid].items.values()))
        with connect() as db:
            tokens = db.execute("SELECT encrypted_tokens FROM drive_connections").fetchall()
            self.assertEqual(len(tokens), 2)
            self.assertNotEqual(tokens[0][0], tokens[1][0])
            self.assertNotIn("refresh-", tokens[0][0])
            with self.assertRaises(RuntimeError):
                drive._unpack("unknown", tokens[0][0])
        self.assertEqual(a.post("/quickevent/google/disconnect").status_code, 403)
        a.post("/quickevent/google/disconnect", headers=self.csrf(a))
        self.assertEqual(self.revoked, "refresh-alice")
        self.assertFalse(drive.is_connected("alice"))
        self.assertTrue(drive.is_connected("bob"))
        self.assertEqual(a.post("/quickevent/events/create", headers=self.csrf(a),
                                data={"name": "Offline", "access_pin": "4719"}).status_code, 503)
        self.upload(b, e2, album2, "bob")
        self.login("bob", client=a, status=403)
        self.assertFalse(drive.is_connected("alice"))
        self.login("alice", client=a)
        qe.init_quickevent_db()
        self.assertIn(e1, a.get("/quickevent/dashboard").get_data(as_text=True))

    def test_private_event_and_guest_revocation(self):
        a, b = self.login("alice"), self.login("bob")
        event, album = self.create(a, "Private celebration", False)
        media = self.upload(a, event, album, "alice")
        gallery = "/quickevent/event/" + event
        photo = "/quickevent/media/" + media
        guest = self.app.test_client()
        admin = self.super_admin()
        stats = admin.get("/quickevent/admin")
        self.assertIn(b"Platform statistics", stats.data)
        self.assertNotIn(b"Private celebration", stats.data)
        self.assertNotIn(b"alice@", stats.data)
        for other in (guest, b, admin):
            self.assertNotIn(b"Private celebration", other.get(gallery).data)
            for url in (gallery + "/api/media", gallery + "/qr", gallery + "/album/" + album + "/qr",
                        photo, photo + "?kind=thumbnail", photo + "?kind=preview"):
                self.assertIn(other.get(url).status_code, (401, 403, 404))
            self.assertEqual(other.post(gallery + "/upload/session", json={}).status_code, 403)
        self.assertEqual(b.get("/quickevent/admin").status_code, 302)
        for url in [f"event/{event}/{action}" for action in ("archive","restore","delete","album","photographer-token")] + [
                f"album/{album}/update", f"media/{media}/move", f"media/{media}/delete"]:
            self.assertEqual(b.post("/quickevent/manage/" + url, headers=self.csrf(b)).status_code, 404)
        self.assertEqual(b.post(gallery + "/guests", headers=self.csrf(b)).status_code, 404)
        self.assertEqual(a.get(gallery + "/qr").mimetype, "image/png")
        self.assertEqual(guest.post(gallery + "/unlock", data={"pin":"0000"}).status_code, 403)
        self.assertEqual(guest.post(gallery + "/unlock", data={"pin":"4719"}).status_code, 302)
        self.assertEqual(guest.get(gallery + "/api/media").json[0]["id"], media)
        self.assertEqual(guest.get(photo).status_code, 403)
        self.assertEqual(guest.get(photo + "?kind=thumbnail").status_code, 200)
        self.assertEqual(a.post(gallery + "/guests", data={"enabled":"0"}, headers=self.csrf(a)).status_code, 302)
        self.assertEqual(guest.get(photo + "?kind=preview").status_code, 403)
        self.assertEqual(guest.post(gallery + "/unlock", data={"pin":"4719"}).status_code, 404)
        a.post(gallery + "/guests", data={"enabled":"1","access_pin":"6800","guest_download":"on"}, headers=self.csrf(a))
        self.assertEqual(guest.get(photo).status_code, 403)
        self.assertEqual(guest.post(gallery + "/unlock", data={"pin":"6800"}).status_code, 302)
        self.assertEqual(guest.get(photo).status_code, 200)
        self.assertEqual(a.post("/quickevent/logout", headers=self.csrf(a)).status_code, 302)
        self.assertEqual(a.get("/quickevent/google/status").status_code, 401)

    def test_video_stream_permissions_and_account_quota(self):
        a, b = self.login("alice"), self.login("bob")
        ea, aa = self.create(a)
        eb, ab = self.create(b)
        video = b"\x00\x00\x00\x18ftypmp42" + bytes(320)
        for client, event, album, uid in ((a, ea, aa, "alice"), (b, eb, ab, "bob")):
            base = f"/quickevent/event/{event}/upload/"
            headers = self.csrf(client)
            payload = {"filename":"sample.mp4", "size":len(video), "mime_type":"video/mp4", "album_id":album}
            started = client.post(base + "session", headers=headers, json=payload)
            self.assertEqual(started.status_code, 200, started.data)
            media_id = started.json["media_id"]
            path = base + media_id
            other = b if client == a else a
            self.assertEqual(other.get(path + "/status").status_code, 403)
            self.assertEqual(other.post(path + "/cancel", headers=self.csrf(other)).status_code, 403)
            self.assertEqual(other.put(path + "/stream", data=video, headers=self.csrf(other)).status_code, 403)
            uploaded = client.put(path + "/stream", headers=headers, data=video, content_type="application/octet-stream")
            self.assertEqual(uploaded.status_code, 200, uploaded.data)
            file_id = uploaded.json["drive_file_id"]
            self.assertEqual(self.services[uid].data[file_id], video)
            self.assertEqual(client.post(path + "/complete", headers=headers,
                                         json={"drive_file_id":file_id}).status_code, 200)
            self.assertEqual(client.get("/quickevent/media/" + media_id + "?kind=preview").data, video)
            self.assertEqual(other.get("/quickevent/media/" + media_id + "?kind=preview").status_code, 403)
        quota = {"used":0,"total":500}
        with patch.object(qe, "storage_status", return_value=quota):
            for client, e, album in ((a, ea, aa), (b, eb, ab)):
                url = f"/quickevent/event/{e}/upload/session"
                details = {**payload, "album_id":album}
                self.assertEqual(client.post(url, headers=self.csrf(client), json=details).status_code, 200)
                self.assertEqual(client.post(url, headers=self.csrf(client), json=details).status_code, 507)

    def test_album_changes_and_photographer(self):
        a = self.login("alice")
        e, album = self.create(a)
        event_path = "/quickevent/event/" + e
        manage = "/quickevent/manage/event/" + e
        headers = self.csrf(a)
        self.assertEqual(a.post(manage + "/album", data={"name":"Reception"}).status_code, 403)
        self.assertEqual(a.post(manage + "/album", data={"name":"Reception"}, headers=headers).status_code, 302)
        self.assertEqual(a.post("/quickevent/manage/album/" + album + "/update",
                                data={"name":"Private", "hidden":"on"}, headers=headers).status_code, 302)
        invitation = a.post(manage + "/photographer-token", headers=headers).json
        token = invitation["token"]
        self.assertEqual(invitation["invitation_url"], "https://example.org/quickevent/photographer?token=" + token)
        with patch.object(qe, "_qr_response", side_effect=lambda url: url):
            self.assertEqual(a.get(event_path + "/qr").text, "https://example.org" + event_path)
            self.assertEqual(a.get(event_path + "/album/" + album + "/qr").text,
                             "https://example.org" + event_path + "?album=" + album)
        photo = self.app.test_client()
        pair = photo.post("/quickevent/api/photographer/pair", json={"token":token}).json
        self.assertNotIn(album, [item["id"] for item in pair["albums"]])
        self.assertEqual(photo.get("/quickevent/photographer?token=" + token).status_code, 200)
        self.assertEqual(photo.post(event_path + "/upload/session", json={
            "filename":"sample.jpg", "size":100, "album_id":album
        }, headers={"X-QuickEvent-Token":token}).status_code, 404)
        self.assertEqual(a.post(manage + "/archive", headers=headers).status_code, 302)
        self.assertEqual(photo.post("/quickevent/api/photographer/pair", json={"token":token}).status_code, 403)
        self.assertEqual(a.post(manage + "/restore", headers=headers).status_code, 302)
        self.assertEqual(a.get(event_path).status_code, 200)

    def test_disconnected_owner_never_uses_another_grant(self):
        a, b = self.login("alice"), self.login("bob")
        event, album = self.create(b)
        link = self.upload(b, event, album, "bob")
        b.post("/quickevent/google/disconnect", headers=self.csrf(b))
        self.assertTrue(drive.is_connected("alice"))
        self.assertEqual(b.get("/quickevent/media/" + link).status_code, 503)
        self.assertEqual(b.post(f"/quickevent/event/{event}/upload/session", headers=self.csrf(b),
                         json={"filename":"test.jpg","size":64,"album_id":album}).status_code, 503)
        self.assertFalse(self.services["alice"].data)
        self.assertEqual(a.get("/quickevent/google/status").json["account"], "alice@example.org")

    def test_public_sign_in_and_session_separation(self):
        client = self.login("alice", base_url="https://example.org")
        self.assertEqual(client.get("/quickevent/google/status").status_code, 401)
        dashboard = client.get("/quickevent/dashboard", base_url="https://example.org")
        self.assertIn(b"alice@example.org", dashboard.data)
        self.assertEqual(client.get("/quickevent/").status_code, 200)

    def test_public_tunnel_https_and_callback_errors(self):
        client = self.app.test_client()
        with patch.dict(os.environ, {"GOOGLE_PUBLIC_REDIRECT_URI": ""}):
            start = client.get("/quickevent/google/connect", base_url="http://example.org:443",
                               headers={"X-Forwarded-Proto": "https"})
        self.assertEqual(start.status_code, 302)
        self.assertIn("Secure", start.headers["Set-Cookie"])
        query = parse_qs(urlsplit(start.location).query)
        self.assertEqual(query["redirect_uri"], ["https://example.org/quickevent/google/callback"])
        callback = "/quickevent/google/callback?state=" + query["state"][0]
        denied = client.get(callback + "&error=access_denied", base_url="https://example.org")
        self.assertEqual(denied.status_code, 403)
        self.assertIn(b"Google did not grant access", denied.data)
        self.assertEqual(client.get(callback + "&code=retry", base_url="https://example.org").status_code, 400)
        insecure = client.get(callback + "&code=secret", base_url="http://example.org")
        self.assertEqual(insecure.status_code, 400)
        self.assertIsNone(insecure.location)
        self.assertNotIn(b"secret", insecure.data)

    def test_public_signin_never_falls_back_to_visitors_localhost(self):
        client = self.app.test_client()
        for base in ("https://wrong.example.org", "http://192.168.1.10:5000"):
            response = client.get("/quickevent/google/connect", base_url=base)
            self.assertEqual(response.status_code, 400)
            self.assertIsNone(response.location)
        with patch.dict(os.environ, {"GOOGLE_PUBLIC_REDIRECT_URI": "https://old.example.org/quickevent/google/callback"}):
            response = client.get("/quickevent/google/connect", base_url="https://example.org")
            self.assertEqual(response.status_code, 400)
            self.assertIsNone(response.location)
        local = client.get("/quickevent/google/connect", base_url="http://127.0.0.1")
        self.assertEqual(local.location, "http://localhost/quickevent/google/connect")

    def test_tools_and_public_auth(self):
        client = self.app.test_client()
        for url in ("/", "/send", "/receive", "/scanner", "/qr-generator", "/converter", "/passport",
                    "/quickevent", "/quickevent/admin/login", "/privacy-policy"):
            self.assertEqual(client.get(url, follow_redirects=True).status_code, 200, url)
        self.assertIn(b"Continue with Google", client.get("/quickevent").data)
        response = client.get("/quickevent/google/connect", base_url="https://example.org")
        query = parse_qs(urlsplit(response.location).query)
        self.assertEqual(query["redirect_uri"], [os.environ["GOOGLE_PUBLIC_REDIRECT_URI"]])
        self.assertEqual(query["scope"], drive.SCOPES)
        self.assertEqual(client.get("/quickevent/google/callback?state=bad").status_code, 400)
        uploaded = client.post("/upload", data={"files": (io.BytesIO(b"sample"), "test.txt")})
        # An OAuth visit does not authorize transfer uploads. Plaintext is never accepted.
        self.assertEqual(uploaded.status_code, 403)
        self.assertEqual(client.get("/file-status").status_code, 403)

    def test_workspace_owner_catalog_edit_and_private_event(self):
        owner, other = self.login("alice"), self.login("bob")
        url = "/quickevent/dashboard/events"
        self.assertEqual(self.app.test_client().get(url).status_code, 401)
        headers = {**self.csrf(owner), "Accept": "application/json"}
        data = dict(name="Private party", privacy="private", default_albums="on",
                    location="Pune", event_type="Wedding", start_date="2028-05-01")
        result = owner.post("/quickevent/events/create", headers=headers, data=data)
        self.assertEqual(result.status_code, 200)
        eid = result.json["event_id"]
        self.assertEqual(owner.post("/quickevent/events/create", headers=headers, data=data).status_code, 409)
        self.assertEqual(other.get(url).json["events"], [])
        event = owner.get(url).json["events"][0]
        self.assertFalse(event["available"])
        self.assertEqual([a["name"] for a in event["albums"]], list(qe.WEDDING_ALBUMS))
        self.assertNotIn("access_pin", event)
        self.assertNotIn("refresh-", owner.get(url).text)
        self.assertEqual(other.get("/quickevent/event/" + eid).status_code, 404)
        edit = "/quickevent/manage/event/" + eid + "/edit"
        self.assertEqual(owner.post(edit, data=data).status_code, 403)
        self.assertEqual(other.post(edit, headers=self.csrf(other), data=data).status_code, 404)
        data.update(name="Updated", location="Delhi", end_date="2027-01-02")
        self.assertEqual(owner.post(edit, headers=headers, data=data).status_code, 400)
        data["end_date"] = "2028-05-02"
        self.assertEqual(owner.post(edit, headers=headers, data=data).status_code, 200)
        event = owner.get(url).json["events"][0]
        self.assertEqual((event["name"], event["location"]), ("Updated", "Delhi"))
        self.assertFalse(event["guest_enabled"])

    def test_expired_gallery_and_private_screens_never_load_advertising(self):
        owner, guest = self.login("alice"), self.app.test_client()
        eid, aid = self.create(owner)
        media = self.upload(owner, eid, aid, "alice")
        gallery = "/quickevent/event/" + eid
        with patch.dict(os.environ, ADSENSE_SITE_READY="1", ADSENSE_MANUAL_ENABLED="1",
                        CERTIFIED_CMP_VERIFIED="1", GA4_MEASUREMENT_ID="G-TESTONLY"):
            pin = guest.get(gallery)
            self.assertEqual(guest.post(gallery + "/unlock", data={"pin":"4719"}).status_code, 302)
            for result in [pin, guest.get(gallery), owner.get(gallery),
                           owner.get("/quickevent/dashboard"), owner.get("/quickevent/google/status"),
                           owner.get("/quickevent/dashboard/events")]:
                self.assertEqual(result.status_code, 200)
                self.assertIn("noindex", result.headers["X-Robots-Tag"])
                self.assertEqual(result.headers["Referrer-Policy"], "no-referrer")
                for marker in ["adsbygoogle", "guide-ad.js", "googletagmanager", "G-TESTONLY",
                               "googlesyndication", "google-adsense-account", "certified-cmp.js"]:
                    self.assertNotIn(marker, result.text)
        with connect() as db:
            db.execute("UPDATE events SET expires_at=? WHERE id=?", ("2000-01-01", eid))
        self.assertEqual(guest.get(gallery).status_code, 404)
        self.assertEqual(guest.get(gallery + "/api/media").status_code, 403)
        self.assertEqual(guest.get("/quickevent/media/" + media + "?kind=thumbnail").status_code, 403)
        self.assertEqual(owner.get(gallery).status_code, 200)

    def test_edit_preserves_names_when_legacy_event_type_is_unknown(self):
        owner = self.login("alice")
        headers = {**self.csrf(owner), "Accept": "application/json"}
        result = owner.post("/quickevent/events/create", headers=headers, data={
            "name": "Old event", "bride_name": "Priya", "groom_name": "Sam", "access_pin": "4719",
        })
        eid = result.json["event_id"]
        edit = "/quickevent/manage/event/" + eid + "/edit"
        response = owner.post(edit, headers=headers, data={"name": "Updated event", "location": "Pune"})
        self.assertEqual(response.status_code, 200)
        event = owner.get("/quickevent/dashboard/events").json["events"][0]
        self.assertEqual((event["bride_name"], event["groom_name"]), ("Priya", "Sam"))

    def test_rotation_visits_guest_permissions_and_preview(self):
        owner, guest, other = self.login("alice"), self.app.test_client(), self.login("bob")
        eid, aid = self.create(owner)
        media = self.upload(owner, eid, aid, "alice")
        base = "/quickevent/event/" + eid
        rotate = "/quickevent/manage/event/" + eid + "/rotate"
        cat = lambda: owner.get("/quickevent/dashboard/events").json["events"][0]
        headers = self.csrf(owner)
        self.assertEqual(cat()["photos"], 1)
        self.assertEqual(cat()["guest_visits"], 0)
        self.assertEqual(guest.post(base + "/unlock", data={"pin": "1111"}).status_code, 403)
        for _ in range(2):
            self.assertEqual(guest.post(base + "/unlock", data={"pin": "4719"}).status_code, 302)
        self.assertEqual(cat()["guest_visits"], 1)
        self.assertEqual(other.post(rotate, headers=self.csrf(other)).status_code, 404)
        self.assertEqual(owner.post(rotate).status_code, 403)
        self.assertEqual(owner.post(rotate, headers=headers).status_code, 200)
        self.assertEqual(guest.get(base).status_code, 404)
        self.assertEqual(guest.post(base + "/unlock", data={"pin": "4719"}).status_code, 404)
        self.assertEqual(guest.get(base + "/api/media").status_code, 403)
        link = cat()["guest_url"]
        self.assertTrue(urlsplit(link).query.startswith("invite="))
        query = "?" + urlsplit(link).query
        self.assertIn("/unlock" + query, guest.get(base + query).text)
        with patch.object(qe, "_qr_response", side_effect=lambda data: data):
            self.assertEqual(owner.get(base + "/qr").text, link)
            album_link = owner.get(base + "/album/" + aid + "/qr").text
            self.assertEqual(parse_qs(urlsplit(album_link).query)["album"], [aid])
            self.assertEqual(parse_qs(urlsplit(album_link).query)["invite"], parse_qs(query[1:])["invite"])
        unlocked = guest.post(base + "/unlock" + query, data={"pin": "4719"}, follow_redirects=True)
        self.assertEqual(unlocked.status_code, 200)
        self.assertEqual(cat()["guest_visits"], 2)
        self.assertEqual(owner.post(base + "/guests", headers=headers, data={"permission_only":"1"}).status_code, 302)
        self.assertEqual(guest.get("/quickevent/media/" + media).status_code, 403)
        owner.post("/quickevent/manage/album/" + aid + "/update", headers=headers, data={"hidden":"on"})
        self.assertEqual(guest.get(base + "/api/media").json, [])
        self.assertEqual(owner.get(base + "/api/media?preview=1").json, [])
        self.assertNotIn('id="openUpload"', owner.get(base + "?preview=1").text)
        self.assertEqual(len(owner.get(base + "/api/media").json), 1)
        self.assertEqual(guest.get("/quickevent/media/" + media + "?kind=thumbnail").status_code, 404)

    def test_workspace_cover_album_delete_and_ownership(self):
        owner, other = self.login("alice"), self.login("bob")
        eid, aid = self.create(owner)
        foreign, foreign_album = self.create(other)
        media = self.upload(owner, eid, aid, "alice")
        b_media = self.upload(other, foreign, foreign_album, "bob")
        album = "/quickevent/manage/album/" + aid
        cover = "/quickevent/manage/event/" + eid + "/cover"
        headers = self.csrf(owner)
        self.assertEqual(owner.put(cover, headers=headers, data=b"invalid").status_code, 400)
        photo = io.BytesIO()
        Image.new("RGB", (32,16), "orange").save(photo, "JPEG")
        self.assertTrue(owner.put(cover, headers=headers, data=photo.getvalue(), content_type="image/jpeg").json["success"])
        self.assertEqual(other.get(cover).status_code, 404)
        self.assertEqual(owner.get(cover).mimetype, "image/jpeg")
        self.assertEqual(other.post(album + "/cover", headers=self.csrf(other), data={"media_id":media}).status_code, 404)
        self.assertEqual(owner.post(album + "/cover", headers=headers, data={"media_id":b_media}).status_code, 404)
        self.assertEqual(owner.post(album + "/cover", headers=headers, data={"media_id":media}).status_code, 200)
        catalog = "/quickevent/dashboard/events"
        self.assertEqual(owner.get(catalog).json["events"][0]["albums"][0]["cover"], media)
        saved = dict(self.services["alice"].data)
        confirm = {"confirm_delete":aid}
        self.assertEqual(owner.post(album+"/delete", headers=headers).status_code, 400)
        self.assertEqual(other.post(album+"/delete", headers=self.csrf(other), data=confirm).status_code, 404)
        self.assertEqual(owner.post(album+"/delete", data=confirm).status_code, 403)
        self.assertEqual(owner.post(album+"/delete", headers=headers, data=confirm).status_code, 200)
        self.assertEqual(owner.get(catalog).json["events"][0]["photos"], 0)
        self.assertEqual(saved, self.services["alice"].data)
        self.assertEqual(other.get(catalog).json["events"][0]["photos"], 1)
