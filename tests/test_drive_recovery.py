"""Only temporary databases and synthetic Drive accounts are permitted here."""
import concurrent.futures
import os
import re
import unittest
from unittest.mock import Mock, patch
from httplib2 import Response
from googleapiclient.errors import HttpError

import google_drive as drive
import quickevent as qe
import quickevent_drive_store as store
import test_quickevent as fixture
from database import connect

URL = "/quickevent/google/recovery"


class RecoveryTests(unittest.TestCase):
    setUp = fixture.QuickEventTest.setUp
    login = fixture.QuickEventTest.login
    csrf = fixture.QuickEventTest.csrf
    post = fixture.QuickEventTest.post
    put = fixture.QuickEventTest.put
    get = fixture.QuickEventTest.get
    create = fixture.QuickEventTest.create
    upload = fixture.QuickEventTest.upload

    def root(self, fid, owner="alice", **changes):
        item = dict(id=fid, name="Same name", createdTime="2020-03-04T00:00:00Z",
                    parents=[owner+"-root"], ownedByMe=True, shared=False, trashed=False,
                    mimeType=store.FOLDER, appProperties=store.ROOT_PROPS.copy())
        item.update(changes)
        self.services[owner].items[fid] = item
        return item

    def begin(self, uid="alice", client=None):
        client = client or self.app.test_client()
        self.assertEqual(client.get("/quickevent/google/connect").status_code, 302)
        with client.session_transaction() as session:
            state = session["qe_oauth_state"]
        creds = drive._credentials(dict(access_token=uid, refresh_token="private-refresh",
                                        token_expiry="2099-01-01T00:00:00"))
        with patch.object(drive, "_oauth_flow", return_value=Mock(credentials=creds)):
            response = client.get("/quickevent/google/callback", query_string=dict(state=state, code="test"))
        self.assertEqual(response.status_code, 303)
        self.assertTrue(response.location.endswith("/quickevent/dashboard"))
        self.assertEqual(client.get("/quickevent/google/status").status_code, 401)
        page = client.get(response.location)
        self.assertIn("Uploads are paused", page.text)
        self.assertEqual(page.status_code, 200, page.data[:150])
        self.assertIn("no-store", page.headers["Cache-Control"])
        self.assertNotIn(b"private-refresh", page.data)
        choices = re.findall(r'name="choice" value="([^"]+)"', page.text)
        self.assertEqual(len(choices), 2)
        return client, dict(confirm="yes", choice=choices[1],
                            csrf_token=self.csrf(client)["X-CSRF-Token"])

    def test_filter_false_matches_and_reuse(self):
        for fid, changes in (
            ("trashed", dict(trashed=True)), ("moved", dict(parents=["other"])),
            ("shared", dict(shared=True)), ("foreign", dict(ownedByMe=False)),
            ("not-folder", dict(mimeType="application/json")),
            ("other-app", dict(appProperties=dict(quickevent_type="root", quickevent_app="Other")))):
            self.root(fid, **changes)
        self.root("original")
        remote = self.services["alice"]
        with patch.object(remote, "create", side_effect=AssertionError):
            self.login("alice")
            self.root("another")
            self.login("alice")
            self.assertEqual(store.ensure_root_folder(remote), "original")

    def test_both_roots_trashed_then_owner_restores_one(self):
        self.root("first", trashed=True)
        original = self.root("second", trashed=True)
        remote = self.services["alice"]
        with patch.object(remote, "create", side_effect=AssertionError), patch.object(
                remote, "update", side_effect=AssertionError):
            with self.assertRaises(store.MappingConflict) as failure:
                remote._qe_owner = "alice"
                store.ensure_root_folder(remote, create=False)
            self.assertEqual(failure.exception.reason, "trashed")
            with connect() as db:
                self.assertFalse(db.execute("SELECT 1 FROM qe_drive_objects").fetchone())
            original["trashed"] = False
            self.login("alice")
            self.assertEqual(store.ensure_root_folder(remote), "second")
            self.assertTrue(remote.items["first"]["trashed"])

    def test_restricted_review_replay_and_privacy(self):
        self.root("private-first")
        self.root("private-second")
        service = self.services["alice"]
        service.data.update(photo=b"photo", video=b"video", metadata=b"event.json")
        before = service.data.copy()
        with self.assertLogs(level="WARNING") as captured:
            client, data = self.begin()
        logs = str(captured.output)
        self.assertIn("reason=duplicates", logs)
        self.assertIn("verified=2", logs)
        for private in ("private-first", "private-second", "alice", "private-refresh"):
            self.assertNotIn(private, logs)
            self.assertNotIn(private, client.get(URL).text)
        with connect() as db:
            self.assertFalse(db.execute("SELECT * FROM drive_connections").fetchone())
            self.assertFalse(db.execute("SELECT * FROM organizer_sessions").fetchone())
            self.assertNotIn("private-refresh", db.execute("SELECT grant_cipher FROM qe_root_reviews").fetchone()[0])
        self.assertEqual(self.app.test_client().get(URL).status_code, 403)
        for field in ("csrf_token", "confirm"):
            self.assertEqual(client.post(URL, data=dict(data, **{field:""})).status_code, 403)
        self.assertEqual(client.post(URL, data=dict(data, choice="private-first")).status_code, 409)
        with patch.object(service, "create", side_effect=AssertionError), patch.object(
                service, "update", side_effect=AssertionError):
            self.assertEqual(client.post(URL, data=data).status_code, 303)
            self.assertEqual(client.post(URL, data=data).status_code, 403)
            self.assertEqual(client.get("/quickevent/google/status").status_code, 200)
            self.assertEqual(store.ensure_root_folder(service), "private-second")
            self.login("alice", client)
        self.assertEqual(service.data, before)

    def test_expiry_account_switch_and_changed_parent(self):
        self.root("a")
        other = self.root("b")
        client, data = self.begin()
        with patch.object(drive, "_service", return_value=self.services["bob"]):
            self.assertEqual(client.post(URL, data=data).status_code, 403)
        with patch.dict(other, parents=["moved"]):
            self.assertEqual(client.post(URL, data=data).status_code, 409)
        with patch.object(store, "lookup", return_value=dict(other, shared=True)):
            self.assertEqual(client.post(URL, data=data).status_code, 403)
        with connect() as db:
            self.assertFalse(db.execute("SELECT * FROM qe_drive_objects").fetchone())
            db.execute("UPDATE qe_root_reviews SET expires=0")
        self.assertEqual(client.post(URL, data=data).status_code, 403)

    def test_hidden_my_drive_with_multiple_roots(self):
        self.root("a", parents=[])
        self.root("b", parents=[])
        remote = self.services["alice"]
        get = remote.get
        def scoped(fileId=None, **kw):
            if fileId == "root":
                raise HttpError(Response({"status": "404"}), b"{}")
            return get(fileId=fileId, **kw)
        remote.get = scoped
        remote.list = lambda **kw: fixture.result({"files": list(remote.items.values())})
        client, data = self.begin()
        self.assertEqual(client.post(URL, data=data).status_code, 303)
        self.assertEqual(store.ensure_root_folder(remote), "b")

    def test_existing_winner_cannot_be_overwritten(self):
        self.root("a")
        self.root("b")
        client, data = self.begin()
        with connect() as db:
            db.execute("""INSERT INTO qe_drive_objects VALUES
                       ('alice','root','root','','','a','alice-root','ready',1,1)""")
        self.assertEqual(client.post(URL, data=data).status_code, 409)
        self.assertEqual(client.get("/quickevent/google/status").status_code, 401)
        self.assertEqual(store.ensure_root_folder(self.services["alice"], create=False), "a")

    def test_trashed_dashboard_paused_until_owner_chooses(self):
        client = self.login("alice")
        eid, _ = self.create(client)
        remote = self.services["alice"]
        original = store.ensure_root_folder(remote)
        remote.items[original]["trashed"] = True
        with patch.object(remote, "create", side_effect=AssertionError):
            self.login("alice", client)
            page = client.get("/quickevent/dashboard")
            self.assertEqual(page.status_code, 200)
            self.assertIn("Restore in Google Drive", page.text)
            self.assertIn("Create new QuickEvent folder", page.text)
            self.assertIn(eid, page.text)
            self.assertFalse(client.get("/quickevent/google/status").json["connected"])
            response = client.post(f"/quickevent/event/{eid}/upload/session", headers=self.csrf(client), json={})
            self.assertEqual(response.status_code, 409)
            remote.items[original]["trashed"] = False
            self.login("alice", client)
            self.assertTrue(client.get("/quickevent/google/status").json["connected"])
            self.assertEqual(store.ensure_root_folder(remote), original)

    def mock_missing_ids(self, remote):
        get = remote.get
        def lookup(fileId=None, **kw):
            if fileId and fileId != "root" and fileId not in remote.items:
                raise HttpError(Response({"status": "404"}), b"{}")
            return get(fileId=fileId, **kw)
        remote.get = lookup

    def test_replace_trashed_root(self):
        client = self.login("alice")
        self.create(client)
        remote = self.services["alice"]
        old = store.ensure_root_folder(remote)
        self.mock_missing_ids(remote)
        remote.items[old]["trashed"] = True
        self.login("alice", client)
        data = dict(challenge=store.drive_pause("alice")["challenge"], confirm="deleted")
        url = "/quickevent/google/new-folder"
        headers = self.csrf(client)
        remote.items[old]["trashed"] = False
        self.assertEqual(client.post(url, headers=headers, data=data).status_code, 409)
        remote.items[old]["trashed"] = True
        self.assertEqual(client.post(url, headers=headers, data=data).status_code, 303)
        new = store.ensure_root_folder(remote)
        self.assertNotEqual(new, old)
        self.assertTrue(remote.items[old]["trashed"])
        self.assertEqual(remote.items[new]["name"], "QuickEvent")
        self.assertEqual(client.post(url, headers=headers, data=data).status_code, 409)
        self.login("alice", client)
        self.assertEqual(store.ensure_root_folder(remote), new)

    def test_permanent_loss_requires_confirmation_and_preserves_history(self):
        client = self.login("alice")
        eid, aid = self.create(client)
        remote = self.services["alice"]
        original = store.ensure_root_folder(remote)
        before = remote.data.copy()
        removed = remote.items.pop(original)
        self.mock_missing_ids(remote)
        self.login("alice", client)
        page = client.get("/quickevent/dashboard")
        self.assertIn("Create new QuickEvent folder", page.text)
        challenge = store.drive_pause("alice")["challenge"]
        url = "/quickevent/google/new-folder"
        data = dict(challenge=challenge, confirm="deleted")
        headers = self.csrf(client)
        self.assertEqual(client.post(url, data=data).status_code, 403)
        self.assertEqual(client.post(url, headers=headers, data=dict(challenge=challenge)).status_code, 403)
        remote.items[original] = removed
        self.assertEqual(client.post(url, headers=headers, data=data).status_code, 409)
        remote.items.pop(original)
        self.assertEqual(client.post(url, headers=headers, data=data).status_code, 303)
        self.assertEqual(client.post(url, headers=headers, data=data).status_code, 409)
        self.assertNotEqual(store.ensure_root_folder(remote), original)
        self.assertEqual(remote.data, before)
        with connect() as db:
            self.assertEqual(db.execute("SELECT drive_id FROM qe_drive_legacy").fetchone()[0], original)
            self.assertTrue(db.execute("SELECT 1 FROM albums WHERE id=? AND event_id=?", (aid, eid)).fetchone())

    def test_missing_root_with_history_cannot_create(self):
        client = self.login("alice")
        self.create(client)
        remote = self.services["alice"]
        original = store.ensure_root_folder(remote)
        with connect() as db:
            db.execute("DELETE FROM qe_drive_objects WHERE kind='root'")
        remote.items.pop(original)
        with patch.object(remote, "create", side_effect=AssertionError):
            with self.assertRaises(store.MappingConflict) as failure:
                store.ensure_root_folder(remote)
        self.assertEqual(failure.exception.reason, "missing_history")

    def test_history_and_existing_media(self):
        client = self.login("alice")
        eid, aid = self.create(client)
        mid = self.upload(client, eid, aid, "alice")
        remote = self.services["alice"]
        original = store.ensure_root_folder(remote)
        self.root("unrelated")
        with connect() as db:
            db.execute("DELETE FROM qe_drive_objects WHERE kind='root'")
        before = remote.data.copy()
        self.login("alice", client)
        self.assertEqual(store.ensure_root_folder(remote), original)
        self.assertEqual(client.get("/quickevent/media/"+mid).status_code, 200)
        self.assertEqual(remote.data, before)
        with connect() as db:
            db.execute("DELETE FROM qe_drive_objects WHERE kind='root'")
        remote.items[original]["trashed"] = True
        with self.assertRaises(store.MappingConflict):
            store.ensure_root_folder(remote)
        self.assertEqual(remote.data, before)

    def test_competing_confirmations(self):
        self.root("private-first")
        self.root("private-second")
        client, data = self.begin()
        cookie = client.get_cookie(self.app.config["SESSION_COOKIE_NAME"])
        def confirm(_):
            browser = self.app.test_client()
            browser.set_cookie(cookie.key, cookie.value)
            return browser.post(URL, data=data).status_code
        with concurrent.futures.ThreadPoolExecutor(4) as pool:
            statuses = list(pool.map(confirm, range(4)))
        self.assertEqual(statuses.count(303), 1, statuses)
        self.assertTrue(set(statuses) <= {303, 403, 409})
        with connect() as db:
            self.assertEqual(db.execute("SELECT COUNT(*) FROM qe_drive_objects").fetchone()[0], 1)
            self.assertEqual(db.execute("SELECT COUNT(*) FROM organizer_sessions").fetchone()[0], 1)
            self.assertFalse(db.execute("SELECT 1 FROM qe_root_reviews").fetchone())

    def test_reconnect_with_split_history(self):
        client = self.login("alice")
        first, album = self.create(client)
        second, _ = self.create(client, "Party")
        remote = self.services["alice"]
        old_root = store.ensure_root_folder(remote)
        self.root("second-root")
        with connect() as db:
            db.execute("DELETE FROM qe_drive_objects WHERE kind='root'")
            db.execute("UPDATE qe_drive_objects SET parent_id='second-root' WHERE kind='event' AND event_id=?",
                       (second,))
            other = db.execute("SELECT drive_id FROM qe_drive_objects WHERE kind='event' AND event_id=?",
                               (second,)).fetchone()[0]
        remote.items[other]["parents"] = ["second-root"]
        client, data = self.begin(client=client)
        before = remote.data.copy()
        self.assertEqual(client.post(URL, data=data).status_code, 303)
        with patch.object(remote, "create", side_effect=AssertionError):
            tree = store.ensure_event_folders(remote, first, "Wedding", [("Photos", album)], required=())
            self.assertEqual(remote.items[tree["event_id"]]["parents"], [old_root])
            self.assertEqual(store.ensure_event_folders(remote, second, "Party", [])["event_id"], other)
            with patch.dict(remote.items[old_root], shared=True), self.assertRaises(store.UnsafeFolder):
                store.ensure_event_folders(remote, first, "Wedding", [])
        self.assertEqual(remote.data, before)

    def test_concurrent_login_with_repeated_page_id(self):
        root = self.root("only")
        remote = self.services["alice"]
        attempts = []
        for _ in range(4):
            browser = self.app.test_client()
            browser.get("/quickevent/google/connect")
            with browser.session_transaction() as state:
                attempts.append((browser, state["qe_oauth_state"]))
        def callback(attempt):
            browser, state = attempt
            return browser.get("/quickevent/google/callback", query_string=dict(state=state, code="ok")).status_code
        grant = drive._credentials(dict(access_token="alice", refresh_token="test", token_expiry="2099-01-01"))
        with patch.object(remote, "list", return_value=fixture.result({"files":[root, root]})), patch.object(
                remote, "create", side_effect=AssertionError), patch.object(
                drive, "_oauth_flow", return_value=Mock(credentials=grant)):
            with concurrent.futures.ThreadPoolExecutor(4) as pool:
                self.assertEqual(list(pool.map(callback, attempts)), [302]*4)
        with connect() as db:
            self.assertEqual(db.execute("SELECT COUNT(*) FROM qe_drive_objects").fetchone()[0], 1)

    def test_media_reference_without_folder_mappings(self):
        client = self.login("alice")
        eid, aid = self.create(client)
        self.upload(client, eid, aid, "alice")
        remote = self.services["alice"]
        expected = store.ensure_root_folder(remote)
        self.root("empty")
        with connect() as db:
            db.execute("DELETE FROM qe_drive_objects")
        review = store.inspect_roots(remote, "alice-root")
        self.assertEqual(review.selected, expected)
        self.assertEqual(review.candidates[expected].photos, 1)

    def test_timeout_does_not_repeat_create(self):
        service = self.services["alice"]
        service._qe_owner = "alice"
        create = service.create
        req = Mock(execute=Mock(side_effect=TimeoutError))
        def lost_response(**kwargs):
            create(**kwargs)
            return req
        with patch.object(service, "create", side_effect=lost_response) as send:
            with self.assertRaises(TimeoutError):
                store.ensure_root_folder(service)
            req.execute.assert_called_once()
            self.assertIn(store.ensure_root_folder(service), service.items)
            send.assert_called_once()

    def test_atomic_rollback(self):
        self.root("first")
        self.root("second")
        client, data = self.begin()
        with patch.object(drive, "save_account", side_effect=RuntimeError("private")):
            self.assertEqual(client.post(URL, data=data).status_code, 503)
        with connect() as db:
            self.assertFalse(db.execute("SELECT 1 FROM qe_drive_objects").fetchone())
            self.assertTrue(db.execute("SELECT 1 FROM qe_root_reviews").fetchone())
        self.assertEqual(client.post(URL, data=data).status_code, 303)

    @unittest.skipUnless(os.getenv("QE_RECOVERY_TEST_POSTGRES"), "Requires empty disposable PostgreSQL")
    def test_postgres_recovery(self):
        with patch.dict(os.environ, DATABASE_URL=os.environ["QE_RECOVERY_TEST_POSTGRES"]):
            with connect() as db:
                self.assertIsNone(db.execute("SELECT to_regclass('public.events')").fetchone()[0])
            qe.init_quickevent_db()
            self.test_competing_confirmations()
            qe.init_quickevent_db()
            self.assertEqual(store.ensure_root_folder(self.services["alice"]), "private-second")
