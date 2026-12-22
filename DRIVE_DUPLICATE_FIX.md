# QuickEvent Drive duplicate protection

## Findings

The old folder helper did a Drive list followed by create on every miss. It accepted the first result, checked only the first page and had no persistent identity. Event and album setup first created only Metadata. Upload startup, retries, manifest writes and thumbnail recovery could run overlapping searches against a delayed Drive index. Multiple Gunicorn workers could all see an empty list. A successful create with a lost response was indistinguishable from a missing folder. The JSON helper repeated that pattern. Existing folder names could also be changed by stale requests.

A separate problem produced different logical album IDs for the same submission. The standalone route picked a random ID, wrote Drive content, then inserted the album. A lost response, retry or failed insert could leave a whole second tree. Initial event setup already saved pending IDs under a lock. Its name check did not protect the standalone route. The workspace already guarded busy forms. Native forms had no equivalent protection. No duplicate listener was needed to reproduce the server problem. A name such as hpy alone cannot establish which failure occurred on a real account.

## Changes and compatibility

* `quickevent_drive_store.py` owns folder, thumbnail and JSON reservations. `google_drive.py` binds the service to the OAuth permission ID and verifies existing manifests before updating. The project's organizer ID is the Google permission ID. Reconnect enforces this identity.
* `quickevent.py` initializes schema, reserves event and album requests, validates normalized album names, and resolves uploads, manifests and thumbnails. `quickevent_workspace.py` releases transient claims on explicit album removal. Existing user-initiated media moves update mapping parents. Restoration uses the original event ID.
* `static/js/quickevent-workspace.js`, `static/js/quickevent-session.js`, `templates/quickevent_workspace.html` and `templates/components/seo_head.html` handle form retries, busy state and cache versions. The earlier `static/js/quickevent-upload.js` change closes completed batches.
* `scripts/audit_drive_duplicates.py`, `scripts/reconcile_drive_folders.py`, `.gitignore`, `.dockerignore` and `Dockerfile.ec2` provide private tooling. The existing quickevent*.py copy includes the new module.
* `tests/test_quickevent.py`, `tests/test_drive_store.py`, `tests/transfer_server.py` and `tests/drive_album.cjs` use synthetic accounts and local fixtures.

Both database engines execute the same additive CREATE TABLE IF NOT EXISTS statements at app startup, after the existing bootstrap. PostgreSQL already takes a transaction advisory lock at initialization. No separate postgres.sql replay, existing album uniqueness migration, table rewrite or data cleanup is needed. The tables are:

| Table | Purpose |
|---|---|
| qe_drive_objects | Primary key (owner_id,kind,logical_id), unique (owner_id,drive_id), indexed event and album IDs, expected parent, state and timestamps. Empty strings represent inapplicable IDs. |
| qe_creation_requests | Owner, operation scope and idempotency key bind a payload fingerprint to its resource ID. |
| qe_album_claims | Event and NFKC normalized, case-folded, whitespace-collapsed name reserve a single album ID. Existing rows are checked without backfilling or merging them. |
| qe_drive_legacy | Verified historical IDs associated with a canonical ID during approved recovery. |

