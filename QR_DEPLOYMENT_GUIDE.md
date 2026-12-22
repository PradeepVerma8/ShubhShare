# SHUBH SHARE QuickQR deployment guide

No PythonAnywhere or production deployment was performed. The previous public tunnel is separate from the isolated test servers. Avoid using a temporary origin on printed cards.

## Local development

1. Use the existing Python virtual environment. Install the project requirements, including Pillow and the new pypdf 7.4.2 dependency. The existing requirements.txt is UTF-16. Use the same installation method as the project.
2. Keep the current environment values for Flask signing, storage, Google sign-in, callback origin and transfer. No new paid API, Redis, Node server or background service is required.
3. Start the existing launcher from the project folder or run `python app.py` in the configured environment. Open /qr-generator and expand Explore QR tools. Login-free features include static generation, the scanner, QR Doctor, safety checks and Print Studio.
4. Use HTTPS for cameras and hosted codes. For account workflows sign in through QuickEvent with a registered organizer. The issuer and recipient must reach the same stable HTTPS origin. Localhost links point at the device that opens them.
5. Run the checks in QR_TEST_REPORT.md against temporary storage. Keep real credentials out of test fixtures.

## PythonAnywhere staging

- Take a consistent database backup and preserve the prior source release. Keep secrets and quickevent-storage outside public static mappings. Upload all files listed in QR_UPGRADE_SUMMARY.md together. Use the existing WSGI entry point and virtual environment. Install dependencies from the project root. Set the app's existing public origin, authorized Google callback and storage variables for this installation.
- Retain the current hosting profile. The repository's explicit APP_ENV=production / wsgi.py profile requires verified PostgreSQL and HTTPS. Do not switch database profiles to enable this upgrade. Confirm the same database is used by web and scheduled tasks.
- Serve /static/ from this revision. Confirm JavaScript modules have a JavaScript MIME type and that HTTPS is correctly reported by Flask. Allow request sizes up to 2,900,000 bytes for the limited-file API. Lower service quotas may block large files.
- Optional QR_OCR_DIR is an absolute path to a trusted local English Tesseract.js bundle. Required names are tesseract.min.js, worker.min.js, tesseract-core-simd-lstm.wasm.js and eng.traineddata.gz. The test fixture uses the existing local cache. Deploy reviewed, compatible and licensed assets separately. Without all four assets, Smart Form offers pasted instructions and a QuickScan shortcut.
- QR_RETENTION_DAYS sets visit retention from 1 to 365, default 30. Provide an integer. No QR-specific credentials are required.
- Reload staging only after migration and backup review. Verify login, operator and sender isolation, upload/download, expiry, two simultaneous reveals, print scale, loading of both themes and regression of QuickEvent and file transfer. Check disk limits and configure proxy request limits. Request body logging must remain disabled. Require separate approval for production release.

## Cleanup and operations

Run `python qr_store.py cleanup` from the project root using the same virtual environment and exported settings as the web app. In PythonAnywhere Tasks schedule a private shell wrapper that loads the web environment, changes to the project root and invokes that command. Run as often as the hosting plan allows, preferably every 5–15 minutes. No web traffic is needed for scheduled cleanup. The existing traffic-driven sweep also attempts cleanup at most once per minute per process. Access checks enforce expiration even if deletion runs late.

Run `python qr_store.py disable RECORD_ID` to block an abusive code without deleting it. Use `enable` after review. These commands require trusted database access. Reports use the existing contact route and support configuration. See QR_DATABASE_MIGRATIONS.md for rollback.

## Release limits

Files and notes in this implementation are server-readable. They do not inherit encrypted peer-to-peer transfer protection. Set database and filesystem permissions, encrypted storage and backup policies before collecting sensitive documents. File checks cover format, dimensions, limits and common active PDF features. They are not an antivirus service. Add isolated malware scanning and a policy review for untrusted public deployment. The application rate limiter is process-local. Monitor multi-worker quotas and apply front-end traffic controls. A PIN is optional. Anyone holding a bearer link and any required PIN can use it. A recipient may retain a copy.
