"""Production factory for one Gunicorn worker behind the host HTTPS proxy."""
import logging
import os
import threading

from werkzeug.middleware.proxy_fix import ProxyFix
from security import PublicOrigin
from wsgi import create_application


def application():
    try:
        env = os.environ
        keys = [env[name].strip() for name in (
            "FLASK_SECRET_KEY", "SUPPORT_SECRET_KEY", "QUICKEVENT_TOKEN_ENCRYPTION_KEY",
            "QUICKEVENT_ADMIN_PASSWORD")]
        if len(set(keys)) != len(keys) or min(map(len, keys)) < 32:
            raise RuntimeError("Independent production keys required")
        if any(env[name].strip() in ("", "replace") for name in ("GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET")):
            raise RuntimeError("Configure Google OAuth")
        if (env["PUBLIC_BASE_URL"] != env["SITE_BASE_URL"]
                or env["SHUBH_TRANSFER_BACKEND"] != "postgres"
                or env["SHUBH_SUPPORT_BACKEND"] != "postgres"
                or env["SHUBH_TRANSFER_FILES"] != "local"):
            raise RuntimeError("Invalid EC2 configuration")
        from security import configure_environment
        configure_environment()
        app = create_application()
        from app import worker
        from aws_store import initialize
        initialize()  # Shared PostgreSQL schemas. No AWS client is created.
        app.config["MAX_EVENT_BYTES"] = app.config["MAX_CONTENT_LENGTH"]
        threading.Thread(target=worker, daemon=True).start()
        return PublicOrigin(ProxyFix(app, x_for=1, x_proto=1), app.config["TRUSTED_HOSTS"][0])
    except Exception as error:
        logging.error("EC2 initialization failed (%s)", type(error).__name__)
        raise RuntimeError("Check EC2 settings, storage and database TLS") from None
