# SHUBH SHARE local audit · 28 December 2026

## Scope aur results

Local Flask fixture, temporary databases, synthetic files aur isolated Chrome use kiya. AWS, GitHub, AdSense account, real Google Drive aur production configuration change nahi kiye. Existing working tree mein pehle se changes the. Neeche sirf is audit ke edits list kiye hain.

[Inventory](pages.json) mein 149 Flask rules, 116 checked page URLs, redirects ke baad 109 distinct final paths, 32 guides aur 61 registered tool entries hain. Har checked URL ka final status 200 tha, ek H1 mila aur markup mein adsbygoogle nahi tha. Page entries ka format HTTP status, final path, H1 count aur ad marker hai. Directory suite ki 63 entries aur 58 workspaces alag counts hain. Aliases, presets aur API rules ko alag functional tools maan kar count nahi badhaya.

**61 functionally exercised · 60 PASSED · 1 PARTIALLY TESTED (QuickEvent) · 0 FAILED · 0 NOT TESTED · 0 BLOCKED.** Ye tool-level results hain. Performance objectives aur live integrations alag hain. QuickEvent mocks mein guest PIN, restricted gallery, album retry, double submission aur event layouts pass hue.

## Bugs aur changes

1. Shared SEO head mein non-private page par manual placement absent hone se hardcoded ad loader chalta tha. Clean browser mein /, /cookies, /privacy-policy, /guides, /text-qr-code-generator, /qr-code-scanner, /qr/digital-card aur /quickevent sab par parser initiator mila. Local reproduction ke liye proxy, extension ya Tag Manager ki zaroorat nahi padi. Live reverse proxy, account settings aur production cache inspect nahi hue. Old tests isi tag ko exception dete the. Script aur exceptions hata diye.
2. Ownership ke liye existing production-only homepage meta option aur ads.txt rakhe. Bundled Google DIRECT record historic public ID se consistent hai. Owner account ID independently verify nahi hua. Existing config/publishing.py ka guide_placement production origin, HTTPS, anonymous GET, consent configuration, explicit slug, approved slot aur local adapter check karta hai. Sirf /guides/transfer-phone-to-laptop aur /guides/compress-image-to-target-size allowlist mein hain. Eligible pages ke liye 300 px minimum space reserve kiya. Responsive ad ka actual height vary kar sakta hai. No supplied provider, no ad by default. Optional GA4 ka separate measurement ID aur opt-in hai.
3. Disabled fixture mein excluded routes par zero ad requests. Browser mein mock loader, missing provider, delayed decision, denial, allow, withdrawal aur fresh navigation check hue. Offline suite mein personalization block, TCF mismatch, privacy signals aur withdrawal check hue. Provider integration aur actual regional consent UI production mein verify karna baaki hai.
4. **Testing incident**. Pehle Lighthouse CLI ke URL filter ne requests block nahi ki. Do completed desktop samples mein Google resources tak network access hua. Run rok diya aur samples comparison se hata diye. Koi ad click nahi kiya. Request se visible placement, billable impression, cookie write ya violation confirm nahi hota. Baaki Lighthouse comparisons mein tag dono taraf absent tha, non-local traffic ko closed loopback proxy par bheja aur 12 reports ki request lists loopback-only verify ki. Production iframe aur 0.846 CLS ka direct causal attribution unresolved hai.
5. Merge, Split aur Compress mein paste image-only handler use karta tha. Pehle test PNG teenon lists mein aa gaya. Ab file picker, mobile input, drop, clipboard aur tool-switch handoff same dispatcher use karte hain. Empty file, extension, MIME, PDF header aur end marker, parser readability, password, bytes aur page cap check hote hain. Generic binary ya missing MIME ke liye valid PDF content aur extension zaroori hai. Invalid batch par prior selection preserve hoti hai. Image ke liye optional Image to PDF link hai. 4 PDF routes par 24 rejected inputs including password-protected PDFs ke baad valid file bachi. Actual PDF operations aur 251-page rejection ke baad worker cleanup bhi check hue. Har possible malformed stream ka full render preflight nahi hota.
6. Smart Form creation ya latest successful document upload se 30 minute access window reset hoti hai. Database cleanup request-driven hai, per worker ek minute mein maximum ek check. Downtime ya low traffic par deletion late ho sakta hai. Privacy page mein hosted vs static QR, owner access, public URLs, One-Time limits, dashboard deletion aur configurable visit retention explain kiye. Server save se pehle hosted QR notice add hua. QuickEvent ki Drive storage, encrypted transfer, face consent aur sign-in disclosures ko existing flows ke saath review kiya. Legal certification nahi ki gayi.
7. Original 920 × 460 banner 137,918 bytes tha. Ab 180, 360, 540, 720 px WebP choices 8,548 / 24,180 / 46,766 / 74,962 bytes hain. Fallback original hai. Desktop par image aur mobile par banner section LCP candidate tha. Existing high priority aur dimensions preserve kiye. Desktop Lighthouse transfer 138,510 se 24,777 bytes hua, headers included. Mobile median bhi 24,777 bytes hua.
8. Mobile dock label Scan QR hua. SVG aur Scan to PDF separate hain. Search, categories, favorites, recent, history, keyboard, Hindi preferences aur mobile menu tests chale. [Screenshot comparison](comparison.jpg) mein columns 360, 768, 1440 hain. Rows light before, light after, dark before, dark after hain. Homepage 320, 360, 375, 390, 412, 480, 768, 1024, 1280, 1366, 1440, 1920 px dono themes par horizontal overflow zero. Physical phone, screen reader, virtual keyboard aur every-page 200% zoom ka complete sign-off pending hai.
9. 10,172-byte PNG unchanged hone par generic success aata tha. Ab unchanged ya larger output par original rakhne aur quality, dimensions ya format change karne ka hint hai. Actual size comparison preserved hai.

