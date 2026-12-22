# QuickQR verification

Tests used local loopback HTTPS, isolated temporary database directories, synthetic documents and test accounts. Live PythonAnywhere, real payments and external Google Drive accounts were not exercised.

## Commands and evidence

| Check | Result |
|---|---|
| node tests/qr_baseline.cjs | All 15 original controls and four export actions present before the redesign. |
| node tests/qr_readiness.cjs | Eleven QR payload modes decoded. Scanner image handling, stale output handling, CSV import, ZIP and reset passed. |
| node tests/qr_location_upi.cjs | Simulated GPS, stale callback handling, URL checks and UPI payloads passed on rerun after a baseline navigation timing failure. |
| node tests/qr_unicode.cjs then python tests/decode_qr.py | All 36 individual or archived exports matched expected bytes with ZXing. Includes leading zero, explicit country code, dialer link, Unicode, vCard, poster, transparent PNG, SVG, JPEG and PDF. |
| node tests/qr_studio.cjs | Chrome passed directory filters, bilingual switch, favorite icon, presets, mapped CSV, authenticated publishing, safety warnings, Doctor diagnostics, verified rebuild, print PDF, local OCR, image preparation and submission, dashboard, analytics, intentional one-time reveal and issue reporting. |
| Edge with TEST_CHROME | Passed the earlier studio suite through mobile document submission and route checks. The later OCR, one-time and ticket browser assertions ran in Chrome. |
| node tests/icons.cjs | Passed visible icon checks. |
| node tests/navigation.cjs | Passed 15 pages at ten widths in light and dark themes. |
| node tests/discovery.cjs | Passed search, keyboard navigation, categories, favorites, recent tools, help and 110 responsive layouts. |
| PDF print sample | Rendered the downloaded two-label PDF with PyMuPDF and independently decoded A and B with ZXing. |
| Browser snapshots | Compared the QR directory at 390, 768 and 1366 pixels in both themes. Directory overflow assertions also ran at 320, 360, 412, 1024 and 1920. |
| Python | `python -B -m unittest discover -s tests -v` ran 101 tests. 100 passed, 1 PostgreSQL test skipped because it requires a disposable loopback database. No failures. |

The QR-specific Python tests cover idempotent schema setup, session expiry and cleanup, ownership, CSRF, authorization, corrections and file replacement, malformed content, one-time PIN and PDF delivery, concurrent redemption, dynamic scheduling, limits, analytics isolation, ticket permissions and duplicate handling, event stages and photo requests. The four concurrent reveal attempts returned one success and three expired responses. Tests mock the organizer identity for backend isolation cases and guest permission for the successful photo-request case. Browser fixtures issue real application sessions in the temporary database.

## Reproduction

Use the project virtual environment and a current Node version supporting the built-in WebSocket API. Set TEST_PYTHON or TEST_CHROME for non-default executables. Browser tests use the repository's temporary loopback server. Set TEST_SHOTS to a new empty directory for studio screenshots and PDF assertions. Set TEST_LOCAL_OCR=1 only when the compatible English bundle exists at local/cache/ocr-test-20261218. The browser suite does not contact public destinations.

Set TEST_QR_DIR to another empty directory before qr_unicode.cjs. Keep it set for decode_qr.py. The latter requires the test-only dependencies pymupdf and zxing-cpp plus Pillow. Export tests compare expected payload bytes, independent of user-facing labels. For print PDFs check a real proof at 100 percent scale before making a batch.

## Fixes discovered

- A solid SVG could render as a dark block when a renderer ignored clip paths. Solid exports now paint the shapes directly and still pass the browser decode gate.
- The sRGB conversion used an incorrect divisor, flagging dark text on white. The corrected formula permits the verified transparent PNG.
- Updated sitemap assertions include the new public pages and explicitly exclude private ones. The transfer-page registry omits the analytics shortcut to maintain its privacy guard.

## Unverified and partial coverage

No physical camera, flashlight, GPS, dialpad handoff, printer, iOS Safari, Android Chrome or Firefox run. No live Google authentication, actual Drive uploads, scheduled production cleanup, disposable PostgreSQL, high-load, antivirus or independent security audit. The browser tests cover selected workflows and designs. They do not exhaust every logo, gradient, QR density, file type, view size, tenant role, print driver or third-party scanner. The app can reject valid but complex PDFs. See QR_FEATURE_CHECKLIST.md for remaining feature scope.
