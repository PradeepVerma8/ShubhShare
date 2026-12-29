# SHUBH SHARE local release audit

**95+ target FAILED.** The release remains pending review. No AWS, production database, live ad account, external Drive or GitHub change was made. The existing ngrok process points to a separate development server. This audit did not publish or restart it.

## 1. Performance comparison

Each cell lists mobile then desktop. [Individual results](PERFORMANCE.md) use five runs per profile per revision. Before is the initial checkout, after is the intermediate bundle, final includes the navigation change. The [30 final frames](lighthouse-pages.jpg) show the actual homepage. Each run has an HTML report, JSON, trace, DevTools log and thumbnail beside this file.

| Metric | Before | Final | Target | Status |
|---|---|---|---|---|
| Performance | 61 / 61 | 62 / 61 | 95+ | FAILED |
| Accessibility | 100 / 100 | 100 / 100 | 100 | PASSED |
| Best practices | 100 / 100 | 100 / 100 | 100 | PASSED |
| Local SEO | 66 / 66 | 66 / 66 | staging noindex | PASSED |
| Production Lighthouse SEO | unavailable | unavailable | 100 | NOT TESTED |
| FCP seconds | 1.54 / 0.56 | 1.19 / 0.49 | <1.5 | PASSED |
| LCP seconds | 1.54 / 0.56 | 1.19 / 0.49 | <2 | PASSED |
| CLS | 0 / 0.0007 | 0.008 / 0.0013 | <0.05 | PASSED |
| TBT milliseconds | 2761 / 1599 | 9409 / 2725 | <150 | FAILED |
| Server response milliseconds | 72 / 69 | 46 / 32 | <600 | PASSED |
| Requests | 12 / 12 | 11 / 11 | reduce | PASSED |
| Transfer bytes | 124957 / 124957 | 123758 / 123758 | reduce | PASSED |
| Field INP | unavailable | unavailable | <200 ms | NOT TESTED |

The mobile LCP candidate was the QuickEvent banner and the desktop candidate its responsive WebP. Existing dimensions, high priority, Inter WOFF2, artwork and motion remain. The home bundle includes tool-search, home-classic, navigation and site-footer. Connectivity handles online status and registers the service worker on load. Theme initialization stays inline. No ad loader or tool processing library is required on this page. The existing private response policy, public hashed asset caching, static validators and compression are covered by the Python suite. No proxy or worker count change was justified by loopback latency.

The original 4.2-second trace was unavailable in the December 28 report. In a comparable event in final-mobile1, the renderer spent 4146.828 ms elapsed with 0.240 ms thread CPU. There were no recorded child events on that thread. Script evaluation for that page was 138 ms. See [event details](task-detail.txt) and [all longest tasks](trace-summary.txt). The main thread was waiting or descheduled for most of these intervals. The trace cannot identify the wait owner. No evidence justifies removing effects or workers. Navigation and footer startup measurements did force layout. The reported desktop reflow fell from 115–350 ms to at most 61 ms in final samples with attribution. [Reflow details](reflow-ms.txt) may repeat source and stack times. Do not add them. Blocking time worsened despite the reduction. Repeat with an idle physical host and OS scheduler traces before attributing this to GPU, browser, power policy or application code.

## 2. Website issues

| Issue | Root cause | Implemented fix | Verification | Status |
|---|---|---|---|---|
| QuickEvent controls | Fixed dock above buttons | Reduce spacing with dynamic height and dock inset | Geometry, edge hit tests and real mouse events | PASSED |
| Converter duplicate | Two registry IDs point to the same canonical page | One card with search and preference aliases | Set equality and first search | PASSED |
| Repeated suggestions | Featured URLs repeated | Separate PDF operations | Template and discovery | PASSED |
| PIN text | Policy omitted link-only and unlocked sessions | Updated instructions with no auth changes | Policy and guest tests | PASSED |
| Receive startup shift | Help rendered before pairing panel | Reserve space during setup | Maximum observed shift sum 0.0261 | PASSED |
| Intermittent tool shifts | Rows wrapped during startup | Narrow help layout and sender chip spacing | Image Converter 0.0195, Send 0.0181 | PASSED |
| Passport shift | Intermittent, exact cause unconfirmed | Regression observer and shared layout change | Maker and compressor below 0.1 | PARTIALLY TESTED |
| Long tasks | Unexplained elapsed renderer time | Reduced request count and forced layout | TBT still high | FAILED |

## 3. Tool testing

See [functional results](TOOL-TEST-RESULTS.md) and [suite attempts](suites.csv). Reruns retain earlier failure rows. The 61 registry entries include one alias. The directory and sitemap also contain guides, variants and shared workspaces.

## 4. Responsive testing

| Viewport | Light mode | Dark mode | Overflow | QuickEvent overlap | Status |
|---|---|---|---|---|---|
| 320 × 568 | PASSED | PASSED | 0 | Below fold, verified after scroll | PASSED |
| 360 × 800 | PASSED | PASSED | 0 | None | PASSED |
| 375 × 812 | PASSED | PASSED | 0 | None | PASSED |
| 390 × 844 | PASSED | PASSED | 0 | None | PASSED |
| 412 × 915 | PASSED | PASSED | 0 | None | PASSED |
| 430 × 932 | PASSED | PASSED | 0 | None | PASSED |
| 768 × 1024 | PASSED | PASSED | 0 | No dock | PASSED |
| 1024 × 768 | PASSED | PASSED | 0 | No dock | PASSED |
| 1366 × 768 | PASSED | PASSED | 0 | No dock | PASSED |
| 1440 × 900 | PASSED | PASSED | 0 | No dock | PASSED |
| 1920 × 1080 | PASSED | PASSED | 0 | No dock | PASSED |

The [comparison](comparison.jpg) pairs before and final for light then dark at 360, 768 and 1440. [Visual differences](visual.csv) cover 176 pairs. Some original captures caught theme transitions, especially 360 light. Final captures waited for finite transitions. The observer sums non-input shifts during startup and can include both theme changes on the same document. These are separate from Lighthouse CLS. Real keyboards, physical notches, assistive software and every translated control still need device review.

## 5. AdSense and SEO

| Requirement | Previous status | Current status | Evidence |
|---|---|---|---|
| No default advertising and excluded screens | PASSED | PASSED | ads_network.log |
| Denial and withdrawal | PASSED | PASSED | privacy_choices.log and mock decisions |
| Seller account and live CMP | PARTIALLY TESTED | PARTIALLY TESTED | [AdSense audit](ADSENSE-AUDIT.md) |
| Preview noindex | PASSED | PASSED | test_final_home and test_readiness |
| Production sitemap and canonical tags | PARTIALLY TESTED | PASSED | [100 URLs in the isolated fixture](SEO-AUDIT.md) |

## 6. Modified files

See [file table](MODIFIED-FILES.md), [checkpoint](PROGRESS.md) and [Windows verification, Ubuntu deployment and rollback](DEPLOYMENT-GUIDE.md).