10. Send files page par secure workspace ready hone se pehle help aur footer controls render hote the. Connection ke baad controls neeche jaate the. Ab pending sender ke liye CSS space reserve karti hai. Error aur no-script state mein ye rule apply nahi hota. Mobile diagnostic mein pehle /send shift values 0.0034, 0.6593, 0.6748 thi. Final change ke liye old aur new CSS ko same local fixture par compare kiya. Neeche observed layout-shift entries ka sum hai, field CLS nahi.

| Width | Theme | Old | Final |
|---|---|---|---|
| 390 | dark | 0.6468 | 0.0503 |
| 390 | light | 0.6468 | 0.0503 |
| 768 | dark | 0.7068 | 0.0542 |
| 768 | light | 0.7068 | 0.0595 |
| 1440 | dark | 0.2653 | 0.0081 |
| 1440 | light | 0.2653 | 0.0081 |

## Lighthouse lab medians

Har row mein teen fresh Chrome runs hain. Before mein purana banner aur dock tha, global ad script pehle hi hata diya tha. Isse image comparison possible hua. Ad removal ka performance delta measure nahi hua. Local CPU par other tests bhi chal rahe the. Main-thread long tasks mein unattributed time kaafi tha. Production ya ngrok score ke roop mein use na karein.

| Device | Performance runs | Median | FCP s | LCP s | CLS | TBT ms | Accessibility | Best practices | SEO |
|---|---|---|---|---|---|---|---|---|---|
| Desktop before | 61, 56, 82 | 61 | 0.87 | 1.29 | 0.0013 | 3043 | 100 | 100 | 66 |
| Desktop after | 61, 61, 61 | 61 | 0.54 | 0.74 | 0.0007 | 2775 | 100 | 100 | 66 |
| Mobile before | 59, 66, 56 | 59 | 1.68 | 2.50 | 0.0003 | 4512 | 100 | 100 | 66 |
| Mobile after | 64, 73, 64 | 64 | 1.53 | 2.54 | 0.0003 | 5605 | 100 | 100 | 66 |

95+ target nahi mila. Mobile LCP aur TBT worse hue. Local noindex se crawlability audit fail hua. Staging protection intentionally intact hai. User ke reported production 81 mobile, 71 desktop aur desktop CLS 0.846 ko is local series se compare nahi karna chahiye. INP p75 field data available nahi tha. Deployment ke baad clean production repeat aur real-user data chahiye.

SEO checks mein route destinations, links, assets, robots, sitemap, metadata aur schema tests included hain. Har guide ka editorial originality sign-off pending hai. Existing minified hashed bundles, WOFF2, gzip, ETag, immutable fingerprinted files, private no-store aur service worker public asset allowlist retain ki. Homepage request list mein OCR, PDF, QR aur face models nahi aaye. Live Nginx, HTTP/2, Brotli aur CDN configuration verify nahi hui.

