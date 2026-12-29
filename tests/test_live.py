"""Verify volatile admission, privacy and cleanup via the real Flask guards."""
import secrets
import unittest
from concurrent.futures import ThreadPoolExecutor
from unittest.mock import patch

import test_publishing
import test_transfer
import transfer_live as live


class Live(unittest.TestCase):
    device = test_transfer.TransferTest.device
    post = test_transfer.TransferTest.post

    def setUp(self):
        site = test_publishing.PublicSite()
        self.addCleanup(site.doCleanups)
        site.setUp()
        self.app = site.app
        self.root = site.root / "transfer"
        self.sender = self.device("/send")
        self.token = secrets.token_urlsafe(32)
        self.room = None
        self.addCleanup(self.reset)
        self.reset()
        self.before = self.snapshot()
        self.created = self.call(self.sender, "create", token=self.token)
        self.room = self.created["room"]

    def reset(self):
        with live.lock:
            live.rooms.clear()
            live.rates.clear()

    def snapshot(self):
        return {f.relative_to(self.root): f.read_bytes() for f in self.root.rglob("*") if f.is_file()}

    def call(self, client, op, **kwargs):
        value = self.post(client, "/transfer/live/api", dict(op=op, room=self.room, **kwargs))
        self.assertEqual(value.status_code, 200)
        return value.json

    def join(self, client):
        return self.call(client, "join", token=self.token)

    def test_followup_does_not_replace_slow_connection(self):
        self.call(self.sender, "stop")
        start = self.call(self.sender, "prepare")
        self.room, self.token = start["room"], start["token"]
        fast, slow = self.device("/transfer/live"), self.device("/transfer/live")
        first, second = self.join(fast), self.join(slow)
        self.assertEqual((first["state"], second["state"]), ("approved", "approved"))
        self.assertFalse(first["ready"])
        self.call(self.sender, "publish", batch=1)
        sdp = "v=0\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\n"

        def connect(client, receiver, batch):
            data = {"id": receiver["id"], "attempt": secrets.token_hex(16)}
            self.call(client, "offer", sdp=sdp, batch=batch, **data)
            self.call(self.sender, "answer", sdp=sdp, **data)
            return data

        a = connect(fast, first, 1)
        b = connect(slow, second, 1)
        self.call(self.sender, "receipt", **a)
        next_send = self.call(self.sender, "publish", batch=2)
        self.assertEqual(next_send["expires"], start["expires"])
        self.assertEqual(next_send["count"], 2)
        self.assertEqual(next_send["token"], start["token"])
        self.assertEqual(self.call(self.sender, "publish", batch=2)["error"], "changed")
        self.assertEqual(self.call(fast, "poll")["batch"], 2)
        self.assertEqual(self.call(slow, "poll", attempt=b["attempt"])["answer"], sdp)
        self.assertEqual(self.call(slow, "poll")["batch"], 1)
        self.call(self.sender, "receipt", **b)
        self.assertEqual(self.call(slow, "poll")["batch"], 2)
        for client, receiver in [(fast, first), (slow, second)]:
            data = connect(client, receiver, 2)
            self.call(self.sender, "receipt", **data)
            self.assertEqual(self.join(client)["state"], "complete")
        self.assertEqual(self.call(self.sender, "watch")["count"], 2)
        self.assertEqual(self.before, self.snapshot())

    def test_limit(self):
        clients = [self.device("/transfer/live") for _ in range(21)]
        self.call(self.sender, "manual", manual=False)
        with ThreadPoolExecutor(20) as pool:
            results = list(pool.map(self.join, clients[:20]))
        self.assertEqual(sum(r.get("state") == "approved" for r in results), 10)
        self.assertEqual(sum(r.get("error") == "full" for r in results), 10)
        i = next(i for i,r in enumerate(results) if r.get("id"))
        self.assertEqual(self.join(clients[i])["id"], results[i]["id"])
        self.call(self.sender, "remove", id=results[i]["id"])
        self.assertEqual(self.join(clients[-1])["error"], "full")
        self.assertEqual(self.call(self.sender, "restore")["count"], 10)
        self.assertEqual(self.before, self.snapshot())

    def test_clock(self):
        a,b,c = [self.device("/transfer/live") for _ in range(3)]
        expires = self.created["expires"]
        self.assertEqual(expires-self.created["created"], 600)
        x = self.join(a)
        self.assertEqual(x["state"], "pending")
        self.call(self.sender, "approve", id=x["id"])
        for delta in range(60,600,60):
            with patch.object(live.time, "time", return_value=expires-600+delta):
                self.call(self.sender, "watch")
                self.call(a, "poll")
        with patch.object(live.time, "time", return_value=expires-.01):
            y = self.join(b)
            self.assertEqual(y["state"], "pending")
        with patch.object(live.time, "time", return_value=expires):
            self.assertEqual(self.join(c)["error"], "expired")
            self.assertEqual(self.call(self.sender, "approve", id=y["id"])["error"], "expired")
            self.assertEqual(self.call(a,"poll")["state"], "approved")
            self.assertEqual(self.call(b,"poll")["state"], "expired")

    def test_pin_rotation_and_stop(self):
        a,b = [self.device("/transfer/live") for _ in range(2)]
        self.call(self.sender,"settings",pin="456789")
        self.assertIsInstance(live.rooms[self.room]["pin"], bytes)
        self.assertEqual(len(live.rooms[self.room]["pin"]), 32)
        self.assertNotIn(self.token, str(live.rooms))
        for _ in range(5):
            self.assertEqual(self.call(a,"join",token=self.token,pin="111111")["error"],"incorrect")
        self.assertEqual(self.call(a,"join",token=self.token,pin="456789")["error"],"cooldown")
        x=self.call(b,"join",token=self.token,pin="456789")
        self.call(self.sender,"approve",id=x["id"])
        self.call(self.sender,"regenerate",token=secrets.token_urlsafe(32))
        self.assertEqual(self.join(b)["error"],"invalid")
        self.assertEqual(self.call(b,"poll")["state"],"approved")
        self.assertEqual(self.post(a,"/transfer/live/api",dict(op="stop",room=self.room)).status_code,403)
        self.call(self.sender,"stop")
        self.assertFalse(live.rooms)
        self.assertEqual(self.before,self.snapshot())

    def test_receipt_and_disconnect(self):
        a=self.device("/transfer/live")
        x=self.join(a)
        self.call(self.sender,"approve",id=x["id"])
        attempt=secrets.token_hex(16)
        data=dict(id=x["id"],attempt=attempt)
        self.assertEqual(self.call(self.sender,"receipt",**data)["error"],"changed")
        sdp="v=0\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\n"
        self.call(a,"offer",sdp=sdp,**data)
        self.call(self.sender,"answer",sdp=sdp,**data)
        self.call(self.sender,"receipt",**data)
        self.assertEqual(self.call(self.sender,"receipt",**data)["people"][0]["state"],"complete")
        self.assertEqual(self.join(a)["state"],"complete")
        self.assertNotIn("sdp",str(live.rooms))
        self.assertNotIn("webrtc-datachannel",str(live.rooms))
        with live.lock:
            live.sweep(live.time.time()+live.GRACE+1)
        self.assertEqual(self.call(a,"poll")["error"],"gone")
        self.assertFalse(live.rooms)
        self.assertEqual(self.before,self.snapshot())

    def test_lock_extend_and_disconnect(self):
        a, b = [self.device("/transfer/live") for _ in range(2)]
        self.call(self.sender, "locked")
        self.assertEqual(self.join(a)["error"], "locked")
        self.call(self.sender, "paused")
        self.assertEqual(self.join(a)["error"], "paused")
        self.call(self.sender, "open")
        self.assertEqual(self.call(self.sender, "extend")["expires"], self.created["expires"] + 300)
        self.join(a)
        self.join(b)
        self.call(self.sender, "approveAll")
        for seconds in (65, 125):
            with patch.object(live.time, "time", return_value=self.created["created"] + seconds):
                self.call(self.sender, "watch")
                self.assertEqual(self.call(a,"poll")["state"], "approved")
        self.assertEqual(self.call(b,"poll")["state"], "removed")
        self.assertEqual(self.call(self.sender,"restore")["count"], 2)

    def test_lost_registry_and_private_poll(self):
        a, b = [self.device("/transfer/live") for _ in range(2)]
        x = self.join(a)
        self.join(b)
        self.call(self.sender, "approve", id=x["id"])
        self.assertNotIn(x["id"], str(self.call(b, "poll")))
        self.assertNotIn("people", self.call(b, "poll"))
        self.reset()
        self.assertEqual(self.call(a,"poll")["error"], "gone")
        self.assertIsNone(self.call(self.sender,"restore")["room"])
        self.assertEqual(self.before, self.snapshot())
