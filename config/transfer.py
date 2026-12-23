"""Deployment limits for temporary transfers. Keep request overhead below the hosting cap."""
import os
import re
from urllib.parse import urlsplit


def bounded_int(name, default, lower, upper):
    value = int(os.getenv(name, "").strip() or default)
    if not lower <= value <= upper:
        raise ValueError(f"{name} must be between {lower} and {upper}")
    return value


TRANSFER_LIMIT_MB = bounded_int("SHUBH_TRANSFER_LIMIT_MB", 10, 1, 32)
TRANSFER_LIMIT_BYTES = TRANSFER_LIMIT_MB * 1024 ** 2
STORAGE_MB = bounded_int("SHUBH_TRANSFER_STORAGE_MB", 128, TRANSFER_LIMIT_MB + 3, 1024)
EXPIRY_MINUTES = (1, 5, 10, 30)
DEFAULT_MINUTES = bounded_int("SHUBH_TRANSFER_MINUTES", 5, 1, 30)
if DEFAULT_MINUTES not in EXPIRY_MINUTES:
    raise ValueError("Choose 1, 5, 10 or 30 for SHUBH_TRANSFER_MINUTES")


def transfer_origin():
    # Only operator-configured public DNS names. Never use Host or forwarded headers.
    for name in ("PUBLIC_BASE_URL", "QUICKSHARE_PUBLIC_URL", "SITE_BASE_URL"):
        try:
            url = urlsplit(os.getenv(name, "").strip().rstrip("/"))
            host = url.hostname or ""
            if (url.scheme != "https" or url.netloc.lower() != host or url.path or url.query or url.fragment
                    or host.endswith((".local", ".localhost", ".internal", ".lan", ".home", ".arpa"))):
                continue
            if not re.fullmatch(r"(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}", host):
                continue
            return "https://" + host
        except ValueError:
            continue
    return ""
