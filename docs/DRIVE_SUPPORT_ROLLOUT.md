# QuickEvent Drive and support rollout

## Root recovery release after cbd5a2d

Use this section for the root recovery patch. The older setup and staging examples below cover an earlier release.

The old discovery query returned every item tagged with `quickevent_type=root` and counted rows before validating them. A raw count cannot identify how many private QuickShare roots actually exist. A saved mapping takes precedence only after a direct Drive read and validation. When the mapping is absent, discovery scans all pages, checks each candidate and counts distinct eligible IDs. It verifies existing event and album mappings and traces saved media folder references through the private album and event folders. A unique verified root or consistent historical evidence can restore the mapping. An inconsistent or missing historical anchor stops recovery. Same-name folders alone establish nothing.

### Owner procedure

1. Sign in at https://shubhshare.online/quickevent using the original organizer account. Leave all Drive items in place.
   - For a trashed folder, sign-in opens the workspace with uploads paused. Use **Restore in Google Drive**, restore the original folder there and return to **Check again**. If there are several originals, verify them before restoring. No Drive restore runs automatically.
   - A missing folder may mean access was lost. Check Trash, permissions and the original OAuth app before taking action. Only if the original is permanently deleted, expand **Was the original permanently deleted?**, confirm and choose **Create new QuickEvent folder**. This creates an empty root for new events. It cannot recover deleted data. A conflicting folder or incomplete search stops creation.
   - Multiple verified roots open a restricted dashboard with event names and folder review. Normal organizer access resumes after confirmation.
2. If prompted, open **Review folders** within ten minutes in the same browser. Compare names, creation dates and linked records. Counts are limited to accessible QuickEvent records. If the choices look identical or links appear to be missing, contact support before choosing.
3. Choose the root to use for new events, tick the confirmation and select **Confirm folder and sign in**. An expired review requires fresh Google sign-in. If another request won or a folder changed, retry sign-in instead of editing the database.
4. Check a known event, album, photo, video and existing guest URL. Reconnect and check that no new folder appears. Report a missing or conflicting association privately. Do not send callback URLs, tokens or private IDs in public tickets.

Only an opaque session key is placed in the signed browser session. The temporary grant is encrypted with the existing key. Expired reviews cannot be used, and cleanup runs on subsequent Google sign-in attempts. The final transaction consumes the review, claims the unique root, records any verified split history additively and saves the account. Existing event parents remain subject to their own privacy and identity checks. No Drive item is moved, renamed or deleted. A separate ambiguous child identity still needs a private audit.

### Existing EC2 installation

The startup migration adds `qe_root_reviews` and `qe_drive_pauses`. The second table records the account-wide upload pause and any explicitly authorized replacement reservation. The existing database role needs CREATE permission in the application schema. No backfill or manual SQL is required. The application uses its existing unique mapping keys, PostgreSQL transaction lock and SQLite development equivalent. Keep the existing Compose project, .env.ec2, OAuth client, encryption key, database and volumes. The repository image workflow uses manual dispatch. Check any external deployment automation before deploying manually.

Run from the existing EC2 checkout after the reviewed change is on main. Schedule the app restart between transfers. Keep the backup private and outside the repository.

```bash
set -euo pipefail
cd ~/ShubhShare
test -z "$(git status --porcelain)"
ec2compose() { sudo docker compose --env-file .env.ec2 -f compose.ec2.yml "$@"; }
ec2compose config -q
umask 077
backup=$(mktemp "$HOME/quickevent-before-review.XXXXXXXX")
ec2compose exec -T -u postgres db pg_dump -Fc -d share > "$backup"
ec2compose exec -T -u postgres db pg_restore -l < "$backup" >/dev/null
git pull --ff-only origin main
git rev-parse --short HEAD
ec2compose build app
ec2compose up -d --no-deps --wait --wait-timeout 180 app
ec2compose ps
curl -fsS http://127.0.0.1:8080/healthz
curl -fsS https://shubhshare.online/healthz
ec2compose exec -T -u postgres db psql -X -v ON_ERROR_STOP=1 -d share -c "SELECT to_regclass('public.qe_root_reviews'),to_regclass('public.qe_drive_objects')"
curl -sS -o /dev/null -w '%{http_code}\n' https://shubhshare.online/quickevent/google/recovery
```

Expect both table names and HTTP 403 for an anonymous review. After a consenting organizer performs the steps above, inspect only sanitized diagnostics.

```bash
ec2compose logs --since 15m app | grep -E 'drive_failure stage=|drive_root (candidates|verified|mapped)='
ec2compose exec -T -u postgres db psql -X -v ON_ERROR_STOP=1 -d share -c "SELECT state,count(*) FROM qe_drive_objects WHERE kind='root' AND logical_id='root' GROUP BY state"
```

A discovery log precedes the database write. Only a subsequent successful resolution and an actual organizer login confirm recovery. If the release fails, restore the previous application image only. Leave the additive table and all data in place. Do not run reconciliation in apply mode.

## Existing EC2 installation

The previous OAuth callback returned a folder privacy message for every exception from token exchange through session creation. This proves why the message was misleading. It cannot establish which production request failed. Local tunnel settings belong to the Windows launcher. EC2 disables dotenv and Compose supplies all public origins from one setting.

