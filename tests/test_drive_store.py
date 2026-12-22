"""Synthetic Drive only. Share the integration fixture without collecting its tests twice."""
import concurrent.futures as futures
import multiprocessing
import os
import threading
import unittest
from unittest.mock import Mock, patch
from httplib2 import Response
from googleapiclient.errors import HttpError

import test_quickevent as fixture
import quickevent_drive_store as store
import quickevent as qe
from database import connect
from scripts.audit_drive_duplicates import inventory
from scripts.reconcile_drive_folders import plan


def http(code):
    return HttpError(Response({"status": str(code)}), b"{}")


class ConcurrentDrive(fixture.DriveDouble):
    def __init__(self, owner):
        super().__init__(owner)
        self._qe_owner = owner
        self.lock = threading.Lock()

    def list(self, **kwargs):
        return fixture.result({"files": []})  # indefinitely stale listing

    def create(self, body, **kwargs):
        with self.lock:
            if body.get("id") in self.items:
                raise http(409)
            return super().create(body, **kwargs)

    def get(self, **kwargs):
        try:
            return super().get(**kwargs)
        except KeyError:
            raise http(404)


class StoreTests(unittest.TestCase):
    setUp = fixture.QuickEventTest.setUp
    login = fixture.QuickEventTest.login
    csrf = fixture.QuickEventTest.csrf
    post = fixture.QuickEventTest.post
    put = fixture.QuickEventTest.put
    get = fixture.QuickEventTest.get
    create = fixture.QuickEventTest.create
    upload = fixture.QuickEventTest.upload

    def test_concurrent_cold_start_and_100_mixed_uploads(self):
        service = ConcurrentDrive("alice")
        barrier = threading.Barrier(100)
        def send(index):
            barrier.wait(timeout=60)
            tree = store.ensure_event_folders(service, "e", "Party", [("hpy", "a")])
            kind, mime = ("Photos", "image/png") if index % 2 else ("Videos", "video/mp4")
            target = tree["albums"]["a"][kind]
            fixture.drive.create_drive_file(service, str(index), target, b"test", mime)
            return target
        with futures.ThreadPoolExecutor(100) as pool:
            targets = list(pool.map(send, range(100)))
        self.assertEqual(len(set(targets)), 2)
        self.assertEqual(len(service.items), 107)
        self.assertEqual(sorted(targets.count(t) for t in set(targets)), [50, 50])

    def test_crash_after_remote_create_and_failed_promotion(self):
        service = ConcurrentDrive("alice")
        original = service.create
        def interrupted(**kwargs):
            original(**kwargs)
            raise TimeoutError()
        with patch.object(service, "create", interrupted), self.assertRaises(TimeoutError):
            store.ensure_root_folder(service)
        with connect() as db:
            row = db.execute("SELECT * FROM qe_drive_objects").fetchone()
            self.assertEqual(row["state"], "reserved")
        original_connect = store.connect
        with patch.object(store, "connect", side_effect=[original_connect(), RuntimeError("commit failure")]):
            with self.assertRaises(RuntimeError):
                store.ensure_root_folder(service)
        qe.init_quickevent_db()
        self.assertEqual(store.ensure_root_folder(service), row["drive_id"])
        self.assertEqual(len(service.items), 1)

    def test_duplicate_audit_and_legacy_media(self):
        client = self.login("alice")
        eid, aid = self.create(client)
        mid = self.upload(client, eid, aid, "alice")
        remote = self.services["alice"]
        original = next(x for x in remote.items.values() if x["appProperties"].get("quickevent_type") == "album")
        remote.items["duplicate"] = dict(original, id="duplicate")
        before = dict(remote.data)
        with patch.object(remote, "create", side_effect=AssertionError), patch.object(
                remote, "update", side_effect=AssertionError), connect() as db:
            audit = inventory(db, remote, "alice")
            group = next(x for x in audit["groups"] if x["kind"] == "album")
            self.assertTrue(group["duplicate"])
            self.assertEqual(group["recommended"], original["id"])
            self.assertEqual(len(plan(audit)["additive_only"]), 1)
            self.assertEqual(store.ensure_event_folders(remote, eid, "Wedding", [("hpy", aid)])[
                             "albums"][aid]["id"], original["id"])
        self.assertEqual(remote.data, before)
        self.assertEqual(client.get("/quickevent/media/" + mid).status_code, 200)

    def test_ambiguous_unmapped_and_pagination(self):
        remote = ConcurrentDrive("alice")
        props = {"quickevent_type":"root", "quickevent_app":"QuickShare"}
        root = dict(parents=["alice-root"], appProperties=props, mimeType=store.FOLDER,
                    ownedByMe=True, shared=False, trashed=False)
        remote.list = Mock(side_effect=[fixture.result({"files":[dict(root,id="x")], "nextPageToken":"second"}),
                                       fixture.result({"files":[dict(root,id="y")]})])
        with self.assertRaises(RuntimeError):
            store.ensure_root_folder(remote)
        self.assertFalse(remote.items)

    def test_access_errors_and_trashed_mapping_never_replace(self):
        remote = ConcurrentDrive("alice")
        fid = store.ensure_root_folder(remote)
        for code in (401, 403, 404, 429, 500, 503):
            req = Mock()
            req.execute.side_effect = http(code)
            with patch.object(store.time, "sleep"), patch.object(remote, "get", return_value=req), self.assertRaises(HttpError):
                store.resolve(remote, "QuickEvent", "alice-root", remote.items[fid]["appProperties"])
            self.assertEqual(req.execute.call_count, 3 if code in (429, 500, 503) else 1)
        for field, value in (("trashed",True), ("shared",True), ("parents",["other"]), ("ownedByMe",False)):
            with patch.dict(remote.items[fid], {field:value}), self.assertRaises(RuntimeError):
                store.ensure_root_folder(remote)
        self.assertEqual(len(remote.items), 1)

    def test_event_and_album_replay_rename_and_normalization(self):
        client = self.login("alice")
        headers = self.csrf(client)
        data = dict(name="Party", access_pin="4719", idempotency_key="one")
        first = client.post("/quickevent/events/create", headers=headers, data=data)
        self.assertEqual(first.status_code, 302)
        self.assertEqual(client.post("/quickevent/events/create", headers=headers, data=data).location, first.location)
        eid = first.location.split("/")[-1]
        url = "/quickevent/manage/event/" + eid + "/album"
        payload = dict(name="hpy", idempotency_key="two")
        with patch.object(qe, "_write_album", side_effect=TimeoutError):
            self.assertEqual(client.post(url, headers=headers, data=payload).status_code, 503)
        for _ in range(2):
            self.assertEqual(client.post(url, headers=headers, data=payload).status_code, 302)
        self.assertEqual(client.post(url, headers=headers, data=dict(name="  ＨＰＹ ")).status_code, 409)
        with connect() as db:
            rows = db.execute("SELECT id FROM albums WHERE event_id=?", (eid,)).fetchall()
        self.assertEqual(len(rows), 1)
        remote = self.services["alice"]
        before = set(remote.items)
        self.assertEqual(client.post("/quickevent/manage/album/" + rows[0][0] + "/update",
                                     data=dict(name="after"), headers=headers).status_code, 302)
        self.assertEqual(set(remote.items), before)
        self.assertIn("hpy", [x["name"] for x in remote.items.values()])

    def test_parallel_album_posts(self):
        client = self.login("alice")
        eid, _ = self.create(client)
        headers = self.csrf(client)
        cookie = client.get_cookie(self.app.config["SESSION_COOKIE_NAME"])
        def submit(_):
            browser = self.app.test_client()
            browser.set_cookie(cookie.key, cookie.value)
            return browser.post("/quickevent/manage/event/" + eid + "/album", headers=headers,
                                data=dict(name="hpy", idempotency_key="same")).status_code
        with futures.ThreadPoolExecutor(5) as pool:
            statuses = list(pool.map(submit, range(5)))
        self.assertEqual(statuses, [302]*5)
        with connect() as db:
            self.assertEqual(db.execute("SELECT COUNT(*) FROM albums WHERE name='hpy'").fetchone()[0], 1)

    def test_multiple_processes_share_reserved_ids(self):
        # Simulate a worker dying after reserving, before issuing a create.
        with connect() as db:
            db.execute("INSERT INTO qe_drive_objects VALUES ('alice','root','root','','','fixed','alice-root','reserved',0,0)")
        with futures.ProcessPoolExecutor(3, mp_context=multiprocessing.get_context("spawn")) as pool:
            ids = list(pool.map(recover_root, ["alice"] * 3))
        self.assertEqual(ids, ["fixed"] * 3)

    @unittest.skipUnless(os.getenv("QE_DISPOSABLE_POSTGRES_URL"), "No isolated PostgreSQL supplied")
    def test_postgres(self):
        with patch.dict(os.environ, DATABASE_URL=os.environ["QE_DISPOSABLE_POSTGRES_URL"]):
            with connect() as db:
                self.assertIsNone(db.execute("SELECT to_regclass('public.events')").fetchone()[0])
            qe.init_quickevent_db()
            self.test_parallel_album_posts()


def recover_root(owner):
    service = ConcurrentDrive(owner)
    service.items["fixed"] = dict(id="fixed", name="QuickEvent", parents=[owner+"-root"],
        mimeType=store.FOLDER, trashed=False, shared=False, ownedByMe=True,
        appProperties=dict(quickevent_type="root", quickevent_app="QuickShare"))
    return store.ensure_root_folder(service)
