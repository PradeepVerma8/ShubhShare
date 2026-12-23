# QuickQR implementation ledger
Baseline 23fe44b plus the phone dialer patch. Backup in %LOCALAPPDATA%/ShubhQR-20261222-170715.

## Inventory
Flask app.py and config/tools.py register SEO pages, navigation and the shared qr_generator.html workspace. quickqr.js and quickqr.css implement create, scan, UPI, WhatsApp, Wi-Fi, URL, text, email, contact, location, phone, SMS, social, transfer and bulk. Preserve gradients, dots, corners, logos, margins, filename, reset, correction, resolution, test, copy, print, send, PNG, JPEG, SVG, PDF, camera controls, image upload, CSV and ZIP. Dependencies include QRCodeStyling, tool-libraries.js (jsQR, jsPDF, JSZip), transfer handoff, theme and UI macros. QuickEvent accounts, security.py and database.py supply login, CSRF and storage.

## Work order
- [x] Audit and archive
- [x] Regression baseline
- [x] Searchable bilingual QR directory and shortcuts
- [x] Generator, templates and payload improvements
- [x] Doctor and safety checks with verified rebuilds
- [x] Print PDF and PNG, CSV mapping and verified bulk ZIP
- [x] Document sessions and correction
- [x] Dynamic and limited access
- [x] Multi-action and contact pages with shared vCard builder
- [x] Event stages and guest PIN gated missing-photo requests
- [x] IT support and per-asset staff roles
- [x] Hosted visit counts and owner management
- [x] Local regression, authorization, responsive checks and handover
- [x] Optional local English OCR, named templates, adjustable crop and multiple timed destination changes

## Remaining feature depth
- [ ] Localize the individual advanced forms and messages. Directory labels have an English/Hindi switch.
- [ ] Add per-logo obstruction measurement, full quiet-zone analysis and direct camera to Doctor.
- [ ] Add richer design presets with logo background, event branding, cover images and drag-and-drop action sorting.
- [ ] Expand Print Studio with multi-column CSV and vector sheets.
- [ ] Add batch retry and structured type encoders beyond plain text and URLs. Test worker support.
- [ ] Add Smart Form DPI and explicit ratio rules and multipage PDF compression.
- [ ] Add a dedicated abuse queue and visitor-consent design for unique estimates.
- [ ] Add event RSVP, time-zone selector, guest reference images, private matching and photographer delivery through the existing permissions model.
- [ ] Add cross-asset organization policies, escalation and reporter confirmation. Keep assignments scoped to authorized staff.
- [ ] Verify real devices, external identity providers, hosted PostgreSQL and resource use before enabling production.
