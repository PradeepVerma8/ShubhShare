# 18 December 2026 · Transfer reliability and web release

See [audit](docs/reports/AUDIT_REPORT.md), [test results](docs/reports/TEST_REPORT.md), [deployment](DEPLOYMENT.md) and [publishing checks](SEO_CHECKLIST.md).

- **FIXED AND VERIFIED** — Secure transfer startup handles lost responses, timeouts and temporary network failures. Added bounded retry, session timing, direct QR camera pairing, upload progress feedback and bounded disk writes. The 10 MiB limit is unchanged.
- **FIXED AND VERIFIED** — Centralized localized search cards and directory links, added three PDF workspaces, updated mobile controls and navigation, and separated organizer sign-in from guest instructions.
- **FIXED AND VERIFIED** — Addressed image aspect locking, transparent padding, rotation, multi-file outputs and PDF order and orientation. Added persistent QR errors, scanned document export improvements and print checks.
- **FIXED AND VERIFIED** — Added an on-demand Hindi interface, a deferred QR decoder, selective gzip, release preflight, test coverage and a web archive builder.
- **REQUIRES EXTERNAL CONFIGURATION** — The production entry point is opt-in. Configure the final origin, TLS, database, private storage, Google client, policy facts and service scheduling before rollout.

## Modified source, test and documentation files

- `.env.example`
- `CHANGELOG.md`
- `TEST_REPORT.md`
- `app.py`
- `config/seo_config.py`
- `config/transfer.py`
- `quickevent.py`
- `quickevent_accounts.py`
- `scripts/check_publishing.py`
- `scripts/cleanup_transfers.py`
- `scripts/migrate_quickevent_media.py`
- `static/css/home-classic.css`
- `static/css/platform.css`
- `static/css/quickconvert.css`
- `static/css/transfer.css`
- `static/js/home-classic.js`
- `static/js/navigation.js`
- `static/js/quickconvert.js`
- `static/js/quickpassport.js`
- `static/js/quickqr.js`
- `static/js/receive.js`
- `static/js/scanner.js`
- `static/js/tool-libraries.js`
- `static/js/transfer/session.js`
- `templates/components/home_tools.html`
- `templates/components/policy_content.html`
- `templates/components/site_nav.html`
- `templates/connect.html`
- `templates/converter.html`
- `templates/home.html`
- `templates/passport.html`
- `templates/qr_generator.html`
- `templates/quickevent.html`
- `templates/scanner.html`
- `templates/transfer/screen.html`
- `tests/gallery.cjs`
- `tests/public_browser.cjs`
- `tests/receive.cjs`
- `tests/test_publishing.py`
- `tests/test_transfer.py`
- `tests/tool_presets.cjs`
- `tests/transfer_browser.cjs`
- `transfer.py`

## New source, test and documentation files

- `AUDIT_REPORT.md`
- `DEPLOYMENT.md`
- `SEO_CHECKLIST.md`
- `config/tools.py`
- `requirements-production.txt`
- `scripts/build_release.py`
- `static/js/hindi.js`
- `static/js/transfer/scan.js`
- `tests/discovery.cjs`
- `tests/image_outputs.cjs`
- `tests/measure.cjs`
- `tests/recovery.cjs`
- `tests/test_release.py`
- `wsgi.py`

## Local artifacts

The release is in `local/releases/SHUBH-SHARE-web.zip`. A pre-edit source snapshot, synthetic fixture results, screenshots, local tooling and browser measurement logs stay under `local/`. No private environment, production database, uploaded content or mobile build is part of the release.

## Earlier change history

# SHUBH SHARE changes · 18 December 2026

[Audit](docs/reports/ADSENSE_COMPLIANCE_REPORT.md) · [AdSense setup](ADSENSE_SETUP_GUIDE.md) · [Hosting](PYTHONANYWHERE_DEPLOYMENT.md) · [Tests](docs/reports/TEST_REPORT.md)

## Scope

Changes are relative to the local snapshot taken at 16:46:39. This workspace already contained the six tools, Google OAuth and Drive, encrypted support queue, moderation, consent controls, a restricted placement mechanism, 31 guides, policy content, a grouped footer and automated tests. Those features were retained and tested. Live hosting and account settings were left unchanged. No database conversion, key rotation, migration or change to uploaded files is included.

## Improvements