## Files

- Changed templates/components/seo_head.html, QuickEventBanner.html, site_nav.html, policy_content.html, guide_ad.html and generated tool_assets.html in the same directory.
- Changed static/css/transfer.css and generated static/css/tools-transfer.692fd5b410bb4901.css.
- Changed static/css/public-info.css, static/js/quickconvert.js, static/js/qr-hosted.js, config/publishing.py (comment), ADSENSE_SETUP_GUIDE.md.
- Changed tests/test_publishing.py, tests/test_readiness.py, tests/public_browser.cjs, tests/targets.cjs.
- New tests/pdf_inputs.cjs, tests/ads_network.cjs, tests/passport_compression.cjs, tests/pdf_presets.cjs, tests/qr_hosted_outputs.cjs.
- New static/images/event-prints-{180,360,540,720}.webp and static/js/tools-converter.889c5165901a41b9.js. Existing bundle build rewrites generated manifests. Preserve matching asset files when packaging.
- Audit artifacts in docs/reports/local-qa-2026-12-28/.

Separate 390 px diagnostic mein /passport ke six samples mein ek shift 0.1352 tha, baaki five zero the. Cause isolate nahi hua. Slow-device trace par dobara check karein. Transfer page ka screenshot comparison local rakha gaya kyunki screenshots mein test pairing invitations hain.

## Owner checklist

Keep ADSENSE_ENABLED, ADSENSE_MANUAL_ENABLED and ADSENSE_AUTO_ADS_ENABLED off. Confirm the seller account and ownership meta ID, disable Auto ads in the account, verify actual site information, consent withdrawal and configured slots before authorizing any guide ads. Do not treat the custom controls as a certified CMP. For personalized ads in EEA, UK and Switzerland Google requires an integrated certified CMP with TCF. No approval guarantee.

