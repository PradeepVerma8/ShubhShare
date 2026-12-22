# SHUBH SHARE functionality test report

18 December 2026 · Local Chrome, Node and Python. The browser harness runs an isolated HTTPS application with synthetic files and browser profiles. No production accounts or events were used. The labels refer to the cases described in each row.

## Phase results

| Phase | Status | Observations |
|---|---|---|
| 1 · Sender selection | FIXED AND VERIFIED | Reproduced the missing-label exception in a controlled baseline. With the current script the same missing label was restored, the filename and size appeared and the upload button retained its SVG. Add, duplicate detection, removal and clear passed. |
| 1 · Encryption and downloads | ALREADY WORKING AND VERIFIED | Separate Chrome contexts paired by code and loaded the secret separately. A PNG selected before pairing and a PDF and two-file batch selected afterwards all reached 100%. Individual downloads and both extracted ZIP entries matched original bytes. Additional batches and End Session passed. |
| 2 · Restart | FIXED AND VERIFIED | Manual end exposed recovery on both devices. A test-only two-second client deadline cleared the workspace. Reconnect opened a fresh session with a six-digit code, which was then closed. Server authorization and expiry were unchanged. |
| 2 · Network recovery | ALREADY WORKING AND VERIFIED | Tested timeouts, lost responses, bounded retries, offline recovery, duplicate clicks, invalid keys, camera denial, synthetic pairing stream cleanup and oversize selection. |
| 3 · Files | FIXED AND VERIFIED | Confirmed the new selection list and totals, removal, content-based duplicate filtering and subsequent batches. Existing 10 MB limit retained. Corrupt image input disabled conversion and download. |
| 3 · Remaining cases | IMPLEMENTED BUT NOT VERIFIED | Native OS file drops, video previews, every file expiry countdown and cancellation during each processing stage were not exhaustively exercised. |
| 4–9 · Directory, navigation and search | FIXED AND VERIFIED | See the [navigation report](NAVIGATION_TEST_REPORT.md) for individual classifications. All 32 requested search cases passed across the two pages. |
| 10 · QR scanner | FIXED AND VERIFIED | Generated on first click, saved the actual PNG, uploaded it into the scanner and read exactly `https://example.com/`. Success was visible with no error toast. Clear Result removed the previous text. Stale decode and export checks passed. |
| 10 · QR formats | ALREADY WORKING AND VERIFIED | URL, text, Wi-Fi, WhatsApp, contact, email, phone, SMS, social, location and UPI decoded. Tested bulk CSV and decoded both PNGs from the ZIP. Saved PNG, SVG, JPEG and PDF had the expected file signatures. |
| 11 · Size reporting | FIXED AND VERIFIED | An equal-length PNG showed “No change in file size”. The smaller result reported 95.18% and 10,000 bytes saved. The larger reported 29.41% and 20 bytes added with an explanation. Equal-size testing used a separate synthetic PNG. |
| 11 · Other controls | IMPLEMENTED BUT NOT VERIFIED | Target limits, every impossible-target explanation, Cancel, Convert Again and Reset have not all been exercised together. |
| 12 · QuickConvert | FIXED AND VERIFIED | Switching tools and replacing inputs immediately passed. Six conversions, alpha, resize, crop, rotation, output decoding, batch ZIP, image page order, landscape PDF, PDF raster output, merge, split ZIP, compression and page counts passed. |
| 12 · QuickScan | ALREADY WORKING AND VERIFIED | Imported two images, dragged pages into order, edited a page, generated a PDF, checked its signature and preview link, deleted a page and verified the old download was invalidated. Real English OCR passed for a selected page and ordered pages. |
| 12 · QuickPassport | ALREADY WORKING AND VERIFIED | Crop readiness, 35 × 45 mm at 300 DPI, 413 × 531 px portrait, PDF paper dimensions, eight-photo 4 × 2 layout with 3 mm margin and mobile export passed. Reopened JPG and PNG sheets and all eight ZIP portraits. |
| 12 · QuickEvent | ALREADY WORKING AND VERIFIED | Local tests covered sign-in boundaries, event and album handling, permissions, ownership, session isolation and Drive failure paths with fixtures. Browser checks covered guest PIN, restricted gallery, album, slideshow and viewer at 11 widths. |
| 12 · External dependencies | REQUIRES EXTERNAL CONFIGURATION | No live Google OAuth, Drive uploads or event-account lifecycle. The external portrait segmentation model was not exercised, so background removal and replacement quality remain unverified. |
| 13 · Favorites and recent tools | ALREADY WORKING AND VERIFIED | Discovery and preferences passed for tested flows. Added history controls have separate coverage limits in the navigation report. |
| 14 · Responsive layouts | FIXED AND VERIFIED | 24 public browser paths in both themes, 51 directory entries, guest gallery and all 32 guides were checked at the requested widths. Guide checks found zero overflow, missing-header, SVG or recorded browser errors. Also passed 110 Hindi layouts. |
| 14 · Device checks | BLOCKED | Physical cameras, on-screen keyboards, touch behavior on actual phones and physical printing require devices. Browser emulation and synthetic pairing streams cannot verify hardware. |
| 15 · Feedback | FIXED AND VERIFIED | Confirmed visible transfer progress, reconnect, successful QR scan, invalid image state and conversion feedback. |
| 16 · Lifecycle | FIXED AND VERIFIED | Tested stale QR work, stream release, session termination, interrupted connections and compatible image switches. No long-running heap profile or universal leak claim. |
| 17 · Regression coverage | FIXED AND VERIFIED | Added paired transfer and workspace browser cases, registry destination checks and expanded export assertions. |
| 18 · Local build and checks | ALREADY WORKING AND VERIFIED | Build, archive validation, unit and browser suites, public link checks, JavaScript syntax checks and visual comparison passed for the scope below. |
| 18 · Separate lint and type commands | NOT APPLICABLE | No configured project lint or static type command was found. Syntax checks do not establish type correctness. |

