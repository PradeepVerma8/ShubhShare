"""Public notices and restricted, opt-in publishing. No advertising credentials required."""
import os
import re
from datetime import date
from pathlib import Path

from config.seo_config import get_site_base_url, indexing_enabled

POLICIES = {"copyright", "about", "contact", "privacy-policy", "cookies", "terms", "disclaimer", "report-abuse", "data-deletion"}
# An explicit editorial list, independent of any configurable slot names.
MANUAL_GUIDES = {
    "transfer-phone-to-laptop": "ADSENSE_TRANSFER_GUIDE_SLOT",
    "compress-image-to-target-size": "ADSENSE_COMPRESSION_GUIDE_SLOT",
}
ROOT = Path(__file__).resolve().parents[1]
CMP_ADAPTER = "js/certified-cmp.js"


def setting(key):
    return os.getenv(key, "").strip()


def enabled(key):
    """Accept the documented booleans and the original numeric switches."""
    return setting(key).lower() in {"1", "true"}


def public_notice_indexing(reviewed=None):
    """Allow public information pages independently of operational policy approval."""
    if enabled("SEO_PUBLIC_NOTICES"):
        return True
    return notice()["ready"] if reviewed is None else reviewed


def email(key):
    value = setting(key)
    domain = value.rpartition("@")[2].lower()
    if domain in {"example.com", "example.org", "example.net"} or domain.endswith((".example", ".invalid", ".test")):
        return ""
    if len(value) <= 254 and re.fullmatch(
        r"[A-Za-z0-9_+-]+(?:\.[A-Za-z0-9_+-]+)*@(?:[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?\.)+[A-Za-z]{2,63}", value
    ):
        return value
    return ""


def support_email():
    # CONTACT_EMAIL remains a fallback for earlier installations.
    return email("SUPPORT_EMAIL" if setting("SUPPORT_EMAIL") else "CONTACT_EMAIL")


def approved_text(key):
    value = setting(key)
    if not value or "[[" in value or "]]" in value or value.lower() in {"tbd", "unknown", "pending"}:
        return ""
    return value


def notice():
    try:
        start = date.fromisoformat(setting("POLICY_EFFECTIVE_DATE"))
        effective = start.isoformat() if start <= date.today() else ""
    except ValueError:
        effective = ""
    reviewed = setting("POLICIES_REVIEWED") == "1"
    support = support_email()
    facts = dict(
        operator=approved_text("SITE_OPERATOR") if reviewed else "", domain=get_site_base_url(), effective=effective,
        support=support, report=email("REPORT_EMAIL") or support,
        reporting=approved_text("REPORT_REVIEW_PROCESS"),
        deletion=approved_text("DELETION_PROCESS"),
        providers=approved_text("SERVICE_PROVIDERS"), retention=approved_text("RETENTION_DETAILS"),
        pricing=approved_text("PRICING_DETAILS"), face=approved_text("FACE_PERMISSION_PROCESS"),
    )
    missing = [key for key, value in facts.items() if not value and key not in {"support","report"}]
    if not reviewed:
        missing.append("owner review")
        # Hold back unreviewed operational promises. The public inbox is configured separately.
        facts.update(reporting="", deletion="", retention="", providers="", pricing="",
                     face="", effective="")
    return dict(**facts, ready=not missing, missing=missing)


def valid_seller_id(value):
    return bool(re.fullmatch(r"pub-[0-9]{16}", value)
                and len(set(value[4:])) > 1
                and value[4:] not in {"1234567890123456", "0123456789012345"})


def publisher():
    value = setting("ADSENSE_PUBLISHER_ID").removeprefix("ca-")
    client = setting("ADSENSE_CLIENT_ID")
    if not value and client.startswith("ca-"):
        value = client[3:]
    if not valid_seller_id(value) or (client and client != "ca-" + value):
        return ""
    return "ca-" + value


def verification_account():
    return publisher() if enabled("ADSENSE_VERIFICATION_ENABLED") else ""


def seller_record():
    """Return only the requested, validated direct record, independently of legacy lines."""
    account = publisher()
    record = setting("ADSENSE_ADS_TXT_RECORD")
    if not account or not (record or enabled("ADSENSE_ADS_TXT_ENABLED")):
        return ""
    expected = ("google.com", account[3:], "DIRECT", "f08c47fec0942fa0")
    if record and tuple(part.strip() for part in record.split(",")) != expected:
        return ""
    return ", ".join(expected)


