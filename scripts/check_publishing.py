"""Read-only launch checks. Never start Flask, touch the database or print configured values."""
import importlib.util
import os
from pathlib import Path
import sys

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from config import publishing
from config.quickevent_urls import public_callback, public_origin
from config.seo_config import indexing_enabled
from config.transfer import transfer_origin


def main():
    load_dotenv(ROOT / ".env")
    facts = publishing.notice()
    problems = []
    if not facts["ready"]:
        problems.append("Confirm the missing policy details (" + ", ".join(facts["missing"]) + ").")
    if publishing.setting("SUPPORT_EMAIL") and not publishing.support_email():
        problems.append("Set SUPPORT_EMAIL to a working public inbox.")
    if publishing.enabled("ADSENSE_VERIFICATION_ENABLED") and not publishing.verification_account():
        problems.append("Verification requires a valid publisher ID.")
    if publishing.enabled("ADSENSE_ENABLED") and not publishing.manual_configured():
        problems.append("Ads remain blocked. Check the site approval, manual switch, CMP bridge and slots.")
    if not indexing_enabled():
        problems.append("Check SITE_BASE_URL and enable indexing on the final HTTPS host.")
    if not public_callback() or public_origin() != facts["domain"]:
        problems.append("Check the public Google callback against the final HTTPS origin.")
    if not transfer_origin() or transfer_origin() != facts["domain"]:
        problems.append("Match the transfer URL to the permanent HTTPS origin.")
    if public_origin().endswith(".ngrok-free.dev"):
        problems.append("Current tunnel may display a browser warning. Check access on the owner-controlled domain.")
    configured = bool(publishing.setting("ADSENSE_PUBLISHER_ID") or publishing.setting("ADSENSE_CLIENT_ID"))
    if publishing.setting("ADSENSE_AUTO_ADS_ENABLED").lower() not in {"", "0", "false"}:
        problems.append("Auto ads are unsupported. Disable them in configuration and in AdSense.")
    if publishing.setting("PYTHONANYWHERE_PUBLISHING") == "1" and (
            not facts["domain"].endswith(".pythonanywhere.com") or publishing.setting("SHUBH_HTTPS_ONLY") != "1"):
        problems.append("PythonAnywhere publishing requires its HTTPS origin and secure cookies.")
    if publishing.setting("MAIL_ENABLED") == "1" and not (publishing.setting("SMTP_HOST") and publishing.support_email()):
        problems.append("Mail alerts require SMTP_HOST and a valid support address. Tickets work without alerts.")
    if configured and not publishing.publisher():
        problems.append("The AdSense publisher setting is invalid.")
    if (publishing.setting("ADSENSE_ADS_TXT_RECORD") or publishing.enabled("ADSENSE_ADS_TXT_ENABLED")) and not publishing.seller_record():
        problems.append("Check the seller record format and publisher match.")
    if publishing.setting("GA4_MEASUREMENT_ID") and not publishing.analytics_id():
        problems.append("Analytics ID format is invalid.")
    if os.getenv("APP_ENV", "").lower() == "production":
        from wsgi import validate
        try:
            validate()
        except RuntimeError:
            problems.append("Production WSGI configuration is incomplete. See DEPLOYMENT.md.")
        if not os.getenv("DATABASE_URL") or importlib.util.find_spec("psycopg") is None:
            problems.append("Production mode requires the existing PostgreSQL configuration and driver.")
    if publishing.enabled("ADSENSE_MANUAL_ENABLED"):
        problems.append("Manual activation requested. Check approval, CMP, vendor notices and guide placements separately.")
    for issue in problems:
        print("CHECK", issue)
    print("Verification meta", "configured" if publishing.verification_account() else "not configured")
    print("Root ads.txt", "content available" if publishing.ads_text() else "not supplied")
    print("Configuration check only. This does not verify ownership, consent or approval.")
    return int(bool(problems))


if __name__ == "__main__":
    sys.exit(main())
