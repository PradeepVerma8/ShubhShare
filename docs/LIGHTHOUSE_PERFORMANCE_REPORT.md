# Lighthouse and browser performance

27 December 2026 · SHUBH SHARE · local HTTPS

**FAILED** The five-run median remained below the performance target on both profiles. Mobile improved from 60 to 61 and desktop from 61 to 63. **FIXED** Both LCP resources passed the discovery check. Mobile median LCP fell from 2,313 to 1,636 ms. **PASSED** Homepage accessibility held at 100, Best Practices at 96 and isolated production-equivalent SEO at 100. The [SEO audit](TECHNICAL_SEO_AUDIT.md) explains why the protected environment continues to score 66.

## Comparison

Lighthouse results use medians of five cold runs per homepage profile and build. Web vitals in the table use mobile. Browser and directory values use the later interleaved comparison detailed in the [tool report](ALL_TOOLS_SPEED_REPORT.md). PASSED · measured means a valid measurement with no pass threshold. It does not imply a speedup.

| Metric | Before | After | Assessment |
|---|---|---|---|
| Mobile Lighthouse Performance | 60 | 61 | FAILED · <90 |
| Desktop Lighthouse Performance | 61 | 63 | FAILED · <90 |
| Accessibility | 100 | 100 | PASSED |
| Best Practices | 96 | 96 | PASSED |
| SEO · isolated noindex | 66 | 66 | FAILED · intentional |
| SEO · isolated production origin | 100 | 100 | PASSED |
| First Contentful Paint | 1,592 ms | 1,636 ms | FAILED · ≥1.5 s |
| Largest Contentful Paint | 2,313 ms | 1,636 ms | PASSED · <2 s |
| Speed Index | 10,969 ms | 8,358 ms | FAILED · ≥3 s |
| Total Blocking Time | 10,129 ms | 11,024 ms | FAILED · ≥150 ms |
| Cumulative Layout Shift | 0.0 | 0.0 | PASSED |
| Time to First Byte | 129 ms | 93 ms | PASSED |
| Desktop first loading | 375 ms | 338 ms | PASSED · lab sample |
| Desktop repeat loading | 190 ms | 162 ms | PASSED · lab sample |
| Mobile first loading | 452 ms | 608 ms | PASSED · lab sample |
| Mobile repeat loading | 252 ms | 155 ms | PASSED · lab sample |
| Median tool loading | 391 ms | 304 ms | PASSED |
| Slowest tool loading | 3,128 ms | 979 ms | PASSED |
| Fastest tool loading | 204 ms | 171 ms | PASSED · lab sample |
| JavaScript execution time · Lighthouse bootup-time | 147 ms | 149 ms | PASSED · measured |
| Script evaluation · main thread | 149 ms | 146 ms | PASSED · measured |
| Homepage resource entries · document excluded | 11 | 11 | PASSED · measured |
| Homepage first-party requests · document included | 8 | 8 | PASSED · measured |
| Compressed external CSS and JS | 23,294 B | 23,436 B | PASSED · measured |
| Peak memory · Flask process | 68.39 MiB | 68.11 MiB | PASSED · measured |
| CPU time · 40 GETs | 328 ms | 422 ms | PASSED · measured |
| Python tests passed | 176/176¹ | 180/180 | PASSED |
| PostgreSQL tests passed | 3/3¹ | 3/3 | PASSED · part of Python |
| Node tests passed | 38/38¹ | 114/114 | PASSED · 38 × 3 |
| Visual regression · homepage | 16/16¹ | 16/16 | PASSED |
| Field INP | UNVERIFIED | UNVERIFIED | UNVERIFIED |

¹ These four baseline counts are the [previous regression results](TEST_RESULTS.md). The original working tree was captured before edits. Fresh timings, screenshots and audits were collected for this pass. All 38 Node suites completed three times on the optimized bundles. The [release notes](PRODUCTION_READINESS.md) record the standalone icon failure, corrections, final template checks and test chronology.

### Trade-offs

