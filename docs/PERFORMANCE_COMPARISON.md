# Final measurements, 26-27 December 2026

The earlier report follows below for historical comparison. No production changes were made. This audit used two fresh comparisons. The first was taken during development on a variably loaded Windows host. The second used separate baseline and candidate source snapshots sequentially after the other suites ended, with the same original test server and Chrome driver for both. Keep both comparisons when interpreting variability.

## Desktop repeat investigation

Each comparison used one fresh Chrome profile per phase, five cache clears per viewport and two cache-enabled navigations after each cold navigation. This gives ten warm observations per phase and viewport in each comparison. It does not force a worker restart between requests. HTTP cache clearing can leave service worker, connection, cookie and server state intact. The local fixture intercepts the advertising loader, uses an isolated HTTPS server, blocks external hosts and waits for fonts. Measurements use Navigation Timing loadEventEnd. Desktop was 1440 x 850 and phone was 390 x 850 with 100 ms latency, 500,000 B/s down and 200,000 B/s up. No CPU throttling for these navigations.

| Metric in ms | Initial baseline | Initial candidate | Sequential baseline | Sequential candidate |
|---|---:|---:|---:|---:|
| Desktop first load, median | 1011 | 869 | 327 | 331 |
| Desktop repeat, median | 350 | 336 | 169 | 150 |
| Desktop repeat, worst | 1510 | 825 | 899 | 407 |
| Phone first load, median | 665 | 881 | 504 | 448 |
| Phone repeat, median | 255 | 295 | 185 | 168 |
| Desktop cold TTFB, median | 205 | 248 | 50 | 39 |
| Desktop warm TTFB, median | 179 | 73 | 41 | 35 |
| Five tool visits, median | 668 | 706 | 682 | 843 |

Sequential desktop warm samples in order, rounded to ms

- Baseline 899, 175, 166, 144, 252, 172, 165, 140, 152, 203
- Candidate 407, 200, 143, 151, 169, 139, 227, 142, 144, 149

The earlier 263 to 562 ms increase was not reproduced as a repeatable change. Both new comparisons have a modestly lower candidate median. The shift between testing periods is much larger than the paired difference. The 300 ms target was met only in the sequential medians. The warm HTML still travels over the network. Complete session-bearing responses keep their existing no-store and compression restrictions. Median warm resource entries with positive transfer size excluding the document remained one. There was no evidence of a duplicate tool API, ad loader, theme initializer, font or stylesheet causing the historical increase.

## Sequential browser results

Times in ms. Paint observers sampled about 500 ms after navigation readiness. One desktop cold baseline had no LCP reading and was omitted from LCP medians.

| Visit | Load median / worst before | Load median / worst after | FCP median before / after | LCP median before / after |
|---|---:|---:|---:|---:|
| Desktop cold | 327 / 1522 | 331 / 1083 | 274 / 252 | 460 / 452 |
| Desktop warm | 169 / 899 | 150 / 407 | 218 / 222 | 232 / 222 |
| Phone cold | 504 / 725 | 448 / 467 | 464 / 404 | 540 / 484 |
| Phone warm | 185 / 267 | 168 / 239 | 238 / 220 | 238 / 220 |

Observed median CLS stayed zero. Resource Timing reported 11 cold and 10 warm entries excluding the document. With the document, summed median transferSize was 302,958 to 302,954 bytes cold and 138,243 to 138,239 bytes warm. Entries include cache hits and the local ad stub. Sizes are browser-reported counts and can exclude opaque cross-origin bytes. First-party external CSS and JS stayed at three requests and 23,294 gzip bytes. The HTML whitespace change accounts for a small payload difference. No resource in these homepage samples reported an HTTP error.

| Single desktop tool visits in ms | Baseline | Candidate |
|---|---:|---:|
| /all-tools | 682 | 843 |
| /converter | 868 | 1014 |
| /scanner | 420 | 477 |
| /passport | 449 | 640 |
| /qr-generator | 770 | 914 |

The candidate tool samples were slower. The converter slightly exceeded one second. These isolated visits do not establish a general tool regression. No request was added by the extracted helpers.

