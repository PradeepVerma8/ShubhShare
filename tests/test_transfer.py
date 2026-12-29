"""Cold storage, transport and ownership checks. No production storage or sign-ins."""
from concurrent.futures import ThreadPoolExecutor
import hashlib
import io
import os
import errno
import json
import re
import secrets
import time
import unittest
from unittest.mock import patch

from cryptography.hazmat.primitives.ciphers.aead import AESGCM
import test_publishing
import transfer

HTTPS = "https://localhost"
LIMIT = 10 * 1024 ** 2


class TransferTest(unittest.TestCase):
    def setUp(self):
        site = test_publishing.PublicSite()
        self.addCleanup(site.doCleanups)
        site.setUp()
        self.app = site.app
        self.root = site.root / "transfer"
        self.sender = self.device("/send")
        self.rec = self.device("/receive")
        self.stranger = self.device("/connect")
        self.start()

    def device(self, url):
        client = self.app.test_client()
        response = client.get(url, base_url=HTTPS)
        self.assertEqual(response.status_code, 200)
        self.assertIn("Secure;", response.headers["Set-Cookie"])
        self.assertIn("HttpOnly", response.headers["Set-Cookie"])
        self.assertIn("SameSite=Lax", response.headers["Set-Cookie"])
        client.auth = {"X-Transfer-CSRF": re.search(r'data-transfer-csrf="([^"]+)"', response.text)[1]}
        return client

    def post(self, device, path, data):
        return device.post(path, json=data, base_url=HTTPS, headers=device.auth)

    def start(self):
        self.info = self.post(self.sender, "/transfer/start", {"begin": True}).json
        for client in (self.sender, self.rec, self.stranger):
            client.auth["X-Transfer-ID"] = self.info["id"]
        self.sender.auth.update({"X-Batch-ID": self.info["batch"], "X-Transfer-Version": "1"})
        self.key = AESGCM.generate_key(bit_length=256)

    def pair(self, client=None):
        response = self.post(client or self.rec, "/connect", {"code": self.info["code"]})
        self.assertEqual(response.status_code, 200)

    def test_reload_replaces_room_and_does_not_repeat_reset_on_retry(self):
        self.pair()
        original = self.info
        data = dict(begin=True, resetBatch=original["batch"], operation=secrets.token_hex(16))
        fresh = self.post(self.sender, "/transfer/start", data).json
        self.assertNotEqual(fresh["id"], original["id"])
        self.assertNotEqual(fresh["ticket"], original["ticket"])
        self.assertEqual(self.post(self.sender, "/transfer/start", data).json["id"], fresh["id"])
        self.assertEqual(self.post(self.stranger, "/connect", {"ticket":original["ticket"]}).status_code, 403)
        self.assertFalse(self.rec.get("/transfer/resume", base_url=HTTPS, headers=self.rec.auth).json)

    def part(self, raw=b"private document"):
        fid, proof = secrets.token_hex(16), secrets.token_urlsafe(24)
        iv = secrets.token_bytes(12)
        meta = json.dumps({"name": "secret.txt", "type": "text/plain", "proof":proof}).encode()
        aad = b"\x83\x68Encrypt0\x43\xa1\x01\x03\x58\x63SS1" + (
            self.info["id"] + self.info["batch"] + fid).encode()
        ct = AESGCM(self.key).encrypt(iv, meta.ljust(2048) + raw, aad)
        blob = bytes.fromhex("d08343a10103a1054c") + iv + b"\x5a" + len(ct).to_bytes(4, "big") + ct
        name = fid + "." + hashlib.sha256(proof.encode()).hexdigest()
        return blob, name, proof

    def upload(self, *items, client=None):
        c = client or self.sender
        parts = [(io.BytesIO(blob), name, "application/octet-stream") for blob, name, _ in items]
        result = c.post("/upload", base_url=HTTPS, headers=c.auth, data={"files":parts})
        result.request.input_stream.close()
        return result

    def get(self, path, client=None):
        c = client or self.rec
        return c.get(path, base_url=HTTPS, headers=c.auth)

    def status(self):
        return self.get("/file-status?receiver=1").json

    def test_code_is_consumed_once_and_renewal_keeps_existing_pair(self):
        self.pair()
        self.assertTrue(self.get("/file-status", self.sender).json["codeUsed"])
        self.assertNotIn("codeUsed", self.status())
        self.assertEqual(self.post(self.stranger, "/connect", {"code":self.info["code"]}).status_code, 403)
        fresh = self.post(self.sender, "/transfer/start", {"renew": True}).json
        self.assertEqual(fresh["batch"], self.info["batch"])
        self.assertEqual(self.post(self.stranger, "/connect", {"code":fresh["code"]}).status_code, 200)
        self.assertEqual(self.status()["batch"], fresh["batch"])

    def test_concurrent_pair_uses_only_one_code(self):
        with ThreadPoolExecutor(max_workers=2) as pool:
            attempts = [pool.submit(self.post, client, "/connect", {"code":self.info["code"]})
                        for client in (self.rec, self.stranger)]
        self.assertEqual(sorted(a.result().status_code for a in attempts), [200,403])

    def test_prepaired_quickqr_stops_at_the_next_sender_tab(self):
        self.assertEqual(self.post(self.sender, "/transfer/end", {}).status_code, 200)
        invite = self.post(self.sender, "/transfer/start", {}).json
        self.assertIsNone(invite["batch"])
        self.assertEqual(self.post(self.rec, "/connect", {"code":invite["code"]}).status_code, 200)
        self.start()
        self.assertIsNone(self.info["code"])
        def exchange():
            return self.post(self.rec, "/transfer/request-access",
                             {"batch":self.info["batch"], "publicKey":"A"*512}).status_code
        self.assertEqual(exchange(), 200)
        self.start()
        self.assertEqual(exchange(), 403)
        self.assertEqual(self.post(self.stranger, "/connect", {"ticket":invite["ticket"]}).status_code, 403)

    def test_exchange_is_bound_to_receiver_room_and_batch(self):
        self.pair()
        self.assertEqual(self.post(self.stranger, "/connect", {"ticket":self.info["ticket"]}).status_code, 200)
        request = dict(batch=self.info["batch"], publicKey="A"*512)
        ask = "/transfer/request-access"
        decide = "/transfer/complete-pairing"
        self.assertEqual(self.post(self.sender, ask, request).status_code, 403)
        self.assertEqual(self.post(self.rec, ask, dict(request, publicKey="bad")).status_code, 400)
        ref = self.post(self.rec, ask, request).json["id"]
        self.assertEqual(self.get("/file-status",self.sender).json["pending"],
                         {"id":ref,"publicKey":request["publicKey"]})
        decision = dict(batch=request["batch"], id=ref, envelope="B"*512)
        self.assertEqual(self.post(self.stranger, decide, decision).status_code, 403)
        self.assertEqual(self.post(self.sender, decide, dict(decision,batch="0"*32)).status_code, 403)
        self.assertIsNone(self.status()["exchange"]["envelope"])
        self.assertEqual(self.post(self.sender, decide, decision).status_code, 200)
        self.assertEqual(self.post(self.sender, decide, decision).status_code, 409)
        self.assertEqual(self.status()["exchange"],{"id":ref, "envelope":decision["envelope"]})
        self.assertNotIn("exchange",self.get("/file-status?receiver=1",self.stranger).json)
        self.assertNotIn("pending",self.get("/file-status",self.sender).json)
        self.start()
        self.assertNotIn("exchange",self.status())
        self.assertEqual(self.post(self.rec,ask,request).status_code,409)
        self.assertEqual(self.post(self.rec,ask,dict(request,batch=self.info["batch"])).status_code,403)

    def test_stale_pairing_requests_cannot_complete(self):
        self.pair()
        def ask():
            return self.post(self.rec, "/transfer/request-access",
                             dict(batch=self.info["batch"],publicKey="A"*512)).json["id"]
        def complete(ref):
            return self.post(self.sender,"/transfer/complete-pairing",
                             dict(batch=self.info["batch"],id=ref,envelope="B"*512)).status_code
        old, current = ask(), ask()
        self.assertEqual(complete(old),409)
        with patch("transfer.time.time",return_value=time.time()+transfer.EXCHANGE_LIFETIME+1):
            self.assertNotIn("exchange", self.status())
            self.assertEqual(complete(current),409)
        current = ask()
        self.assertEqual(self.post(self.rec,"/disconnect",{}).status_code,200)
        self.assertEqual(complete(current),409)

    def test_new_key_keeps_previous_batch_separate(self):
        self.pair()
        previous = self.info["batch"]
        self.assertEqual(self.upload(*(self.part() for _ in range(12))).status_code, 200)
        self.assertEqual(len(self.status()["files"]), 12)
        self.start()
        self.assertEqual(self.status()["files"], [])
        self.assertEqual(self.upload(*(self.part() for _ in range(3))).status_code, 200)
        for result in (self.status(), self.get("/file-status", self.sender).json):
            self.assertEqual(len(result["files"]), 3)
            self.assertTrue(all(f["batch"] == self.info["batch"] for f in result["files"]))
        self.rec.auth["X-Batch-ID"] = previous
        self.assertEqual(len(self.status()["files"]), 12)
        self.assertEqual(self.status()["batch"], previous)
        self.rec.auth["X-Batch-ID"] = "bad"
        self.assertEqual(self.get("/file-status?receiver=1").status_code, 400)

    def test_report_restricts_receiver_without_deleting_upload(self):
        import support
        self.pair()
        self.assertEqual(self.upload(self.part()).status_code, 200)
        status = self.status()
        path = status["files"][0]["url"]
        code = status["reportCode"]
        with support.queue() as db:
            db.execute("INSERT INTO restrictions VALUES (?,?,?)", (code, "review", int(time.time())))
        self.assertEqual(self.get(path).status_code, 403)
        self.assertEqual(self.get("/file-status?receiver=1").status_code, 403)
        with support.queue() as db:
            db.execute("DELETE FROM restrictions WHERE ticket=?", ("review",))
        self.assertEqual(self.get(path).status_code, 200)

    def test_limits_and_sealed_only(self):
        self.assertEqual(self.app.config["MAX_CONTENT_LENGTH"], 5 * 1024 ** 3)
        self.assertEqual(self.upload((b"x"*4096, "secret.txt", "")).status_code, 400)
        self.assertEqual(self.upload(self.part(bytes(LIMIT+1))).status_code, 413)
        self.assertEqual(self.upload(self.part(bytes(LIMIT//2)), self.part(bytes(LIMIT//2+1))).status_code, 413)
        for sizes in [(LIMIT,), (LIMIT//2, LIMIT//2), (0,1)]:
            self.start()
            self.assertEqual(self.upload(*(self.part(bytes(n)) for n in sizes)).status_code, 200)
        self.assertEqual(self.upload(self.part()).status_code, 409)

    def test_receipt_ownership_and_verified_save(self):
        self.pair()
        blob, name, proof = self.part()
        self.assertTrue(self.upload((blob, name, proof)).json["success"])
        file = self.status()["files"][0]
        path, = self.root.rglob("*.cose")
        self.assertNotIn("secret", path.name)
        self.assertNotIn(file["id"], path.name)
        self.assertEqual(path.read_bytes(), blob)
        self.assertNotIn(b"secret.txt", blob)
        self.assertNotIn(b"private document", blob)
        result = self.get(file["url"])
        self.assertEqual(result.data, blob)
        self.assertEqual(result.mimetype, "application/octet-stream")
        self.assertTrue(path.exists())
        self.assertEqual(self.get(file["url"], self.stranger).status_code, 403)
        self.assertEqual(self.get("/file-status?receiver=1", self.stranger).status_code, 403)
        self.assertNotIn("X-QuickShare-Receipt", self.rec.head(file["url"], headers=self.rec.auth, base_url=HTTPS).headers)
        ack = {"receipt":result.headers["X-QuickShare-Receipt"], "proof":proof}
        self.assertEqual(self.post(self.rec, "/confirm-download", ack).status_code, 403)
        self.assertEqual(self.post(self.stranger, "/connect", {"ticket":self.info["ticket"]}).status_code, 200)
        for device in (self.rec, self.stranger):
            device.auth["X-QuickShare-Confirm"] = "1"
        self.assertEqual(self.post(self.stranger, "/confirm-download", ack).status_code, 403)
        self.assertEqual(self.post(self.rec, "/confirm-download", dict(ack, proof="X"*32)).status_code, 403)
        self.assertTrue(path.exists())
        self.assertTrue(self.post(self.rec, "/confirm-download", ack).json["success"])
        self.assertFalse(path.exists())
        self.assertEqual(self.status()["files"], [])
        self.assertEqual(self.status()["completed"][0]["id"], file["id"])

    def test_receiver_decline_removes_only_one_file_and_keeps_receipts_distinct(self):
        self.pair()
        first, second = self.part(b"save"), self.part(b"skip")
        self.assertEqual(self.upload(first, second).status_code, 200)
        save, skip = self.status()["files"]
        self.rec.auth["X-QuickShare-Confirm"] = "1"

        def receipt(file, item):
            result = self.get(file["url"])
            return {"receipt": result.headers["X-QuickShare-Receipt"], "proof": item[2]}

        late = receipt(skip, second)
        payload = {"batch": skip["batch"], "id": skip["id"]}
        for client in (self.stranger, self.sender):
            self.assertEqual(self.post(client, "/transfer/decline", payload).status_code, 403)
        self.assertEqual(self.post(self.rec, "/transfer/decline", dict(payload, batch="0"*32)).status_code, 403)
        self.assertEqual(self.rec.post("/transfer/decline", json=payload, base_url=HTTPS,
                                      headers={"X-Transfer-ID": self.info["id"]}).status_code, 403)
        self.assertEqual(len(self.status()["files"]), 2)
        for _ in range(2):
            self.assertTrue(self.post(self.rec, "/transfer/decline", payload).json["success"])
        self.assertEqual(self.get(skip["url"]).status_code, 410)
        self.assertEqual(self.post(self.rec, "/confirm-download", late).status_code, 403)
        self.assertEqual([p.read_bytes() for p in self.root.rglob("*.cose")], [first[0]])
        for status in (self.status(), self.get("/file-status", self.sender).json):
            self.assertEqual(status["cancelled"], [payload])
            self.assertFalse(status["completed"])
            self.assertEqual([f["id"] for f in status["files"]], [save["id"]])
        self.assertTrue(self.post(self.rec, "/confirm-download", receipt(save, first)).json["success"])
        saved = dict(payload, id=save["id"])
        self.assertTrue(self.post(self.rec, "/transfer/decline", saved).json["success"])
        status = self.get("/file-status", self.sender).json
        self.assertEqual(status["completed"], [saved])
        self.assertEqual(status["cancelled"], [payload])
        self.assertFalse(status["files"])

    def test_decline_is_bound_to_original_pairing_and_published_parts(self):
        self.pair()
        blob, name, _ = self.part(b"test")
        self.sender.auth["X-Encrypted-Name"] = "A"*123
        self.sender.auth.update({"X-Transfer-Version": "2", "X-File-Count": "2",
                                 "X-File-Index": "0", "X-File-Size": "4", "X-Part-Index": "0"})
        self.assertFalse(self.upload((blob, name, None)).json["published"])
        payload = dict(batch=self.info["batch"], id=name[:32])
        self.assertEqual(self.post(self.rec, "/transfer/decline", payload).status_code, 410)
        self.assertTrue(self.send_part(name, blob, 0, 4).json["published"])
        self.assertTrue(self.post(self.rec, "/transfer/decline", payload).json["success"])
        self.assertFalse(list(self.root.rglob("*.parts")))
        with transfer.store(self.root) as (db, _):
            self.assertIsNone(db.execute("SELECT id FROM ss1_names WHERE id=?", (name[:32],)).fetchone())
        self.assertTrue(self.status()["sent"])
        self.assertFalse(self.status()["completed"])
        self.start()
        self.assertTrue(self.upload(self.part()).json["success"])
        new = self.status()["files"][0]
        self.assertEqual(self.post(self.rec, "/transfer/decline",
                                   dict(batch=new["batch"], id=new["id"])).status_code, 403)
        self.assertEqual(len(self.get("/file-status", self.sender).json["files"]), 1)

    def test_expiry_choices_and_cancellation(self):
        self.pair()
        self.assertEqual(self.info["receiverUrl"], "https://example.org/receive")
        for minutes in (1, 5, 10, 30):
            self.sender.auth["X-Expiry-Minutes"] = str(minutes)
            item = self.part()
            response = self.upload(item)
            self.assertEqual(response.status_code, 200)
            self.assertLessEqual(response.json["remaining"], 60 * minutes)
            self.assertGreater(response.json["remaining"], 60 * minutes - 15)
            self.assertEqual(self.post(self.sender, "/transfer/cancel", {"batch":self.info["batch"]}).status_code, 200)
            self.assertFalse(self.status()["files"])
            self.assertEqual(self.upload(item).status_code, 409)
            self.start()
        self.sender.auth["X-Expiry-Minutes"] = "31"
        self.assertEqual(self.upload(self.part()).status_code, 400)
        self.sender.auth.update({"X-Expiry-Minutes":"1", "X-File-Count":"2"})
        self.assertEqual(self.upload(self.part()).status_code, 400)
        self.assertFalse(self.status()["files"])

    def test_zip_confirmation_clears_only_verified_files_together(self):
        self.pair()
        files = [self.part() for _ in range(49)]
        self.assertTrue(self.upload(*files).json["success"])
        receipts = []
        for file, (_, _, proof) in zip(self.status()["files"], files):
            response = self.get(file["url"])
            receipts.append({"receipt":response.headers["X-QuickShare-Receipt"], "proof":proof})
        self.rec.auth["X-QuickShare-Confirm"] = "1"
        def confirm(items):
            return self.post(self.rec, "/confirm-download", {"receipts":items})
        self.assertEqual(confirm([]).status_code, 400)
        self.assertEqual(confirm(receipts).status_code, 400)
        self.assertEqual(confirm([receipts[0], dict(receipts[1], proof="X"*32)]).status_code, 403)
        self.assertEqual(len(self.status()["files"]), 49)
        self.assertEqual(confirm(receipts[:48]).status_code, 200)
        self.assertEqual(len(list(self.root.rglob("*.cose"))), 1)
        self.assertEqual(len(self.status()["completed"]), 48)
        self.assertEqual(len(self.status()["files"]), 1)
        self.assertEqual(confirm(receipts[:48]).status_code, 200)
        self.assertEqual(confirm(receipts[-1:]).status_code, 200)
        self.assertFalse(self.status()["files"])

    def test_public_receiver_never_uses_private_hosts(self):
        from config.transfer import transfer_origin
        import os
        for host in ("localhost", "127.0.0.1", "192.168.1.1", "10.1.1.1", "[::1]", "device.local", "user@example.org"):
            with patch.dict(os.environ, QUICKSHARE_PUBLIC_URL="https://" + host, SITE_BASE_URL=""):
                self.assertEqual(transfer_origin(), "")

    def test_operation_replay_and_cookie_race(self):
        op = {"begin": True, "operation": secrets.token_hex(16)}
        a = self.post(self.sender, "/transfer/start", op).json
        b = self.post(self.sender, "/transfer/start", op).json
        self.assertEqual((a["id"], a["batch"]), (b["id"], b["batch"]))
        self.start()
        self.assertEqual(self.post(self.sender, "/transfer/start", op).status_code, 409)
        self.assertEqual(self.get("/transfer/session", self.sender).status_code, 403)
        headers = {"X-Transfer-Bootstrap": "1", "Sec-Fetch-Site": "cross-site"}
        self.assertEqual(self.sender.get("/transfer/session", base_url=HTTPS, headers=headers).status_code, 403)
        headers["Sec-Fetch-Site"] = "same-origin"
        refreshed = self.sender.get("/transfer/session", base_url=HTTPS, headers=headers)
        self.assertEqual(refreshed.json["csrf"], self.sender.auth["X-Transfer-CSRF"])
        self.assertIn("no-store", refreshed.headers["Cache-Control"])

    def send_part(self, name, blob, number, length):
        self.sender.auth.update({"X-Transfer-Version": "2", "X-File-Count": "1",
                                 "X-File-Index": "0", "X-File-Size": str(length),
                                 "X-Part-Index": str(number)})
        return self.upload((blob, name, None))

    def test_numbered_uploads_append_atomically_and_cancel_only_the_latest(self):
        self.pair()
        batch = self.info["batch"]
        first, second, third = [self.part(b"test") for _ in range(3)]
        ids = [item[1][:32] for item in (first, second, third)]

        def send(item, number, position=0, count=1):
            self.sender.auth.update({"X-Transfer-Version": "2", "X-Upload-Number": str(number),
                                     "X-File-Count": str(count), "X-File-Index": str(position),
                                     "X-File-Size": "4", "X-Part-Index": "0"})
            return self.upload(item)

        def cancel(number):
            return self.post(self.sender, "/transfer/cancel", {"batch": batch, "uploadNumber": number})

        def available(expected, number):
            for result in (self.status(), self.get("/file-status", self.sender).json):
                self.assertEqual(result["batch"], batch)
                self.assertEqual(result["uploadNumber"], number)
                self.assertEqual([file["id"] for file in result["files"]], expected)

        self.assertTrue(send(first, 1).json["published"])
        self.assertEqual(send(second, 1).status_code, 409)
        self.assertEqual(send(second, 3).status_code, 409)
        self.assertFalse(send(second, 2, count=2).json["published"])
        available(ids[:1], 1)
        self.assertTrue(cancel(2).json["success"])
        self.assertEqual(send(second, 2).status_code, 409)
        available(ids[:1], 2)
        self.assertFalse(send(second, 3, count=2).json["published"])
        self.assertTrue(send(third, 3, 1, 2).json["published"])
        available(ids, 3)
        self.assertEqual(cancel(2).status_code, 409)
        self.assertTrue(cancel(3).json["success"])
        available(ids[:1], 3)
        self.assertTrue(send(third, 4).json["published"])
        available([ids[0], ids[2]], 4)
        self.assertEqual(self.post(self.stranger, "/connect", {"ticket":self.info["ticket"]}).status_code, 200)
        self.stranger.auth["X-Batch-ID"] = batch
        self.assertEqual(len(self.get("/file-status?receiver=1", self.stranger).json["files"]), 2)

    def test_encrypted_name_only_for_receiver_and_removed_with_file(self):
        self.pair()
        blob, name, proof = self.part(b"test")
        self.sender.auth["X-Encrypted-Name"] = "invalid name.txt"
        self.assertEqual(self.send_part(name, blob, 0, 4).status_code, 400)
        self.sender.auth["X-Encrypted-Name"] = "A"*123
        self.assertTrue(self.send_part(name, blob, 0, 4).json["published"])
        item, = self.status()["files"]
        self.assertEqual(item["sealedName"], "A"*123)
        self.assertNotIn("sealedName", self.get("/file-status", self.sender).json["files"][0])
        response = self.get(item["url"])
        self.rec.auth["X-QuickShare-Confirm"] = "1"
        ack = {"receipt": response.headers["X-QuickShare-Receipt"], "proof": proof}
        self.assertEqual(self.post(self.rec, "/confirm-download", ack).status_code, 200)
        with transfer.store(self.root) as (db, _):
            self.assertIsNone(db.execute("SELECT 1 FROM ss1_names").fetchone())

    def test_parts_visibility_retention_and_cleanup(self):
        self.pair()
        first, name, _ = self.part(b"a"*transfer.PART_BYTES)
        last, last_name, proof = self.part(b"b")
        length = transfer.PART_BYTES + 1
        self.sender.auth["X-Encrypted-Name"] = "B"*123
        self.assertFalse(self.send_part(name, first, 0, length).json["published"])
        self.assertFalse(self.status()["files"])
        self.assertEqual(self.get("/download/"+name[:32]+"?receiver=1").status_code, 410)
        self.assertEqual(self.send_part(name[:32]+last_name[32:], last, 1, length).status_code, 400)
        del self.sender.auth["X-Encrypted-Name"]
        self.assertEqual(self.send_part(last_name, last, 1, length).status_code, 409)
        self.assertTrue(self.send_part(name[:32]+last_name[32:], last, 1, length).json["published"])
        now = time.time()
        with patch.object(time, "time", return_value=now + transfer.SESSION_LIFETIME - 10):
            transfer.cleanup(self.root)
            item, = self.status()["files"]
            self.assertEqual(item["plainSize"], length)
            self.assertEqual(item["sealedName"], "B"*123)
            self.assertNotIn("remaining", item)
            response = self.get(item["url"])
            self.assertEqual(response.data, first)
            self.assertNotIn("X-QuickShare-Receipt", response.headers)
            self.assertEqual(self.get(item["url"], self.stranger).status_code, 403)
        # A real part download keeps a slow transfer alive across the idle boundary.
        with patch.object(time, "time", return_value=now + transfer.SESSION_LIFETIME + 10):
            response = self.get(item["url"]+"&part=1")
            self.assertEqual(response.data, last)
            self.rec.auth["X-QuickShare-Confirm"] = "1"
            ack = {"receipt": response.headers["X-QuickShare-Receipt"], "proof": proof}
            self.assertEqual(self.post(self.rec, "/confirm-download", ack).status_code, 200)
            self.assertFalse(list(self.root.rglob("*.parts")))

    def test_unclaimed_parts_expire_even_with_status_polling(self):
        self.pair()
        blob, name, _ = self.part(b"pending")
        self.assertTrue(self.send_part(name, blob, 0, 7).json["published"])
        now = time.time()
        with patch.object(time, "time", return_value=now + transfer.SESSION_LIFETIME - 10):
            self.assertEqual(len(self.status()["files"]), 1)
            self.assertEqual(self.get("/file-status", self.sender).status_code, 200)
        with patch.object(time, "time", return_value=now + transfer.SESSION_LIFETIME + 1):
            transfer.cleanup(self.root)
            self.assertFalse(list(self.root.rglob("*.parts")))
            self.assertEqual(self.get("/file-status?receiver=1").json, {"reason": "expired"})
            self.assertFalse(self.get("/transfer/resume").json)
            old = self.info["id"]
            self.start()
            self.assertNotEqual(self.info["id"], old)

    def test_pre_upgrade_pending_files_keep_their_original_retention(self):
        self.pair()
        previous = self.info["batch"]
        blob, name, proof = self.part(b"older")
        self.assertTrue(self.send_part(name, blob, 0, 5).json["published"])
        with transfer.store(self.root) as (db, _):
            db.execute("UPDATE ss1_rooms SET expires=? WHERE id=?", (transfer.ROOM_DEADLINE, self.info["id"]))
        self.start()
        new, filename, _ = self.part(b"newer")
        self.assertTrue(self.send_part(filename, new, 0, 5).json["published"])
        with patch.object(time, "time", return_value=time.time() + transfer.SESSION_LIFETIME + 1):
            transfer.cleanup(self.root)
            self.assertEqual(self.status()["files"], [])
            self.rec.auth["X-Batch-ID"] = previous
            remaining, = self.status()["files"]
            self.assertEqual(remaining["id"], name[:32])
            result = self.get(remaining["url"])
            self.rec.auth["X-QuickShare-Confirm"] = "1"
            ack = {"receipt": result.headers["X-QuickShare-Receipt"], "proof": proof}
            self.assertTrue(self.post(self.rec, "/confirm-download", ack).json["success"])
            self.assertFalse(list(self.root.rglob("*.parts")))
        with patch.object(time, "time", return_value=time.time() + 2*transfer.SESSION_LIFETIME + 5):
            self.assertFalse(self.get("/transfer/resume").json)

    @patch.dict(os.environ, SHUBH_TRANSFER_FILES="local")
    def test_retry_reclaims_staging_before_disk_check(self):
        self.pair()
        first, name, _ = self.part(b"a"*transfer.PART_BYTES)
        self.assertEqual(self.send_part(name, first, 0, transfer.PART_BYTES+1).status_code, 200)
        blob, name, _ = self.part(b"x"*47)
        def usage(root):
            free = transfer.DISK_RESERVE + len(blob) - sum(p.stat().st_size for p in root.glob("*.parts"))
            return transfer.shutil._ntuple_diskusage(0, 0, free)
        with patch.object(transfer.shutil, "disk_usage", usage):
            self.assertTrue(self.send_part(name, blob, 0, 47).json["published"])
        path, = self.root.rglob("*.parts")
        self.assertEqual(path.read_bytes(), blob)

    def test_failed_write_releases_staging(self):
        self.pair()
        blob, name, _ = self.part(b"x"*44)
        def interrupted(source, target, **kwargs):
            target.write(source.read(10))
            raise OSError(errno.ENOSPC, "full")
        with patch.object(transfer.shutil, "copyfileobj", interrupted):
            self.assertEqual(self.send_part(name, blob, 0, 44).status_code, 507)
        self.assertEqual(self.status()["uploadError"], 507)
        self.assertFalse(list(self.root.rglob("*.parts")))
        self.assertTrue(self.send_part(name, blob, 0, 44).json["published"])
        self.assertIsNone(self.status()["uploadError"])

    def test_parts_storage_cancel_and_end(self):
        self.pair()
        self.sender.auth["X-Encrypted-Name"] = "A"*123
        first, name, _ = self.part(b"a"*transfer.PART_BYTES)
        with patch.object(transfer.shutil, "disk_usage") as usage:
            usage.return_value.free = transfer.DISK_RESERVE
            self.assertEqual(self.send_part(name, first, 0, transfer.PART_BYTES).status_code, 507)
        self.assertEqual(self.send_part(name, first, 0, transfer.PART_BYTES+10).status_code, 200)
        self.assertTrue(self.post(self.sender, "/transfer/cancel", {"batch": self.info["batch"]}).json["success"])
        self.assertFalse(list(self.root.rglob("*.parts")))
        with transfer.store(self.root) as (db, _):
            self.assertIsNone(db.execute("SELECT 1 FROM ss1_names").fetchone())
        self.start()
        self.assertTrue(self.send_part(name, first, 0, transfer.PART_BYTES).json["published"])
        self.assertTrue(self.post(self.sender, "/transfer/end", {}).json["success"])
        self.assertFalse(list(self.root.rglob("*.parts")))

    def test_expiry_cleanup_restart_and_revocation(self):
        self.pair()
        self.upload(self.part())
        file = self.status()["files"][0]
        self.assertEqual(transfer.FILE_EXPIRY, 300)
        self.assertLessEqual(file["remaining"], 300)
        self.assertGreater(file["remaining"], 295)
        path, = self.root.rglob("*.cose")
        partial = path.with_name("a"*48 + ".cose")
        partial.write_bytes(b"interrupted")
        unrelated = self.root.parent / "event"
        unrelated.write_bytes(b"not a transfer")
        transfer.cleanup(self.root)
        self.assertFalse(partial.exists())
        self.assertTrue(path.exists())
        self.assertEqual(self.get(file["url"]).status_code, 200)
        with patch.object(time, "time", return_value=time.time()+301):
            self.assertEqual(self.get(file["url"]).status_code, 410)
            self.assertFalse(path.exists())
        self.start()
        self.upload(self.part())
        self.assertTrue(self.post(self.sender, "/transfer/end", {}).json["success"])
        self.assertEqual(self.get("/file-status?receiver=1").status_code, 403)
        self.assertEqual(self.post(self.rec, "/connect", {"ticket":self.info["ticket"]}).status_code, 403)
        self.assertEqual(self.post(self.rec, "/connect", {"code":self.info["code"]}).status_code, 403)
        self.assertEqual(list(self.root.rglob("*.cose")), [])
        self.assertTrue(unrelated.exists())

    def test_guards(self):
        for path in ["/send", "/pair", "/receive", "/connect"]:
            response = self.get(path)
            self.assertEqual(response.status_code, 200)
            self.assertIn("no-store", response.headers["Cache-Control"])
            self.assertIn("script-src 'self';", response.headers["Content-Security-Policy"])
            self.assertEqual(response.headers["Referrer-Policy"], "no-referrer")
            self.assertEqual(response.headers["X-Frame-Options"], "DENY")
            self.assertEqual(response.headers["X-Content-Type-Options"], "nosniff")
            self.assertNotIn("analytics", response.text)
            self.assertNotIn("onclick=", response.text)
            self.assertNotIn("https://", response.text.split("</head>")[0])
        self.assertEqual(self.rec.post("/connect", base_url=HTTPS, json={}).status_code, 403)
        self.assertEqual(self.sender.post("/transfer/start", headers=self.sender.auth, json={}).status_code, 403)
        self.assertEqual(self.sender.post("/transfer/end", base_url=HTTPS,
                         headers=dict(self.sender.auth, Origin="https://other.example"), json={}).status_code, 403)
        self.assertEqual(self.post(self.stranger, "/transfer/end", {}).status_code, 403)
        self.assertEqual(self.get("/file-status", self.stranger).status_code, 403)
        self.assertEqual(self.upload(self.part(), client=self.stranger).status_code, 400)
        self.pair()
        self.assertEqual(self.post(self.rec, "/disconnect", {}).status_code, 200)
        self.assertEqual(self.get("/file-status?receiver=1").status_code, 403)
        for _ in range(5):
            self.assertEqual(self.post(self.rec, "/connect", {"code":"000000"}).status_code, 403)
        self.assertEqual(self.post(self.rec, "/connect", {"code":"000000"}).status_code, 429)

    def test_transfer_behind_https_tunnel(self):
        headers = {"Host": "example.org", "X-Forwarded-Proto": "https"}
        client = self.app.test_client()
        for path in ("/send", "/connect", "/receive", "/pair", "/qr-generator"):
            response = client.get(path, headers=headers)
            self.assertEqual(response.status_code, 200, path)
            if path == "/send":
                self.assertEqual(response.headers["X-Transfer-Uploads"], "numbered-v1")
            self.assertNotIn("data-secure-page=", response.text)
            attr = 'name="transfer-csrf" content=' if path == "/qr-generator" else 'data-transfer-csrf='
            self.assertRegex(response.text, attr + r'"[\w-]{32}"', path)
        self.assertEqual(client.get("/transfer/resume", headers=headers).status_code, 200)
        remote = {"REMOTE_ADDR": "192.0.2.1"}
        with patch.dict(self.app.jinja_env.globals, transfer_origin="https://example.org"):
            for path, target in (("/send", "/send"), ("/pair", "/receive"), ("/receive", "/receive"), ("/connect", "/connect")):
                page = client.get(path + "?private=discard", headers=headers, environ_overrides=remote)
                self.assertIn('data-transfer-csrf=""', page.text)
                self.assertIn(f'data-secure-page="https://example.org{target}"', page.text)
                self.assertIn(f'href="https://example.org{target}"', page.text)
                self.assertNotIn("private=discard", page.text)
        with patch.dict(self.app.jinja_env.globals, transfer_origin=""):
            page = client.get("/send", headers={"Host":"untrusted.example"})
            self.assertNotIn("data-secure-page=", page.text)
            self.assertIn('data-transfer-csrf=""', page.text)
        self.assertEqual(client.get("/transfer/resume", headers=headers, environ_overrides=remote).status_code, 403)

    def test_concurrent_upload_and_replay(self):
        self.pair()
        other = self.app.test_client()
        other.set_cookie("session", self.sender.get_cookie("session").value)
        other.auth = self.sender.auth.copy()
        with ThreadPoolExecutor(max_workers=2) as pool:
            futures = [pool.submit(self.upload, self.part(), client=c) for c in (other, self.sender)]
        self.assertEqual(sorted(f.result().status_code for f in futures), [200, 409])
        self.assertEqual(len(self.status()["files"]), 1)
        self.assertEqual(len(list(self.root.rglob("*.cose"))), 1)

    def test_pairing_renewal_and_ambiguous_credentials(self):
        self.pair()
        old = self.info.copy()
        new = self.post(self.sender, "/transfer/start", {"renew": True}).json
        self.assertEqual(old["batch"], new["batch"])
        self.assertNotEqual(old["ticket"], new["ticket"])
        self.assertEqual(self.post(self.stranger, "/connect", {"ticket":old["ticket"]}).status_code, 403)
        self.assertEqual(self.post(self.stranger, "/connect", {"ticket":"invalid","code":new["code"]}).status_code, 403)
        self.assertEqual(self.post(self.stranger, "/connect", {"ticket":new["ticket"]}).status_code, 200)
        self.assertEqual(self.get("/file-status?receiver=1").status_code, 200)

    def test_pairing_and_session_lifetime(self):
        self.pair()
        now = time.time()
        with patch.object(time, "time", return_value=now+301):
            self.assertEqual(self.post(self.stranger, "/connect", {"ticket":self.info["ticket"]}).status_code, 403)
            self.assertEqual(self.get("/file-status?receiver=1").status_code, 200)
        with patch.object(time, "time", return_value=now+1801):
            self.assertEqual(self.get("/file-status?receiver=1").status_code, 403)

    def test_invalid_envelopes_and_atomic_rejection(self):
        item = self.part()
        blob, name, proof = item
        bad = blob[:21] + b"\x40" + blob[22:]
        self.assertEqual(self.upload(item, (bad, name, proof)).status_code, 400)
        self.assertEqual(self.upload(item, item).status_code, 400)
        self.assertEqual(self.upload((blob[:-1], name, proof)).status_code, 400)
        self.assertEqual(list(self.root.rglob("*.cose")), [])

    def test_unrelated_transfer_cannot_access_another_room(self):
        self.pair()
        self.upload(self.part())
        other = self.post(self.stranger, "/transfer/start", {"begin":True}).json
        self.assertNotEqual(other["id"], self.info["id"])
        self.stranger.auth.update({"X-Batch-ID": self.info["batch"], "X-Transfer-Version":"1"})
        self.assertEqual(self.upload(self.part(), client=self.stranger).status_code, 403)
        self.assertEqual(self.get("/file-status", self.stranger).status_code, 403)
        self.assertEqual(self.post(self.stranger, "/transfer/end", {}).status_code, 403)
