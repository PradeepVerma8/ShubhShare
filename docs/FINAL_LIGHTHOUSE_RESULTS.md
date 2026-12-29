# Homepage performance and regression results

27 December 2026 | SHUBH SHARE | [Local evidence](../reports/deep-20261227-1647/)

**The 90-point goal remains unmet.** Five final runs yielded median performance 60 mobile and 62 desktop. The public menu cache reduced measured Flask CPU by 9.4% with byte-identical homepage HTML. The trace evidence does not establish a browser speedup.

## Comparison

Times in ms except unitless CLS. Lighthouse metrics below use mobile unless labeled. Prior report values use its five-run medians. Fresh before has one Lighthouse run per device and unusually high mobile TTFB. Final has five per device. Ordinary browser measurements use alternating builds. Test-client CPU, peak memory and network counts depend on the fixture.

| Metric | Prior report | Fresh before | Final |
| --- | --- | --- | --- |
| Mobile performance | 61.0 | 35.0 | 60.0 |
| Desktop performance | 63.0 | 62.0 | 62.0 |
| accessibility | 100.0 | 100.0 | 100.0 |
| best-practices | 96.0 | 96.0 | 96.0 |
| first-contentful-paint | 1635.6 | 3728.09 | 1483.35 |
| largest-contentful-paint | 1635.6 | 5724.61 | 1483.35 |
| total-blocking-time | 11024.0 | 1838.94 | 10942.5 |
| cumulative-layout-shift | 0.0 | 0.0003 | 0.0 |
| speed-index | 8357.6 | 15787.62 | 10074.27 |
| timeToFirstByte | 92.93 | 1640.55 | 98.93 |
| bootup-time | 148.52 | 2867.45 | 139.71 |
| mainthread-work-breakdown | 16431.42 | 7031.43 | 14003.6 |
| paintCompositeRender | 150.33 | 173.4 | 90.23 |
| Isolated production SEO | 100 | unmeasured | 100 |
| Phone cold | 608 | 596.55 | 590.85 |
| Phone repeat | 155 | 156.9 | 193.5 |
| Desktop cold | 338 | 315.5 | 321.1 |
| Desktop repeat | 162 | 175.05 | 159.15 |
| Directory median | 304 | 308.5 | 303.1 |
| Slowest directory entry | 979 | 1918.4 | 2430.6 |
| Directory requests, alternating | 8 | 10 | 10 |
| Directory requests, separate passes | - | 8 | 8 |
| CPU per 40 GETs | 422 | 500 | 453.12 |
| Peak working set MiB | 68.11 | 65.5 | 65.08 |
| Controlled pixel differences | 0 | reference | 0 |
| Node failures before retries | 0 | unmeasured | 1 |

## Individual scores and variability