## Resource measurements

Separate processes imported the isolated Flask PublicSite fixture and initialized a synthetic SQLite database. Startup excludes interpreter startup and includes fixture initialization. Each process warmed four routes, then made three batches of 40 requests each, ten GETs per route for /, /all-tools, /converter and /sitemap.xml, with gzip accepted. The process CPU timer includes all threads. Peak working set is the process high-water mark at workload end. Idle CPU measures three seconds before workload execution, expressed as a percentage of one logical core. These are lab samples and exclude production Gunicorn and real provider traffic.

| Metric | Sequential baseline | Sequential candidate |
|---|---:|---:|
| Flask fixture startup | 2.793 s | 2.693 s |
| Initial resident bytes | 68,263,936 | 67,796,992 |
| Peak working set bytes | 70,737,920 | 71,589,888 |
| Idle CPU | 0.0% | 0.0% |
| Median CPU time per 40 requests | 375 ms | 328 ms |
| Median wall time per 40 requests | 466 ms | 384 ms |
| Profiled Python calls for ten warm homepage requests | 303,442 | 151,592 |
| Desktop warm median browser JS heap bytes | 4,606,385 | 4,606,343 |
| Phone warm median browser JS heap bytes | 1,535,442 | 1,813,329 |

The earlier loaded-host sample recorded 4.646 to 8.326 s startup, 66,859,008 to 66,093,056 initial resident bytes, 70,668,288 to 71,208,960 peak bytes and 0.50% to 0% idle CPU. Median CPU time fell from 344 to 328 ms. Both comparisons show higher peak RAM. The cache trades bounded retained markup for less repeated rendering. No general memory reduction is established. Browser performance.memory is an approximate Chromium reading. A single synthetic workload does not rule out leaks. The PDF worker disposal test provides direct lifecycle evidence.

## Lighthouse and third parties

Lighthouse 13.9.1 used the mobile default simulation against the private local fixture. Its local resolver blocked the external ad host. Lighthouse did not use the measurement harness ad stub. Each pass recorded a resolution error for the same official ad script. The noindex meta tag and HTTP header are intentional for this fixture. No advertising or SEO settings were changed to raise the scores.

| Metric | Initial baseline | Initial candidate | Sequential baseline | Sequential candidate |
|---|---:|---:|---:|---:|
| Performance | 87 | 33 | 60 | 53 |
| Accessibility | 100 | 100 | 100 | 100 |
| Best Practices | 96 | 96 | 96 | 96 |
| SEO | 66 | 66 | 66 | 66 |
| FCP ms | 1310 | 4140 | 1686 | 1894 |
| LCP ms | 2350 | 6338 | 2595 | 3362 |
| CLS | 0 | 0 | 0 | 0 |
| TBT ms | 226 | 1750 | 7813 | 7874 |
| Server response audit ms | 527 | 1819 | 250 | 241 |
| Transferred bytes | 238553 | 238554 | 238552 | 238556 |
| Network records | 12 | 12 | 12 | 12 |

Performance and SEO targets were missed. The initial candidate overlapped other work. In the sequential comparison Lighthouse attributed 7876 ms before and 6556 ms after to an unattributable task. It also attributed a 1315 ms candidate task to the unchanged homepage bundle. The ordinary desktop browser runs had a zero median sum of long-task time above 50 ms. That sum is not Lighthouse TBT. Investigate these outliers in a staging trace on dedicated hardware before changing critical CSS, consent behavior or startup scripts. Field INP is unverified.

One fresh public Chrome navigation with normal third-party behavior observed first byte at 1102 ms and load at 5089 ms. The last first-party script finished at 2799 ms and the WebP at 3210 ms. The official async ad loader finished at 1440 ms, the implementation at 4254 ms and ad-related requests at 4480 and 4554 ms. This snapshot does not explain every millisecond or establish causality. Live HTML still used separate CSS and JS files. No extra analytics, OAuth or Drive SDK request appeared in this trace. Inter is first-party. No new preloads, ad changes, synthetic production traffic loops or public cache rules were introduced.

