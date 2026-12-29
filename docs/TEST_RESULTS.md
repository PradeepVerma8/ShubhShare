# Verification results, 26-27 December 2026

All application tests used synthetic data and loopback services. The live timing observation was a separate public homepage navigation. No live Google account or production database was used.

## Automated results

- **PASSED** Python discovery with a disposable database environment ran 176 tests in 403.116 seconds, zero failures or skips. The earlier 172 passes and three skips became 176 passes with one new Python test.
- **FIXED** The three PostgreSQL tests had been skipped because SS_LOCAL_PG_PORT, QE_RECOVERY_TEST_POSTGRES and QE_DISPOSABLE_POSTGRES_URL were absent. Docker Desktop was unreachable and there was no preinstalled local server. A test-only installation outside the repository supplied PostgreSQL 19.0 and psycopg 3.3.10. Each database run used a new cluster on 127.0.0.1, a random SCRAM password and separate databases or schemas. All three passed independently, in full discovery and using scripts/check_postgres.py. The checks exercised initialization, support and transfer transactions, parallel album updates and competing recovery confirmations. Zero remaining client connections were observed after full discovery. The temporary server stopped. The exact staging PostgreSQL version remains unverified.
- **PASSED** All 16 homepage reference PNGs matched the corresponding candidate PNGs by exact file bytes. Chrome widths were 320, 375, 390, 430, 768, 1024, 1366 and 1920 in both themes. Screenshots sampled settled pages. They cannot prove equivalence of every animation frame, dialog, progress state or page. Responsive, navigation, icon, scanner, modal and workflow tests supplement the images.
- **PASSED** The directory test reported 63 entries, 58 workspaces and two distinct launch links at 11 widths. The final full Node round also passed the camera, QR, upload, transfer, retry, PDF, OCR, image, passport, admin, accessibility and offline suites.

## Node first attempts

The runner executed all 38 files in each of three rounds, without retries. There were 112 successful executions out of 114. The overall command returned nonzero to preserve both failures. The fixture changed during testing. These are three recorded rounds, not three consecutive green runs of identical code.

| Suite | Round 1 | Round 2 | Round 3 |
|---|---|---|---|
| design.cjs | PASSED | PASSED | PASSED |
| discovery.cjs | PASSED | FAILED | PASSED |
| drive_album.cjs | PASSED | PASSED | PASSED |
| event_consent.cjs | PASSED | PASSED | PASSED |
| event_layout.cjs | PASSED | PASSED | PASSED |
| gallery.cjs | PASSED | PASSED | PASSED |
| guide_checks.cjs | PASSED | PASSED | PASSED |
| icons.cjs | PASSED | PASSED | PASSED |
| image_outputs.cjs | PASSED | PASSED | PASSED |
| large_transfer.cjs | PASSED | PASSED | PASSED |
| live.cjs | PASSED | PASSED | PASSED |
| local_tools.cjs | PASSED | PASSED | PASSED |
| measure.cjs | PASSED | PASSED | PASSED |
| mobile_first_load.cjs | PASSED | PASSED | PASSED |
| multiscan.cjs | PASSED | PASSED | PASSED |
| navigation.cjs | PASSED | PASSED | PASSED |
| ocr.cjs | PASSED | PASSED | PASSED |
| offline.cjs | PASSED | PASSED | PASSED |
| paired_transfer.cjs | PASSED | PASSED | PASSED |
| passport_vision.cjs | PASSED | PASSED | PASSED |
| pdf_compression.cjs | PASSED | PASSED | PASSED |
| privacy_choices.cjs | PASSED | PASSED | PASSED |
| public_browser.cjs | PASSED | PASSED | PASSED |
| qr_baseline.cjs | PASSED | PASSED | PASSED |
| qr_location_upi.cjs | PASSED | PASSED | PASSED |
| qr_readiness.cjs | PASSED | PASSED | PASSED |
| qr_studio.cjs | PASSED | PASSED | PASSED |
| qr_unicode.cjs | PASSED | PASSED | PASSED |
| receive.cjs | PASSED | PASSED | PASSED |
| recovery.cjs | PASSED | PASSED | PASSED |
| scanner.cjs | PASSED | PASSED | PASSED |
| seo_manager.cjs | PASSED | PASSED | PASSED |
| targets.cjs | PASSED | PASSED | PASSED |
| tool_presets.cjs | FAILED | PASSED | PASSED |
| transfer_browser.cjs | PASSED | PASSED | PASSED |
| transfer_crypto.cjs | PASSED | PASSED | PASSED |
| workflow_accessibility.cjs | PASSED | PASSED | PASSED |
| workspace_flows.cjs | PASSED | PASSED | PASSED |
| **Passed** | **37/38** | **37/38** | **38/38** |

