"""Independent test-only decoder for the files downloaded by qr_unicode.cjs."""
from io import BytesIO
import json
import os
from pathlib import Path
from zipfile import ZipFile

import pymupdf
from PIL import Image
import zxingcpp


def check(name, source, expected):
    if name.endswith((".pdf", ".svg")):
        with pymupdf.open(source) as document:
            assert len(document) == 1
            pix = document[0].get_pixmap(matrix=pymupdf.Matrix(2, 2))
            image = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
    else:
        image = Image.open(source)
        assert image.format == ("JPEG" if name.endswith(".jpg") else "PNG")
    result = zxingcpp.read_barcode(image, formats=zxingcpp.BarcodeFormat.QRCode)
    assert result and result.bytes == expected.encode("utf-8"), (name, result and result.bytes, expected)
    print(name, "matches", len(result.bytes), "bytes")


directory = Path(os.environ["TEST_QR_DIR"])
for file, payload in json.loads((directory / "expected.json").read_text(encoding="utf8")).items():
    if file.endswith(".zip"):
        with ZipFile(directory / file) as archive:
            assert len(archive.namelist()) == len(payload)
            for entry, value in zip(archive.namelist(), payload):
                check(entry, BytesIO(archive.read(entry)), value)
    else:
        check(file, directory / file, payload)
