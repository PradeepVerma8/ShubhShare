# SHUBH SHARE QuickQR upgrade

The source changes are local. The existing Flask application, templates, registry, QuickEvent organizer sessions, storage connection and browser libraries remain in use. No production rollout was performed. The release still needs the checks in QR_DEPLOYMENT_GUIDE.md.

## What changed

- The existing generator now has a searchable four-category directory, local favorites and recent tool IDs, English and Hindi directory labels, ten design templates, local style reuse, poster and transparent PNG export, CSV mapping and row edits. The phone payload retains the dialer scheme and adds no automatic country prefix.
- QR Doctor compares original decoding with five simulations and measures resolution, brightness range and available edge space. All nine checks count equally toward the estimate. Rebuilds require matching text and decoded bytes. Safety Scanner reviews text, images or camera input locally. Findings are heuristic. It does not fetch destinations.
- Print Studio supports millimetre paper sizes, repeated labels, custom grids, brand images, borders, captions, serials, PNG sheets and PDF export. Each rendered code is decoded before export. A CSV here uses a single column. Rebuilding from an image uses decoded text and does not preserve decorative artwork.
- Smart Form supports eight editable requests, named local requirement templates, manual code or fragment link, image preparation, basic PDF checks, optional English screenshot OCR, individual feedback, replacement and approval. Access expires 30 minutes after creation or last successful upload. Only the current version of each file is stored. Polling backs off to 30 seconds.
- The dashboard manages hosted records. Dynamic codes support time-based changes, destination history, fallback, pause, expiry and visit limits. The destination page shows a hostname and requires a click. One-time links require deliberate reveal or download, optionally protected by a PIN.
- Hosted profiles support ordered links, edits and card downloads. Static and hosted contacts share a vCard serializer. Smart Event uses four stages with an India-time editor, override and a link to the existing gallery when allowed. A rotated invitation must come from the organizer. Guests can request photos after existing authorization.
- IT assets support private metadata, issue categories, priority, duplicate detection, status lookup, owner-managed membership and service history. The administrator is the asset owner. IT managers can assign tickets. Senior and junior engineers see their own assignments. Public reporters see only a status from a ticket ID.
- Analytics uses coarse server-recorded visits to public pages. There is no tracking of offline scans, unique visitors or precise location. Range reports offer daily, weekly, device, browser, platform and per-code comparisons with CSV and browser printing.

## Source inventory

| Area | Files |
|---|---|
| Modified Python and dependencies | app.py, config/tools.py, security.py, requirements.txt |
| New backend | config/qr_tools.py, qr_api.py, qr_store.py, qr_validation.py |
| Modified templates and script | templates/qr_generator.html, templates/components/site_nav.html, templates/components/ui.html, static/js/quickqr.js |
| New UI | templates/qr_studio.html, templates/components/qr_directory.html, static/css/qr-studio.css |
| New scripts in static/js | qr-core.js, qr-client.js, qr-directory.js, qr-design.js, qr-vcard.js, qr-local.js, qr-print.js, qr-form.js, qr-hosted.js, qr-stats.js |
| Updated tests | tests/qr_unicode.cjs, tests/test_readiness.py, tests/transfer_server.py |
| Added tests | tests/qr_baseline.cjs, tests/qr_studio.cjs, tests/test_qr_platform.py |
| Handover | QR_FEATURE_CHECKLIST.md, QR_DATABASE_MIGRATIONS.md, QR_TEST_REPORT.md, QR_DEPLOYMENT_GUIDE.md and this summary |

## Compatibility and release scope

All existing generator and scanner routes remain registered, including static SEO pages. Dashboard and recipient paths are private for indexing. Existing transfer privacy controls remain separate. The new hosted operations require application availability, stable HTTPS and a valid QuickEvent account for management.

The workspace backup is in %LOCALAPPDATA%/ShubhQR-20261222-170715. It contains the tracked source archive at 23fe44b, pre-upgrade phone changes, copies of the three edited QR files and the requested specification. It excludes live databases and credentials outside Git. The feature checklist and test report identify unfinished work. Do not treat the upgrade as production-certified.
