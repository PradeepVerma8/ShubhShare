# SHUBH SHARE on one Ubuntu EC2 host

## Capacity and prerequisites

Two vCPUs should handle light use. **908 MiB RAM and 3.6 GB free disk are too tight for reliable production.** The app and database limits total 640 MiB, leaving about 268 MiB for Linux, Docker, Nginx and other processes. Builds, concurrent uploads or image processing can trigger OOM kills. Budget at least 2 GiB RAM and 10 GiB free before building (prefer 4 GiB and 20 GiB free for upgrades and backups). These are planning estimates. Measure under your own load. No redundancy or automatic failover. Check pricing before resizing.

The default temporary transfer quota is 128 MiB including staged files. Each upload must also leave 2 GiB free on the data filesystem. Docker layers, WAL, logs and backups compete for space. Large transfers can receive HTTP 507. Set SHUBH_TRANSFER_STORAGE_MB up to 1024 only with sufficient space. SHUBH_TRANSFER_LIMIT_MB controls the legacy limit and influences chunk size. The app retains its existing expiry and confirmation rules. Its worker sweeps expired files, orphans and expired Drive sessions. Drive media streams separately. Four busy threads can delay health probes. Monitor disk and memory independently. The file quota does not bound database growth.

Use a dedicated DNS name pointing at the server. Allow inbound TCP 80 and 443, restrict SSH to your admin IP and leave 8080 and 5432 closed. Allow outbound DNS and HTTPS for Google and package downloads. Only trusted administrators should have host or Docker access. The proxy trusts one hop. Do not attach unrelated containers to these networks.

## Prepare Ubuntu 26.04

Run as ubuntu with sudo. Keep the installed Docker Engine and Compose plugin. On a fresh Ubuntu host without Docker use `sudo apt-get install -y docker.io docker-compose-v2` after apt update. Do not mix Docker distributions.

```bash
sudo apt-get update
sudo apt-get install -y git python3 openssl nginx certbot curl
sudo systemctl enable --now docker nginx
sudo docker version
sudo docker compose version
free -h
df -h / /var/lib/docker
sudo docker system df
```

Use the checkout containing these changes. The clone command applies once this revision is available in your repository. For a private local revision copy the source over SSH first, excluding credentials and local data.

```bash
cd ~
git clone https://github.com/PradeepVerma8/ShubhShare.git
cd ~/ShubhShare
umask 077
python3 scripts/init_ec2.py
nano .env.ec2
```

Run initialization once only. It refuses existing .env.ec2 or .ec2 paths. Keep the generated passwords as hex and the Fernet key in its original format. Set PUBLIC_BASE_URL to your exact lowercase HTTPS origin without trailing slash or port. Replace both Google placeholders with your Google web application credentials. Register the origin and the exact redirect URI `https://share.example.com/quickevent/google/callback` with your hostname and enable Google Drive API. Keep secrets out of terminal output, logs and version control. Use only Compose config -q. Securely back up .env.ec2 and .ec2 separately from the database. The database certificate uses DNS db and expires after 825 days. Monitor expiry and reissue with the same CA ahead of time, then recreate db and app. Never mount the CA signing key in either service.

## Start and initialize

Define this helper again in each new shell. Use a clean shell without exported overrides for the example variables.

```bash
cd ~/ShubhShare
ec2compose() { sudo docker compose --env-file .env.ec2 -f compose.ec2.yml "$@"; }
ec2compose config -q
ec2compose build app
ec2compose up -d --wait --wait-timeout 180 db
ec2compose exec -T -u postgres db psql -d postgres -c 'SELECT datname FROM pg_database'
```

An empty postgres volume creates a dedicated non-superuser share role and database. The app creates and migrates tables at startup. Changing the env password later does not update the role. The database accepts peer administration over its local socket and SCRAM over TLS only for share on the private network. Both health probe and application verify the CA and hostname.

### Existing installation

Stop here before first app startup if importing data. Preserve the original Google client, QUICKEVENT_TOKEN_ENCRYPTION_KEY, SUPPORT_SECRET_KEY and FLASK_SECRET_KEY in .env.ec2 using a secure editor. A new encryption key cannot decrypt old Drive tokens. Drain temporary S3 transfers and pending uploads before cutover. Local volumes cannot read live S3 parts. Freeze writes and take an encrypted backup. Restore only a reviewed compatible application dump into the empty database. Test on a separate copy first. For a PostgreSQL custom dump without provider-specific objects use the following from the repository root.

```bash
ec2compose exec -T -u postgres db pg_restore --exit-on-error --single-transaction --no-owner --no-acl --role=share -d share < ~/share.dump
```

Do not run a restore on populated volumes. Preserve source data and any existing local media separately. Verify accounts, schemas, Drive tokens and permissions before routing traffic. No cloud migration runs automatically.

### Launch and verify

```bash
ec2compose up -d --wait --wait-timeout 180
ec2compose ps
curl -fsS http://127.0.0.1:8080/healthz
ec2compose exec -T app python - <<'PY'
from database import connect
with connect() as db:
    print(db.execute("SELECT ssl,version FROM pg_stat_ssl WHERE pid=pg_backend_pid()").fetchone())
PY
sudo ss -lnt
openssl x509 -in .ec2/server.crt -noout -enddate
```