**FAILED** The ordinary throttled phone cold load event regressed from 452 to 608 ms. Cold FCP rose from 412 to 464 ms and ready controls from 426 to 491 ms. Browser LCP was 480 → 464 ms. The original lazy photo often finished after the load event. The optimized version waits for the 137,918-byte WebP. In an [additional eight-pair experiment](../reports/speed-20261227/photo-priority-check.csv), removing the photo priority on narrow screens and retaining eager discovery gave 585 vs 591 ms load and 456 vs 457 ms readiness. That did not recover the original load timing. The final version retains the direct priority hint on the confirmed desktop LCP image. Mobile repeat load improved. The compressed external homepage code grew by 142 bytes. Browser Tab timing on tools moved from 16 to 17 ms, and backend CPU was higher. No across-the-board speedup is claimed.

## Why the earlier score was 53

**FAILED** The earlier candidate had a 6,556 ms unattributed task, a 1,315 ms task attributed to its homepage bundle and 7,874 ms of TBT. Its simulated FCP and LCP were 1,894 and 3,362 ms with zero CLS. An ordinary loopback load event near 331 ms does not measure blocking during a throttled Lighthouse run. The scores also include visual progress after navigation. In this run the mobile median load-to-render delay in the LCP breakdown was 4,989 → 4,148 ms, and the actual resource discovery delay fell from 482 to 72 ms. On desktop the discovery delay fell from 724 to 60 ms. Observed trace durations and simulated paint times are distinct measurements.

**FAILED** A large share of the main-thread time was classified as Other. In the first final desktop audit Lighthouse reported a 3,637 ms unattributable task and only 8 ms of JS bootup. The worst task cannot be assigned to Flask, ads or a particular script from that record. The host has two logical CPUs and showed 100% utilization and 93.7% memory use during one browser baseline check. That resource pressure can affect the timings. Its exact contribution is unknown. The first desktop baseline cold browser load reached 9.51 s. All samples remain in the records.

**EXTERNAL LIMITATION** A separate post-change [diagnostic audit](../reports/speed-20261227/diagnostic/home-mobile1.report.html) scored 61 and recorded 11,040 ms simulated TBT. This capture was outside the preplanned five pairs. In its [renderer trace](../reports/speed-20261227/trace-long-tasks.csv) the longest RunTask lasted 2,251.5 ms but recorded just 0.7 ms of renderer-thread CPU and no nested JS event. Two GPU tasks overlapped that interval. Another 724 ms task included 718 ms in layout and 53 ms of thread CPU. The long wall-clock gaps cannot be treated as JavaScript work that could all be eliminated by minification. Scheduling, the graphics pipeline and waits warrant a dedicated-host trace. The original 53-point run lacks enough evidence to identify the exact wait. No browser feature or rendering effect was disabled for scoring.

## What changed

- **FIXED** All five mobile traces identified the QuickEvent banner background, `share-wave.svg`. Its mobile preload is restricted to the existing compact breakpoint. All five desktop traces identified the 920 × 460 WebP. The HTML exposes it at high priority without lazy loading. The 784-byte QR graphic now uses its actual 370 × 370 intrinsic dimensions. CSS still determines its rendered size.
- **FIXED** Favorites build in a fragment with one delegated listener and cached label spans. The homepage skips duplicate fresh pageshow work, avoids redundant writes and retains restoration on history navigation. The directory no longer hides and reinserts the entire initial list. Search compares precomputed name keys.
- **FIXED** The existing esbuild workflow emits content-addressed bundles by page family. The stylesheet order, relative asset URLs, Cropper license, media rules, classic dependencies and current-script transfer limit are preserved. Theme initialization stays ahead of paint. Protected transfer pages keep their original first session script, external theme script, integrity checks and separate transfer scripts.
- **FIXED** Compact instructions start collapsed before the list can move the controls. Step controls still expand on demand. The final converter, passport and QR templates also preload the existing Inter font. The original font file and swap behavior remain intact.
- **FIXED** Anonymous token-free public HTML can use gzip. Queries, sessions, support forms, QR studios and transfer content stay outside that extension. Fingerprinted CSS and JS receive immutable caching. Public HTML retains no-store handling. The route-specific metadata and breadcrumb changes are documented separately.

## Page families

