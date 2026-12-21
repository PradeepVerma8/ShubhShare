"""Run as a separate PythonAnywhere always-on task when serving through WSGI."""
from pathlib import Path
import logging
import os
import sys
import time

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from dotenv import load_dotenv
from transfer_store import initialize_mysql

if __name__ == "__main__":
    load_dotenv(ROOT / ".env")
    from transfer import cleanup
    folder = Path(os.getenv("SHUBH_TRANSFER_DIR") or ROOT / "uploads")
    if sys.argv[1:] == ["--once"]:
        cleanup(folder)
        sys.exit(0)
    if sys.argv[1:] == ["--init-mysql"]:
        initialize_mysql()
        sys.exit(0)
    if sys.argv[1:]:
        sys.exit("Usage: cleanup_transfers.py [--init-mysql|--once]")
    while True:
        try:
            cleanup(folder)
        except Exception:
            logging.error("Temporary transfer cleanup failed. Retrying.")
        time.sleep(1)
