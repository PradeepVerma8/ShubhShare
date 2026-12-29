"""Real Flask/SQLite transactions. Time boundaries use a substituted server clock."""
import io
import secrets
import unittest
from concurrent.futures import ThreadPoolExecutor
from unittest.mock import patch

import test_transfer
import transfer
from transfer_store import store

BASE = "/transfer/multi"


class MultiScan(unittest.TestCase):
    device = test_transfer.TransferTest.device
    post = test_transfer.TransferTest.post
    part = test_transfer.TransferTest.part

    def setUp(self):
        test_transfer.TransferTest.setUp(self)
        self.invite = secrets.token_urlsafe(32)

    def call(self, client, op, **data):
        res = self.post(client, BASE+"/api", dict(op=op, room=self.info["id"], **data))
        self.assertEqual(res.status_code, 200)
        return res.json if res.is_json else res.data

    def start(self):
        test_transfer.TransferTest.start(self)

    def publish(self, manual=True, limit=10, pin=""):
        created = self.call(self.sender, "create", manual=manual, limit=limit, minutes=10, pin=pin)
        self.info = dict(id=created["room"], batch=created["batch"])
        blob, name, self.proof = self.part()
        headers = {**self.sender.auth, "X-Transfer-ID":self.info["id"], "X-Batch-ID":self.info["batch"],
                   "X-File-Index":"0", "X-Part-Index":"0", "X-File-Count":"1", "X-File-Size":"16"}
        res = self.sender.post(BASE+"/upload", base_url=test_transfer.HTTPS, headers=headers,
                               data={"files":(io.BytesIO(blob),name,"application/octet-stream")})
        self.assertEqual(res.status_code, 200)
        self.blob = blob
        return self.call(self.sender, "publish", invite=self.invite)

    def join(self, c, pin=""):
        return self.call(c, "join", invite=self.invite, publicKey="A"*512, pin=pin)

    def test_race(self):
        self.publish(False)
        clients = [self.device(BASE) for _ in range(20)]
        with ThreadPoolExecutor(20) as pool:
            replies = list(pool.map(self.join, clients))
        self.assertEqual(sum(r.get("state")=="approved" for r in replies),10)
        self.assertEqual(sum(r.get("error")=="full" for r in replies),10)
        i = next(i for i,r in enumerate(replies) if r.get("id"))
        self.assertEqual(self.join(clients[i])["id"],replies[i]["id"])
        self.call(self.sender,"remove",id=replies[i]["id"])
        self.assertEqual(self.call(clients[i],"poll")["state"],"removed")
        self.assertEqual(self.join(self.device(BASE))["error"],"full")
        self.assertEqual(self.call(self.sender,"watch")["count"],10)

    def test_append_keeps_invite_and_receiver_cursor(self):
        initial = self.publish(False)
        a, b, removed = [self.device(BASE) for _ in range(3)]
        for client in (a, b, removed):
            pid = self.join(client)["id"]
            self.call(self.sender, "wrap", id=pid, publicKey="A"*512, envelope="B"*512)
        self.call(self.sender, "remove", id=pid)
        args = dict(index=0, part=0, lease=secrets.token_hex(16))
        self.assertEqual(self.call(a, "chunk", **args), self.blob)
        self.call(a, "ack", proof=self.proof, **args)
        self.assertEqual(self.call(a, "poll")["state"], "complete")
        headers = {**self.sender.auth, "X-Transfer-ID":self.info["id"], "X-Batch-ID":self.info["batch"],
                   "X-File-Index":"0", "X-Part-Index":"0", "X-File-Count":"2", "X-File-Size":"16",
                   "X-Upload-Number":"2"}
        for i in range(2):
            blob, name, _ = self.part()
            headers["X-File-Index"] = str(i)
            response = self.sender.post(BASE+"/upload", base_url=test_transfer.HTTPS, headers=headers,
                                        data={"files":(io.BytesIO(blob),name,"application/octet-stream")})
            self.assertEqual(response.status_code, 200)
            if not i:
                self.assertEqual(self.call(a,"poll")["state"], "complete")
        current = self.call(self.sender,"watch")
        self.assertEqual(current["expires"], initial["expires"])
        self.assertEqual(current["version"], initial["version"])
        self.assertEqual(self.call(a,"poll")["index"], 1)
        self.assertEqual(self.call(b,"poll")["index"], 0)
        self.assertEqual(self.call(b,"poll")["total"], 3)
        self.assertEqual(self.call(removed,"poll")["state"], "removed")
        self.assertEqual(self.join(self.device(BASE))["state"], "approved")

    def test_queue(self):
        self.publish(limit=2)
        a,b,c = [self.device(BASE) for _ in range(3)]
        first = self.join(a)
        self.assertNotIn("file",first)
        self.join(b)
        self.assertEqual(self.join(c)["position"],1)
        self.call(self.sender,"locked")
        self.assertEqual(self.call(self.sender,"approveAll")["error"],"locked")
        self.assertEqual(self.join(self.device(BASE))["error"],"locked")
        self.call(self.sender,"open")
        self.call(self.sender,"reject",id=first["id"])
        self.assertEqual(self.call(c,"poll")["state"],"pending")
        self.assertEqual(self.call(a,"poll")["state"],"rejected")
        self.assertEqual(self.call(self.sender,"approveAll")["count"],2)

    def test_pin(self):
        self.publish(pin="123456")
        c = self.device(BASE)
        for error in ["incorrect","incorrect","cooldown","cooldown"]:
            self.assertEqual(self.join(c,"000000")["error"],error)
        self.assertEqual(self.join(self.device(BASE),"123456")["state"],"pending")

    def test_expiry_and_delivery(self):
        s = self.publish()
        self.assertEqual(s["expires"]-s["now"],600)
        a,b,c = [self.device(BASE) for _ in range(3)]
        pid = self.join(a)["id"]
        self.call(self.sender,"approve",id=pid)
        self.call(self.sender,"wrap",id=pid,publicKey="A"*512,envelope="B"*512)
        data = dict(index=0,part=0,lease=secrets.token_hex(16))
        self.assertEqual(self.call(a,"chunk",**data),self.blob)
        self.assertEqual(self.call(a,"poll")["file"]["length"],16)
        self.assertEqual(self.call(a,"chunk",**dict(data,lease=secrets.token_hex(16)))["error"],"connected")
        with patch("multiscan.time.time",return_value=s["expires"]-.01):
            self.assertEqual(self.join(b)["state"],"pending")
        with patch("multiscan.time.time",return_value=s["expires"]):
            self.assertEqual(self.join(c)["error"],"expired")
            self.assertEqual(self.call(b,"poll")["state"],"expired")
            self.assertEqual(self.call(self.sender,"approveAll")["error"],"expired")
            self.assertEqual(self.call(a,"chunk",**data),self.blob)
            self.assertTrue(self.call(a,"ack",proof=self.proof,**data)["ok"])
            self.assertEqual(self.call(a,"chunk",**data)["state"],"complete")
            self.assertEqual(self.call(self.sender,"watch")["people"][0]["bytes"],16)
        with patch("multiscan.time.time",return_value=s["now"]+3601):
            transfer.cleanup(self.root)
            self.assertEqual(self.call(a,"poll")["error"],"gone")
            with store(self.root) as (db,root):
                self.assertFalse(list(root.glob("*.parts")))
                self.assertFalse(db.execute("SELECT * FROM ss_multi").fetchall())

    def test_isolation_and_shared_storage(self):
        self.publish(False, limit=2)
        a,b = [self.device(BASE) for _ in range(2)]
        first,second = self.join(a),self.join(b)
        for client, info, label in ((a,first,"B"),(b,second,"C")):
            self.call(self.sender,"wrap",id=info["id"],publicKey="A"*512,envelope=label*512)
            view = self.call(client,"poll")
            self.assertEqual(view["envelope"],label*512)
            self.assertNotIn("people",view)
            self.assertNotIn("publicKey",view)
            self.assertNotIn("disk",view["file"])
            self.assertNotIn(second["id"] if client is a else first["id"],str(view))
        args = dict(index=0,part=0,lease=secrets.token_hex(16))
        self.assertEqual(self.call(a,"chunk",**args),self.blob)
        self.call(self.sender,"remove",id=first["id"])
        self.assertEqual(self.call(a,"chunk",**args)["state"],"removed")
        self.assertEqual(self.call(b,"chunk",**args),self.blob)
        self.assertTrue(self.call(b,"ack",proof=self.proof,**args)["ok"])
        self.assertTrue(self.call(b,"ack",proof=self.proof,**args)["ok"])
        self.assertEqual(self.call(b,"chunk",**args)["state"],"complete")
        self.assertEqual(self.join(self.device(BASE))["error"],"full")
        with store(self.root) as (db,root):
            self.assertFalse(list(root.glob("*.parts")))
            self.assertFalse(db.execute("SELECT id FROM ss1_objects WHERE room=?", (self.info["id"],)).fetchall())

    def test_clear_after_last_receiver_and_reuse_qr(self):
        self.publish()
        a, b, late = [self.device(BASE) for _ in range(3)]
        first, second = self.join(a), self.join(b)
        def approve(client, info):
            self.call(self.sender, "approve", id=info["id"])
            self.call(self.sender, "wrap", id=info["id"], publicKey="A"*512, envelope="B"*512)
            return self.call(client, "poll")
        def finish(client, blob, proof):
            args = dict(index=0,part=0,lease=secrets.token_hex(16))
            self.assertEqual(self.call(client,"chunk",**args), blob)
            self.assertTrue(self.call(client,"ack",proof=proof,**args)["ok"])
        approve(a, first)
        finish(a, self.blob, self.proof)
        self.assertEqual(self.call(self.sender,"watch")["cleared"], 0)
        approve(b, second)
        self.assertEqual(self.call(self.sender,"watch")["cleared"], 0)
        finish(b, self.blob, self.proof)
        self.assertEqual(self.call(self.sender,"watch")["cleared"], 1)
        self.assertTrue(approve(late, self.join(late))["waiting"])
        blob, name, proof = self.part()
        headers = {**self.sender.auth, "X-Transfer-ID":self.info["id"], "X-Batch-ID":self.info["batch"],
                   "X-File-Index":"0", "X-Part-Index":"0", "X-File-Count":"1", "X-File-Size":"16",
                   "X-Upload-Number":"2"}
        response = self.sender.post(BASE+"/upload", base_url=test_transfer.HTTPS, headers=headers,
                                    data={"files":(io.BytesIO(blob),name,"application/octet-stream")})
        self.assertEqual(response.status_code, 200)
        for client in (a,b,late):
            self.assertEqual(self.call(client,"poll")["total"], 1)
            finish(client, blob, proof)
        self.assertEqual(self.call(self.sender,"watch")["cleared"], 2)

    def test_blocked_actions_and_timer_cap(self):
        initial=self.publish()
        outsider=self.device(BASE)
        for op in ("watch","approveAll","extend","stop","regenerate","locked"):
            result=self.post(outsider,BASE+"/api",dict(op=op,room=self.info["id"]))
            self.assertEqual(result.status_code,403)
        for _ in range(4):
            extended=self.call(self.sender,"extend")
        self.assertEqual(extended["expires"],initial["now"]+1800)
        self.assertEqual(self.call(self.sender,"extend")["error"],"closed")
        with patch("multiscan.time.time",return_value=initial["now"]+1801):
            self.assertEqual(self.call(self.sender,"regenerate",invite=self.invite)["error"],"closed")

    def test_controls(self):
        s = self.publish(False)
        c = self.device(BASE)
        self.join(c)
        self.assertEqual(self.call(self.sender,"extend")["expires"],s["expires"]+300)
        self.call(self.sender,"paused")
        self.assertEqual(self.join(self.device(BASE))["error"],"paused")
        self.call(self.sender,"regenerate",invite=secrets.token_urlsafe(32))
        self.assertEqual(self.join(self.device(BASE))["error"],"invalid")
        # Polling a valid session still works. The old invitation itself cannot be reused.
        self.assertEqual(self.join(c)["error"],"invalid")
        self.assertEqual(self.call(c,"poll")["state"],"approved")
        self.assertEqual(self.post(c,BASE+"/api",dict(op="stop",room=self.info["id"])).status_code,403)
        self.call(self.sender,"stop")
        self.assertEqual(self.call(c,"poll")["error"],"gone")
