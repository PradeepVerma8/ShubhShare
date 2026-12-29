# SHUBH SHARE refactoring report

26 December 2026. Changes are local. The existing working tree, including the earlier homepage optimization, was the baseline. No deployment, schema migration, credential change or data cleanup was performed.

## Before and after

| Metric | Before | After |
|---|---:|---:|
| Web source files in comparison | 239 | 240 |
| Python lines | 17,576 | 17,586 |
| JavaScript lines including CommonJS | 20,679 | 20,667 |
| CSS lines | 4,484 | 4,484 |
| HTML and Jinja lines | 4,099 | 4,090 |
| TypeScript lines | 202 | 202 |
| Total measured lines | 47,040 | 47,029 |
| Repeated code windows | 58 | 33 |
| Verified unused local JS functions | 1 | 0 |
| Verified unused JS imports | 2 | 0 |
| Python pins across requirement files | 40 | 40 |
| Root npm direct dependencies including dev | 8 | 8 |
| Homepage external CSS decoded / gzip bytes | 72,553 / 16,339 | 72,553 / 16,339 |
| Homepage first-party JS decoded / gzip bytes | 19,549 / 6,955 | 19,549 / 6,955 |
| Homepage cold resource entries / first-party CSS and JS requests | 11 / 3 | 11 / 3 |
| Homepage desktop cold median | 1.561 s | 0.699 s |
| Homepage desktop repeat median | 0.263 s | 0.562 s |
| Homepage phone cold median | 1.212 s | 0.811 s |
| Homepage phone repeat median | 0.767 s | 0.347 s |
| Five tool pages, median of single visits | 0.979 s | 0.747 s |
| Desktop cold server response time including transport, median TTFB | 369 ms | 161 ms |
| Paired memory consumption | Unverified | Unverified |
| Python discovery passes | 171 previously reported | 172 |
| Python discovery failures | 0 previously reported | 0 |
| Python discovery skipped | 3 | 3 |

Net reduction was 11 lines, or 0.023% of the measured source including new tests. The touched set went from 10,044 to 10,033 lines. The main benefit is reducing the number of places where behavior must stay synchronized. Repeated windows fell 43.1%. They overlap and are not independent functions.

The inventory covers first-party Python, JS, CJS, CSS, HTML and TS in the root, config, scripts, templates, static/js, static/css, static/quickevent, amplify and tests plus the service worker and offline page. It excludes generated homepage files, vendor code, dependencies, environments, deployment copies, runtime data and the separate Android project. Counts include comments and blank lines. Duplicate detection used exact whitespace-trimmed consecutive windows of six Python or CSS lines, seven JS lines or five template lines with over 115 non-indentation characters, excluding scripts, tests and infrastructure. Each repeated sequence counts once. JS went from 27 to 7, templates from 31 to 26. No qualifying exact CSS or Python windows were found. Unused counts refer to confirmed findings in the scoped analysis. Dynamic usage prevents an exhaustive dead-code count.

See [performance measurements](PERFORMANCE_COMPARISON.md) for medians, outliers, limitations and per-tool timings. See [project structure](PROJECT_STRUCTURE.md) for module responsibilities and deployment boundaries.

## Change list

| File | Change |
|---|---|
| app.py | Removed _all_seo_pages and its per-render merged dictionary. Related slugs keep guide, info, tool precedence. Reuse the private-page decision within metadata construction. Response security checks remain independent. |
| config/seo_manager.py | Reuse page registries for canonical checks, dashboard state and Google operations. Reuse one sitemap result for submission checks and path filtering. Resolve the base URL once per sitemap. No global cache added. |
| tests/test_seo_manager.py | Added regression coverage for identical sitemap results with a supplied registry, an empty registry and one origin lookup. |
| templates/components/workspace_head.html | New common SEO, theme and base CSS include. |
| templates/converter.html, templates/passport.html, templates/qr_generator.html, templates/scanner.html | Use the common include. Increment cache versions for the three changed classic tool scripts. |
| templates/seo_landing.html | Share one category icon and tone lookup between guides and the tools directory. |
| static/js/quickconvert.js | Extracted cancelPendingWork and renderPdfPage. Both render paths retain finally cleanup and their own stale-run behavior. |
| static/js/quickpassport.js | Extracted drawCutMarks for both sheet drawing paths. Unchanged geometry and drawing commands. |
| static/js/quickqr.js | Extracted scanContent using textContent. Removed the unreferenced local formatSize function. |
| static/js/qr-form.js, static/js/qr-hosted.js | Removed unused run and msg import bindings. The modules still import qr-core and keep the same side effects. |
| tests/mobile_first_load.cjs | Verify every mobile-nav rule in order in the linked homepage bundle or standalone directory CSS. Retains all scale, overflow, width and menu assertions. |
| tests/multiscan.cjs | Require the exact Download button name to distinguish it from Download All. |
| docs/CODE_REFACTORING_REPORT.md, docs/PROJECT_STRUCTURE.md, docs/PERFORMANCE_COMPARISON.md | New operating notes and measurements. |