The order is snapshot → first candidate → targeted final check when present. The four additional audits follow the font preload and ARIA corrections. The original measurements are retained. The first pass scored 95 on passport accessibility because its tabs lacked a tablist parent and 96 on QR accessibility because a generic preview container had an unsupported label. The existing controls now expose a tablist and a named image. Both retests reached 100 without visible changes. In the separate 390 px check the compact panel could move converter controls up by 200 px. After correcting its start state, the font swap could still move links by 40 px. With early Inter discovery, no shifts over 0.001 were recorded on /converter or /passport in the focused run. /merge-pdf had a 0.0014 shift and /qr-generator still shifted on preview initialization.

| Mobile page | Performance | Accessibility | Blocking resources | CLS | Local SEO |
|---|---|---|---|---|---|
| directory | 59 → 65 | 100 → 100 | 8 → 3 | 0.02 → 0.02 | 63 → 63 |
| transfer-entry | 39 → 68 | 100 → 100 | 8 → 3 | 0.0 → 0.0 | 63 → 63 |
| pdf | 41 → 65 → 64 | 100 → 100 → 100 | 14 → 1 → 1 | 0.186 → 0.008 → 0.001 | 63 → 63 → 63 |
| image | 44 → 65 → 64 | 100 → 100 → 100 | 14 → 1 → 1 | 0.18 → 0.007 → 0.0 | 54 → 63 → 63 |
| passport | 56 → 61 → 64 | 95 → 95 → 100 | 14 → 1 → 1 | 0.0 → 0.001 → 0.0 | 63 → 63 → 63 |
| qr | 29 → 61 → 63 | 96 → 96 → 100 | 18 → 1 → 1 | 0.192 → 0.064 → 0.021 | 63 → 63 → 63 |
| scan | 46 → 64 | 100 → 100 | 10 → 1 | 0.003 → 0.003 | 63 → 63 |
| event | 59 → 65 | 100 → 100 | 8 → 1 | 0.0 → 0.0 | 63 → 63 |

The /receive Lighthouse trace failed on the original run and two retries for each build with NO_NAVSTART. **UNVERIFIED** No synthetic score was substituted. **PASSED** The public /file-transfer entry has a usable score on each build. Direct /receive and /send browser timings, file transfer behavior and security tests are separate.

## Audit method and findings