| Phase | Device | Run | P | FCP | LCP | TBT | CLS | Speed Index | A | BP | Local SEO |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| after | mobile | home-mobile1 | 57 | 2390.31 | 2690.31 | 2061.27 | 0.0 | 10084.37 | 100 | 96 | 66 |
| after | mobile | home-mobile2 | 62 | 1150.61 | 1399.22 | 11124.5 | 0.0 | 8284.14 | 100 | 96 | 66 |
| after | mobile | home-mobile3 | 61 | 1661.43 | 2285.15 | 11024.0 | 0.0 | 7044.78 | 100 | 96 | 66 |
| after | mobile | home-mobile4 | 60 | 1635.6 | 1635.6 | 12082.0 | 0.0 | 10706.56 | 100 | 96 | 66 |
| after | mobile | home-mobile5 | 62 | 1161.66 | 1403.32 | 10682.5 | 0.0 | 8357.6 | 100 | 96 | 66 |
| after | desktop | home-desktop1 | 62 | 307.7 | 575.4 | 3576.0 | 0.0007 | 3603.6 | 100 | 96 | 66 |
| after | desktop | home-desktop2 | 87 | 480.0 | 620.0 | 216.5 | 0.002 | 2414.44 | 100 | 96 | 66 |
| after | desktop | home-desktop3 | 61 | 313.95 | 593.95 | 3851.0 | 0.0007 | 3811.15 | 100 | 96 | 66 |
| after | desktop | home-desktop4 | 63 | 347.76 | 627.76 | 1860.5 | 0.0007 | 2729.44 | 100 | 96 | 66 |
| after | desktop | home-desktop5 | 66 | 373.0 | 653.0 | 1509.0 | 0.0007 | 2029.08 | 100 | 96 | 66 |
| baseline | mobile | home-mobile1 | 35 | 3728.09 | 5724.61 | 1838.94 | 0.0003 | 15787.62 | 100 | 96 | 66 |
| baseline | desktop | home-desktop1 | 62 | 574.25 | 623.38 | 1136.0 | 0.0013 | 3696.92 | 100 | 96 | 66 |
| control | mobile | home-mobile1 | 96 | 850.04 | 850.04 | 235.0 | 0.0 | 1402.63 | 93 | 100 | 54 |
| control | desktop | home-desktop1 | 100 | 227.13 | 227.13 | 0.0 | 0.0 | 286.82 | 93 | 100 | 54 |
| final | mobile | home-mobile1 | 53 | 2804.65 | 3104.65 | 1757.34 | 0.0003 | 10266.8 | 100 | 96 | 66 |
| final | mobile | home-mobile2 | 60 | 1617.45 | 1617.45 | 9523.78 | 0.0 | 10074.27 | 100 | 96 | 66 |
| final | mobile | home-mobile3 | 62 | 1164.32 | 1406.63 | 10942.5 | 0.0 | 8242.34 | 100 | 96 | 66 |
| final | mobile | home-mobile4 | 60 | 1483.35 | 1483.35 | 11632.5 | 0.0 | 11321.06 | 100 | 96 | 66 |
| final | mobile | home-mobile5 | 61 | 1197.94 | 1455.88 | 11305.5 | 0.0 | 9833.07 | 100 | 96 | 66 |
| final | desktop | home-desktop1 | 69 | 714.11 | 723.11 | 485.45 | 0.0007 | 5390.65 | 100 | 96 | 66 |
| final | desktop | home-desktop2 | 62 | 314.57 | 594.57 | 2745.5 | 0.0007 | 3033.55 | 100 | 96 | 66 |
| final | desktop | home-desktop3 | 61 | 407.47 | 638.93 | 3239.0 | 0.0013 | 3853.41 | 100 | 96 | 66 |
| final | desktop | home-desktop4 | 60 | 302.3 | 560.61 | 3135.5 | 0.0007 | 5008.43 | 100 | 96 | 66 |
| final | desktop | home-desktop5 | 91 | 642.58 | 686.58 | 9.86 | 0.0007 | 3581.85 | 100 | 96 | 66 |

| Phase | Device | N | Min | Median | Max | SD | FCP | LCP | TBT | CLS | Speed Index | TTFB | Discovery | Load | Render delay | JS | Main | Rendering | Style/layout | Other |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| after | mobile | 5 | 57 | 61.0 | 62 | 1.85 | 1635.6 | 1635.6 | 11024.0 | 0.0 | 8357.6 | 92.93 | 71.74 | 332.16 | 4147.63 | 148.52 | 16431.42 | 150.33 | 1505.62 | 14590.82 |
| after | desktop | 5 | 61 | 63.0 | 87 | 9.74 | 347.76 | 620.0 | 1860.5 | 0.0007 | 2729.44 | 74.06 | 60.36 | 343.41 | 3372.17 | 30.2 | 2335.88 | 16.41 | 73.9 | 2189.8 |
| baseline | mobile | 1 | 35 | 35.0 | 35 | 0.0 | 3728.09 | 5724.61 | 1838.94 | 0.0003 | 15787.62 | 1640.55 | 116.41 | 2334.39 | 6245.91 | 2867.45 | 7031.43 | 173.4 | 1487.37 | 2414.64 |
| baseline | desktop | 1 | 62 | 62.0 | 62 | 0.0 | 574.25 | 623.38 | 1136.0 | 0.0013 | 3696.92 | 102.42 | 61.84 | 227.15 | 5014.11 | 30.18 | 2544.54 | 790.5 | 636.97 | 1055.02 |
| control | mobile | 1 | 96 | 96.0 | 96 | 0.0 | 850.04 | 850.04 | 235.0 | 0.0 | 1402.63 | 103.78 | - | - | 540.92 | 15.3 | 818.88 | 3.59 | 94.0 | 701.52 |
| control | desktop | 1 | 100 | 100.0 | 100 | 0.0 | 227.13 | 227.13 | 0.0 | 0.0 | 286.82 | 98.83 | - | - | 136.23 | 0.12 | 162.22 | 0.96 | 21.23 | 135.13 |
| final | mobile | 5 | 53 | 60.0 | 62 | 3.19 | 1483.35 | 1483.35 | 10942.5 | 0.0 | 10074.27 | 98.93 | 54.47 | 349.87 | 3737.57 | 139.71 | 14003.6 | 90.23 | 1136.02 | 12203.38 |
| final | desktop | 5 | 60 | 62.0 | 91 | 11.64 | 407.47 | 638.93 | 2745.5 | 0.0007 | 3853.41 | 122.34 | 53.18 | 405.11 | 4301.71 | 31.3 | 3179.23 | 15.7 | 264.83 | 3026.78 |