Review [Publisher policies](https://support.google.com/adsense/answer/10502938), [AdSense policies](https://support.google.com/adsense/answer/48182), [site readiness](https://support.google.com/adsense/answer/7299563), [consent requirements](https://support.google.com/adsense/answer/13554116), [content guidance](https://support.google.com/publisherpolicies/answer/11112688), [ownership verification](https://support.google.com/adsense/answer/7584263) and [Core Web Vitals](https://web.dev/articles/vitals).

## EC2 Docker update commands · not executed

Existing EC2 checkout, reviewed release files, matching .env.ec2, current Compose project/volumes and verified backups assumed. Fresh install and database recovery need the separate [EC2 guide](../../../EC2_DEPLOYMENT.md). Run in project root only after approval.

~~~bash
set -e
ec2compose() { sudo docker compose --env-file .env.ec2 -f compose.ec2.yml "$@"; }
ec2compose config -q
ec2compose build app
ec2compose up -d --wait --wait-timeout 180
ec2compose ps
curl -fsS http://127.0.0.1:8080/healthz
curl -fsS https://shubhshare.online/healthz
~~~


## Testing method aur commands

Flask discovery ke 180 tests mein 177 passed aur 3 PostgreSQL tests skipped the. Teeno ko separately disposable loopback PostgreSQL cluster aur independent databases par run kiya. 3 passed, phir temporary server stop hua. Local helper mein psycopg 3.3.11 tha. Production dependency pin change nahi hua. QuickEvent mein mocked Drive aur synthetic events use kiye. Physical camera, live OAuth, real Drive permissions, cloud limits aur production upload latency verify nahi hui.

Node tests mein pehli baar live aur multiscan ke liye playwright-core module missing tha. Temp NODE_PATH ke saath dono pass hue. PDF page cap ke error wording ki failed assertion fix ki aur local_tools repeat pass hua. Pehle valid PDF rakh kar clipboard, drop aur invalid picker entries check ki. Dummy files ka direct byte match, two-context pairing, repeat uploads, ACK, ZIP CRC, large-file transfers, real 120-second MultiScan expiry, 10 receivers, 11th rejection, retry aur cancellation verify hue. Synthetic English OCR chala. Hindi OCR accuracy separately measure nahi hui. QR ke 36 exported samples independently ZXing se verify hue. Koi message ya payment send nahi kiya.

Windows PowerShell mein repo root se ye commands use karein. Neeche equivalent repeat sequence hai. Temporary outputs ke liye fresh directory banayein. Repo ke existing Chrome, Python venv, node_modules, cached OCR, embedded PostgreSQL aur synthetic portrait required hain. Test dependencies temporary folder mein hi hain. Plain .txt snapshots ko test folder mein copy karne se report mein executable scripts deploy nahi hote.

~~~powershell
$d = Join-Path $env:TEMP ("ssqa-" + [guid]::NewGuid())
New-Item -ItemType Directory $d | Out-Null
$report = "docs/reports/local-qa-2026-12-28"
Get-ChildItem "$report/*.txt" | ForEach-Object { Copy-Item -LiteralPath $_.FullName -Destination (Join-Path $d $_.BaseName) }
npm.cmd install --prefix $d lighthouse@13.9.1 playwright-core@1.66.1 --no-audit --no-fund
$env:NODE_PATH = "$d\node_modules"
$env:PYTHON_DOTENV_DISABLED = "1"
.venv\Scripts\python -m pip install --only-binary=:all: --target "$d\decode" pymupdf zxing-cpp
.venv\Scripts\python -m pip install --target "$d\pgdeps" "psycopg[binary]==3.3.11"
node scripts/build_home.cjs --check
.venv\Scripts\python -B -m unittest discover -s tests -v
$env:PYTHONPATH = "$d\pgdeps"
.venv\Scripts\python "$d\pg-verify.py"
$env:PYTHONPATH = "$d\decode"
$env:LOCKED_PDF = "$d\locked.pdf"
.venv\Scripts\python -c "import os,pymupdf; doc=pymupdf.open(); doc.new_page(); doc.save(os.environ['LOCKED_PDF'],encryption=pymupdf.PDF_ENCRYPT_AES_256,owner_pw='example-owner',user_pw='example-user')"
$env:TEST_PORTRAIT = (Resolve-Path local/cache/shubh-qa-1797703945002/synthetic.jpg).Path
node tests/icons.cjs
Get-ChildItem tests/*.cjs | ForEach-Object {
    $env:TEST_SHOTS = "$d\$($_.BaseName)-shots"
    $env:TEST_QR_DIR = "$d\$($_.BaseName)-downloads"
    New-Item -ItemType Directory $env:TEST_SHOTS,$env:TEST_QR_DIR | Out-Null
    node $_.FullName
    if ($LASTEXITCODE) { throw $_.Name }
}
$env:TEST_QR_DIR = "$d\qr_unicode-downloads"
.venv\Scripts\python -X utf8 tests/decode_qr.py
node "$d\audit.cjs" base *> "$d\base.log"
node "$d\audit.cjs" after *> "$d\after.log"
node "$d\send.cjs" check *> "$d\send-final.log"
.venv\Scripts\python -X utf8 "$d\metrics.py"
~~~

Baseline snapshots old banner aur navigation ko override karte hain. Dono series mein fixed shared head use hua. Lighthouse mobile default aur desktop preset, Chrome headless, fresh profile aur loopback HTTPS use hua. Windows PowerShell 5.1 log encoding expected hai. Actual CPU load aur run order har repeat mein badal sakte hain.

## Tool-by-tool results

PASSED ka matlab table mein listed local scenario aur output pass hua. Har OS, device, edge case ya external service covered nahi hai. Common global ad fix sab affected pages ke liye upar documented hai. Route column ka 200 final response hai. Evidence names matching tests/*.cjs hain. portrait = passport_vision, local-retest = local_tools, decode = decode_qr.py, qrhost = qr_hosted_outputs.


| Tool Name | Page Loaded | Functionality Tested | Output Verified | Issue Found | Fix Applied | Final Status |
|---|---|---|---|---|---|---|
| Scan to PDF (/scanner) | 200 | scanner · Synthetic camera and gallery, rotate and crop | Rendered A4 PDF checked | — | — | PASSED |
| Convert files (/image-converter) | 200 | image_outputs · Six format conversions | Decoded bytes and alpha checks | — | — | PASSED |
| Create QR code (/qr-code-generator) | 200 | qr_readiness · Generated samples | QR decoded | — | — | PASSED |
| Scan QR code (/qr-code-scanner) | 200 | workspace_flows · Download and scan | Exact URL checked | Dock label ambiguous | Scan QR | PASSED |
| Passport photos (/passport-size-photo-maker) | 200 | image_outputs · Portrait size or sheet export | Reopened JPG, PNG or PDF | — | — | PASSED |
| Event photos (/quickevent) | 200 | Flask · Organizer, permissions, Drive mocks, event DB | Fixtures only, live OAuth and physical camera pending | — | — | PARTIALLY TESTED |
| Send files (/send) | 200 | paired_transfer · Two sessions, upload, retry and cancellation | Compared received file bytes | — | — | PASSED |
| Receive files (/receive) | 200 | paired_transfer · Two sessions, upload, retry and cancellation | Compared received file bytes | — | — | PASSED |
| UPI QR code (/upi-qr-code-generator) | 200 | qr_location_upi · GPS mocks and validation | QR decoded | — | — | PASSED |
| WhatsApp QR code (/whatsapp-qr-code-generator) | 200 | qr_readiness · Generated samples | QR decoded | — | — | PASSED |
| Wi-Fi QR code (/wifi-qr-code-generator) | 200 | qr_readiness · Generated samples | QR decoded | — | — | PASSED |
| URL QR code (/url-qr-code-generator) | 200 | workspace_flows · Download and scan | Exact URL checked | — | — | PASSED |
| Text QR code (/text-qr-code-generator) | 200 | decode · Exported files | Independent ZXing decode | — | — | PASSED |
| Email QR code (/qr-generator?type=email) | 200 | decode · Exported files | Independent ZXing decode | — | — | PASSED |
| Contact QR code (/qr-generator?type=contact) | 200 | decode · Exported files | Independent ZXing decode | — | — | PASSED |
| Location QR code (/qr-generator?type=location) | 200 | decode · Exported files | Independent ZXing decode | — | — | PASSED |
| Phone QR code (/qr-generator?type=phone) | 200 | decode · Exported files | Independent ZXing decode | — | — | PASSED |
| SMS QR code (/qr-generator?type=sms) | 200 | decode · Exported files | Independent ZXing decode | — | — | PASSED |
| Social media QR code (/qr-generator?type=social) | 200 | qr_readiness · Generated samples | QR decoded | — | — | PASSED |
| File transfer QR code (/qr-generator?type=quickshare) | 200 | transfer_browser · Pairing invitation and QR handoff | Invitation format and transfer QR checked | — | — | PASSED |
| Bulk QR codes (/bulk-qr-code-generator) | 200 | qr_readiness · Saved image and CSV | Payload or ZIP decode | — | — | PASSED |
| Image converter (/image-converter) | 200 | image_outputs · Six format conversions | Decoded bytes and alpha checks | — | — | PASSED |
| Image resizer (/image-resizer) | 200 | image_outputs · Transform and batch | Dimensions or archive | — | — | PASSED |
| Image compressor (/image-compressor) | 200 | targets · Multiple target sizes | Reopened bitmap and checked size feedback | Unchanged output feedback | Keep-original hint | PASSED |
| Image cropper (/image-cropper) | 200 | image_outputs · Transform and batch | Dimensions or archive | — | — | PASSED |
| Image rotator (/image-rotator) | 200 | image_outputs · Transform and batch | Dimensions or archive | — | — | PASSED |
| Bulk image converter (/bulk-image-converter) | 200 | image_outputs · Transform and batch | Dimensions or archive | — | — | PASSED |
| JPG to PNG (/jpg-to-png) | 200 | image_outputs · Six format conversions | Decoded bytes and alpha checks | — | — | PASSED |
| PNG to JPG (/png-to-jpg) | 200 | image_outputs · Six format conversions | Decoded bytes and alpha checks | — | — | PASSED |
| JPG to WebP (/jpg-to-webp) | 200 | image_outputs · Six format conversions | Decoded bytes and alpha checks | — | — | PASSED |
| PNG to WebP (/png-to-webp) | 200 | image_outputs · Six format conversions | Decoded bytes and alpha checks | — | — | PASSED |
| WebP to JPG (/webp-to-jpg) | 200 | image_outputs · Six format conversions | Decoded bytes and alpha checks | — | — | PASSED |
| WebP to PNG (/webp-to-png) | 200 | image_outputs · Six format conversions | Decoded bytes and alpha checks | — | — | PASSED |
| JPG to PDF (/jpg-to-pdf) | 200 | pdf_presets · Preset image input | Downloaded one-page PDF parsed | — | — | PASSED |
| PNG to PDF (/png-to-pdf) | 200 | pdf_presets · Preset image input | Downloaded one-page PDF parsed | — | — | PASSED |
| PDF to JPG (/pdf-to-jpg) | 200 | pdf_presets · Preset PDF rasterization | Decoded image type and aspect ratio | — | — | PASSED |
| PDF to PNG (/pdf-to-png) | 200 | pdf_presets · Preset PDF rasterization | Decoded image type and aspect ratio | — | — | PASSED |
| 8 passport photos (/8-passport-size-photos) | 200 | image_outputs · Portrait size or sheet export | Reopened JPG, PNG or PDF | — | — | PASSED |
| Remove image background (/remove-image-background) | 200 | portrait · Synthetic portrait, mask, crop and rotate | Alpha, background or preview | — | — | PASSED |
| Passport background (/passport-photo-background-changer) | 200 | portrait · Synthetic portrait, mask, crop and rotate | Alpha, background or preview | — | — | PASSED |
| Passport photo resizer (/passport-photo-resizer) | 200 | image_outputs · Portrait size or sheet export | Reopened JPG, PNG or PDF | — | — | PASSED |
| Passport photo editor (/passport-photo-editor) | 200 | portrait · Synthetic portrait, mask, crop and rotate | Alpha, background or preview | — | — | PASSED |
| Passport photo compressor (/passport-photo-compressor) | 200 | passport_compression · Synthetic image, 100 KiB target | JPEG 500 ? 600, 9087 bytes | — | — | PASSED |
| Passport print sheet (/passport-photo-print-sheet) | 200 | image_outputs · Portrait size or sheet export | Reopened JPG, PNG or PDF | — | — | PASSED |
| Merge PDF (/merge-pdf) | 200 | local-retest · PDF processing, invalid input | Page counts and split ZIP | PNG paste | Shared PDF checks | PASSED |
| Split PDF (/split-pdf) | 200 | local-retest · PDF processing, invalid input | Page counts and split ZIP | PNG paste | Shared PDF checks | PASSED |
| Compress PDF (/compress-pdf) | 200 | pdf_compression · Reopened compressed PDFs | Text, links, size and flattening | PNG paste | Shared PDF checks | PASSED |
| Image to PDF (/image-to-pdf) | 200 | image_outputs · Image and PDF conversion | Page order and raster checks | — | — | PASSED |
| PDF to Image (/pdf-to-image) | 200 | image_outputs · Image and PDF conversion | Page order and raster checks | — | — | PASSED |
| Smart Form QR (/qr/smart-form) | 200 | qr_studio · Synthetic record, client and server flow | UI result checked | — | — | PASSED |
| QR Doctor (/qr/doctor) | 200 | qr_studio · Rebuild QR from test PNG | Rebuilt payload verified | — | — | PASSED |
| QR Safety Scanner (/qr/safety-scanner) | 200 | qr_studio · Dummy risky URL | High-risk label | — | — | PASSED |
| Smart Event QR (/qr/smart-event) | 200 | qrhost · Fixture publish and reopen | QR canvas and public message checked | — | — | PASSED |
| One-Time QR (/qr/one-time) | 200 | qr_studio · Synthetic record, client and server flow | UI result checked | — | — | PASSED |
| Multi-Action QR (/qr/multi-action) | 200 | qrhost · Fixture publish and reopen | QR canvas and public message checked | — | — | PASSED |
| Dynamic QR (/qr/dynamic) | 200 | qr_studio · Synthetic record, client and server flow | UI result checked | — | — | PASSED |
| QR Analytics (/qr/analytics) | 200 | qrhost · Date filter on synthetic visits | 3 visits then 0 for empty period | — | — | PASSED |
| QR Print Studio (/qr/print-studio) | 200 | qr_studio · Two-label sheet | Two verified codes in preview | — | — | PASSED |
| IT Support QR (/qr/it-support) | 200 | qr_studio · Synthetic record, client and server flow | UI result checked | — | — | PASSED |
| Digital Visiting Card (/qr/digital-card) | 200 | qrhost · Fixture publish and reopen | QR canvas and public message checked | — | — | PASSED |
| My QR Dashboard (/qr/dashboard) | 200 | qr_studio · Synthetic record, client and server flow | UI result checked | — | — | PASSED |
