import errno
import io
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from werkzeug.exceptions import HTTPException
import transfer


class LocalCapacity(unittest.TestCase):
    @patch.dict(os.environ, SHUBH_TRANSFER_FILES="local")
    def test_staging_and_headroom(self):
        with tempfile.TemporaryDirectory() as directory, patch.object(transfer, "MAX_STORAGE", 10), \
                patch("transfer.shutil.disk_usage") as disk:
            root = Path(directory)
            (root / "partial.parts").write_bytes(b"123456")
            disk.return_value.free = transfer.DISK_RESERVE + 10
            transfer.check_local_capacity(root, 4)
            with self.assertRaises(HTTPException) as error:
                transfer.check_local_capacity(root, 5)
            self.assertEqual(error.exception.code, 507)
            disk.return_value.free = transfer.DISK_RESERVE
            with self.assertRaises(HTTPException) as error:
                transfer.check_local_capacity(root, 1)
            self.assertEqual(error.exception.code, 507)

    def test_no_space(self):
        with patch.object(Path, "open", side_effect=OSError(errno.ENOSPC, "full")), \
                self.assertRaises(HTTPException) as error:
            transfer.save_part(Path("."), Path("file"), io.BytesIO(b"a"), 1)
        self.assertEqual(error.exception.code, 507)