Expect healthy containers, ssl true, loopback only for 8080 and no published 5432. If startup fails inspect service status and local logs privately. Do not paste raw logs or Docker inspect output into tickets.

## Nginx and public HTTPS

On a dedicated host with the default Nginx web root /var/www/html serving port 80, replace the example domain below. Confirm DNS first. If another site owns this hostname, reconcile its server block before enabling this one.

```bash
DOMAIN=share.example.com
sudo certbot certonly --webroot -w /var/www/html -d "$DOMAIN"
sed "s/share\.example\.com/$DOMAIN/g" nginx.ec2.conf | sudo tee /etc/nginx/sites-available/shubhshare >/dev/null
sudo ln -s /etc/nginx/sites-available/shubhshare /etc/nginx/sites-enabled/shubhshare
sudo nginx -t && sudo systemctl reload nginx
sudo install -d /etc/letsencrypt/renewal-hooks/deploy
printf '%s\n' '#!/bin/sh' 'systemctl reload nginx' | sudo tee /etc/letsencrypt/renewal-hooks/deploy/shubhshare >/dev/null
sudo chmod 755 /etc/letsencrypt/renewal-hooks/deploy/shubhshare
sudo systemctl enable --now certbot.timer
sudo certbot renew --dry-run
curl -fsS "https://$DOMAIN/healthz"
curl -fsS "https://$DOMAIN/qr-generator" -o /dev/null
```

Using two browsers test sign-in, Drive consent, upload and download, QR pairing, a multipart transfer, expiry, and authorization after logout. Verify a pending transfer survives an app restart. Watch `sudo docker stats --no-stream` and `df -h`. On 507 allow expiry or expand capacity. Do not delete database or upload files manually.

## Backup, update and rollback

During a quiet window stop the app for a consistent database and upload snapshot. Use a secured encrypted filesystem with sufficient free space and move backups off-host securely. Verify restores regularly.

```bash
umask 077
backup=$(mktemp -d "$HOME/share-backup.XXXXXXXX")
ec2compose stop app
ec2compose exec -T -u postgres db pg_dump -Fc -d share > "$backup/share.dump"
ec2compose run --rm --no-deps -T app tar -C /data -czf - private > "$backup/uploads.tar.gz"
ec2compose start app
```

After backup and review, update the checkout and run `ec2compose config -q && ec2compose up -d --build --wait`. Keep the same project name and volumes. Never use down -v or volume pruning. To roll back stop writes, reconcile any newer records, restore the matching release and backups in isolation and verify before switching DNS. The original AWS Dockerfile, Amplify files and AWS entry point remain available. The ECR workflow now requires manual dispatch on main. Switching traffic alone cannot synchronize databases or temporary files.
## Investigating transfer HTTP 507

Run these read-only checks from the installed Compose directory, using the same
environment file and project as the running service. No secret values or file
names are needed.

```sh
dc() { sudo docker compose --env-file .env.ec2 -f compose.ec2.yml "$@"; }
df -hT /
df -i /
lsblk -o NAME,SIZE,FSTYPE,MOUNTPOINTS
sudo docker system df
sudo docker inspect --format '{{range .Mounts}}{{.Destination}} {{.Type}} {{.Source}} {{.RW}}{{println}}{{end}}' "$(dc ps -q app)"
dc exec -T app sh -c '
  id
  d="$SHUBH_TRANSFER_DIR/sealed-v1/postgres"
  df -hT /data /tmp
  df -i /data /tmp
  for p in /data/private "$SHUBH_TRANSFER_DIR" "$d" /tmp; do
    stat -c "%a %u:%g %n" "$p"
    test -w "$p" && test -x "$p" && echo accessible || echo "missing or inaccessible"
  done
  du -sh "$d"
'
dc exec -T app python - <<'PY'
from pathlib import Path
import os, shutil
from transfer import DISK_RESERVE, MAX_STORAGE, OVERHEAD
root = Path(os.environ["SHUBH_TRANSFER_DIR"]) / "sealed-v1/postgres"
used = sum(p.stat().st_size for p in root.iterdir()
           if p.suffix in (".parts", ".cose") and p.is_file())
print("bytes", dict(used=used, quota=MAX_STORAGE, reserve=DISK_RESERVE,
                    free=shutil.disk_usage(root).free, tiny_upload=44+OVERHEAD))
PY
dc logs --since 1h app | grep -Eo 'Transfer (quota exceeded|disk reserve reached|filesystem full|staging failed).*' | tail -20
```

For quota pressure, allow confirmation or expiry and verify the worker reduces
usage. For low free bytes, expand the storage backing the uploads mount and
grow its partition and filesystem, or migrate the volume during planned downtime
with a verified backup. Verify the new space from inside the app. For exhausted
inodes, provision sufficient inodes on the affected filesystem. Check /tmp
separately for multipart spooling. If permissions fail, restore the expected
writable volume and access for UID 10001. Keep the reserve and quota in place.
Never prune volumes or remove active transfer files.
