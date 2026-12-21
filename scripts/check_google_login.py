"""Check QuickEvent callbacks without signing in, storing tokens or reading Drive."""
import argparse
import os
from pathlib import Path
import re
import sys
from urllib.parse import parse_qs, urljoin, urlsplit
import webbrowser

from dotenv import load_dotenv
import requests

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from config.quickevent_urls import local_callback, public_callback, public_origin
from google_drive import authorization_request, configuration_ready


def google_result(callback):
    """Check only Google's initial sign-in response. Unexpected pages are inconclusive."""
    url, _, _ = authorization_request(callback)
    with requests.Session() as client:
        client.headers.update({"Accept-Language": "en-US,en", "User-Agent": "QuickEvent/Setup"})
        for _ in range(4):
            target = urlsplit(url)
            if target.scheme != "https" or target.netloc != "accounts.google.com":
                break
            if target.path in {"/v3/signin/identifier", "/signin/identifier", "/AccountChooser"}:
                return "sign-in page reached"
            if target.path not in {"/o/oauth2/v2/auth", "/signin/oauth/error"}:
                break
            response = client.get(url, timeout=6, allow_redirects=False)
            if response.is_redirect:
                url = urljoin(url, response.headers["Location"])
                continue
            if target.path == "/signin/oauth/error":
                for code in ("redirect_uri_mismatch", "invalid_client", "invalid_request", "deleted_client"):
                    if code in response.text:
                        return code
                return "Google returned an OAuth error"
            break
    return "inconclusive"


def server_ready():
    """Check the existing loopback server with the same Host and HTTPS headers as the tunnel."""
    origin = public_origin()
    if not origin or not public_callback():
        return False
    headers = {"Host": urlsplit(origin).netloc, "X-Forwarded-Proto": "https"}
    with requests.Session() as client:
        client.trust_env = False
        root = "http://127.0.0.1:5000"
        # A previous Flask process can serve new templates without the transfer API.
        for path in ("/send", "/connect", "/pair", "/receive", "/qr-generator"):
            page = client.get(root + path, headers=headers, timeout=4, allow_redirects=False)
            attr = b'name="transfer-csrf" content=' if path == "/qr-generator" else b'data-transfer-csrf='
            if page.status_code != 200 or not re.search(attr + rb'"[A-Za-z0-9_-]+"', page.content):
                print(f"Missing secure transfer session on {path}. Stop the old server and restart QuickShare.",
                      file=sys.stderr)
                return False
            if path == "/send" and page.headers.get("X-Transfer-Uploads") != "numbered-v1":
                print("The running server does not support repeated uploads. Restart QuickShare before sharing.",
                      file=sys.stderr)
                return False
        base = root + "/quickevent"
        page = client.get(base, headers=headers, timeout=4, allow_redirects=False)
        if page.status_code != 200 or b'/quickevent/google/connect' not in page.content:
            return False
        start = client.get(base + "/google/connect", headers=headers, timeout=4, allow_redirects=False)
        target = urlsplit(start.headers.get("Location", ""))
        params = parse_qs(target.query)
        return (start.status_code == 302 and target.scheme == "https"
                and target.netloc == "accounts.google.com"
                and params.get("redirect_uri") == [public_callback()]
                and params.get("client_id") == [os.environ.get("GOOGLE_CLIENT_ID")])


def main():
    load_dotenv(ROOT / ".env")
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--public-origin", action="store_true")
    mode.add_argument("--check-server", action="store_true")
    mode.add_argument("--open-settings", action="store_true",
                      help="Open the Google Cloud Clients page if Google rejects a callback.")
    args = parser.parse_args()
    if args.public_origin:
        if not public_origin() or not public_callback():
            return 1
        print(public_origin())
        return 0
    if args.check_server:
        try:
            return 0 if server_ready() else 1
        except requests.RequestException:
            return 1
    if not configuration_ready():
        print("Configure the Web application client ID and secret in .env.")
        return 1
    failed = rejected = False
    for label, callback in (("Local", local_callback()), ("Public", public_callback())):
        if not callback:
            print(f"{label} callback missing or inconsistent. Check .env.")
            failed = True
            continue
        print(f"{label} callback  {callback}", flush=True)
        try:
            result = google_result(callback)
        except requests.RequestException:
            result = "inconclusive"
        print(f"  {result}", flush=True)
        failed |= result != "sign-in page reached"
        rejected |= result not in {"sign-in page reached", "inconclusive"}
    if rejected:
        client_id = os.environ["GOOGLE_CLIENT_ID"]
        project = client_id.partition("-")[0]
        settings = "https://console.cloud.google.com/auth/clients"
        if project.isdigit():
            settings += "?project=" + project
        print("Open the existing Web application client ending in " + client_id.split(".")[0][-6:] + ".")
        print("Save each missing URL above under Authorized redirect URIs. Keep the local entry.")
        print(settings)
        if args.open_settings:
            webbrowser.open(settings)
    print("This checks Google's sign-in page only. Start a fresh login at http://localhost:5000/quickevent")
    return int(failed)


if __name__ == "__main__":
    sys.exit(main())
