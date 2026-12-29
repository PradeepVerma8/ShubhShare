# Final optimization and staging review

This pass started from the previous refactor, including the existing uncommitted files. The earlier reports and 50 individual measurements in home-performance.csv are historical evidence. The comparison in this report uses a new baseline. No deployment, hosting setting, OAuth scope, credential, production data or native Android file was changed.

## Implementation

| Scope | Status | Evidence and changes |
|---|---|---|
| Public homepage rendering | FIXED | Profiling ten warm Flask requests showed 61 tool cards per request. Their two Jinja loops accounted for 210 ms of 453 ms cumulative homepage time in the initial profile. app.py now caches only the two rendered public card fragments in one bounded entry per worker. templates/components/home_tools.html owns the translated label macro used by templates/home.html. Template identity invalidates the entry when Jinja reloads either card or icon template. Restart workers after registry changes. |
| Repeated page work | PASSED | Full page rendering, SEO settings, private and query responses, navigation, consent and sessions remain request-specific. tests/test_home_assets.py verifies reuse across clients, fragment count and private headers. The homepage bundler and fingerprints are unchanged. |
| PDF and image resources | FIXED | static/js/quickconvert.js registers a PDF with the existing disposal path before checking the page limit. It also shares selection preview clearing. static/js/quickpassport.js releases edited canvases in a shared finally path and samples borders without allocating coordinate pairs for each step. templates/converter.html and templates/passport.html increment the script versions. tests/local_tools.cjs verifies that the rejected 251-page document releases its worker. |
| Test isolation | FIXED | scripts/run_node_suites.py separates every round, output log, screenshot folder and QR download directory. tests/transfer_browser.cjs uses event notifications instead of 50 ms load polling with the same deadline. tests/transfer_server.py supports connection reuse for bodyless static GETs in the shared test fixture. Flask and wire checks still run on every request. The production WSGI server is untouched. |
| PostgreSQL | FIXED | scripts/check_postgres.py provisions a fresh loopback PostgreSQL cluster and separate databases without consuming production database configuration. Three formerly skipped integration tests passed. |
| Documentation | PASSED | PROJECT_STRUCTURE.md, PERFORMANCE_COMPARISON.md, TEST_RESULTS.md, DEPLOYMENT_CHECKLIST.md and this report document the audit, evidence, test prerequisites and release boundaries. |

No files were deleted or moved. No optional packages, public assets, APIs, routing tables, telemetry, PWA update logic or validation rules were removed. The two additional source files are development scripts. They do not add runtime dependencies to the web application.

## Inventory

| Metric | Before | After |
|---|---:|---:|
| Web source files | 240 | 242 |
| Measured source lines | 47,029 | 47,236 |
| Python lines including tests and scripts | 17,586 | 17,758 |
| JS including CommonJS | 20,667 | 20,701 |
| CSS / HTML / TypeScript | 4484 / 4090 / 202 | 4484 / 4091 / 202 |
| Repeated windows | 33 | 22 |
| Application Python functions / named JS declarations / Jinja macros | 412 / 649 / 28 | 413 / 652 / 28 |
| Confirmed unused dependencies | 0 identified | 0 identified |
| Python tests passed / skipped | 172 / 3 previously | 176 / 0 |
| PostgreSQL integration tests passed | 0 run previously | 3 |
| Homepage screenshot pairs | 16 references | 16 matched |

Counts follow the previous first-party scope, excluding generated bundles, caches, vendor code, deployment copies, private data and the Android prototype. Function counts are structural indicators, not a claim that every declaration is reusable. The four new application helpers are _public_tool_cards, clearSelectionPreview, encodeEditedCanvas and sampleBorder. There was no evidence supporting removal of an installed dependency. Optional and transitive dependency usage cannot be ruled out by static analysis alone.

## Complete duplication review

Each row counts overlapping repeated windows from the earlier method, once per distinct sequence. A window spans five HTML, six Python or CSS, or seven JS lines, with line edges trimmed and more than 115 characters. The groups below account for all 33 original windows. No Python or CSS windows met this threshold. Generated and third-party content is excluded.