Use the existing Google OAuth web client and Drive API project. In Google Cloud Console, enable Drive API and check the web client's authorized JavaScript origin `https://shubhshare.online` and authorized redirect URI `https://shubhshare.online/quickevent/google/callback`. Keep the existing `https://www.googleapis.com/auth/drive.file` scope. Retain localhost entries for development. Remove obsolete tunnel entries from the production client if no longer used. Check consent screen publishing status and test-user eligibility. A different OAuth application may have a different view of old files.

Use the existing private `.env.ec2` with `PUBLIC_BASE_URL=https://shubhshare.online` and no trailing slash. Keep the existing values for `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `POSTGRES_PASSWORD`, `APP_DB_PASSWORD`, `FLASK_SECRET_KEY`, `SUPPORT_SECRET_KEY`, `QUICKEVENT_ADMIN_PASSWORD` and `QUICKEVENT_TOKEN_ENCRYPTION_KEY`. Compose supplies the database URL, TLS settings, storage paths, Google callback and PostgreSQL backends. Do not rerun initialization.

Optional SMTP uses `MAIL_ENABLED=1`, `SUPPORT_EMAIL`, `SMTP_HOST`, `SMTP_PORT` (587 for STARTTLS or 465 for TLS), `SMTP_USERNAME` and `SMTP_PASSWORD`. Use a provider-authorized support address. The saved ticket survives notification failure. Notifications contain a ticket reference only.

## Windows PowerShell

Review the diff and staged files before committing. The list excludes local secrets and unrelated work.

```powershell
Set-Location -LiteralPath 'C:\Users\Pardeep\Desktop\Quick Share'
git status --short
git diff --check
git add -- .env.ec2.example EC2_DEPLOYMENT.md app.py compose.ec2.yml config/quickevent_urls.py config/seo_config.py config/transfer.py google_drive.py nginx.ec2.conf quickevent.py quickevent_accounts.py quickevent_drive_store.py quickevent_workspace.py scripts/production_seo_adsense_audit.py support.py templates/support_inbox.html tests/test_drive_store.py tests/test_support.py docs/DRIVE_SUPPORT_ROLLOUT.md
git diff --cached --stat
git diff --cached --check
git commit -m "Validate existing Drive roots on login and extend the private support inbox"
git push origin main
```

The repository's image workflow uses manual dispatch. Check for a separate external deployment trigger before running the manual deployment.

## Ubuntu EC2

Run from the existing checkout, using its current Compose project and volumes. Back up the existing database and secrets securely before the release. Schedule the app restart between transfers. The example uses the checkout path from EC2_DEPLOYMENT.md. Keep the installed Nginx site and certificates in place. Check its server name and forwarded host against the public origin.

```bash
cd ~/ShubhShare
git status --short
git pull --ff-only origin main
nano .env.ec2
ec2compose() { sudo docker compose --env-file .env.ec2 -f compose.ec2.yml "$@"; }
ec2compose config -q
ec2compose ps
sudo nginx -t
ec2compose build app
ec2compose up -d --no-deps --wait --wait-timeout 180 app
ec2compose ps
curl -fsS http://127.0.0.1:8080/healthz
curl -fsS https://shubhshare.online/healthz
curl -fsS https://shubhshare.online/quickevent -o /dev/null
curl -sS -o /dev/null -w '%{http_code}\n' https://shubhshare.online/admin/support
ec2compose exec -T -u postgres db pg_isready -d share
ec2compose exec -T -u postgres db psql -X -v ON_ERROR_STOP=1 -d share -c "SELECT 1, to_regclass('public.tickets'), to_regclass('public.qe_drive_objects'), to_regclass('public.drive_connections')"
ec2compose exec -T app python -c "from database import connect; db=connect(); print(db.execute('SELECT 1').fetchone()[0]); db.close()"
```

Expect healthy services, HTTP 403 for anonymous inbox access, three table names and a successful app database query. The health endpoint alone does not check the database. After an authorized organizer signs in, inspect only the sanitized failure lines.

```bash
ec2compose logs --since 15m app | grep -F 'drive_failure stage='
```

Check exchange failures against the OAuth client and grant, root validation failures against Drive access and mappings, and account storage or session failures against database health. A missing file may also be inaccessible. Leave ambiguous folders in place. Never apply reconciliation as part of this rollout.

## Owner inbox

Sign in at https://shubhshare.online/quickevent/admin/login with username `admin` and the existing administrator password. Open **Review support tickets** or https://shubhshare.online/admin/support. The older /quickevent/admin/support path serves the same inbox. The startup password initializes a missing administrator only. The existing hash remains in the admins table.

EC2 stores encrypted correspondence in PostgreSQL `share.public.tickets.payload` on the existing postgres volume. Local development defaults to support.sqlite3 under the QuickEvent storage directory. Search uses POST and decrypts batches server-side. Large searches can delay other queue operations. New and In Progress display the existing Pending and Under Review values. Select Read or Resolved and press Update status. Reply opens the owner's mail client. Existing 90-day redaction for resolved and rejected correspondence still applies.
