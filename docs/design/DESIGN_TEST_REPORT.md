# Design verification

## Implemented and tested

Run the commands below from the project root with the existing Windows virtual environment, Node and Chrome. Each test starts the Flask application using the isolated local HTTP/HTTPS test fixture. No live accounts are required.

| Command | Observed result |
| --- | --- |
| node tests/design.cjs | Passed 28 viewport/theme combinations, six featured keys in order, no horizontal overflow, failed image loads or logged browser errors. Mobile favorites opened and Hindi heading and SVG checks passed. |
| node tests/icons.cjs | Passed desktop, tablet and small-screen icon checks in both themes. |
| node tests/navigation.cjs | Passed on 15 pages at 10 widths in both themes, including keyboard menu behavior, sign-in destination and guest help. Expected Event label updated to QuickEvent. |
| node tests/discovery.cjs | Passed search, keyboard, filters, favorites, recents, camera fallback, history, help and 110 responsive layouts. |
| node tests/paired_transfer.cjs | Passed pairing, sample downloads, cancellation, reload, resend and reconnect. |
| node tests/local_tools.cjs | Passed local PDF merge, split, ZIP, compression, page count and QR exports. |

The bundled jsQR decoder read https://shubhshare.duckdns.org/quickevent from the generated PNG. Git diff whitespace checks passed.

## Visual review

[Desktop, tablet and mobile comparison](../../reports/design/comparison.png) and [full screenshots](../../reports/design/screenshots.zip) are local outputs. The capture script recreates the individual PNGs under reports/design. The archive contains both themes at 320x568, 360x800, 375x812, 390x844, 412x915, 430x932, 768x1024, 1024x768, 1280x720, 1366x768, 1440x900 1920x1080 and two additional comparison sizes (1095x970 and 390x920), plus banner and footer views and the comparison sheet.

Reviewed desktop, tablet and phone samples in both themes. The desktop grid uses three columns and the phone grid uses two. Phone actions stack, and the search field comes before the heading. Reduced the mobile banner height, adjusted footer clearance and changed the promoted merge and conversion glyphs after review. The narrow banner can grow beyond 190px to keep the secondary action readable.

## Remaining limits

- Visually compared with the supplied desktop and mobile image. The layout omits device frames. Generated artwork, visible extra navigation icons, guest access help and responsive text wrapping differ from the mockup. The mobile dock stays fixed at the viewport bottom.
- External configuration and physical devices are needed to verify live Google OAuth, Drive permissions, a real event, camera pairing and physical QR readability.
- Not exhaustively tested are all 61 individual workflows, authenticated editors, PWA installation and offline upgrades, consent and ad integrations, 200% browser zoom, mobile keyboards, assistive technologies and cross-browser rendering. No production performance measurements or deployment were made.