---

## Interaction probe

Chrome Event Timing on the candidate recorded maximum observed event durations per interaction of 192, 296, 88, 40 and 40 ms for synthetic clicks on search, categories, theme twice and categories again. The 296 ms interaction exceeded 200 ms. This single lab sequence is neither a paired speed comparison nor field INP. Prioritize a staging trace of the first category expansion before changing animation or layout behavior.

---

# Refactoring performance comparison

Local measurement on 26 December 2026. The starting point already included the optimizations in [HOME_PERFORMANCE.md](HOME_PERFORMANCE.md) and [home-performance.csv](home-performance.csv). This comparison uses a fresh paired baseline. No production deployment took place.

## Browser measurements

Chrome with the isolated HTTPS fixture, one new browser profile per phase. Five HTTP cache clears each followed by one warm visit per viewport. The server, connections, cookies and service worker may persist between navigations. The fixture blocks external hosts and substitutes the ad loader. Desktop was 1440 x 850. Phone was a 390 x 850 viewport with 100 ms latency, 500,000 bytes/s down and 200,000 bytes/s up. No CPU throttling. These are browser cache tests and exclude server process startup.

All times below are milliseconds. Load is Navigation Timing loadEventEnd. Each pair is median / worst.

| Visit | Load before | Load after | TTFB before | TTFB after |
|---|---:|---:|---:|---:|
| Desktop cold | 1561 / 5048 | 699 / 3767 | 369 / 1929 | 161 / 791 |
| Desktop warm | 263 / 703 | 562 / 1238 | 113 / 185 | 154 / 250 |
| Phone cold | 1212 / 2116 | 811 / 931 | 202 / 945 | 137 / 378 |
| Phone warm | 767 / 7063 | 347 / 360 | 147 / 293 | 139 / 186 |

| Visit | Median LCP before | Median LCP after | Observed CLS before / after |
|---|---:|---:|---:|
| Desktop cold | 2582 | 838 | 0 / 0 |
| Desktop warm | 392 | 480 | 0 / 0 |
| Phone cold | 1280 | 852 | 0 / 0 |
| Phone warm | 468 | 424 | 0 / 0 |

Each desktop group had four valid LCP readings and each phone group had five. Missing paints were omitted. Sampling ended about 500 ms after navigation readiness, so late layout shifts or paints could be missed. All recorded homepage resource statuses were 200. Cold median resource entries stayed at 11, warm at 10, excluding the document. The three first-party CSS and JS requests still total 23,294 encoded bytes. The inline theme bootstrap travels in the HTML.

## Tool samples

One desktop navigation per route per phase after the homepage series with throttling removed and cache enabled. These are smoke timings. They do not establish a stable performance ranking.

| Path | Before ms | After ms |
|---|---:|---:|
| /all-tools | 955 | 1070 |
| /converter | 1641 | 930 |
| /scanner | 1056 | 410 |
| /passport | 652 | 747 |
| /qr-generator | 979 | 600 |
| Median across routes | 979 | 747 |

## Interpretation

Median homepage loads met the targets locally. Desktop warm load increased by 299 ms and both desktop worst cases missed their targets. All Tools and passport were slower in single samples. Substantial machine and network simulation variability, small samples and unchanged homepage payloads limit causal conclusions. The primary verified optimizations are fewer repeated operations in metadata and sitemap generation and less duplicated tool code. No claim of production speedup, memory savings or improved field responsiveness is supported. INP, Lighthouse, paired memory and CPU use, live provider latency and real-device performance remain unverified.

## Repetition

Use the same local fixture as tests/measure.cjs. For each viewport alternate Network.clearBrowserCache plus cache-enabled navigation with a second cache-enabled navigation five times. Collect navigation, paint, layout-shift and resource timings after fonts are ready. Use a separate cache-disabled pass for screenshots. Local logs and PNG pairs are in %TEMP%\ssref26 while retained on the test machine. Repeat against a staging build with the intended ad and server configuration before making a production comparison.
