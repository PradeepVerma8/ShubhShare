# Visual regression report

27 December 2026 · Chrome · SHUBH SHARE

**PASSED** The final comparison matched **92/92** screenshot pairs exactly in RGB, including **16/16** homepage comparisons. No CSS difference masks, cropping or pixel tolerance were used.

| Surface | Coverage | Result |
|---|---|---|
| Home | 320, 375, 390, 430, 768, 1024, 1366, 1920 px, light and dark | PASSED · 16 pairs |
| All Tools, Merge PDF, Image Converter, passport, scanner, QR generator, QuickEvent, Receive, Help, How it works and QR Doctor | 390, 768, 1366 px, light and dark | PASSED · 66 pairs |
| Search and footer | 390 and 1366 px in both themes | PASSED · 8 pairs |
| Open mobile menu | 390 px in both themes | PASSED · 2 pairs |

## Investigation and retest

1. **FAILED** The [initial comparison](../reports/speed-20261227/visual-initial.csv) matched 81/92. Six differences were within the small banner QR graphic, four were within the live Receive timestamp, and one PDF comparison differed by one color level at one pixel. Both builds loaded the same media bytes. These observations were kept.
2. **FAILED** The [first paired check](../reports/speed-20261227/visual-repeat.csv) in a shared browser matched 21/24. The original QR, PDF and timestamp differences did not recur. Three different homepage comparisons differed by one intensity level around brand lettering. The QR and photo rectangles and natural image dimensions matched. The QR's HTML dimensions were aligned with its 370 × 370 source and it now uses ordinary eager discovery. The existing CSS keeps the original display size.
3. **FIXED** The [final paired check](../reports/speed-20261227/visual-final.csv) used matching fresh test servers and the same browser per batch. It used software rendering, sRGB, no LCD subpixel text and no partial rasterization. It waited for fonts, visible image decode and finite transitions, paused repeating animations at a common frame and used one fixed displayed time on both sides. The viewport was settled at 900 px high. These controls were confined to screenshot capture. No animation, font, clock or visible text was changed in production for the comparison.
4. **FIXED** The screenshot metadata logger originally tried to parse an unset preview image URL on the passport and QR pages. It recorded 50 matching pairs across the two interrupted batches. The remaining 42 were captured with empty image URLs handled in the logger. No project assertion was changed.

## Interaction coverage

**PASSED** The icon suite passed after the transfer policy correction. The mobile first-load suite checked overflow and the loaded stylesheet rules. Navigation covered 15 pages at 10 widths in both themes. The preset checks covered 63 directory entries and 58 workspaces at 11 widths. Discovery covered keyboard input, search, back/forward, categories, favorites and recent tools. These runs did not reproduce the historical menu-focus or search failure. The English and Hindi label paths and download, progress and error flows were exercised in browser tests.

**UNVERIFIED** The comparison establishes equivalence for the captured states. It does not cover every transient frame, modal, device camera, operating-system file picker, system permission prompt, browser zoom, hardware GPU, Android back action or installed Android WebView. No native changes were made.

The [184 before and after screenshots](../reports/speed-20261227/screenshots.zip) accompany the per-file difference records.