## Evidence and test boundaries

- All 48 JavaScript syntax checks passed. A 390 px local measurement run sampled seven routes three times each. Peak recorded layout shift was 0.0044. These figures describe the local fixture only.
- Python unittest discovery passed 66 tests including public content, registry destinations, local transfer, support and QuickEvent. The support failure fixture emitted notification warnings without sending real messages. Three Node crypto tests and five receive tests passed. Privacy choices and offline cache checks passed.
- Chrome recorded no unexpected runtime exceptions or console errors in the passing regression cases. The controlled missing-label reproduction is recorded in [before.log](../../local/functional-review/before.log). An initial discovery assertion failed on translated SVG whitespace. A switch confirmation stalled the initial PDF run and a multi-input assertion exposed the conversion race. The affected suites passed on rerun. Only tests intentionally discarding results accept the specific switch dialog.
- The synthetic QR download sizes were 25,876 bytes for PNG, 21,508 for SVG, 102,994 for JPEG and 4,197,937 for PDF. Only the downloaded PNG was scanned back in the four-format test.
- The [comparison viewer](../../local/functional-review/index.html) contains 20 browser captures across home, All Tools, Merge PDF, QR scanner and sender. Desktop used 1366 px light and phone used 390 px dark. Icon checks sampled ten routes at 320, 390, 768 and 1440 in both themes. The home illustration, badges, logo and cards remain visible. All-page checks were automated. The manual comparison was limited to the captured views.
- The local [release archive](../../local/releases/SHUBH-SHARE-web.zip) contains 186 files and 11,590,205 bytes. ZIP integrity passed and every entry matched the working source. SHA-256 `34c22d288fb8f994a6c7565e17b59b677aef5836da6c5b16f2c13d0160d2f0f4`. No deployment was attempted.

## Repeat locally

Use the repository virtual environment, Node and Chrome. Browser tests use their local server harness. Each browser script is run separately. The build command writes the local release archive.

```powershell
.venv/Scripts/python -B -m unittest discover -s tests -p 'test_*.py'
node --test tests/transfer_crypto.cjs tests/receive.cjs
foreach ($suite in 'transfer_browser','paired_transfer','recovery','workspace_flows','local_tools','image_outputs','guide_checks','qr_readiness','ocr','public_browser','discovery','tool_presets','icons','gallery','privacy_choices','offline') {
    node "tests/$suite.cjs"
    if ($LASTEXITCODE) { throw $suite }
}
.venv/Scripts/python -B scripts/build_release.py
```

See [changed files and causes](BUG_FIX_REPORT.md) and [navigation results](NAVIGATION_TEST_REPORT.md).