## Failure investigation

The earlier mobile stylesheet check and MultiScan exact-button locator fixes remain in place. Both suites passed every round. Dedicated empty QR download directories fixed the previous collision with output logs. Home navigation now listens to Chrome load events and checks the expected loader instead of polling until the same 24-second deadline. Console, exception and failed-resource assertions remain active.

Round 1 tool_presets completed its functional assertions but Chrome reported ERR_NO_BUFFER_SPACE on cropper.min.js. Round 2 discovery completed its functional checks but reported the same error on tool-libraries.js. Both occurred with serial suite execution. [Chromium defines this error as unavailable socket buffer space](https://raw.githubusercontent.com/chromium/chromium/main/net/base/net_error_list.h). The machine's exact transient allocation failure was not captured.

Werkzeug closes each connection. The directory test repeatedly navigates without a browser cache, creating substantial TLS connection churn. A controlled 12-request comparison of four static resources used 12 TLS connections with the old fixture and one with reuse. Body hashes, MIME, compression and caching headers were equal. Reuse initially covered the directory and recovery checks. After the discovery failure it was enabled in the shared Chrome fixture. Only bodyless static GETs on persistent connections take that path. The actual Flask application, access checks, wire observation, response content and header checks remain active. No automatic retry or production transport change was made.

## Coverage and limitations

- **PASSED** Login guards, private response rules, CSRF checks, transfer sessions, rate limits, HTTPS handling, access boundaries, upload validation, cleanup, QR analytics and offline restrictions through isolated regression tests. Passing tests are not a security certification.
- **PASSED** Mocked Google and QuickEvent tests cover configured redirect handling, session management, grant refresh and expiry, existing drive.file behavior, private media access, upload and download, permission failures, provider failures and recovery. No additional scopes were requested.
- **PASSED** Browser tests used generated data and checked downloaded bytes, ZIP content, filenames, reconnect, expiry, QR payloads, OCR and output dimensions. The new test generated a 251-page PDF, verified rejection at the existing limit and observed worker termination.
- **PASSED** Mobile Chrome layouts, touch flows, synthetic camera and denial paths, local storage, consent, back/forward, PWA cache contents and offline routing were exercised in the browser. No native code changed.
- **REQUIRES EXTERNAL SETUP** Real OAuth accounts, an authorized Drive, staging proxy behavior, physical camera hardware and the user's installed WebView wrapper. The checked-in Android pairing prototype cannot establish the behavior of a separate WebView host. Native permission prompts, external intent return, clipboard and sharing bridges, actual file picker and download destinations, WebView cookie continuity and Android back behavior remain **UNVERIFIED**.
- **UNVERIFIED** Field INP, field Core Web Vitals, production throughput and Gunicorn worker memory. No deployment occurred.

## Additional checks outside the three-round matrix

**PASSED** The focused runs after the three rounds completed in the order discovery, tool_presets, recovery, discovery. All four returned zero. The independent decoder verified 36 Unicode export payloads per round, 108 total, including archive members. These extra passes do not replace or alter the two failed first attempts. No suppressed errors or extended deadlines were used. The revised fixture has not proved that the operating system can never run short of socket buffers.

**PASSED** The generated homepage asset check succeeded. The same two hashed files were served. All first-party static GETs in the connection-reuse probe still passed through Flask. The separate Lighthouse runs intentionally kept Chrome's external resolver offline and therefore recorded the ad-host resolution error documented in the performance comparison.