| Files or group | Before | After | Classification and reason |
|---|---:|---:|---|
| quickconvert.js | 4 | 0 | Safe to consolidate. Both reset paths clear the same selection controls. |
| quickpassport.js | 3 | 0 | Safe to consolidate. Shared canvas disposal and border arithmetic preserve ordering and separate output messages. |
| converter and passport | 1 | 1 | Intentional. The document shell precedes different stylesheet order and versions. The common workspace include already exists. |
| converter and scanner | 1 | 1 | Compatibility. Footer, platform and mobile CSS order is significant. |
| home and how_it_works | 5 | 1 | Four windows ceased matching when the translated label macro moved. The remaining document and font preload prefix is intentional. The two pages have different asset delivery. |
| QuickEvent public, gallery and PIN | 1 | 1 | Compatibility. The calendar icon and public shell diverge into page-specific heads. |
| Admin, admin login, dashboard, photographer and photographer login | 2 | 2 | Compatibility. Early theme setup and subsequent stylesheet versions diverge. |
| Admin, admin login and photographer login | 1 | 1 | Intentional. Short shared style prefix with separate navigation needs. |
| Admin, both login pages and PIN | 2 | 2 | Compatibility. Preserve the original style and script cascade. |
| Admin, photographer login and PIN | 1 | 1 | Intentional. Short common head suffix before different forms. |
| Admin and photographer login | 1 | 1 | Security-sensitive boundary. Keep the role-specific shells independent. |
| Drive setup, error and recovery | 1 | 1 | Compatibility. Recovery has different styles and theme initialization. |
| Drive setup and error | 6 | 6 | Uncertain benefit. Small standalone fallback pages share a shell but need independent content and error controls. A wrapper would couple the error path to provisioning. |
| Drive setup, error and photographer login | 2 | 2 | Intentional. Static card opening tags precede unrelated access and recovery actions. |
| Gallery and PIN | 2 | 2 | Security-sensitive boundary. Shared header order precedes separate guest authorization states. |

The reduction is 11 of 33 windows. Seven were removed through JS consolidation. The other four reflect template organization. The inventory found no byte-identical file pair in the scanned public assets and application folders. Avoid deleting dynamically referenced icons, optional tool libraries or the release copy based on text search alone.

## Operational scope

See [measured comparisons](PERFORMANCE_COMPARISON.md), [test outcomes](TEST_RESULTS.md), [project structure](PROJECT_STRUCTURE.md) and [release steps](DEPLOYMENT_CHECKLIST.md). The cache removes repeated public Jinja work at the cost of retaining two strings per active worker. Do not cache whole HTML pages, sessions, CSRF tokens, transfer bodies or private API responses. No evidence from these tests warrants changing worker counts, cleanup schedules or production proxy settings.

## Staging decision and comparison

**REQUIRES EXTERNAL SETUP** for production approval. The latest full browser round and database-enabled Python suite passed. Staging verification is appropriate. Do not certify production performance from these local tests. Lighthouse targets, native WebView handling and live provider behavior remain open.

| Sequential metric | Baseline | Candidate |
|---|---:|---:|
| Desktop first / repeat median | 327 / 169 ms | 331 / 150 ms |
| Phone first / repeat median | 504 / 185 ms | 448 / 168 ms |
| Median of five single tool visits | 682 ms | 843 ms |
| Cold resources excluding HTML / first-party CSS and JS | 11 / 3 | 11 / 3 |
| Gzip external CSS and JS on home | 23,294 bytes | 23,294 bytes |
| Fixture startup | 2.793 s | 2.693 s |
| Initial process RSS | 68,263,936 bytes | 67,796,992 bytes |
| Peak working set | 70,737,920 bytes | 71,589,888 bytes |
| Idle CPU / median process CPU per 40 requests | 0% / 375 ms | 0% / 328 ms |
| Lighthouse performance / accessibility | 60 / 100 | 53 / 100 |
| Lighthouse best practices / SEO | 96 / 66 | 96 / 66 |
| Node first attempts | 34/38 in previous report | 37/38, 37/38, 38/38 |

The previous desktop repeat slowdown was not reproducible across the two comparisons. Both pairs and all outliers are covered in the linked report. Median CPU time decreased while peak memory increased by 851,968 bytes. The homepage asset payload is unchanged. The converter and passport JS sources shrank by 551 and 181 bytes. With Flask-level gzip the converter decreased by 13 bytes and passport increased by 40 bytes. The latter keeps explicit canvas release and removes repeated coordinate array allocations. No extra requests or homepage script bytes were introduced.

## Rollback

The pre-edit copies are under %TEMP%\ssfinal26\backup on this machine. Save the patch outside temporary storage before cleanup. The patch covers this pass only, including the five newly created files. It preserves the already modified source, earlier reports and homepage optimization. Run the check from the repository root before any intentional rollback. Review conflicts manually if files have since changed. The second command actually reverts this pass.

~~~powershell
git apply --check "$env:TEMP\ssfinal26\rollback.patch"
git apply "$env:TEMP\ssfinal26\rollback.patch"
~~~

For staging or production restore the previous application image with its matching templates and static files. See the deployment checklist. No schema rollback is required.
