"""Run this project's Flask app on loopback alongside the existing OAuth server."""
import os
from pathlib import Path
import sys


def main():
    root = Path(__file__).resolve().parents[1]
    sys.path.insert(0, str(root))
    os.chdir(root)
    # Keep the configured Google callback. Preview invitations must stay local.
    os.environ.update(QUICKSHARE_PUBLIC_URL="", QUICKEVENT_PUBLIC_URL="",
                      GOOGLE_PUBLIC_REDIRECT_URI="", QUICKSHARE_TUNNEL_HOST="")
    from app import app, QuickShareRequestHandler
    from config.quickevent_urls import local_callback

    app.config["QUICKEVENT_LOCAL_PREVIEW"] = local_callback().startswith("http://localhost:5000/")
    app.run(host="127.0.0.1", port=5001, debug=False, use_reloader=False,
            threaded=True, request_handler=QuickShareRequestHandler)


if __name__ == "__main__":
    main()