- **PASSED** Lighthouse 13.9.1 and headless Chrome 159 on the same Windows host used disposable profiles, the same local HTTPS fixture, cold-cache CLI runs and alternating mobile and desktop modes. Simulated mobile used 150 ms RTT, 1,638.4 Kbps and 4× CPU slowdown. Desktop used 40 ms, 10,240 Kbps and 1×. The public configuration check used SEO only. No request detection or alternative application response was added.
- **PASSED** Each successful JSON report has a corresponding HTML report. The [audit index](../reports/speed-20261227/audit-files.csv), [run metrics](../reports/speed-20261227/lighthouse-metrics.csv) and [audit ledger](../reports/speed-20261227/lighthouse-diagnostics.csv) cover the scored runs and the diagnostic details. The ledger retains partial scores and informational items. Non-applicable tests have no result. Use the matching [original](../reports/speed-20261227/before/) or [candidate](../reports/speed-20261227/after/) report for request chains, trace selectors and individual savings estimates. The [targeted reruns](../reports/speed-20261227/recheck/) are listed separately. Several baseline CLI processes needed closing after completed JSON and HTML writes and browser exit. No incomplete score was counted. Machine-specific user paths were removed from the six failed transfer error reports.
- **FAILED** Render blocking, forced layout diagnostics, cache lifetime, image delivery and dependency-tree opportunities remain on some runs. The homepage has one render-blocking CSS file. The baseline desktop DOM contained 1,597 elements, including SVG paths and shortcut controls. The final CSS/JS request count stays bounded and repeated mutations are reduced. Both templates and the browser use dynamic classes, both themes, mobile navigation and translated text. Removing the roughly 11 KB flagged as unused desktop CSS from one viewport would risk those states. JS remains deferred where ordering permits. The QR, Cropper and secure transfer dependencies retain their required order. The WebP is 137,918 bytes for a maximum 350 CSS-pixel desktop slot. Re-encoding or downsizing could alter the protected artwork. All [23 media files](../reports/speed-20261227/public-media.csv) matched their snapshot bytes.
- **FAILED** Lighthouse identified no-store as the homepage back/forward cache blocker. This header was preserved. Long-task examples, style/layout, parsing, JS, rendering and transfer-size results are recorded in the per-run evidence. Existing navigation and focus handlers still need geometry, and several pages retain large DOMs for real tools, accessibility and icons. No class or icon was removed solely on the basis of coverage.
- **EXTERNAL LIMITATION** Local Lighthouse blocked non-loopback hosts at DNS. The official asynchronous AdSense verification URL produced the recorded network error where present. The isolated browser harness fulfills the unavailable ad URL locally. Neither set estimates production ad performance. The application loader, publisher verification, consent flow, Analytics gating, Drive and OAuth setup were left unchanged.
- **EXTERNAL LIMITATION** One live Chrome visit to the [deployed homepage](https://shubhshare.online/) returned the first byte at 1,083 ms. The last first-party script finished at 4,181 ms and the banner WebP at 6,024 ms. The ad loader ended at 3,131 ms, its implementation script at 7,862 ms and the last DoubleClick request at 11,685 ms. Load completed at 11,836 ms. That visit still used individual homepage assets. There was one ad loader and one self-hosted Inter font. No Analytics, OAuth or Drive SDK request was observed on that navigation. Request order alone cannot establish the benefit of removing or delaying a provider.
- **UNVERIFIED** Field INP, real-user Core Web Vitals, ad auction duration, live post-deployment timing, physical Android and Search Console indexing require separate validation. The keyboard probe is a lab response proxy.

## Planned and targeted Lighthouse runs

Each score cell in the first table gives worst / median / best. The individual table below preserves every valid planned run and the targeted checks.

| Build | Profile | Runs | Performance | Accessibility | Best Practices | SEO |
|---|---|---|---|---|---|---|
| before | mobile | 5 | 44 / 60 / 68 | 100 / 100 / 100 | 96 / 96 / 96 | 66 / 66 / 66 |
| before | desktop | 5 | 61 / 61 / 91 | 100 / 100 / 100 | 96 / 96 / 96 | 66 / 66 / 66 |
| after | mobile | 5 | 57 / 61 / 62 | 100 / 100 / 100 | 96 / 96 / 96 | 66 / 66 / 66 |
| after | desktop | 5 | 61 / 63 / 87 | 100 / 100 / 100 | 96 / 96 / 96 | 66 / 66 / 66 |

Timing values below are milliseconds, except unitless CLS. TTFB is the observed navigation component of the LCP breakdown. Blockers counts the resources Lighthouse flagged. Performance metrics use Lighthouse simulation.

| Build | Run | P | A | BP | SEO | FCP | LCP | SI | TBT | CLS | TTFB | Blockers | LCP element |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| before | directory | 59 | 100 | 96 | 63 | 2139 | 2792 | 5624 | 6154 | 0.02 | 237 | 8 | section#file-transfer-tools › div.seo-related-grid › a.seo-related-card › span |
| before | event | 59 | 100 | 96 | 63 | 1859 | 1859 | 11110 | 5395 | 0 | 793 | 8 | header.qs-top › div.qs-nav-wrap › a.brand › span |
| before | home-desktop1 | 91 | 100 | 96 | 66 | 460 | 658 | 2902 | 118 | 0.001 | 95 | 1 | section#tools › section.ss-qe-banner › div.event-art › img |
| before | home-desktop2 | 61 | 100 | 96 | 66 | 435 | 659 | 3991 | 2974 | 0.001 | 191 | 1 | section#tools › section.ss-qe-banner › div.event-art › img |
| before | home-desktop3 | 63 | 100 | 96 | 66 | 408 | 659 | 2789 | 2000 | 0.001 | 61 | 1 | section#tools › section.ss-qe-banner › div.event-art › img |
| before | home-desktop4 | 61 | 100 | 96 | 66 | 493 | 701 | 5163 | 1335 | 0.001 | 210 | 1 | section#tools › section.ss-qe-banner › div.event-art › img |
| before | home-desktop5 | 61 | 100 | 96 | 66 | 701 | 880 | 4492 | 1056 | 0.001 | 161 | 1 | section#tools › section.ss-qe-banner › div.event-art › img |
| before | home-mobile1 | 44 | 100 | 96 | 66 | 2630 | 4225 | 19512 | 2427 | 0.0 | 2994 | 1 | body.qs-home › main#primary-content › section#tools › section.ss-qe-banner |
| before | home-mobile2 | 60 | 100 | 96 | 66 | 1475 | 1618 | 12583 | 10129 | 0 | 123 | 1 | body.qs-home › main#primary-content › section#tools › section.ss-qe-banner |
| before | home-mobile3 | 60 | 100 | 96 | 66 | 1592 | 2367 | 7301 | 12046 | 0 | 63 | 1 | body.qs-home › main#primary-content › section#tools › section.ss-qe-banner |
| before | home-mobile4 | 68 | 100 | 96 | 66 | 1477 | 1630 | 7929 | 1110 | 0 | 181 | 1 | body.qs-home › main#primary-content › section#tools › section.ss-qe-banner |
| before | home-mobile5 | 58 | 100 | 96 | 66 | 1701 | 2313 | 10969 | 11278 | 0 | 129 | 1 | body.qs-home › main#primary-content › section#tools › section.ss-qe-banner |
| before | image | 44 | 100 | 96 | 54 | 2220 | 2955 | 39946 | 12734 | 0.18 | 1821 | 14 | section.qs-tool › div.qs-tool-heading › div › p |
| before | passport | 56 | 95 | 96 | 63 | 2798 | 2798 | 8232 | 1852 | 0.0 | 694 | 14 | header.qs-top › div.qs-nav-wrap › a.brand › span |
| before | pdf | 41 | 100 | 96 | 63 | 2477 | 3295 | 18486 | 7453 | 0.186 | 975 | 14 | section.qs-tool › div.qs-tool-heading › div › p |
| before | qr | 29 | 96 | 96 | 63 | 2812 | 4852 | 15572 | 4070 | 0.192 | 717 | 18 | section.qs-tool › div.qs-tool-heading › div › p |
| before | scan | 46 | 100 | 100 | 63 | 2278 | 3880 | 20807 | 7248 | 0.003 | 484 | 10 | div.camera-wrap › div#cameraPlaceholder › div › p |
| before | transfer-entry | 39 | 100 | 96 | 63 | 3965 | 4417 | 9861 | 2768 | 0.0 | 569 | 8 | div#primary-content › main › section.seo-hero › p.seo-lead |
| after | directory | 65 | 100 | 96 | 63 | 1486 | 1486 | 5410 | 6137 | 0.02 | 191 | 3 | section#file-transfer-tools › div.seo-related-grid › a.seo-related-card › span |
| after | event | 65 | 100 | 96 | 63 | 1296 | 1296 | 5592 | 6826 | 0.0 | 75 | 1 | section.qs-tool › div.qe-hero › section.event-account › p |
| after | home-desktop1 | 62 | 100 | 96 | 66 | 308 | 575 | 3604 | 3576 | 0.001 | 71 | 1 | section#tools › section.ss-qe-banner › div.event-art › img |
| after | home-desktop2 | 87 | 100 | 96 | 66 | 480 | 620 | 2414 | 216 | 0.002 | 74 | 1 | section#tools › section.ss-qe-banner › div.event-art › img |
| after | home-desktop3 | 61 | 100 | 96 | 66 | 314 | 594 | 3811 | 3851 | 0.001 | 118 | 1 | section#tools › section.ss-qe-banner › div.event-art › img |
| after | home-desktop4 | 63 | 100 | 96 | 66 | 348 | 628 | 2729 | 1860 | 0.001 | 86 | 1 | section#tools › section.ss-qe-banner › div.event-art › img |
| after | home-desktop5 | 66 | 100 | 96 | 66 | 373 | 653 | 2029 | 1509 | 0.001 | 67 | 1 | section#tools › section.ss-qe-banner › div.event-art › img |
| after | home-mobile1 | 57 | 100 | 96 | 66 | 2390 | 2690 | 10084 | 2061 | 0 | 345 | 1 | body.qs-home › main#primary-content › section#tools › section.ss-qe-banner |
| after | home-mobile2 | 62 | 100 | 96 | 66 | 1151 | 1399 | 8284 | 11124 | 0 | 93 | 1 | body.qs-home › main#primary-content › section#tools › section.ss-qe-banner |
| after | home-mobile3 | 61 | 100 | 96 | 66 | 1661 | 2285 | 7045 | 11024 | 0 | 110 | 1 | body.qs-home › main#primary-content › section#tools › section.ss-qe-banner |
| after | home-mobile4 | 60 | 100 | 96 | 66 | 1636 | 1636 | 10707 | 12082 | 0 | 73 | 1 | body.qs-home › main#primary-content › section#tools › section.ss-qe-banner |
| after | home-mobile5 | 62 | 100 | 96 | 66 | 1162 | 1403 | 8358 | 10682 | 0 | 87 | 1 | body.qs-home › main#primary-content › section#tools › section.ss-qe-banner |
| after | image | 65 | 100 | 96 | 63 | 1162 | 1162 | 5871 | 6112 | 0.007 | 59 | 1 | section.qs-tool › div.qs-tool-heading › div › p |
| after | passport | 61 | 95 | 96 | 63 | 1601 | 1601 | 8187 | 9005 | 0.001 | 106 | 1 | section.qs-tool › div.qs-tool-heading › div › p |
| after | pdf | 65 | 100 | 96 | 63 | 1276 | 1276 | 5453 | 6973 | 0.008 | 163 | 1 | section.qs-tool › div.qs-tool-heading › div › p |
| after | qr | 61 | 96 | 96 | 63 | 1697 | 1697 | 7848 | 8892 | 0.064 | 144 | 1 | section.qs-tool › div.qs-tool-heading › div › p |
| after | scan | 64 | 100 | 100 | 63 | 1446 | 1446 | 5948 | 6828 | 0.003 | 89 | 1 | div.camera-wrap › div#cameraPlaceholder › div › p |
| after | transfer-entry | 68 | 100 | 96 | 63 | 1263 | 1263 | 4275 | 3823 | 0.0 | 65 | 3 | div#primary-content › main › section.seo-hero › p.seo-lead |
| recheck | image | 64 | 100 | 96 | 63 | 1198 | 1198 | 6056 | 6546 | 0 | 72 | 1 | section.qs-tool › div.qs-tool-heading › div › p |
| recheck | passport | 64 | 100 | 96 | 63 | 1200 | 1200 | 6196 | 6537 | 0 | 125 | 1 | section.qs-tool › div.qs-tool-heading › div › p |
| recheck | pdf | 64 | 100 | 96 | 63 | 1276 | 1276 | 6125 | 6886 | 0.001 | 357 | 1 | section.qs-tool › div.qs-tool-heading › div › p |
| recheck | qr | 63 | 100 | 96 | 63 | 1626 | 2526 | 5067 | 5197 | 0.021 | 124 | 1 | section.qs-tool › div.qs-tool-heading › div › p |

### Main thread and LCP diagnostics

Homepage medians in ms. Unused code estimates are bytes. Em dashes indicate unavailable subparts.

| Build | Profile | Style/layout | JS eval | Compile | Parse | Render | Other | Total | Longest task | Unused CSS | Unused JS | Resource delay | Render delay |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| before | mobile | 1641 | 149 | 7 | 73 | 80 | 11773 | 15987 | 9634 | 0 | 0 | 482 | 4989 |
| before | desktop | 348 | 113 | 2 | 18 | 21 | 1433 | 2509 | 729 | 11335 | 0 | 724 | 5378 |
| after | mobile | 1506 | 146 | 10 | 83 | 150 | 14591 | 16431 | 10000 | 0 | 0 | 72 | 4148 |
| after | desktop | 74 | 35 | 2 | 21 | 16 | 2190 | 2336 | 1751 | 11336 | 0 | 60 | 3372 |
