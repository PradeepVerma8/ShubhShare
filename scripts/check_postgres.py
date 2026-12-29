"""Run unittest discovery on a new, loopback-only PostgreSQL cluster."""
import argparse
import os
from pathlib import Path
import secrets
import socket
import subprocess
import sys
from tempfile import TemporaryDirectory

import psycopg


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--bin", type=Path, required=True, help="PostgreSQL bin directory")
    parser.add_argument("--all", action="store_true", help="Include the non-PostgreSQL tests")
    args = parser.parse_args()
    binary = args.bin.resolve()
    suffix = ".exe" if os.name == "nt" else ""
    # Never inherit a database URL, service definition, host or search path.
    for name in list(os.environ):
        if name.startswith("PG") or name == "DATABASE_URL":
            del os.environ[name]
    os.environ.update(PYTHON_DOTENV_DISABLED="1", APP_ENV="development",
                      PGPASSWORD=secrets.token_urlsafe(36), PGHOSTADDR="127.0.0.1")
    repo = Path(__file__).resolve().parents[1]
    with TemporaryDirectory(prefix="shubh-pg-") as folder:
        root = Path(folder)
        db = root / "data"
        password = root / "password"
        password.write_text(os.environ["PGPASSWORD"], encoding="ascii")
        subprocess.run([binary / ("initdb" + suffix), "-D", db, "-U", "postgres",
                        "--no-locale", "-E", "UTF8", "--auth=scram-sha-256",
                        "--pwfile=" + str(password)], check=True)
        password.unlink()
        with socket.socket() as probe:
            probe.bind(("127.0.0.1", 0))
            port = probe.getsockname()[1]
        ctl = [binary / ("pg_ctl" + suffix), "-D", db, "-w"]
        subprocess.run([*ctl, "-l", root / "server.log", "-o",
                        f"-h 127.0.0.1 -p {port}", "start"], check=True)
        try:
            url = f"postgresql://postgres@127.0.0.1:{port}/"
            with psycopg.connect(url + "postgres", autocommit=True) as connection:
                connection.execute("CREATE DATABASE recovery")
                connection.execute("CREATE DATABASE drive")
            env = dict(os.environ, SS_LOCAL_PG_PORT=str(port),
                       QE_RECOVERY_TEST_POSTGRES=url + "recovery",
                       QE_DISPOSABLE_POSTGRES_URL=url + "drive",
                       QUICKEVENT_STORAGE_DIR=str(root / "fixture"))
            command = [sys.executable, "-B", "-m", "unittest", "discover", "-s", "tests"]
            if not args.all:
                command.extend(["-k", "postgres"])
            subprocess.run(command, cwd=repo, env=env, check=True)
            with psycopg.connect(url + "postgres") as connection:
                clients = connection.execute(
                    "SELECT count(*) FROM pg_stat_activity "
                    "WHERE backend_type='client backend' AND pid<>pg_backend_pid()"
                ).fetchone()[0]
                if clients:
                    raise RuntimeError(f"{clients} test connections still open")
        finally:
            subprocess.run([*ctl, "-m", "fast", "stop"], check=True)


if __name__ == "__main__":
    main()
