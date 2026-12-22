# SHUBH SHARE web deployment

18 December 2026 · REQUIRES EXTERNAL CONFIGURATION

This release contains Flask, Jinja templates, static browser tools and the server modules. No domain has been purchased and no new external deployment has been made. The existing temporary launcher remains a development option. Its warning screen belongs to the tunnel provider. It is unsuitable for a canonical address.

## Build and verify

Use Python 3.13 and a clean virtual environment. The frontend runs directly from the static directory. No Node bundler or TypeScript compiler is required.

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-production.txt
.\.venv\Scripts\python.exe -m pip check
.\.venv\Scripts\python.exe -B scripts/build_release.py
```

Run the build from the full source checkout. It writes local/releases/SHUBH-SHARE-web.zip. Extract to a new private release directory and install the production dependencies there. Never serve the project root, configuration, private storage or backup directories through a static file mapping. Review any extra assets before packaging. The archive omits local tests, mobile code, the private environment, transfer data and event storage. Existing PythonAnywhere deployments use their existing profile and data locations. See PYTHONANYWHERE_DEPLOYMENT.md before changing one. Do not point the production profile at an existing SQLite event database.

## Dedicated HTTPS host

1. Back up existing private storage, keys and databases. Test restores using an isolated destination. Use the owner's chosen domain, set the host's DNS records to the approved server, provision TLS, and verify A and AAAA routing. Choose one canonical hostname. Allow only that host at the public reverse proxy. Keep port 8080 private.
2. Set the following environment outside source control. Use .env.example as a list of keys. Never copy development credentials into the release. Reuse existing keys when migrating encrypted data.
3. Provision PostgreSQL and validate its CA chain and hostname. Check postgres.sql on an empty staging database and review the app's startup schema operations before allowing them against existing data. Test database privileges and backups. There is no implicit SQLite migration.
4. With the production environment set, run `python -B wsgi.py` under a service manager as an unprivileged user. Waitress listens on loopback with six threads. Keep the Flask development server separate. Run `python -B scripts/cleanup_transfers.py` as a supervised companion process with the same storage settings. The optional `--once` mode performs a single sweep. Confirm scheduled cleanup for incomplete QuickEvent uploads as well. The WSGI entry point does not start the desktop worker.
5. Terminate HTTPS at a proxy on the same machine. Overwrite Host, X-Forwarded-Proto and X-Forwarded-For with the canonical name, the actual scheme and the direct client address. Discard untrusted forwarding headers. Enforce TLS on API and transfer pages, keep private routes out of shared caches and disable raw URL, request-body, cookie, query-string and authorization logging. Preserve response security headers. Rate limits use the verified remote address. Confirm behavior with a staging client before allowing traffic.
6. Permit multipart overhead above the selected transfer limit. For a 10 MiB batch the application has a separate encrypted request cap of about 13 MiB. Configure distinct limits for event uploads and their resumable chunks. Verify proxy buffers, disk and timeouts. Use private writable persistent volumes with space monitoring. Keep one shared transfer store and publication lock across workers.
7. Run `python -B scripts/check_publishing.py`. Investigate each CHECK. Verify the homepage, all tool pages, errors, a synthetic two-device transfer and an authorized staging gallery. Check that redirects stay on the chosen origin. Rehearse code rollback by switching to the previous release with compatible schema and keys. Avoid overwriting live uploads or restoring stale data over newer records.

## Required environment

| Area | Settings |
| --- | --- |
| Production entry point | Set APP_ENV=production, FLASK_DEBUG=0, SHUBH_HTTPS_ONLY=1. Leave QUICKSHARE_TUNNEL_HOST empty. |
| Public URLs | Set SITE_BASE_URL, QUICKSHARE_PUBLIC_URL and QUICKEVENT_PUBLIC_URL to the same permanent HTTPS origin without a path, port or trailing slash. Leave legacy PUBLIC_BASE_URL empty unless it matches. |
| Signatures and storage | FLASK_SECRET_KEY must be a stable, private, high entropy value at least 32 characters long. Provide separate absolute paths outside the app for QUICKEVENT_STORAGE_DIR and SHUBH_TRANSFER_DIR. Keep SUPPORT_SECRET_KEY stable to read tickets. |
| Event data | DATABASE_URL must use a PostgreSQL hostname with sslmode=verify-full. PGSSLROOTCERT can specify the private CA path. Use QUICKEVENT_ADMIN_PASSWORD for the restricted admin login. |
| Google | GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_PUBLIC_REDIRECT_URI, a stable Fernet key via QUICKEVENT_TOKEN_ENCRYPTION_KEY or GOOGLE_TOKEN_ENCRYPTION_KEY, QUICKEVENT_STORAGE_PROVIDER=google_drive and QUICKEVENT_STORAGE_MODE=cloud_only. Keep local-only GOOGLE_REDIRECT_URI separate. |
| Transfers | SHUBH_TRANSFER_BACKEND defaults to sqlite. Current Send files uploads encrypted parts of up to 4 MiB each, bounded by SHUBH_TRANSFER_LIMIT_MB. SHUBH_TRANSFER_MINUTES and SHUBH_TRANSFER_STORAGE_MB apply to legacy v1 uploads only. New v2 transfers expire after 30 minutes of inactivity. Keep the cleanup worker running. Pre-upgrade uploads with no deadline retain their original retention until confirmed or revoked. New v2 parts require 2 GiB of disk space to remain free. Use a dedicated volume on public hosts. Optional MySQL needs PyMySQL, SHUBH_TRANSFER_HOST, PORT, USER, PASSWORD and DATABASE with the SHUBH_TRANSFER_ prefix and initialization via scripts/cleanup_transfers.py --init-mysql. |
| Support | SUPPORT_EMAIL, REPORT_EMAIL, SITE_OPERATOR and verified policy facts in .env.example. MAIL_ENABLED=0 keeps SMTP off. Set SMTP_HOST, SMTP_PORT, SMTP_USERNAME and SMTP_PASSWORD only for an authorized relay. |
| Search and advertising | Keep SEO_INDEXING_ENABLED=0 until review. Verification, measurement, advertising, consent and optional profile settings are documented in .env.example and SEO_CHECKLIST.md. |

## Google sign-in

Use a Google web client and enable Drive for the intended project. Register the exact final HTTPS origin followed by `/quickevent/google/callback` as the authorized redirect URI and set GOOGLE_PUBLIC_REDIRECT_URI to that full address. Check consent branding, test users and requested scopes. Validate with a dedicated staging organizer and synthetic event, then verify revocation and logout. Never reuse a personal Drive for release testing.

## Capacity and privacy

The default stays at 10 MiB. The settings parser permits 1–32 MiB per batch, with 1, 5, 10 or 30 minutes for expiry, bounded by the session. Each encrypted file adds 2,090 bytes plus multipart framing. Upload admission validates headers and seeks the spooled stream before copying in 128 KiB blocks. The browser still authenticates whole AES-GCM objects. Downloads snapshot bounded ciphertext under the publication lock and ZIP assembly uses browser memory. Raising the limit needs measured concurrent heap, temporary disk, available hosting quota, proxy caps, timeouts and low-memory device tests. A future chunk protocol would need per-chunk authenticated ordering, independent nonces, final completeness checks and versioned client compatibility. No production limit was increased.
