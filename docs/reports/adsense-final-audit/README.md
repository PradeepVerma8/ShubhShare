# SHUBH SHARE local release audit

**NOT READY — ADDITIONAL FIXES REQUIRED**

This is a local audit of the existing working tree. No domain, AWS service, live database, external account or ad application was changed. Twelve local findings were addressed. Two release findings remain open. See [findings](issues-found.md), [changes](issues-fixed.md) and [limits](remaining-issues.md).

## Reading the evidence

- [Baseline](baseline.csv) used development settings. The [final crawl](page-by-page-audit.csv) used a temporary database and simulated production origin and policy readiness to exercise indexing. These are different environments. The bare Flask baseline includes a 404 health probe. The production middleware test covers the health endpoint separately.
- [SEO](seo-audit.md) covers 149 rules and 111 crawled paths. These include 108 HTML responses, with 100 indexable and eight noindex. The other three paths are ads.txt, robots.txt and sitemap.xml. Parameterized private records were never enumerated.
- [Tools](tool-testing-results.csv) covers 63 distinct directory URLs. The registry has 61 keys including two labels sharing /image-converter. Three additional transfer landing pages are navigation variants. The preset test reported 58 workspaces and two distinct launch links in the directory. Layout checks do not certify outputs on each device.
- [Guides](guide-review.csv) checks 32 articles for a distinct introduction, steps, problem and solution, privacy notes, FAQs and related destinations. See [content review](content-quality-audit.md).
- [Network](adsense-network-audit.csv) reports default-off Chrome resource counts by path. PASS in this CSV applies only to advertising. [Privacy](privacy-consent-tests.md) describes opt-out and mocked consent. No real provider was present.
- [Performance](performance-report.md) and [visual comparison](before-after-screenshots/comparison.png) cover local measurement. The comparison pairs the original and revised initial view across desktop, phone and tablet.
- [Node summary](automated-test-results/suite-summary.csv) resolves initial exit codes in browser.csv using retests.csv. Zero means success. All 48 entry points passed after retries. [Final Python run](automated-test-results/final-python.txt) recorded 184 tests, 181 passes and three skips. The baseline had 182 tests and three skips.
- [Deployment instructions](deployment-checklist.md) and [AdSense checklist](adsense-resubmission-checklist.md) describe the work after local review. [File inventory](files.txt) lists files changed or created by this audit, including generated evidence.

## Independent workflow count

The following 34 checks each exercised distinct behavior or output. Presets, aliases and screens sharing the same operation are counted together.

| Area | Count | Behaviors | Primary evidence |
|---|---:|---|---|
| Transfer | 3 | Encrypted send and receive, Live, MultiScan | transfer_browser, paired_transfer, large_transfer, live, multiscan |
| Documents | 2 | Scan and export, recognize text | scanner, ocr |
| Images | 6 | Convert, resize, crop, rotate, compress, bulk archive | image_outputs, compression_states, targets |
| PDF | 5 | Create, rasterize, merge, split, compress | pdf_presets, local_tools, pdf_inputs, pdf_compression |
| Portrait | 3 | Size and edit, segment background, lay out print sheet | passport_vision, image_outputs, guide_checks |
| Local QR | 3 | Generate, scan, batch generate | qr_readiness, qr_unicode, workspace_flows |
| Advanced QR | 11 | Smart Form, Doctor, Safety, Smart Event, One-Time, Multi-Action, Dynamic, Print Studio, IT Support, Digital Card, analytics | qr_studio, qr_hosted_outputs |
| Event | 1 | Guest gallery permissions | gallery, event_consent |

The QR dashboard service history is part of IT Support. The transfer QR is part of pairing. Account integration and operator review are outside this count.

## Test conditions

Chrome used isolated local profiles and synthetic files. The first QR PDF check missed labels.pdf. A rerun with a fresh directory passed. Offline tests needed a DOM dataset on the mock container. The design and target-size assertions were corrected against the current registry and downloaded bytes. Playwright Core was installed in a temporary directory for Live, MultiScan and readiness_perf. The Live test used the local peer setting. Passport vision used the documented synthetic JPEG. English OCR used cached resources. Hindi OCR used the temporary local @tesseract.js-data/hin model. Its optional test uses TEST_HINDI_OCR=1 with hin.traineddata.gz available under the existing test OCR cache. The network failure case rejects worker initialization and checks that earlier text survives.

Production provider callbacks, real cameras and the deployment stack were not exercised. Results refer to individual assertions and do not certify a product, a policy or a production release.
