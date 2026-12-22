# QuickEvent Google Drive integration progress

The original backup is in `local/backups/quickevent-backup-20261214-153612`.
The later checkpoint is in `local/backups/quickevent-checkpoint-20261214-164107`.

- Existing Google Drive OAuth, direct upload sessions, private streaming, quota checks and JSON media manifests were present at inspection.
- Current gaps: ephemeral Flask signing key, cloud-only creation behavior, incomplete resumable session recovery, Android app is a scaffold, requested setup and wedding day docs missing, prior report stale.
- Next: harden session/auth and cloud-only operations, produce accurate docs, run local mocked route/compile checks; real OAuth, Drive, and Android device integration require credentials/device.

## Update

- Added persistent Flask signing key behavior, selected-album upload submission, protected cloud-only event creation, and Drive failure reporting for event/album creation.
- Added setup, implementation, Android, and wedding day documentation.
- Remaining: local cache is not reconstructed from Drive; Android sync, resumable retry after process restart, broad admin features, and live Drive integration remain outstanding.

## Local verification complete

- Python syntax compilation passed for the Flask app, QuickEvent, Drive integration, and migration script.
- `node --check static/js/quickevent.js` passed.
- Flask client checks confirmed public pages render, anonymous admin/event creation/Drive status requests are denied, private gallery responses are noindex, and authorized event creation returns 503 without Drive rather than creating a cloud-only event.
- A sitemap check using a temporary HTTPS base URL confirmed `/quickevent` is included. No real OAuth or Google Drive network calls were made.

## Continued work from the repeated specification

- Replaced one-request upload with same-origin 8 MiB chunk forwarding to Drive resumable sessions; added acknowledged-offset status checks, pause/resume/retry/cancel, two-file queue, rate/ETA, and local browser session-ID recovery.
- Persisted encrypted resumable session URLs in SQLite with pending quota reservations; added upload file-header checks and guest PIN enforcement for upload/status/chunk/finalize/cancel routes.
- Added JSON metadata for default albums, Drive folder renames, album management forms, Drive media moves and deletion controls; galleries now load 50 items initially, poll every 15 seconds, and page older media. Hidden albums are excluded from guest data and public event listings are no longer exposed.
- Mocked checks cover session persistence, the upload-session route, chunk forwarding, invalid content signatures, PIN checks, and admin/gallery template rendering. Real OAuth, Drive, Android, and device-network tests remain unavailable without account credentials/device configuration.
- Still incomplete: rebuilding SQLite from Drive, native Android background sync, AI matching, cloud thumbnails, album deletion/reordering, ZIP exports, QR PDF/SVG, and full CSRF/rate limiting.

## Windows setup and running app

- Created `.venv`, installed requirements, and created ignored `.env` with generated local secrets. Google OAuth values remain blank.
- Flask server runs in the background as PID 12480 at `http://127.0.0.1:5000`.
- Android `assembleDebug` passed with SDK 35, Build Tools 35.0.0, and Gradle 8.11.1. APK: `quickevent-android/app/build/outputs/apk/debug/app-debug.apk`.
- OAuth requires owner-configured client credentials. Exact local callback: `http://localhost:5000/quickevent/google/callback`.

