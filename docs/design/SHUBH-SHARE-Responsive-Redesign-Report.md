# SHUBH SHARE responsive homepage redesign

## Scope and design

The Flask application renders Jinja templates with shared SVG macros, Inter, CSS theme variables and vanilla JavaScript. The homepage keeps its original heading, send and receive links, pairing instructions, tool descriptions, installation control, favorites, recent tools, guides, FAQs, footer and policy links. A small inline SVG draws the plane, clouds and trail around the existing folder icon. It adds no network request. The QuickEvent banner reuses the lazy-loaded event prints and information QR. Its primary link covers the banner and the separate help link remains available.

The shared ChatGPT reference did not open in this environment. The written Paper Plane brief guided the layout. Visual similarity to the specific reference image is **NOT VERIFIED**.

## Source changes

| File | Change |
| --- | --- |
| `templates/home.html` | Flight illustration, revised transfer explanation, heading and search order, directory link and category placement |
| `templates/components/home_tools.html` | Render the existing nine featured tools as six popular cards and three secondary shortcuts |
| `templates/components/site_nav.html` | Include Help on the homepage only, preserving the existing menu, theme and session controls |
| `static/css/home-classic.css` | Responsive hero, actions, navigation, badges, grid, touch targets and reduced motion |
| `static/css/quickevent-banner.css` | Responsive text, photo positioning, actions and focus states |
| `static/js/home-classic.js` | Reuse the same cards in a single search index and move category controls alongside active results. Preserve ranking, preference IDs and history handling |

This report and local QA evidence are separate from the application. The working tree already contained Drive, support and infrastructure changes at the start. Those changes were left in place. No dependencies were added to the application.

## Acceptance checks

| Area | Result | Evidence |
| --- | --- | --- |
| Existing colours | PASS | Original purple theme, surfaces, button colours and per-tool badge colours in both themes |
| Branding | PASS | Shared wordmark, logo, favicon, typography and original QuickEvent photos |
| Icons | PASS | Chrome icon suite, both themes, menu, categories, translated labels and screenshot comparison |
| Existing functionality | NOT VERIFIED in full | Tested flows below passed. Real devices, external accounts and every tool operation were outside the controlled tests |
| Backend logic | PASS | No backend files edited for this task |
| API configuration | PASS | Existing API code and configuration unchanged |
| Routes | PASS | All 87 unique homepage link targets matched the baseline. The Flask registry and public page checks passed |
| SEO | PASS for regression checks | The same 13 captured head metadata and structured data entries and one H1. Canonical, robots, sitemap, guide, FAQ and policy configuration left intact |
| AdSense configuration | PASS for preservation | No changes to consent logic, ads.txt, ad scripts, indexing rules or advertising restrictions. This does not determine approval or full policy compliance |

## Desktop, tablet and phone comparisons

The first row is the original homepage. The second row is the redesign. Each comparison uses 1440, 768 and 390 CSS pixels, from left to right.

![Light theme comparison](../../reports/paper-plane/light-compare.png)

![Dark theme comparison](../../reports/paper-plane/dark-compare.png)

| Screen | Original light | Updated light | Original dark | Updated dark |
| --- | --- | --- | --- | --- |
| 1440px | [baseline](../../reports/paper-plane/baseline/light1440.png) | [after](../../reports/paper-plane/after/light1440.png) | [baseline](../../reports/paper-plane/baseline/dark1440.png) | [after](../../reports/paper-plane/after/dark1440.png) |
| 768px | [baseline](../../reports/paper-plane/baseline/light768.png) | [after](../../reports/paper-plane/after/light768.png) | [baseline](../../reports/paper-plane/baseline/dark768.png) | [after](../../reports/paper-plane/after/dark768.png) |
| 390px | [baseline](../../reports/paper-plane/baseline/light390.png) | [after](../../reports/paper-plane/after/light390.png) | [baseline](../../reports/paper-plane/baseline/dark390.png) | [after](../../reports/paper-plane/after/dark390.png) |

## Responsive checks

Local Chrome with the repository's loopback HTTPS fixture, synthetic credentials, mock providers and temporary storage. The initial grid had nine cards, including a one-column layout at 320px. The updated first grid has six. Compress PDF, Convert files and Scan QR appear below QuickEvent and stay searchable. The checks measured visible card and action geometry, icon presence, completed image failures, viewport width, heading count and navigation overlap. A negative width difference is scrollbar space.

| Viewports | Original columns | Updated columns | Light and dark |
| --- | --- | --- | --- |
| 320 × 568 | 1 | 2 | PASS |
| 360 × 800, 375 × 812, 390 × 844, 414 × 896, 480 × 820, 767 × 960 | 2 | 2 | PASS |
| 768 × 1024, 820 × 1180 | 2 | 3 | PASS |
| 1024 × 768 | 2 | 6 | PASS |
| 1280 × 800, 1366 × 768, 1440 × 900, 1920 × 1080 | 3 | 6 | PASS |