SD is population standard deviation. Zero SD for a single sample has no predictive meaning. Phase **after** refers to the previous report. The controls are diagnostic only. Standard Lighthouse 13.9.1 with headless Chrome 159 used disposable profiles and simulated throttling once, mobile 150 ms RTT, 1638.4 Kbps and 4x CPU, desktop 40 ms, 10240 Kbps and 1x CPU. Both profiles ran serially on loopback HTTPS. No performance settings disabled animations. The CLI sometimes lingered after output. The runner closed lingering CLI processes after completed JSON and HTML writes. All ten final reports contain scores, traces and DevTools logs. [Diagnostics](../reports/deep-20261227-1647/diagnostics.csv) and [metrics](../reports/deep-20261227-1647/metrics.csv) preserve audit details, warnings and settings.

## Browser loading and real work

Each matched homepage cell uses ten samples. The phone uses a 390 px viewport, 100 ms latency and 500,000 bytes/s download. Desktop is 1440 px. These browser runs are independent of Lighthouse simulation.

| Build | Width | Cache | N | Load | FCP | Control | Tab | TTFB |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| before | 390 | cold | 10 | 596.55 | 484.0 | 437.35 | 16.15 | 35.2 |
| before | 390 | warm | 10 | 156.9 | 190.0 | 133.55 | 18.95 | 31.1 |
| before | 1440 | cold | 10 | 315.5 | 286.0 | 290.45 | 15.6 | 34.1 |
| before | 1440 | warm | 10 | 175.05 | 206.0 | 131.95 | 16.0 | 30.0 |
| after | 390 | cold | 10 | 590.85 | 454.0 | 446.15 | 15.8 | 33.95 |
| after | 390 | warm | 10 | 193.5 | 200.0 | 142.55 | 15.8 | 30.0 |
| after | 1440 | cold | 10 | 321.1 | 290.0 | 279.8 | 15.35 | 30.4 |
| after | 1440 | warm | 10 | 159.15 | 192.0 | 124.95 | 14.05 | 30.85 |

Separate non-interleaved batches measured phone cold 839 to 894 and warm 316 to 225, desktop cold 439 to 353 and warm 223 to 242. The different directions make small changes inconclusive. The 500 ms phone target was missed.

The [full scan](../reports/deep-20261227-1647/tools.csv) covered 126 distinct paths per build with cold and warm samples. All 584 rows including homepage repeats returned HTTP 200 with zero reported console errors. Directory cold median went from 402 to 413 ms with 57 then 54 of 63 below one second. The 18 slow routes across both builds were retested. All 18 candidate loads finished below one second on that retry.

In the [alternating directory run](../reports/deep-20261227-1647/directory.csv), 61 then 62 of 63 cold loads finished below one second. After 51 complete route pairs the harness timed out. The last 12 ran in a fresh browser. The first candidate navigation there, /qr/smart-form, took 2,431 ms. Three further paired cold loads measured [1238, 320, 399] ms on the candidate. The original result remains included. Warm medians were 178 and 182 ms. Control readiness was 295 ms on both builds. The request count includes the document and static resource timings with nonzero transfer size. Separate passes measured eight and alternating passes ten for both builds. No new browser assets were introduced.

[Analysis](LIGHTHOUSE_DEEP_ANALYSIS.md) explains scoring and traces. [Rounds and rollback](PERFORMANCE_OPTIMIZATION_ROUNDS.md) documents the source change. [Remaining limitations](REMAINING_PERFORMANCE_LIMITATIONS.md) details testing, visual differences, third parties and production checks. A separate [GPU query](../reports/deep-20261227-1647/gpu.log) confirmed enabled GPU compositing and rasterization on AMD Radeon via ANGLE and Direct3D 11 in the ordinary browser fixture.
