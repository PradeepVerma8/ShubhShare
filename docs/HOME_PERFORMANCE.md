# SHUBH SHARE homepage performance audit

26 December 2026. Local changes only. Production still serves older tool-search and mobile-nav versions.

## What delayed the page

In a fresh Chrome profile the live homepage took 10.316 s to reach load, including 293 ms to first byte. FCP was 972 ms. Every first-party script and stylesheet finished by 1.131 s. The banner WebP finished at 2.043 s. AdSense implementation JS finished at 2.361 s, followed by ad iframe and ad requests at 5.348 and 5.533 s. LCP was 8.432 s. A Google configuration request ended after load. Ad requests finished within 45 ms of load in several other runs. Third-party work is a substantial variable delay. Top-frame resource timing cannot attribute every remaining gap or establish which element caused the late paint. The original 9.52 s observation cannot be traced retrospectively.

Live TTFB stayed below 300 ms across ten navigations. A separate curl request measured 408 ms. No evidence of server sleep in these samples. No worker restart or hosting change was performed. The first local navigation includes first-request work but excludes fixture startup. Browser cache clearing leaves the server running.

The live site sent 84,062 bytes of CSS and 33,524 bytes of first-party JS without compression. A separate compressed curl request confirmed identity CSS with Vary and no Content-Encoding. Six blocking stylesheets, synchronous external theme setup and deferred scripts competed for connections. The local Werkzeug fixture already compressed them. Flask's file lookup missed Gunicorn's filelike wrapper, consistent with the EC2 launch command and the live headers. Verify the deployed wrapper and proxy before attributing the live result entirely to Gunicorn.

## Measurements

Chrome Navigation Timing loadEventEnd in milliseconds, median / worst of five each. Each series started in a fresh profile. Each cold navigation cleared HTTP cache and was followed by a warm visit. Cookies, connections and service worker state can survive within a series. Local HTTPS fixture intercepts the advertising loader and blocks external hosts. Desktop was 1440 x 850. Phone was a 390 x 850 viewport with 100 ms latency, 500,000 B/s down and 200,000 B/s up, without CPU throttling. Screenshots used disabled HTTP cache. Host contention and first-request outliers make these small samples directional.

| Setting | Cold before | Cold after | Warm before | Warm after |
|---|---:|---:|---:|---:|
| Live desktop | 3138 / 10316 | undeployed | 3555 / 6414 | undeployed |
| Local desktop | 1264 / 5675 | 802 / 4594 | 290 / 2109 | 377 / 1000 |
| Local phone | 2524 / 3211 | 760 / 1553 | 580 / 1627 | 441 / 2401 |

| Cold medians in ms | TTFB | FCP | LCP | CLS |
|---|---:|---:|---:|---:|
| Live | 182 | 1356 | 1640 | 0 |
| Desktop before | 100 | 788 | 1440 | 0 |
| Desktop after | 156 | 552 | 700 | 0 |
| Phone before | 197 | 1344 | 1860 | 0 |
| Phone after | 108 | 532 | 828 | 0 |

Paint observers sampled 500 ms after fixture navigation returned. Desktop after has four valid cold paints. Late paints may be missed. No field INP, standardized TBT or Lighthouse score was obtained. Lighthouse was unavailable. The first optimized desktop navigation still showed 1128 ms of cumulative long-task time over the 50 ms threshold. Warm desktop median regressed 87 ms. The slowest optimized warm phone visit spent 2081 ms waiting for the first byte. No production speedup or universal two-second result is established.

| Local external resources | Before | After |
|---|---:|---:|
| CSS decoded / gzip bytes | 86705 / 22643 | 72553 / 16339 |
| First-party JS decoded / gzip bytes | 34257 / 10935 | 19549 / 6955 |
| First-party CSS and JS requests on cold desktop | 12 | 3 |
| Median cold resource entries excluding document | 20 | 11 |
| Median warm resource entries excluding document | 19 | 10 |

Resource entries include cache hits and the intercepted ad request. Median local cold entries with positive transfer size fell from 16 to 7. About 1.1 KB of minified theme code moved into HTML and is excluded from external JS totals. Live cold median was 25 resource entries including ads.

## Implementation and boundaries