[Baseline measurements](../../reports/paper-plane/baseline/result.json) · [Updated measurements](../../reports/paper-plane/after/result.json)

## Build and functional testing

- Before editing, copied the original frontend files, captured 28 theme and viewport combinations, checked QR entry points and ran the public registry and route tests. Both Python tests passed. The baseline Docker image built successfully.
- **PASS** for `docker build -f Dockerfile.ec2 -t shubhshare:paper-after .`. A network-disabled disposable container built from that image served the new homepage to a Flask test client using synthetic settings. EC2, TLS and production data were not involved.
- 23 isolated Python tests passed across publishing, internal links, assets, release validation, support and selected QuickEvent flows. These included simulated Google Drive, owner access, private gallery, event creation, media, login, logout, CSRF and notification failures. No real mail was sent.
- `node tests/icons.cjs` passed. `node tests/discovery.cjs` passed search order, keyboard selection, English and Hindi labels, filters, favorites, recent tools, back and forward navigation, camera permission fallback and 110 layout cases.
- `node tests/paired_transfer.cjs` passed real local transfers across two browser contexts, repeated downloads, cancellation, reconnection and Unicode filenames. Files included PNG, JPG, PDF and text.
- `node tests/qr_baseline.cjs` found 15 entry points and export controls.
- `node tests/navigation.cjs` passed 15 pages at 10 widths in both themes, including menu interaction and keyboard checks.
- `node tests/workspace_flows.cjs` passed history, page headings, refresh, tool menus, search, QR downloads as PNG, SVG, JPEG and PDF, and scanning the downloaded QR back to the exact URL.
- Console and network checks passed on the completed fresh homepage runs. The fixture collects uncaught exceptions, console errors and error-level browser logs. A separate run that spanned the edits loaded old HTML with new JavaScript and exposed a missing secondary container. The updated initializer now tolerates the old markup. No unrelated pre-existing application error was confirmed in baseline testing.

## Performance

The first layout sweep ran alongside other workloads. Its LCP readings varied widely, including one 13.08 s sample at 1920 px and a missing sample at 320 px. A separate run alternated the original and updated templates and matching assets in one Chrome session against the same isolated HTTPS server with browser caching disabled. The Docker build finished during that run. These results are local observations with substantial timing noise.

| Viewport | Original median LCP | Updated median LCP | Updated maximum observed layout shift sum |
| --- | --- | --- | --- |
| 390 × 844 | 1.058 s (2 valid samples) | 1.608 s | 0 |
| 768 × 1024 | 2.372 s | 1.360 s | 0.0048 or less |
| 1440 × 900 | 0.992 s | 1.060 s | 0.0043 or less |

Three loads per version and viewport were attempted. A zero LCP means no observation and was excluded. The updated mobile and desktop medians were slower. The tablet median improved, though one updated tablet load took 4.34 s. All three updated medians met the 2.5 s target. The observed layout shift totals stayed below 0.1. The aggregate encoded resource size reported by Chrome changed from 381,033 to 383,629 bytes (+2,596 bytes). These small samples do not establish a production performance change.

The timing probe covered a search keystroke and Escape. The slowest recorded interaction event in the paired run was 48 ms. A separate layout sweep saw one 264 ms event at 820 px. These event durations do not establish INP. Field LCP, CLS and INP are **NOT VERIFIED**.

[Paired measurements](../../reports/paper-plane/timings.json) · [Original mobile banner](../../reports/paper-plane/baseline/event-mobile.png) · [Updated mobile banner](../../reports/paper-plane/after/event-mobile.png)

## Limitations

Physical iPhones, Android phones, Safari, real camera hardware, screen readers, production OAuth, AWS traffic, live ad delivery and end-to-end operation of every individual utility are **NOT VERIFIED**. The isolated tests cannot certify production Core Web Vitals or accessibility conformance. No production deployment or public server restart was performed for this redesign.

## Rollback

The backup is local under `reports/paper-plane/backup`. Keep it with the report because the repository ignores reports/. Review subsequent frontend work before restoring. From the repository root, restore only the six homepage files with PowerShell.

```powershell
$backup = 'reports\paper-plane\backup'
$files = @(
    'templates\home.html',
    'templates\components\home_tools.html',
    'templates\components\site_nav.html',
    'static\css\home-classic.css',
    'static\css\quickevent-banner.css',
    'static\js\home-classic.js'
)
foreach ($file in $files) {
    Copy-Item -LiteralPath (Join-Path $backup (Split-Path $file -Leaf)) -Destination $file
}
node tests/icons.cjs
```

Rebuild the local image if needed. No database restore, secrets change or volume operation is required.

