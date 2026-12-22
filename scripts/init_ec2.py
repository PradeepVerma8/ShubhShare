"""Run once from the repository root on Ubuntu."""
import base64
import os
from pathlib import Path
import secrets
import subprocess

os.umask(0o077)
folder = Path(".ec2")
env = Path(".env.ec2")
if os.path.lexists(env) or os.path.lexists(folder):
    raise SystemExit("Existing EC2 configuration detected. No changes made.")
folder.mkdir(mode=0o700)


def openssl(*args):
    subprocess.run(["openssl", *args], cwd=folder, check=True, stderr=subprocess.DEVNULL)


def issue(name, subject):
    openssl("genpkey", "-algorithm", "EC", "-pkeyopt", "ec_paramgen_curve:P-256",
            "-out", name + ".key")
    return ["req", "-new", "-key", name + ".key", "-subj", "/CN=" + subject]


openssl(*issue("ca", "ShubhShare local CA"), "-x509", "-days", "3650", "-out", "ca.crt",
        "-addext", "basicConstraints=critical,CA:TRUE")
openssl(*issue("server", "db"), "-out", "server.csr")
(folder / "extensions").write_text("subjectAltName=DNS:db\nextendedKeyUsage=serverAuth\nbasicConstraints=CA:FALSE\n")
openssl("x509", "-req", "-in", "server.csr", "-CA", "ca.crt", "-CAkey", "ca.key",
        "-CAcreateserial", "-days", "825", "-extfile", "extensions", "-out", "server.crt")
openssl("verify", "-verify_hostname", "db", "-CAfile", "ca.crt", "server.crt")
(folder / "ca.crt").chmod(0o644)
with env.open("x", encoding="ascii", newline="\n") as output:
    for line in Path(".env.ec2.example").read_text().splitlines():
        key, value = line.split("=", 1)
        if value == "generate":
            value = (base64.urlsafe_b64encode(secrets.token_bytes(32)).decode()
                     if key == "QUICKEVENT_TOKEN_ENCRYPTION_KEY" else secrets.token_hex(32))
        output.write(f"{key}={value}\n")
