"""Only configured origins can receive a Google callback or an invitation."""
import os
from urllib.parse import urlsplit


CALLBACK_PATH = "/quickevent/google/callback"
LOOPBACK = {"localhost", "127.0.0.1", "::1"}


def public_origin():
    for key in ("PUBLIC_BASE_URL", "QUICKEVENT_PUBLIC_URL", "QUICKSHARE_PUBLIC_URL", "GOOGLE_PUBLIC_REDIRECT_URI"):
        value = os.getenv(key, "").strip().rstrip("/")
        if not value.startswith("https://"):
            if key == "PUBLIC_BASE_URL" and value:
                return ""
            continue
        try:
            url = urlsplit(value)
            path = CALLBACK_PATH if key == "GOOGLE_PUBLIC_REDIRECT_URI" else ""
            if (url.hostname and url.hostname not in LOOPBACK and url.netloc == url.hostname
                    and url.path == path and not url.query and not url.fragment):
                return "https://" + url.hostname
        except ValueError:
            pass
        return ""
    return ""


def public_callback():
    origin = public_origin()
    configured = os.getenv("GOOGLE_PUBLIC_REDIRECT_URI", "").strip()
    if origin and (os.getenv("PUBLIC_BASE_URL", "").strip() or not configured or configured == origin + CALLBACK_PATH):
        return origin + CALLBACK_PATH
    return ""


def local_callback():
    callback = os.getenv("GOOGLE_REDIRECT_URI", "").strip() or "http://localhost:5000" + CALLBACK_PATH
    try:
        url = urlsplit(callback)
        if (url.scheme in {"http", "https"} and url.hostname in LOOPBACK and url.username is None
                and url.path == CALLBACK_PATH and not url.query and not url.fragment):
            return callback
    except ValueError:
        pass
    return ""
