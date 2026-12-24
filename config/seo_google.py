"""Dedicated Search Console grant, independent of organizer Google Drive accounts."""
import base64
import hashlib
import json
import os
import secrets
import time
from datetime import datetime, timedelta, timezone
from urllib.parse import urlencode, quote

import requests
from cryptography.fernet import Fernet, InvalidToken
from flask import request, session
from config import seo_store as store
from config.seo_config import get_site_base_url

API = "https://www.googleapis.com/webmasters/v3/sites"
SCOPE = "https://www.googleapis.com/auth/webmasters"
READ = SCOPE + ".readonly"
CALLBACK = "/quickevent/admin/seo/callback"


def credentials():
    return [os.getenv("SEO_GSC_" + key, "").strip() for key in ("CLIENT_ID", "CLIENT_SECRET", "TOKEN_KEY")]


def configured():
    client, secret, key = credentials()
    try:
        Fernet(key.encode())
    except (ValueError, TypeError):
        return False
    return bool(client and secret and get_site_base_url()
                and client != os.getenv("GOOGLE_CLIENT_ID") and key != os.getenv("QUICKEVENT_TOKEN_ENCRYPTION_KEY"))


def encrypt(data):
    return Fernet(credentials()[2].encode()).encrypt(json.dumps(data).encode()).decode()


def decrypt(value):
    try:
        return json.loads(Fernet(credentials()[2].encode()).decrypt(value.encode()))
    except (ValueError, InvalidToken, AttributeError):
        raise ValueError("Search Console encryption key changed. Reconnect.") from None


def exchange(method, url, **kwargs):
    try:
        response = requests.request(method, url, timeout=(4, 16), allow_redirects=False, **kwargs)
        if not 200 <= response.status_code < 300:
            raise ValueError(f"Google returned HTTP {response.status_code}. Check property access, scope and quota.")
        return response.json() if response.content else {}
    except requests.RequestException:
        raise ValueError("Google request unavailable. Retry later.") from None


def oauth_args():
    client, secret, _ = credentials()
    return dict(client_id=client, client_secret=secret)


def begin(write=False):
    if not configured() or request.host_url.rstrip("/") != get_site_base_url():
        raise ValueError("Open the configured HTTPS site and complete Search Console setup.")
    state, verifier = secrets.token_urlsafe(32), secrets.token_urlsafe(48)
    session["seo_state"] = state
    store.put("oauth", encrypt(dict(state=state, verifier=verifier, expires=time.time()+600, write=write)))
    args = dict(client_id=credentials()[0], response_type="code", access_type="offline", prompt="consent",
                redirect_uri=get_site_base_url()+CALLBACK, state=state, scope=SCOPE if write else READ,
                code_challenge_method="S256",
                code_challenge=base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip("="))
    return "https://accounts.google.com/o/oauth2/v2/auth?" + urlencode(args)


def finish():
    state = session.pop("seo_state", "")
    if not state or request.args.get("state") != state or request.host_url.rstrip("/") != get_site_base_url():
        raise ValueError("Invalid authorization state.")
    with store.transaction() as db:
        saved = decrypt(store.read("oauth", "", db))
        if state != saved["state"] or time.time() > saved["expires"] or not request.args.get("code"):
            raise ValueError("Consent expired or declined.")
        store.put("oauth", None, db)
    token = exchange("POST", "https://oauth2.googleapis.com/token", data=dict(
        **oauth_args(), grant_type="authorization_code", code=request.args["code"],
        redirect_uri=get_site_base_url()+CALLBACK, code_verifier=saved["verifier"]))
    scope = SCOPE if saved["write"] else READ
    if not token.get("refresh_token") or scope not in token.get("scope", "").split():
        raise ValueError("Missing offline access or required permission. Reconnect with consent.")
    with store.transaction() as db:
        store.put("grant", encrypt(dict(refresh=token["refresh_token"], write=saved["write"])), db)
        clear_reports(db)


def clear_reports(db):
    for key in ["property", "properties", "inspection", "sitemap_status", "rank7", "rank28", "rank90"]:
        store.put(key, None, db)


def state(days):
    connected = bool(store.read("grant"))
    return dict(configured=configured(), connected=connected, property=store.read("property"),
                properties=store.read("properties") or [], inspection=store.read("inspection"),
                sitemap=store.read("sitemap_status"), ranking=store.read("rank"+str(days)),
                callback=get_site_base_url()+CALLBACK)


