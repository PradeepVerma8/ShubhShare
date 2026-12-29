# Deployment checklist

## Local checks

Use a trusted development checkout, the project virtual environment and the locked dependency versions. The application does not require Lighthouse, Playwright or an extra PostgreSQL service in production as a result of this work.

1. Confirm the scoped diff includes app.py, the public tool template and its caller, converter and passport source and template versions, tests, QA scripts and reports. Review unrelated uncommitted changes separately.
2. Run node scripts/build_home.cjs --check. If a bundle input changed, run node scripts/build_home.cjs first and ship generated files with the updated include. Keep older fingerprinted files through deployment and rollback.
3. Use local PostgreSQL binaries and the existing production psycopg pin. The helper needs initdb, pg_ctl and postgres. Run it as a non-administrative development account. It requires no existing server or database URL. The following PowerShell example keeps test dependencies under a new temporary directory. The Windows package used here contains PostgreSQL 19.0. Prefer the same major version as staging when available.

~~~powershell
$qa = New-Item -ItemType Directory -Path (Join-Path $env:TEMP ([guid]::NewGuid().ToString()))
.venv\Scripts\python.exe -m pip install --target "$qa\lib" "psycopg[binary]==3.3.10"
npm install --ignore-scripts --no-audit --no-fund --prefix "$qa" @embedded-postgres/windows-x64@19.0.0-beta.20
$env:PYTHONPATH = "$qa\lib"
.venv\Scripts\python.exe -B scripts/check_postgres.py --bin "$qa\node_modules\@embedded-postgres\windows-x64\native\bin" --all
~~~

4. Use a dedicated test shell, Chrome, Node with native WebSocket support and the existing test-only playwright-core on NODE_PATH. Set TEST_PORTRAIT to a synthetic square JPEG with one person. OCR requires the cached English fixture under local/cache/ocr-test-20261218. Run the following commands.

~~~powershell
node tests/icons.cjs
.venv\Scripts\python.exe -B scripts/run_node_suites.py --rounds 3
~~~

5. Check results.jsonl for every round. Failed entries retain their original logs. With the test-only PyMuPDF, Pillow and zxing-cpp available, set TEST_QR_DIR to each round's qr_unicode/downloads directory and run tests/decode_qr.py. Do not mix logs into downloads. Preserve screenshots for investigation.
6. Review [test results](TEST_RESULTS.md) and [measurement limitations](PERFORMANCE_COMPARISON.md).

## Staging

- Use staging-only credentials and storage. Keep authentication, OAuth scopes, HTTPS, trusted hosts, security headers, session flags and rate limits unchanged. Confirm correct canonical URLs and indexing rules for the intended environment.
- Tag and retain the previous application image. Build using the existing deployment profile. For EC2 use docker compose -f compose.ec2.yml build app. Drain active transfers before any restart. Apply only to an approved staging host with docker compose -f compose.ec2.yml up -d --no-deps app. No schema migrations are introduced.
- Confirm GET / with and without a session remains no-store. Check private downloads, forms, admin, login, QR and transfer responses never acquire public caching. Check compressed hashed CSS and JS, Vary, weak ETags, conditional 304 and valid range responses. Check all tool links, upload progress, expiration, download integrity and offline updates.
- Compare cold and repeat visits on actual target devices. Capture a clean Chrome trace with normal ad and consent behavior. Use authorized test accounts for Google sign-in, refresh, logout and a synthetic Drive upload, download and deletion. Verify Android file picker, camera permission, download destination, clipboard, external login return, back navigation and offline relaunch in the actual wrapper.
- Confirm worker startup, application log health, memory and database connections under representative load. Preserve the existing single-worker EC2 profile and maintenance process ownership. No automatic worker scaling, proxy caching or compression-layer changes are justified by these local samples.

## Production and rollback

Obtain release approval before production changes. Retain the previous image, record current configuration, back up persistent data through existing procedures, drain active transfers and use the existing approved rollout. Verify critical flows, logs and response headers immediately. Roll back the application image and its matching templates and static assets together on any regression. No database reversal is needed for these changes. For a source-only rollback see [the final report](FINAL_OPTIMIZATION_REPORT.md). Do not reset the working tree.
