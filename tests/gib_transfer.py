"""Optional disk-intensive loopback test. Run with python -B -m unittest discover -s tests -p gib_transfer.py."""
import hashlib
import json
import secrets
import shutil
import unittest

from cryptography.hazmat.primitives.ciphers.aead import AESGCM
import test_transfer
import transfer


class GigabyteTransfer(unittest.TestCase):
    def test_gib(self):
        session = test_transfer.TransferTest()
        self.addCleanup(session.doCleanups)
        session.setUp()
        session.pair()
        length = 1024**3 + 73
        if shutil.disk_usage(session.root).free < length + transfer.DISK_RESERVE + 1024**3:
            self.skipTest("Need working space for a 1 GiB encrypted test file")
        fid = secrets.token_hex(16)
        aes = AESGCM(session.key)
        aad = bytes.fromhex("8368456e63727970743043a101035863535331") + (
            session.info["id"] + session.info["batch"] + fid).encode()
        before, after = hashlib.sha256(), hashlib.sha256()
        step = transfer.PART_BYTES
        for i, offset in enumerate(range(0, length, step)):
            raw = bytes([i % 251]) * min(step, length-offset)
            before.update(raw)
            proof = secrets.token_urlsafe(24)
            metadata = json.dumps(dict(name="sample.bin", type="", proof=proof, index=i, length=length)).encode()
            iv = secrets.token_bytes(12)
            ciphertext = aes.encrypt(iv, metadata.ljust(2048) + raw, aad)
            blob = transfer.COSE + iv + bytes([90]) + len(ciphertext).to_bytes(4, "big") + ciphertext
            name = fid + "." + hashlib.sha256(proof.encode()).hexdigest()
            result = session.send_part(name, blob, i, length)
            self.assertEqual(result.status_code, 200)
            self.assertEqual(result.json["published"], offset + step >= length)
        item, = session.status()["files"]
        self.assertEqual(item["plainSize"], length)
        for i, offset in enumerate(range(0, length, step)):
            result = session.get(item["url"] + "&part=" + str(i))
            self.assertEqual(result.status_code, 200)
            payload = result.data
            plain = aes.decrypt(payload[9:21], payload[26:], aad)
            meta = json.loads(plain[:2048])
            self.assertEqual(meta["index"], i)
            self.assertEqual(meta["length"], length)
            after.update(plain[2048:])
        self.assertEqual(before.digest(), after.digest())
        session.rec.auth["X-QuickShare-Confirm"] = "1"
        ack = {"receipt":result.headers["X-QuickShare-Receipt"], "proof":meta["proof"]}
        self.assertEqual(session.post(session.rec, "/confirm-download", ack).status_code, 200)
        self.assertFalse(list(session.root.rglob("*.parts")))
        print("Verified", length, "bytes across", i+1, "encrypted parts and deleted the copy")


if __name__ == "__main__":
    unittest.main()
