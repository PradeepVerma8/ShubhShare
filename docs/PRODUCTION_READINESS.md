# Production readiness

27 December 2026 · SHUBH SHARE

**UNVERIFIED for production.** No deployment, GitHub push, cloud provisioning, paid activation or configuration change was made. The live service still serves its own build. Homepage performance is below 90 even though the indexable SEO run passed. The measured differences do not guarantee a production speedup.

## Release evidence

- **PASSED** Two post-change complete Python discoveries with a disposable PostgreSQL server ran 180 tests each, including the three PostgreSQL integrations. The last run followed the final template changes. Isolated ownership, recovery, authentication, cleanup, AWS configuration checks and the no-open-connection check passed. The separate large-transfer test verified 1,073,741,897 bytes across 257 encrypted parts and deletion.
- **FAILED → FIXED** The first standalone icon test found the inline theme initializer blocked by the transfer CSP. The external same-origin script was restored. `node tests/icons.cjs` passed on retest, in each full round and after the final templates. A new test checks that session.js remains first and the transfer CSP stays restrictive.
- **PASSED** [Each Node execution](../reports/speed-20261227/node-suites.csv) ran in a fresh process. Rounds one, two and three each passed 38/38, including navigation and workspace flows on their first attempts in the runner. Independently decoding outputs from each round matched 36/36, for 108/108 across PNG, JPEG, SVG, PDF and bulk exports. No assertions were weakened.
- **PASSED** After the final template-only changes, seven suites ran again — icons, mobile first load, tool presets, navigation, discovery, workflow accessibility and workspace flows. The 114 full-round results precede those final refinements. The final paired screenshot check matched 92/92 exactly. See the [visual report](VISUAL_REGRESSION_REPORT.md).
- **PASSED** Synthetic samples covered PDF compression, text and links, a real OCR pass, worker release, reopened passport images and print sheets, QR export and rescan, transfer integrity and expiration, error states and the offline service worker. The 35 × 45 mm passport example reopened at 413 × 531 pixels. A MultiScan run verified real expiry after 120 seconds. The live transfer suite verified ten follow-up downloads. Provider integrations used controlled test accounts or doubles.
- **FAILED** The primary performance target remains open. See [the comparison and root causes](LIGHTHOUSE_PERFORMANCE_REPORT.md), [individual routes](ALL_TOOLS_SPEED_REPORT.md) and [indexability](TECHNICAL_SEO_AUDIT.md).
- **EXTERNAL LIMITATION** The browser lab kept third parties offline. Live AdSense timings were measured separately. Physical Android, native WebView, real OAuth consent, private Drive accounts, live ads/analytics reporting, real user INP and production TLS/CDN latency after these edits are **UNVERIFIED**. Production rollout and Search Console submission were **SKIPPED**.

## Server, assets and caching

**PASSED** `node scripts/build_home.cjs --check` verifies generated CSS, JavaScript and both template manifests. Existing esbuild settings preserve comments required by vendor licenses. The original public card cache and request-scoped SEO configuration remain intact. Profiling found Jinja rendering, navigation and request-scoped SEO reads on the homepage. No cross-request caching of settings or rendered HTML was introduced.

The original three 40-request batches measured median process CPU of 391 ms → 422 ms and peak working sets of 68.36 MiB → 67.85 MiB. The final back-to-back isolated repeat measured 328 ms → 422 ms and 68.39 MiB → 68.11 MiB. Each batch requested home, All Tools, converter and sitemap ten times with gzip accepted after warm-up. CPU increased in both comparisons. Gzip for additional HTML now trades response preparation for reduced network bytes. These numbers measure a local Python process running the test fixture. Production concurrency and leak behavior remain **UNVERIFIED**.

**PASSED** Asset delivery tests covered content hashes, gzip, ETag validation, 304, range reads, and a Gunicorn-style wrapper. The [delivery sweep](../reports/speed-20261227/asset-delivery.csv) validated all 15 new hashed files including both Last-Modified and ETag 304s and 206 range reads. In the isolated anonymous page sweep, 79 responses were gzip-compressed. None of these had a Set-Cookie header or an HTML tag containing a CSRF field, nonce, password field or access token. Only fingerprinted CSS and JS use the new long lifetime. Ordinary files keep short freshness and vendor/QuickEvent media keep the existing week policy. The service worker still holds only the offline page, public icons and font. It does not serve these tool bundles or private HTML from its cache. Retain previous hashed files while old HTML could still refer to them. Uploaded and encrypted data, private sessions, QR tokens, auth and API responses must stay outside shared caches.

## Before any authorized release

1. Rebuild with `node scripts/build_home.cjs` using the existing build environment, run `node scripts/build_home.cjs --check` and review the manifests with their bundled files. Release templates and assets together and retain the previous set. No schema or service worker version change is required for this source change.
2. On private staging retain authentication and noindex, use a clean cache, and check quick access, search, translations, history, touch, theme, forms, tool modes, camera permissions, QR, transfer, offline/update behavior and real device navigation. Check the console for CSP or failed scripts and test range, 304, gzip and hash changes after reload.
3. Repeat the five-run mobile and desktop measurements on a dedicated machine against the same staging origin. Run a separately identified approved test with normal consent and third-party connectivity. Follow the long tasks and CSS/font dependency chain. Verify that introducing the preload has not caused duplicate font transfers.
4. **UNVERIFIED** Evaluate static Brotli delivery, HTTP/2 or HTTP/3, TLS reuse and CDN caching at the edge for hashed public assets. Keep Content-Encoding, Vary, validators and ranges correct. Avoid compression twice. Do not share-cache pages or private routes. Profile worker concurrency, memory, PostgreSQL round trips and origin latency under realistic load before changing infrastructure. No hosting, AWS or Brotli setting was changed.
5. If deployed later, confirm the HTTPS origin, public metadata, redirects, robots and sitemap against the [SEO gates](TECHNICAL_SEO_AUDIT.md). Verify noindex and access controls on sensitive URLs. Test ad verification, consent and analytics in the correct environment without interacting with ads. Monitor 4xx/5xx, resource errors, transfer completion, p75 LCP, CLS and INP, with an approved privacy-preserving source of field data. Roll back if accessibility, authorization, visuals or processing regress.