Each resolution checks stored IDs directly, including owner, private status, parent, type, trash status and logical properties. A miss triggers paginated property lookup and parent verification. New IDs are reserved before Drive creation. The unique insert and subsequent read select the same ID across workers, one resource at a time from root through leaf. No DB writer lock spans remote I/O. Only reserved IDs can replay create after a 404. A 409 triggers verification by ID. See [Google Drive pre-generated IDs](https://developers.google.com/workspace/drive/api/guides/create-file#use_a_pre-generated_id_to_upload_files). Retryable errors have bounded exponential backoff. Uncertain access, moved or trashed objects, missing ready IDs and ambiguous searches stop the operation. Correct permissions or review the inventory before retrying. A reserved ID that cannot be verified or reused requires administrator investigation. This provides a canonical DB identity, not a guarantee of exactly one network request.

Event and album names can change in QuickEvent without renaming a Drive folder. New setup creates Photos, Videos, Thumbnails and Metadata immediately. Uploads still perform verification GETs and consume API quota. Legacy searches are limited to files visible to the existing drive.file grant. Missing mappings and invisible pre-migration objects cannot always be distinguished. Drain old workers before rollout. Never run old and new writers together.

## Local tests in Windows PowerShell

Run from the repository root with the existing venv, Node and Chrome. Keep production credentials out of the test shell.

```powershell
$env:PYTHON_DOTENV_DISABLED = '1'
$env:DATABASE_URL = ''
$env:APP_ENV = 'development'
.\.venv\Scripts\python.exe -m unittest discover -s tests -p test_quickevent.py -v
.\.venv\Scripts\python.exe -m unittest discover -s tests -p test_drive_store.py -v
node tests/icons.cjs
node tests/drive_album.cjs
node tests/gallery.cjs
node tests/navigation.cjs
node tests/discovery.cjs
```

The optional PostgreSQL case requires QE_DISPOSABLE_POSTGRES_URL pointing to a freshly provisioned empty test database with schema creation privileges. It creates synthetic records and leaves the disposable database intact. Never use an existing deployment URL. Before rollout test startup twice on a private staging restore with outbound Drive access blocked. Compare counts and sampled media IDs, album IDs, owner IDs, links and access permissions with the source. For local SQLite, stop local writers and use SQLite backup on quickevent-storage/quickevent.db or the configured storage directory before switching versions.

## EC2 backup and rollout

Use the existing Ubuntu checkout after the reviewed release files are present. Pause automated deploys and drain transfers and background work. Keep the current .env.ec2, Google credentials, encryption keys, Nginx and TLS configuration. Use an encrypted private backup location and keep a separate protected copy. Run in Bash.

```bash
set -euo pipefail
cd ~/ShubhShare
ec2compose() { sudo docker compose --env-file .env.ec2 -f compose.ec2.yml "$@"; }
ec2compose config -q
umask 077
mkdir -p "$HOME/private-backups"
stamp=$(date -u +%Y%m%dT%H%M%SZ)
backup="$HOME/private-backups/share-$stamp.dump"
sudo docker image tag "$(ec2compose images -q app | head -1)" "shubhshare:before-drive-$stamp"
ec2compose build app
ec2compose stop app
ec2compose exec -T -u postgres db pg_dump -Fc -d share > "$backup"
test -s "$backup"
ec2compose exec -T -u postgres db pg_restore -l < "$backup" > "$backup.list"
sha256sum "$backup" > "$backup.sha256"
sha256sum -c "$backup.sha256"
```

Record the timestamp. A readable archive list does not verify a restore. Restore-test the dump in a separate secured disposable PostgreSQL 17 instance before proceeding. The following local container has no network and stores the restored copy in temporary memory. Size it for the dump or use an isolated staging host.

```bash
verify="qe-verify-$stamp"
sudo docker run -d --name "$verify" --network none --tmpfs /var/lib/postgresql/data -e POSTGRES_HOST_AUTH_METHOD=trust postgres:17-alpine
until sudo docker exec -u postgres "$verify" pg_isready -h 127.0.0.1 -U postgres >/dev/null 2>&1; do sleep 2; done
sudo docker exec -i -u postgres "$verify" pg_restore --exit-on-error --no-owner --no-acl -d postgres < "$backup"
sudo docker exec -u postgres "$verify" psql -d postgres -c 'SELECT count(*) FROM media'
ec2compose exec -T -u postgres db psql -d share -c 'SELECT count(*) FROM media'
sudo docker stop "$verify"
```

Require matching counts and successful restore. Then deploy the app only.

```bash
ec2compose up -d --no-deps --no-build --wait --wait-timeout 180 app
curl -fsS http://127.0.0.1:8080/healthz
ec2compose exec -T -u postgres db psql -d share -c "SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename IN ('qe_drive_objects','qe_drive_legacy','qe_creation_requests','qe_album_claims')"
```

Confirm all four tables, health and existing gallery reads. Use a dedicated synthetic organizer for event creation, double-click, retry, mixed media uploads, thumbnail, QR, guest and download checks. Confirm one stable ID per logical resource across an app restart. Do not test writes on user albums.

## Private audit and recovery

Run after migration with an authorized organizer permission ID. The tools perform read-only Drive requests, with in-memory credential refresh. Default audit and planning write only private local reports. No server route exposes them.

```bash
read -r -s -p 'Organizer permission ID ' owner
ec2compose exec -T app python scripts/audit_drive_duplicates.py --owner "$owner" --dry-run
ec2compose exec -T app python scripts/reconcile_drive_folders.py --owner "$owner" --dry-run
unset owner
```

For a private Windows installation with its own authorized local connection and migrated database:

```powershell
$owner = Read-Host 'Organizer permission ID'
.\.venv\Scripts\python.exe scripts/audit_drive_duplicates.py --owner $owner --dry-run
.\.venv\Scripts\python.exe scripts/reconcile_drive_folders.py --owner $owner --dry-run
```

Reports are under QUICKEVENT_STORAGE_DIR/.drive-audit, normally /data/private/events/.drive-audit on EC2. Restrict Windows ACLs and keep these reports out of tickets and logs. Counts cover visible non-trashed descendants and include metadata in totals. Checksums reflect available Drive metadata. Named collisions alone never authorize recovery. Unverified or ambiguous groups need separate review. A canonical mapping may already exist even when other folders have the same name.

The optional apply mode only inserts missing verified mappings and legacy associations. It requires --apply, --reviewed-plan, --approved-sha256, --backup, --verified-backup-sha256 and --confirm-restore-tested. An administrator must verify the restore and supply the reviewed plan and backup via private read-only mounts. Freeze writes and compare the complete private inventory before and after. No physical migration is implemented. Original media, thumbnails and manifests remain readable through their existing database file IDs. Unindexed files are not imported. No folder or file is moved, overwritten, renamed, shared or deleted by either tool. A changed plan stops apply. The transaction writes a private rollback manifest before commit. Following interruption, compare committed rows to that manifest, rerun dry-run and review a fresh plan. Only reverse verified mapping additions under a separate approved DB procedure after checking for subsequent writes.

## Rollback

Pause writers again. In the same shell, or after restoring the recorded stamp and shell function, run:

```bash
ec2compose stop app
sudo docker image tag "shubhshare:before-drive-$stamp" shubhshare:ec2
ec2compose up -d --no-deps --no-build --force-recreate --wait --wait-timeout 180 app
curl -fsS http://127.0.0.1:8080/healthz
```

Leave the additive tables in place. Keep creation and upload traffic paused on the older image because its duplicate risk returns. Never restore over the live database as a routine rollback. Investigate differences on an isolated restore and preserve newer records.
