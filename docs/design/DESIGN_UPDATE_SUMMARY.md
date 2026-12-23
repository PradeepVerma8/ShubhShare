# SHUBH SHARE design update

The homepage now opens with direct Send and Receive actions, followed by searchable shortcuts, QuickEvent and the existing discovery and help sections. The six featured cards are presentation choices in the template. Registry routes remain unchanged. Local Inter, SVG macros, theme preferences and existing navigation and footer components are reused.

Shared styling changes apply to public pages and tools through platform.css. Internal editors retain their specialized layouts. Most page template edits only update the stylesheet version. The follow-up comparison used Shubh Share responsive dark mode UI.png. The new generated folder, paired wedding prints, logo, light wave, banner dimensions, mobile card order and typography follow that reference. The two-column compact grid places Create QR before Convert files and keeps keyboard order consistent. The initial screenshot showed fewer controls. The project requires visible icons, so the header retains sign-in and theme controls on phones and the navigation icons on desktop. The phone guest instructions link uses a help icon with an accessible translated name. The banner keeps accurate PIN guidance.

## Changed files

- static/css/home-classic.css
- static/css/platform.css
- static/css/quickevent-banner.css
- static/js/home-classic.js
- templates/components/QuickEventBanner.html
- templates/components/home_tools.html
- templates/components/site_nav.html
- templates/components/ui.html
- templates/converter.html
- templates/home.html
- templates/passport.html
- templates/qr_generator.html
- templates/quickevent.html
- templates/quickevent_admin.html
- templates/quickevent_admin_login.html
- templates/quickevent_dashboard.html
- templates/quickevent_drive_setup.html
- templates/quickevent_error.html
- templates/quickevent_photographer.html
- templates/quickevent_photographer_login.html
- templates/quickevent_pin.html
- templates/scanner.html
- templates/seo_landing.html
- templates/status.html
- templates/transfer/screen.html
- tests/navigation.cjs

## Added files

- static/images/transfer-folder.webp and static/images/event-prints.webp are generated transparent artwork. No customer photographs were used.
- static/images/share-wave.svg contains the decorative curves.
- static/images/event-info.png encodes the public QuickEvent URL on shubhshare.duckdns.org. Regenerate it if the domain changes.
- tests/design.cjs captures both themes under reports/design, a local output directory.
- DESIGN_UPDATE_SUMMARY.md, DESIGN_FEATURE_CHECKLIST.md, DESIGN_TEST_REPORT.md and DESIGN_ROLLBACK.md document this change.

## Local preview and deployment

Run .\start.ps1 from the project root for normal local use. For isolated checks use the commands in DESIGN_TEST_REPORT.md. Before deployment include all four new images, changed templates, CSS and JS together. Follow DEPLOYMENT.md for your host, restart the application and verify the static files, app installation, sign-in and transfer on staging. No database migration is needed. No deployment was performed.