## Rollback from the project root

**PASSED** The rollback was generated against the pre-edit working tree, including previously uncommitted contents. It is already oriented toward the old version. Check that no intervening edits need merging before applying.

```powershell
git apply --check reports/speed-20261227/rollback.patch
git apply reports/speed-20261227/rollback.patch
node scripts/build_home.cjs --check
```

Stop if the check fails. Use the [file hashes](../reports/speed-20261227/source-changes.json) to identify overlapping changes and merge those separately. The patch restores the touched sources and removes only this pass's newly generated build files. The prior hashed files were retained. New documentation and audit evidence stay on disk for reference. The pre-edit backup in the temporary audit directory is an additional local copy. No broad Git restore, reset or cleanup is needed.

## Changed files

| Path | Purpose |
|---|---|
| `templates/home.html` | Discover the mobile LCP background in the head. |
| `templates/components/QuickEventBanner.html` | Promote the desktop photo and preserve accurate QR image dimensions. |
| `static/js/home-classic.js` | Batch favorite buttons, delegate clicks, avoid duplicate list updates and retain label SVGs. |
| `static/js/tool-search.js` | Precompute name keys and preserve the initial directory order without a hide/reinsert cycle. |
| `scripts/build_home.cjs` | Use the existing minifier for ordered page families and generated template manifests. |
| `templates/components/workspace_head.html` | Load the page-specific style and deferred dependencies in order, preloading Inter on the three families with measured shifts. |
| `templates/converter.html` | Select converter assets once for all image and PDF modes. |
| `templates/passport.html` | Select the passport assets and expose the parent tablist semantics. |
| `templates/scanner.html` | Select scanner assets and preserve optional processing libraries. |
| `templates/qr_generator.html` | Select QR generator assets and provide image semantics on the named preview. |
| `templates/quickevent.html` | Use the landing-page CSS and existing theme initializer. |
| `templates/how_it_works.html` | Load ordered styles and correct the skipped subsection heading. |
| `static/css/home-classic.css` | Keep the corrected How it works H2 visually identical to the previous subsection. |
| `templates/transfer/screen.html` | Bundle common styles and keep the external theme under the strict transfer CSP. |
| `templates/qr_studio.html` | Reuse ordered QR styling without changing studio module selection. |
| `templates/seo_landing.html` | Use shared public styles and the fingerprinted directory search script. |
| `app.py` | Skip duplicate alias decoration, reuse the resolved origin in breadcrumbs, guard anonymous HTML gzip and recognize fingerprinted bundles. |
| `tests/test_home_assets.py` | Add four delivery, privacy, metadata and transfer CSP regressions. |
| `templates/components/tool_intro.html` | Apply the compact panel state before rendering the instruction list. |
| `templates/components/home_assets.html` | Generated references for the new homepage CSS and JS. |
| `templates/components/tool_assets.html` | Generated styles, scripts and theme macro for the tool templates. |
| `static/css/tools-converter.ed3528f6ec427fe1.css` | Generated minified stylesheet in original cascade order. |
| `static/css/tools-event.f10441d7fdcb753a.css` | Generated minified stylesheet in original cascade order. |
| `static/css/tools-how.7ddb453e7f365d30.css` | Generated minified stylesheet in original cascade order. |
| `static/css/tools-passport.f09bc890dcbc0801.css` | Generated minified stylesheet in original cascade order. |
| `static/css/tools-public.d31551a276c20364.css` | Generated minified stylesheet in original cascade order. |
| `static/css/tools-qr.c5767b8248ea079d.css` | Generated minified stylesheet in original cascade order. |
| `static/css/tools-scanner.bfd02c243822c1ce.css` | Generated minified stylesheet in original cascade order. |
| `static/css/tools-transfer.ded3d88e3834ddd1.css` | Generated minified stylesheet in original cascade order. |
| `static/js/tools-converter.6ce7d67c14917ba5.js` | Generated minified classic client in dependency order. |
| `static/js/tools-directory.4d2c853dd942ee64.js` | Generated minified classic client in dependency order. |
| `static/js/tools-passport.8a0eaeb973999703.js` | Generated minified classic client in dependency order. |
| `static/js/tools-qr.e6c7c04a142edcd5.js` | Generated minified classic client in dependency order. |
| `static/js/tools-scanner.5be5df8941ed68c9.js` | Generated minified classic client in dependency order. |
| `static/css/home.210cb0f70d937927.css` | Generated minified stylesheet in original cascade order. |
| `static/js/home.de10d5e2b9aa8866.js` | Generated minified classic client in dependency order. |

The six new documents are this report, [Lighthouse](LIGHTHOUSE_PERFORMANCE_REPORT.md), [technical SEO](TECHNICAL_SEO_AUDIT.md), [all tools](ALL_TOOLS_SPEED_REPORT.md), [visual checks](VISUAL_REGRESSION_REPORT.md) and the [CSV](all-tools-performance.csv). Audit evidence, CSV indexes, comparisons and the rollback patch are in [reports/speed-20261227](../reports/speed-20261227/). The repository ignores the top-level reports directory, so retain that folder locally with this work. It is outside the application runtime and was not added to version control.