- The consent loader now checks a current and matching provider decision. A personalization veto can block the whole unit. Withdrawal removes the placement without automatically reloading the article. The management button is separated from the ad. GA4 is confined to eligible articles without placements. Saving an unrelated choice no longer resets inactive measurement preferences.
- Verification accepts boolean and legacy numeric settings. Seller preflight checks the intended record independently. Parameterized HTML receives private noindex headers. Unsupported methods have a branded response and retain the Allow header.
- Support forms reject ambiguous fields, clear detected secrets, scope receipts to the submitting session and report the correct throttling interval. Additional categories cover misleading ads, technical issues and deletion. A non-secret reference is available before entering an event PIN.
- Organizers must confirm face matching permission when saving an enabled event. Guests can browse without matching and clear the current search. The receiver warns about additional risky file extensions before single and ZIP saves. A declined save sends no receipt.
- All 32 articles have task-specific instructions headings. Added a reporting example, original local screenshot and contextual links. Expanded tool help and replaced a payment safety link that failed a direct request.
- Added browser checks for each directory entry and presets, plus regressions for consent, moderation, supported categories, gallery choices, file handling and metadata.

## Modified files

**Application and configuration**

- `app.py`
- `quickevent.py`
- `support.py`
- `config/guides.py`
- `config/publishing.py`
- `config/seo_config.py`
- `scripts/check_publishing.py`
- `.env.example`

**Views**

- `templates/quickevent_dashboard.html`
- `templates/quickevent_gallery.html`
- `templates/quickevent_pin.html`
- `templates/quickevent_workspace.html`
- `templates/seo_landing.html`
- `templates/components/guide_ad.html`
- `templates/components/policy_content.html`
- `templates/components/seo_head.html`
- `templates/components/support_form.html`
- `templates/components/tool_help.html`
- `templates/transfer/screen.html`

**Browser code and style**

- `static/css/public-info.css`
- `static/js/guide-ad.js`
- `static/js/privacy-choices.js`
- `static/js/public-info.js`
- `static/js/quickevent-face-search.js`
- `static/js/quickevent-workspace.js`
- `static/js/receive.js`
- `static/js/transfer/crypto.js`

**Verification**

- `tests/gallery.cjs`
- `tests/guide_checks.cjs`
- `tests/privacy_choices.cjs`
- `tests/public_browser.cjs`
- `tests/receive.cjs`
- `tests/test_quickevent.py`
- `tests/test_readiness.py`
- `tests/test_support.py`
- `tests/transfer_crypto.cjs`
- `tests/transfer_server.py`

**Documentation**

- `ADSENSE_COMPLIANCE_REPORT.md`
- `ADSENSE_SETUP_GUIDE.md`
- `TEST_REPORT.md`
- `PYTHONANYWHERE_DEPLOYMENT.md`
- `CHANGELOG.md`

## New project files

- `static/images/guides/report-form.webp` is a real screenshot of the blank local form. It contains no entered data.
- `tests/tool_presets.cjs` exercises the directory and checks selected modes and formats in Chrome.

## Local artifacts

- `local/backups/adsense-review-20261218-164639/` holds 142 original source, template, documentation and test files with `original.csv` listing each path and SHA-256. Earlier reports and the prior changelog are preserved in this directory.
- `local/review-shots-164639/` contains home390.png, home1366.png, guides390.png, guides1366.png, contact390.png and contact1366.png from isolated Chrome tests.
- `local/SHUBH-SHARE-20261218-review.zip` is the 181-file runtime package. SHA-256 is `7eefa92a7aa38db2885ee7036e0c1814153e335b8d793092a8fc6fa7e2dbb920`. Archive contents were verified byte for byte. Keep the previous release archive separate.

## 18 December 2026 · Local functionality review

- **FIXED AND VERIFIED** — Restored sender label compatibility, file selection management and visible session restart actions. Verified encrypted downloads in separate browser contexts.
- **FIXED AND VERIFIED** — Synchronized workspace URLs, history and headings. Added category navigation, public tool sharing and directory search using shared tool metadata.
- **FIXED AND VERIFIED** — Separated QR decoding and display errors. Corrected unchanged image size feedback and file retention during compatible conversions.
- **ALREADY WORKING AND VERIFIED** — Confirmed PDF directory links, local OCR, encrypted transfer protections and print sheet dimensions. The existing illustration, colorful icons and tool cards remain in place.
- **REQUIRES EXTERNAL CONFIGURATION** — Live Google and Drive integration and hardware checks remain outside the local run.

See [bug details](docs/reports/BUG_FIX_REPORT.md), [functional tests](docs/reports/FUNCTIONALITY_TEST_REPORT.md) and [navigation checks](docs/reports/NAVIGATION_TEST_REPORT.md). No deployment was made.
