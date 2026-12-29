# Local performance and layout

Lighthouse 13.9.1 ran against the local HTTPS homepage. The final pair used simulated indexing and readiness with the other suites stopped. The before variant restored the original home stylesheet and omitted the new help section in memory. This comparison isolates homepage content and styles, not an entire earlier deployed release.

| Metric | Before | After | Target |
|---|---:|---:|---:|
| Performance | 80 | 61 | 95+ |
| Accessibility | 100 | 100 | 100 |
| Best practices | 100 | 100 | 100 |
| SEO | 100 | 100 | 100 |
| First contentful paint | 2.9 s | 1.2 s | |
| Largest contentful paint | 3.2 s | 1.4 s | |
| Total blocking time | 20 ms | 10,850 ms | |
| Speed index | 8.7 s | 9.3 s | |
| Cumulative layout shift | 0.008 | 0 | |

Performance remains open. Total blocking time increased substantially even though paint timings improved. This single pair cannot establish causality. Earlier concurrent runs scored 65 to 59 on the noindex development fixture (SEO 66 both times) and 58 to 55 with indexing simulated (SEO 100 both times). See the before/after, indexable and final JSON pairs. Record multiple cold runs and a main-thread trace on production-equivalent hardware before accepting the change. No external ad or CMP performance is included.

The browser crawl checked 108 pages at 320, 360, 375, 390, 412, 480, 768, 1024, 1366, 1440 and 1920 CSS pixels in each theme. There were no measured horizontal overflows or console errors. The width sweep used one load per route. It preceded the last home card styling and How It Works asset refresh. The final sweep of the homepage, One-Time QR and QuickEvent and the icon and design suites passed. The visual comparison covers initial views. It does not cover every expanded panel. New text is server-rendered and no new client library was introduced.
