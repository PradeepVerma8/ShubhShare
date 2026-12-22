# SHUBH SHARE local test report

18 December 2026 · Windows · Python 3.13.3 · Node 22.23.0 · headless Chrome

**60 Python tests, 8 Node tests, the separate consent checks and 9 Chrome suites passed.** No failures remain in these local suites. A default configuration check reports outstanding owner settings. External review, live submissions and ad requests were excluded.

Tests used temporary storage, synthetic keys and harmless examples, Flask clients, mock OAuth and Drive responses, and a loopback HTTPS fixture with disposable Chrome profiles. Private .env loading was disabled. The browser fixture blocks external host resolution. Contact and report tests could only store test cases locally. The site comparison used public GETs without logging in. No real file transfer, complaint or ad impression was sent to the public site.

## Results

| Status | Area | Evidence |
| --- | --- | --- |
| PASS | Build | No broken pip requirements. Parsed 30 Python sources. Node syntax checks passed on 46 scripts including tests, the service worker and vendor modules. |
| PASS | Routes | 120 Flask rules and 129 registered rule/method combinations after excluding HEAD and OPTIONS. Guest requests including invalid IDs and missing authorization returned responses below 500. A separate crawl used real public slugs, resolved internal links, fragments and referenced static assets. Google connect redirect was checked without following OAuth. |
| PASS | Indexing | Configured, reviewed fixture returned 86 unique public URLs comprising home, QuickEvent, 39 task pages, 13 information pages and 32 guides. Checked HTTPS canonical, one H1, unique title and description, JSON-LD, article breadcrumbs, duplicate IDs, alt attributes, six screenshot sizes and exclusion of private URLs. Empty sitemap with indexing off. Robots includes the sitemap only when configured. |
| FIXED AND VERIFIED | Forms and review | Contact, abuse, copyright and deletion stored encrypted tickets. Issued SS receipts, rejected invalid fields, duplicate input keys, links, sensitive text, invalid CSRF, honeypot, edited replay and invalid dates. Identical requests from different sessions no longer share a receipt. Checked notification outage, database failure, rate limits with 900-second retry guidance, admin session and review safeguards, restricted and restored access and 90-day redaction. |
| FIXED AND VERIFIED | Advertising and privacy | Disabled by default. Verified empty seller response, duplicate suppression and simulated valid seller and ownership meta offline. Under simulated publishing conditions only two manually chosen guides received the local ad loader. Individual guides without placements can receive the opt-in analytics setting. Verified missing CMP, incomplete and mismatched decisions, blocking personalization, revocation without refresh, blocked embeds and URL exclusions at server or client level. No live vendor tag loaded. |
| PASS | Public navigation and layout | public_browser checked 24 routes and generated output in both themes, ten viewport widths from 320 through 1920 px, menu and footer overlap, Escape, guide filtering, search, local preferences and four support forms. Inspected mobile home, guides, Contact and the blank report form. tool_presets exercised 40 directory entries at 320 and 1366 px, 27 workspaces and 9 distinct launch links. |
| FIXED AND VERIFIED | File Transfer | Actual browser encryption, QR, independent keys, manual pairing, fragment removal, ZIP, disconnect, end session, HTTP refusal, wrong keys, retry behavior and cancellation. Node checked dangerous name suffixes, declining both individual and ZIP saves with no receipt, and 10 MiB round trips. Separate backend tests cover storage limits, access restrictions, concurrent requests and expiry. |
| PASS | QuickScan | Imported, reordered, edited and previewed a two-page synthetic PDF. Local Tesseract.js recognized MONDAY 0930 and FRIDAY 1545, single and multiple page order and clearing. Used the existing cached English OCR assets. |
| PASS | QuickQR | Decoded URL, text, Wi-Fi, WhatsApp, contact, email, phone, SMS, social, location and UPI; also tested pairing-only invitation, saved images, stale preview clearing, CSV, ZIP extraction and two label decodes. No payment or outbound message. |
| PASS | QuickConvert | PNG to WebP retaining 640 × 480, compression under the 48 KiB test bound, PDF merging, splitting to individual documents and ZIP, page counts and compression. |
| PASS | QuickPassport | Synthetic input, crop readiness, mobile preview, eight 35 × 45 mm copies at 3 mm margins arranged four across and two down and an actual PDF signature. |
| FIXED AND VERIFIED | QuickEvent | Mocked OAuth, separate owners, Drive access and upload, revocation, admin timeout, PIN, guest controls and gallery rotation. Tested organizer confirmation for create/edit, report code on locked page, guest permission and clearing an unsubmitted synthetic selfie. Guest gallery, viewer and slideshow checked at ten widths. |
| PASS | Errors and offline use | Branded 400, 403, 404, 405, 409, 413, 429, 500 and 503 handlers. Checked 405 Allow header, no-store, session guards, service worker cache contents and offline navigation. |
| PENDING CONFIGURATION | Preflight | With dotenv disabled and empty inherited settings, check_publishing reports missing policy facts, indexing and HTTPS callback, no verification meta and no seller line. This is the expected safe default. |
| NEEDS MANUAL REVIEW | Public installation | Home, contacts, reports, guides, privacy, robots and sitemap returned 200 with noindex. Zero public sitemap URLs, no ticket_token on either live form page, seller file 404. No changes made there. Retest after deployment. |
| NOT TESTED | External dependencies | Live AdSense acceptance and ads, certified consent UI, live GA4, SMTP delivery, real OAuth and Drive, hosting concurrency, deployed schedule, MySQL/PostgreSQL, actual scanner cameras, Hindi OCR, background and face inference accuracy, physical prints, phone apps, Android build, Safari/Firefox, assistive technology and field Core Web Vitals. |