def matches(site):
    base = get_site_base_url()
    return bool(base and site in (base+"/", "sc-domain:"+base[8:]))


def action(name, data, paths):
    if name == "connect":
        return {"redirect": begin()}
    if name == "disconnect":
        # Local disconnect always succeeds even if the grant expired. Google's
        # revoke endpoint can revoke other grants in the same Cloud project.
        session.pop("seo_state", None)
        with store.transaction() as db:
            clear_reports(db)
            store.put("grant", None, db)
            store.put("oauth", None, db)
        return {}
    raw = store.read("grant")
    if not raw or not configured():
        raise ValueError("Connect Search Console first.")
    grant = decrypt(raw)
    if name == "authorize_submit":
        return {"redirect": begin(True)}
    site = store.read("property")
    if name == "select":
        chosen = data.get("property")
        if not matches(chosen) or chosen not in (store.read("properties") or []):
            raise ValueError("Choose an authorized property for the configured domain.")
        with store.transaction() as db:
            props = store.read("properties", [], db)
            clear_reports(db)
            store.put("properties", props, db)
            store.put("property", chosen, db)
        return {}
    if name == "submit" and (not grant["write"] or data.get("confirm") is not True):
        raise ValueError("Authorize submission and confirm this action.")
    if name != "properties" and not matches(site):
        raise ValueError("Choose your verified property first.")
    store.throttle("google_limit", 2)
    token = exchange("POST", "https://oauth2.googleapis.com/token", data=dict(
        **oauth_args(), grant_type="refresh_token", refresh_token=grant["refresh"]))
    headers = {"Authorization": "Bearer " + token["access_token"]}

    def save(key, value):
        with store.transaction() as db:
            if raw != store.read("grant", None, db) or site != store.read("property", None, db):
                raise ValueError("Authorization changed. Retry.")
            store.put(key, value, db)

    if name == "properties":
        entries = exchange("GET", API, headers=headers).get("siteEntry", [])
        props = [e["siteUrl"] for e in entries if matches(e["siteUrl"]) and
                 e.get("permissionLevel") in ("siteOwner", "siteFullUser", "siteRestrictedUser")]
        save("properties", props)
        if not props:
            raise ValueError("No authorized property for this domain.")
        return {}
    root = API + "/" + quote(site, safe="")
    if name in ("sitemap_status", "submit"):
        url = root + "/sitemaps/" + quote(get_site_base_url()+"/sitemap.xml", safe="")
        if name == "submit":
            exchange("PUT", url, headers=headers)
        save("sitemap_status", exchange("GET", url, headers=headers))
    elif name == "inspect":
        path = data.get("path")
        if path not in paths:
            raise ValueError("Only public sitemap URLs may be inspected.")
        res = exchange("POST", "https://searchconsole.googleapis.com/v1/urlInspection/index:inspect",
                       headers=headers, json=dict(inspectionUrl=get_site_base_url()+path, siteUrl=site))
        info = res["inspectionResult"]
        save("inspection", dict(path=path, checked=store.now(), **{
            k: v for k, v in info.get("indexStatusResult", {}).items()
            if k in ("coverageState", "verdict", "lastCrawlTime", "googleCanonical", "userCanonical", "indexingState")}))
    elif name == "sync":
        days = data.get("days")
        if days not in (7, 28, 90):
            raise ValueError("Invalid period.")
        report = analytics(root, headers, days, paths)
        save("rank"+str(days), report)
    else:
        raise ValueError("Unknown Google operation.")
    return {}


def analytics(root, headers, days, paths):
    end = datetime.now(timezone.utc).date() - timedelta(days=3)
    output = {"synced": store.now()}
    permitted = {get_site_base_url()+p for p in paths}
    for period in ("current", "previous"):
        start = end - timedelta(days=days-1)
        result = {"start": str(start), "end": str(end)}
        dimensions = ["", "date", "query", "page", "country", "device", "query,date"] if period == "current" else ["", "query"]
        for dim in dimensions:
            params = dict(startDate=str(start), endDate=str(end), dimensions=dim.split(",") if dim else [],
                          type="web", rowLimit=5000 if dim == "query,date" else 500)
            rows = exchange("POST", root + "/searchAnalytics/query", headers=headers, json=params).get("rows", [])
            if dim == "page":
                rows = [r for r in rows if r["keys"][0] in permitted]
            result[dim or "total"] = rows
        output[period] = result
        end = start - timedelta(days=1)
    return output