No files were removed or moved. No public paths changed. Duplicate inline implementations were consolidated. No external function names were removed. Homepage assets were regenerated with the existing builder. Their content hashes stayed unchanged.

## Audit boundaries

The working inventory mapped Python imports and Jinja references and was checked against entry points, deployment lists, dynamic registries, browser events and offline assets. Python AST checks and TypeScript unused-local diagnostics informed manual review. Explicit Drive and SEO re-exports in google_drive.py, quickevent.py and config/seo_config.py remain for compatibility. Distinct tool formatters, dynamic CSS, vendor assets, OCR resources, optional dependencies, migrations, maintenance loops and Android integration remain where equivalence or non-use could not be established. No dependency, lockfile, database, authentication, ad placement, permission, public cache policy or service worker changes were needed.

## Deployment and rollback

1. Review only the listed changes against the existing dirty tree. Keep the earlier homepage optimization and its two generated assets. Run node scripts/build_home.cjs --check, Python unittest discovery from tests and the relevant Node browser suites. Use the existing version-locked environment.
2. Stage the same Flask entry point and server configuration. Include templates/components/workspace_head.html and the modified scripts together. For the existing EC2 profile build with docker compose -f compose.ec2.yml build app. Retain a tag for the previous image. After staging checks and draining active transfers, the existing app-only release command is docker compose -f compose.ec2.yml up -d --no-deps app. No schema migration is required.
3. Verify representative HTML, gzip, cache policy, tool exports, login redirects, sitemap and private responses in staging. Follow the existing release procedure for other hosting profiles. Do not deploy the working directory as a whole.
4. Roll back a release by restoring the previous image. For the current checkout, pre-edit copies are under %TEMP%\ssref26\backup. The following PowerShell check was run successfully. Only run the second command for a deliberate rollback. The patch reverses changes to the fifteen pre-existing files. Afterwards remove the new workspace_head.html and the three new documents only if still unchanged and no longer needed. Keep earlier edits intact. Preserve the backup elsewhere before temporary storage is cleared.

~~~powershell
git apply --check "$env:TEMP\ssref26\rollback.patch"
git apply "$env:TEMP\ssref26\rollback.patch"
~~~

## Verification results

- Python discovery ran 175 tests. 172 passed and three skipped for missing disposable PostgreSQL fixtures. The separate 12-test SEO suite passed after the final origin change. The optional 1 GiB loopback test verified 1,073,741,897 bytes across 257 encrypted parts and cleanup.
- All 38 Node test entry points passed across the initial run and reruns. The initial batch returned 34 successes and four failures. The mobile test assumed a standalone stylesheet despite existing bundling. The MultiScan locator matched both Download and Download All. Both tests passed with the more precise assertions described above. The batch log occupied the required empty QR download directory. A separate clean run passed and decode_qr.py independently verified 36 payloads. The recovery suite reported ERR_NO_BUFFER_SPACE loading an unchanged transfer script during concurrent testing. It passed in isolation without changing the test or transfer code.
- Coverage included icons, search, translated labels, favorites, recents, 63 directory entries, 58 workspaces across 11 widths, mobile menus, privacy, guide filtering, SEO and the admin dashboard. The offline suite checked the service worker and cache contents. All eight homepage screenshot pairs matched byte for byte at 1440, 1280, 768 and 390 pixels in both themes. Six rendered pages matched the saved templates after normalizing whitespace between tags and the three script cache versions. These were scanner, converter, passport, QR generator, guides and All Tools.
- Synthetic transfers covered six-digit and QR pairing, upload and download, progress, retries, reconnect, expiry, limits, PIN and cleanup. QuickEvent coverage used local fixtures. Tool checks included PDF compression and exports, OCR, image and passport outputs, background segmentation, hosted QR, GPS and UPI, forms and analytics-related backend paths.
- Security checks covered signed-out and owner boundaries, private cache behavior, browser transfer safeguards, missing sessions, invalid inputs and HTTP upgrade behavior. No deliberate changes were made to authentication, rate limits, storage or permissions. This is regression coverage, not a production security certification.
- Remaining gaps include production OAuth and Drive accounts, real ads, physical camera and Android WebView behavior, disposable PostgreSQL, field performance and exhaustive visual equivalence outside the tested views. Existing test-only Playwright and QR decoder resources were used outside the project. No project dependency was added.