### Issues found and retested

- Existing documentation understated the content inventory. The directory and sitemap were counted from rendered output.
- The previous external UPI guidance URL returned 403 to direct HTTP checks. The replacement Google Pay article returned 200. My Ad Center timed out initially and returned 200 on retry. Google Account connections reached sign-in. Google privacy, partner data, API data policy and WebChoices were accessible. No external account was used.
- A 404 seller response without content is intentional. Ad/analytics tests used inert local markers. No real ID or live impression was required.
- In one uncached local run at a phone viewport, the load events for Home, Guides, Contact and QuickQR were 3030, 1875, 1292 and 1353 ms respectively. Encoded sizes were 192562, 98628, 79841 and 467336 bytes. These measurements include development server overhead. They do not establish deployed performance.

## Exact Windows PowerShell commands

Open a fresh PowerShell window in the full workspace. The deployment ZIP intentionally excludes the tests. The following block uses local fixtures and expects the existing virtual environment, Node, Chrome and the cached English language model.

```powershell
Set-Location -LiteralPath 'C:\Users\Pardeep\Desktop\Quick Share'
$env:PYTHON_DOTENV_DISABLED = '1'
$env:TEST_PYTHON = (Resolve-Path -LiteralPath '.\.venv\Scripts\python.exe').Path
$env:TEST_CHROME = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
$env:PYTHONUTF8='1'
$ErrorActionPreference = 'Stop'
& $env:TEST_PYTHON -m pip check
if ($LASTEXITCODE -ne 0) {throw "pip check failed"}
& $env:TEST_PYTHON -B -m unittest discover -s tests -p 'test_*.py'
if ($LASTEXITCODE -ne 0) {throw "Flask suite failed"}
node --test tests/receive.cjs tests/transfer_crypto.cjs
if ($LASTEXITCODE -ne 0) {throw "Node tests failed"}
node tests/privacy_choices.cjs
if ($LASTEXITCODE -ne 0) {throw "Privacy tests failed"}
$files = @(Get-ChildItem -Path static,tests -Recurse -File -Include *.js,*.cjs,*.mjs)
foreach ($file in $files) {
    node --check $file.FullName
    if ($LASTEXITCODE -ne 0) {throw $file.Name}
}
"Syntax OK ($($files.Count) files)"
$failed = @()
foreach ($case in 'public_browser','tool_presets','qr_readiness','guide_checks','local_tools','gallery','offline','transfer_browser','ocr') {
    Write-Output $case
    node "tests/$case.cjs"
    if ($LASTEXITCODE -ne 0) { $failed += $case }
}
if ($failed) {throw "Failed $failed"}
& $env:TEST_PYTHON -B scripts/check_publishing.py
```

Expected output mein pip dependency success, Python `Ran 60 tests` aur `OK`, Node `# pass 8` aur `# fail 0`, privacy success aur `Syntax OK (46 files)` aana chahiye. Simulated mail outage ki warnings expected hain. Har browser script ka exit 0 hona chahiye. Default preflight ke CHECK messages aur exit 1 missing owner configuration batate hain. Real settings ka check alag window mein [deployment guide](../../PYTHONANYWHERE_DEPLOYMENT.md) ke mutabik karein. Preflight secret values print nahi karta.

### Optional OCR resources on a fresh checkout

If the existing local cache is absent, these commands fetch the same public dependencies for the OCR test only. The normal browser tests remain offline.

```powershell
$dir = (New-Item -ItemType Directory -Path 'local/cache/ocr-test-20261218' -Force).FullName
$assets = @{
  'tesseract.min.js' = 'tesseract.js@5.1.1/dist/tesseract.min.js'
  'worker.min.js' = 'tesseract.js@5.1.1/dist/worker.min.js'
  'tesseract-core-simd-lstm.wasm.js' = 'tesseract.js-core@5.1.1/tesseract-core-simd-lstm.wasm.js'
  'eng.traineddata.gz' = '@tesseract.js-data/eng@1.0.0/4.0.0_best_int/eng.traineddata.gz'
}
foreach ($name in $assets.Keys) {
    Invoke-WebRequest -UseBasicParsing -Uri ('https://cdn.jsdelivr.net/npm/' + $assets[$name]) -OutFile (Join-Path $dir $name)
}
node tests/ocr.cjs
```
