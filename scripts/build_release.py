"""Package only application sources and public assets, never the development tree."""
import ast
import hashlib
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

from jinja2 import Environment

ROOT = Path(__file__).resolve().parents[1]
PUBLIC_EXTENSIONS = {".js", ".css", ".html", ".mjs", ".svg", ".png", ".webp", ".jpg", ".jpeg", ".ico",
                     ".webmanifest", ".woff2", ".bin", ".json", ".gif", ".woff", ".ttf", ".wasm"}
FILES = """
app.py aws_store.py database.py google_drive.py quickevent.py quickevent_accounts.py quickevent_workspace.py
security.py support.py transfer.py transfer_store.py wsgi.py postgres.sql .env.example
requirements.txt requirements-production.txt scripts/check_publishing.py scripts/cleanup_transfers.py
scripts/check_google_login.py scripts/check_quickevent.py DEPLOYMENT.md SEO_CHECKLIST.md
""".split()


def build():
    paths = [ROOT / name for name in FILES]
    paths.extend((ROOT / "config").glob("*.py"))
    paths.extend((ROOT / "templates").rglob("*.html"))
    paths.extend(p for p in (ROOT / "static").rglob("*") if p.is_file() and
                 (p.suffix.lower() in PUBLIC_EXTENSIONS or p.name in ("OFL.txt", "sources.txt") or p.name.startswith("LICENSE")))
    env = Environment()
    contents = {}
    for path in sorted(paths):
        if not path.is_file() or path.resolve() != path:
            raise ValueError("Missing or linked build input " + path.name)
        name = path.relative_to(ROOT).as_posix()
        data = path.read_bytes()
        if path.suffix == ".py":
            ast.parse(data, filename=name)
        if name.startswith("templates/"):
            env.parse(data.decode("utf-8"))
        if path.name.startswith(".") and path.name != ".env.example":
            raise ValueError("Unexpected hidden input")
        contents[name] = data
    out = ROOT / "local" / "releases"
    out.mkdir(parents=True, exist_ok=True)
    artifact = out / "SHUBH-SHARE-web.zip"
    with ZipFile(artifact, "w", ZIP_DEFLATED, compresslevel=6) as z:
        for name, data in contents.items():
            z.writestr(name, data)
    with ZipFile(artifact) as z:
        assert not z.testzip() and set(z.namelist()) == set(contents)
    print(artifact.name, len(contents), "files", artifact.stat().st_size, "bytes")
    print("SHA256", hashlib.sha256(artifact.read_bytes()).hexdigest())


if __name__ == "__main__":
    build()
