# What limited homepage performance

27 December 2026 | SHUBH SHARE | [Local evidence](../reports/deep-20261227-1647/)

The earlier 61 mobile and 63 desktop medians both lost the entire 30-point blocking budget. Speed Index cost another 8.1 and 6.6 points respectively. The new five-run medians were 60 and 62. Even perfect FCP, LCP and CLS cannot compensate for a zero blocking score. No tested source change delivered a reliable Lighthouse gain.

## Score attribution

The phase named **after** is the previous audit's optimized build. The fresh **baseline** ran once per profile before edits. **Control** used a heading on the same HTTPS fixture. **Final** has five cold runs per device. Values below are independent medians. Metric score times weight gives earned points. Rounding and independent medians can differ from the reported score. [Priority and impact](../reports/deep-20261227-1647/priority.csv) lists targets, attribution and changes. Recoverable points are a ceiling.

| Phase | Profile | Metric | ms or CLS | Score | Weight | Earned | Lost | Goal |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| after | desktop | TBT | 1860.5 | 0.0 | 30.0 | 0.0 | 30.0 | <100 |
| after | desktop | Speed Index | 2729.44 | 0.34 | 10.0 | 3.4 | 6.6 | <2500 |
| after | desktop | LCP | 620.0 | 0.99 | 25.0 | 24.75 | 0.25 | <1500 |
| after | desktop | FCP | 347.76 | 1.0 | 10.0 | 10.0 | 0.0 | <1200 |
| after | desktop | CLS | 0.0007 | 1.0 | 25.0 | 25.0 | 0.0 | <0.1 |
| after | mobile | TBT | 11024.0 | 0.0 | 30.0 | 0.0 | 30.0 | <100 |
| after | mobile | Speed Index | 8357.6 | 0.19 | 10.0 | 1.9 | 8.1 | <2500 |
| after | mobile | FCP | 1635.6 | 0.93 | 10.0 | 9.3 | 0.7 | <1200 |
| after | mobile | LCP | 1635.6 | 0.99 | 25.0 | 24.75 | 0.25 | <1500 |
| after | mobile | CLS | 0.0 | 1.0 | 25.0 | 25.0 | 0.0 | <0.1 |
| final | desktop | TBT | 2745.5 | 0.0 | 30.0 | 0.0 | 30.0 | <100 |
| final | desktop | Speed Index | 3853.41 | 0.11 | 10.0 | 1.1 | 8.9 | <2500 |
| final | desktop | LCP | 638.93 | 0.99 | 25.0 | 24.75 | 0.25 | <1500 |
| final | desktop | FCP | 407.47 | 1.0 | 10.0 | 10.0 | 0.0 | <1200 |
| final | desktop | CLS | 0.0007 | 1.0 | 25.0 | 25.0 | 0.0 | <0.1 |
| final | mobile | TBT | 10942.5 | 0.0 | 30.0 | 0.0 | 30.0 | <100 |
| final | mobile | Speed Index | 10074.27 | 0.09 | 10.0 | 0.9 | 9.1 | <2500 |
| final | mobile | FCP | 1483.35 | 0.96 | 10.0 | 9.6 | 0.4 | <1200 |
| final | mobile | LCP | 1483.35 | 1.0 | 25.0 | 25.0 | 0.0 | <1500 |
| final | mobile | CLS | 0.0 | 1.0 | 25.0 | 25.0 | 0.0 | <0.1 |

## Trace evidence

The original diagnostic capture had a 2,251 ms task with 0.66 ms renderer CPU. The fresh mobile baseline dispatched DOMContentLoaded into the homepage bundle at column 4893, corresponding to static/js/home-classic.js. The containing task used 28 ms CPU over 735 ms. Desktop spent 768 ms in Paint inside a 774 ms task with 8.6 ms CPU. These intervals include waiting.

In final mobile run five the renderer task beginning at trace timestamp 25233275523 lasted 4,048.506 ms, with 0.767 ms of renderer CPU and no nested script execution. A 3,602 ms compositor task used 0.358 ms CPU. Two overlapping GPU tasks took 2,073 and 1,623 ms wall time with about 80 and 75 ms of thread CPU. The first paint markers arrived about 3.61 seconds into this interval. Desktop run three had a 3,218 ms task with 0.755 ms CPU. This supports waiting during frame presentation. It does not isolate GPU driver, operating system scheduling or browser synchronization as the cause.

The control scored 96 mobile and 100 desktop, with 235 and 0 ms TBT. The richer page adds real style, layout and painting work. The host had about 810 MiB free of 9.9 GiB during baseline and an existing interactive browser. Final benchmark indices varied from 425.5 to 2050.5. No other automated browser tests ran alongside these audits. Interference from other processes was possible. The installed adapter was AMD Radeon Graphics. Hardware acceleration in each browser process was not independently confirmed.

[Renderer events](../reports/deep-20261227-1647/events.csv) groups duration events by thread with maximum event and available source. [Long tasks and gaps](../reports/deep-20261227-1647/tasks.csv) records tasks over 50 ms and gaps over 100 ms. Nested times overlap. [Raw captures](../reports/deep-20261227-1647/final/) include DevTools logs, traces, HTML and JSON. Parsing, compilation, event handlers, script evaluation, style updates, layouts and paint occur within the startup window. No repeatable multi-second JS computation, timer, GC or forced layout site emerged. The homepage already precomputes search keys, delegates favorite actions, avoids redundant visibility writes and skips fresh pageshow refresh. Moving that initialization could delay essential actions.

## Paint and delivery

The mobile LCP is the QuickEvent section with share-wave.svg. The desktop LCP is its event-prints.webp image. The final observed TTFB, discovery, download and presentation medians were 99, 54, 350 and 3,738 ms on mobile and 122, 53, 405 and 4,302 ms on desktop. Simulated vitals use different timing than observed trace subparts. Presentation dominates. The one CSS bundle, local Inter preload, early theme code and eager banner discovery remain in place. The image delivery estimate reached 127 KiB in mobile run five. Re-encoding or resizing the artwork would need a separate fidelity decision.

The previous 452 to 608 ms load increase coincided with making the 137,918-byte photo eager. A lazy photo could finish after load. The earlier priority-only comparison measured 585 vs 591 ms. That evidence supports a changed load dependency, without uniquely accounting for the entire 156 ms. The new matched comparison starts with the eager photo in both builds.

[Waterfalls](../reports/deep-20261227-1647/waterfall.csv) show local CSS, JS, font, manifest, artwork and icons. PDF, QR, OCR, camera, image-processing, WASM, Google Drive and OAuth libraries did not load on the homepage. A single AdSense loader was requested. The previous isolated Lighthouse harness blocks external DNS and ordinary browser checks fulfill the unavailable ad script locally. This explains the console finding and limits third-party attribution. Production ad latency, Analytics after consent and real OAuth behavior were not measured. The previous live observation in [the earlier report](LIGHTHOUSE_PERFORMANCE_REPORT.md) used a different deployment.

## Forced reflow attribution

Five final reports identified bundle column 14178 in static/js/navigation.js at the header height read in highlight. Reported reflow ranged from 43 to 409 ms. The subsequent site-footer.js scroll range read at column 16661 cost 1 to 5 ms. The first geometry query flushes pending styles and layout. The active section, back-to-top control and overlap avoidance require current geometry. Reordering a single read may transfer the work to the next reader or to paint. These readings do not explain the largest empty renderer tasks. No delayed initialization or visual change was introduced.