def ads_text(path=None):
    """Preserve other sellers. Require an exact account match for a Google DIRECT line."""
    source = path or ROOT / "ads.txt"
    lines = source.read_text(encoding="utf-8-sig").splitlines() if source.is_file() else []
    record = seller_record()
    account = publisher()
    # The bundled seller is the historical public seller record. Keep this
    # fallback local to ads.txt and fail closed on invalid explicit settings.
    if (path is None and not account and not enabled("ADSENSE_ADS_TXT_ENABLED")
            and not any(setting(k) for k in ("ADSENSE_PUBLISHER_ID", "ADSENSE_CLIENT_ID", "ADSENSE_ADS_TXT_RECORD"))):
        account = "ca-pub-1435470932355467"
    if record:
        lines.append(record)
    unique = {}
    for line in lines:
        line = line.strip()
        if line and all(ord(c) >= 32 or c == "\t" for c in line):
            body = line.partition("#")[0].strip()
            if not body or re.match(r"^[A-Za-z_]+\s*=", body):
                unique.setdefault((body or line,), line)
                continue
            key = tuple(part.strip() for part in body.split(","))
            if len(key) not in (3, 4) or not all(key) or key[2].upper() not in ("DIRECT","RESELLER"):
                continue
            key = (key[0].lower(), key[1], key[2].upper(), *key[3:])
            if key[0] == "google.com" and key[2] == "DIRECT":
                # publisher() already validates the ID. The whole tuple must match that account.
                if not account or key != ("google.com", account[3:], "DIRECT", "f08c47fec0942fa0"):
                    continue
            elif key[0] == "google.com" and not valid_seller_id(key[1]):
                continue
            unique.setdefault(key, line)
    return "".join(line + "\n" for line in unique.values())


def analytics_id():
    code = setting("GA4_MEASUREMENT_ID")
    return code if re.fullmatch(r"G-[A-Z0-9]{4,20}", code) else ""


def manual_configured():
    return bool(enabled("ADSENSE_ENABLED") and publisher() and enabled("ADSENSE_SITE_READY")
                and setting("ADSENSE_AUTO_ADS_ENABLED").lower() in {"", "0", "false"}
                and enabled("ADSENSE_MANUAL_ENABLED")
                and enabled("CERTIFIED_CMP_VERIFIED")
                and any(re.fullmatch(r"[0-9]{1,20}", setting(key)) for key in MANUAL_GUIDES.values())
                and (ROOT / "static" / CMP_ADAPTER).is_file())


def production_origin(app, request):
    # The legacy production runtime requires PostgreSQL. An existing HTTPS
    # PythonAnywhere deployment can opt into publishing without switching databases.
    domain = get_site_base_url()
    hosted = (setting("PYTHONANYWHERE_PUBLISHING") == "1" and setting("SHUBH_HTTPS_ONLY") == "1"
              and app.config["SESSION_COOKIE_SECURE"] and len(app.secret_key) >= 32
              and domain.endswith(".pythonanywhere.com"))
    return (not app.testing and not app.debug and (setting("APP_ENV") == "production" or
            (hosted and setting("APP_ENV") in {"", "production"})) and request.is_secure
            and request.host_url.rstrip("/") == domain)


def public_installation(app, request, policy):
    return production_origin(app, request) and policy["ready"] and indexing_enabled()


def production_page(app, request, session, policy):
    return (public_installation(app, request, policy)
            and request.method == "GET" and not session and not request.query_string
            and not request.headers.get("Authorization")
            and request.headers.get("Sec-Fetch-Dest", "document") == "document"
            and not request.headers.get("Sec-Purpose") and not request.headers.get("Purpose")
            and request.headers.get("Sec-GPC") != "1"
            and request.headers.get("DNT") != "1")


def guide_placement(app, request, session, policy, slug):
    """No default slot or global fallback. A reviewed, local certified CMP bridge is required."""
    if (request.endpoint != "seo_guide" or slug not in MANUAL_GUIDES
            or request.path != "/guides/" + slug or not production_page(app, request, session, policy)
            or not manual_configured()):
        return None
    slot = setting(MANUAL_GUIDES[slug])
    if not re.fullmatch(r"[0-9]{1,20}", slot):
        return None
    return {"client": publisher(), "slot": slot, "adapter": CMP_ADAPTER}