- scripts/build_home.cjs uses the existing esbuild dependency. It creates templates/components/home_assets.html, static/css/home.b485acb4ecf7befd.css and static/js/home.9d4a2a4ec4a98312.js. The inputs remain authoritative. Regenerate after any source change. CSS keeps original order and relative paths. Classic scripts remain ordered and deferred. The small theme bootstrap runs immediately to avoid theme flashing.
- templates/home.html includes the generated head. templates/components/site_nav.html and templates/components/site_footer.html skip duplicate scripts on home only. Other pages keep their original scripts.
- app.py recognizes the Gunicorn wrapper for eligible static gzip responses and grants one-year immutable caching only to hashed homepage CSS and JS. tests/test_home_assets.py covers hashes, gzip, weak validators, conditional requests, ranges and cache boundaries. Existing HTML no-store, CSP, cookies, permissions and private routes remain in place.
- The homepage renders the tool registry. SEO configuration already uses Flask request storage. No homepage Drive, OAuth, PDF, QR, camera or OCR network fetch appeared. The existing analytics placement is guide-specific. No changes to consent, official advertising, worker count, background cleanup, authentication, database or API behavior.
- Inter already uses preload and swap. Banner images already have dimensions and lazy loading. The 137,918-byte WebP remains the largest first-party download. No recompression or changes to icons or animation. Existing service worker caches a restricted offline asset list and fetches public navigations from the network. New bundles use HTTP caching outside that list. No Brotli encoder was added to the production stack.

## Release and rollback

1. Review unrelated local changes separately. Run node scripts/build_home.cjs and node scripts/build_home.cjs --check with the locked dependencies. Include the generated files in the same release as the templates. Keep previous hashed files available during rollout.
2. Test in staging with the existing production environment. For the repository EC2 profile run docker compose -f compose.ec2.yml build app and then docker compose -f compose.ec2.yml up -d --no-deps app in an approved window with active transfers drained. Keep the prior image tagged for rollback. No database migration or nginx change is required.
3. Check a GET with curl.exe -sS -H "Accept-Encoding: gzip" -D - -o NUL https://shubhshare.online/static/css/home.b485acb4ecf7befd.css and repeat for the JS path. Expect gzip, Vary, immutable and a weak ETag. Check HTML remains no-store. If identity persists, check that the proxy forwards Accept-Encoding and that the running image contains the wrapper change. Keep one compression layer. Repeat cold/warm traces with real ads and inspect iframe timing, late LCP and main-thread events before changing hosting capacity.
4. Roll back by redeploying the previous application image and matching templates together. For this workspace the pre-edit copies of app.py, home.html, site_nav.html and site_footer.html are in %TEMP%\ssperf26. Compare them with the current files before restoring the corresponding paths. Remove only the newly generated assets, include, build script, test and this report if reverting the entire patch. Avoid resetting the dirty working tree.

## Evidence and verification

[Individual Chrome measurements](home-performance.csv) include all 50 navigations. Missing paint values are blank. The encoded columns represent resource body size even for cache hits. Positive transfer counts exclude cross-origin resources that hide their sizes. The local first HTML payload grew from 18,719 to 19,137 compressed bytes. Subsequent session responses retained the existing compression exclusion and measured 136,399 and 136,935 bytes respectively.

The temporary audit folder %TEMP%\ssperf26 contains raw timing logs, paired screenshots and a rollback.patch for just the four pre-existing source files. From the repository root in PowerShell, use the following while the temporary files remain available. The check passed against the completed edits. Run the second command only for an intentional rollback.

~~~powershell
git apply --check "$env:TEMP\ssperf26\rollback.patch"
git apply "$env:TEMP\ssperf26\rollback.patch"
~~~

- All six before/after homepage PNG pairs had identical SHA-256 hashes at 1440, 768 and 390 pixels in dark and light themes. No new browser errors were reported by the timing harness.
- The generated-asset check, icons.cjs, discovery.cjs, offline.cjs and image_outputs.cjs passed. Coverage includes keyboard search, Hindi labels, categories, favorites, recent tools, 110 responsive layouts, offline navigation and cache contents, image conversion, resizing, PDF output and passport dimensions.
- No real account login, live Drive writes, physical camera, physical Android WebView, production worker restart or paid service was used. A controlled staging check with those devices and authorized test accounts remains appropriate before release.
- Python unittest discovery ran 174 tests in 406.6 seconds with 171 passes, three skips and zero failures. The suite includes public and private page boundaries, QuickEvent and simulated Drive, QR, support, transfer expiry and cleanup.
- paired_transfer.cjs passed synthetic file transfers, multi-file batches, cancellation, resend and reconnect. local_tools.cjs passed PDF merge, split, compression, ZIP and QR exports. navigation.cjs passed across 15 pages, ten widths and both themes.
