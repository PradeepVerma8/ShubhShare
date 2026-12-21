"""Loopback preview using disposable data. Does not connect to the site's storage or accounts."""
import argparse
import getpass
import os
from pathlib import Path
import secrets
import sys
import tempfile
import threading

from dotenv import dotenv_values


def main():
    root = Path(__file__).resolve().parents[1]
    sys.path.insert(0, str(root))
    os.chdir(root)
    options = argparse.ArgumentParser(description=__doc__)
    options.add_argument("--isolated", action="store_true", help="Ignore .env, including public settings.")
    options.add_argument("--admin", action="store_true", help="Prompt privately for a temporary admin password.")
    args = options.parse_args()
    source = {} if args.isolated else dotenv_values(root / ".env", interpolate=False)
    # Import only public notice settings. No live OAuth, analytics, ad requests or database.
    for key in ("SITE_OPERATOR", "SITE_BASE_URL", "SUPPORT_EMAIL", "CONTACT_EMAIL", "REPORT_EMAIL", "POLICY_EFFECTIVE_DATE",
                "REPORT_REVIEW_PROCESS", "DELETION_PROCESS", "POLICIES_REVIEWED", "RETENTION_DETAILS",
                "PRICING_DETAILS", "SERVICE_PROVIDERS", "FACE_PERMISSION_PROCESS", "ADSENSE_PUBLISHER_ID",
                "ADSENSE_CLIENT_ID", "ADSENSE_VERIFICATION_ENABLED", "ADSENSE_ADS_TXT_ENABLED", "ADSENSE_ADS_TXT_RECORD"):
        os.environ[key] = source.get(key) or ""
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as directory:
        os.environ.update(PYTHON_DOTENV_DISABLED="1", APP_ENV="development",
                          PYTHONANYWHERE_PUBLISHING="0", MAIL_ENABLED="0", ADSENSE_ENABLED="0",
                          SHUBH_HTTPS_ONLY="0", SHUBH_TRANSFER_BACKEND="sqlite", SUPPORT_SECRET_KEY=secrets.token_urlsafe(48),
                          QUICKEVENT_STORAGE_DIR=directory, DATABASE_URL="", FLASK_SECRET_KEY=secrets.token_urlsafe(48),
                          QUICKSHARE_PUBLIC_URL="http://127.0.0.1:5002", QUICKEVENT_PUBLIC_URL="",
                          QUICKSHARE_TUNNEL_HOST="", GOOGLE_PUBLIC_REDIRECT_URI="", SEO_INDEXING_ENABLED="0",
                          GOOGLE_CLIENT_ID="", GOOGLE_CLIENT_SECRET="", GA4_MEASUREMENT_ID="",
                          ADSENSE_MANUAL_ENABLED="0", QUICKEVENT_ADMIN_PASSWORD="", QUICKSHARE_ADMIN_PASSWORD="")
        if args.admin:
            password = getpass.getpass("Choose a temporary test password for admin (16+ characters): ").strip()
            if len(password) < 16:
                options.error("Use at least 16 characters for this temporary login.")
            os.environ["QUICKEVENT_ADMIN_PASSWORD"] = password
        import app
        app.app.config.update(TEMPLATES_AUTO_RELOAD=True, SESSION_COOKIE_NAME="qs_policy_preview")
        app.UPLOAD_FOLDER = os.path.join(directory, "transfer")
        os.mkdir(app.UPLOAD_FOLDER)
        threading.Thread(target=app.worker, daemon=True).start()
        app.app.run(host="127.0.0.1", port=5002, debug=False, use_reloader=False, load_dotenv=False,
                    threaded=True, request_handler=app.QuickShareRequestHandler)


if __name__ == "__main__":
    main()
