"""Private ALB target. The security group must only allow the HTTPS listener."""
import logging
import os
import threading
import time

from security import PublicOrigin
from wsgi import create_application


def application():
    if os.getenv("AWS_LAMBDA_FUNCTION_NAME"):
        raise RuntimeError("This service requires a persistent container")
    for name in ("SHUBH_TRANSFER_BUCKET", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET",
                 "QUICKEVENT_TOKEN_ENCRYPTION_KEY", "QUICKEVENT_ADMIN_PASSWORD", "SUPPORT_SECRET_KEY"):
        if not os.getenv(name, "").strip():
            raise RuntimeError("Missing " + name)
    if any(os.getenv(k) != "postgres" for k in ("SHUBH_TRANSFER_BACKEND", "SHUBH_SUPPORT_BACKEND")):
        raise RuntimeError("AWS requires persistent PostgreSQL stores")
    from cryptography.fernet import Fernet
    Fernet(os.environ["QUICKEVENT_TOKEN_ENCRYPTION_KEY"])
    if os.getenv("OAUTHLIB_INSECURE_TRANSPORT"):
        raise RuntimeError("Insecure Google OAuth transport")
    keys = {os.getenv(k, "") for k in ("FLASK_SECRET_KEY", "SUPPORT_SECRET_KEY",
                                      "QUICKEVENT_TOKEN_ENCRYPTION_KEY")}
    if len(keys) != 3 or min(map(len, keys)) < 32:
        raise RuntimeError("Use independent stable secrets")
    if os.getenv("PUBLIC_BASE_URL") != os.getenv("SITE_BASE_URL"):
        raise RuntimeError("Inconsistent application origins")
    app = create_application()
    from aws_store import initialize
    initialize()
    return PublicOrigin(app, app.config["TRUSTED_HOSTS"][0])


def maintain():
    from app import cleanup, cleanup_expired_upload_sessions
    from aws_store import collect
    next_events = next_scan = 0
    while True:
        now = time.monotonic()
        try:
            cleanup()
            collect(scan=now >= next_scan)
            next_scan = now + 3600 if now >= next_scan else next_scan
        except Exception:
            logging.warning("Transfer cleanup deferred")
        if now >= next_events:
            try:
                cleanup_expired_upload_sessions()
            except Exception:
                logging.warning("Upload cleanup deferred")
            next_events = now + 60
        time.sleep(10)


if __name__ == "__main__":
    from waitress import serve
    logging.basicConfig(level=logging.WARNING)
    try:
        target = application()
        threading.Thread(target=maintain, daemon=True).start()
        logging.warning("Application ready")
        serve(target, host="0.0.0.0", port=8080, threads=6, connection_limit=48,
              max_request_body_size=5 * 1024 ** 3 + 1, channel_timeout=900,
              trusted_proxy="*", trusted_proxy_count=1, clear_untrusted_proxy_headers=True,
              trusted_proxy_headers={"x-forwarded-for", "x-forwarded-proto"})
    except Exception as error:
        logging.error("Service startup failed (%s)", type(error).__name__)
        raise SystemExit(1) from None
