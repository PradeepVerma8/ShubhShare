"""Explicit HTTPS production profile. Existing hosting profiles can keep app:app."""
import os
from pathlib import Path

from dotenv import load_dotenv


def validate():
    from config.quickevent_urls import public_callback, CALLBACK_PATH
    from config.seo_config import get_site_base_url
    from config.transfer import transfer_origin
    from database import db_url

    if os.getenv("APP_ENV") != "production" or os.getenv("SHUBH_HTTPS_ONLY") != "1":
        raise RuntimeError("Production requires APP_ENV=production and SHUBH_HTTPS_ONLY=1")
    origin = get_site_base_url()
    names = ("QUICKSHARE_PUBLIC_URL", "QUICKEVENT_PUBLIC_URL")
    if (not origin or any(os.getenv(key, "").rstrip("/") != origin for key in names)
            or transfer_origin() != origin or public_callback() != origin + CALLBACK_PATH
            or os.getenv("GOOGLE_PUBLIC_REDIRECT_URI") != origin + CALLBACK_PATH):
        raise RuntimeError("Check permanent HTTPS origins and the Google callback")
    if os.getenv("QUICKSHARE_TUNNEL_HOST") or os.getenv("FLASK_DEBUG", "0") != "0":
        raise RuntimeError("Disable tunneling and debug before production startup")
    if len(os.getenv("FLASK_SECRET_KEY", "").strip()) < 32:
        raise RuntimeError("Configure an independent, stable FLASK_SECRET_KEY")
    for key in ("QUICKEVENT_STORAGE_DIR", "SHUBH_TRANSFER_DIR"):
        path = Path(os.getenv(key, ""))
        if not path.is_absolute() or path.resolve().is_relative_to(Path(__file__).resolve().parent):
            raise RuntimeError("Set external absolute private storage paths")
    db_url()
    return origin


def create_application():
    load_dotenv(Path(__file__).resolve().with_name(".env"))
    origin = validate()
    from app import app
    app.config["TRUSTED_HOSTS"] = [origin.removeprefix("https://")]
    return app


if __name__ == "__main__":
    from waitress import serve
    # Trust just the local terminating proxy, which must overwrite forwarded headers.
    serve(create_application(), host="127.0.0.1", port=8080, threads=6, expose_tracebacks=False,
          trusted_proxy="127.0.0.1", trusted_proxy_headers={"x-forwarded-proto", "x-forwarded-for"},
          trusted_proxy_count=1, clear_untrusted_proxy_headers=True)
