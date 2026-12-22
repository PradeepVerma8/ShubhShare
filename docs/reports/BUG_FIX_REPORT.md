# SHUBH SHARE bug fix report

Local review on 18 December 2026. No changes to the domain, hosting, production data, database schema, transfer cryptography or configured limits.

## Sender selection and recovery · FIXED AND VERIFIED

The baseline sender worked with its matching template. Each of `selected`, `uploadLabel`, `status` and `uploadBtn` existed once. Removing the label to reproduce an older template exposed the reported exception. Selection called `put("uploadLabel", ...)`, which assigned `textContent` to a missing element. The exception interrupted rendering before the controls could reflect the selection. The same path runs for PNG and PDF. This establishes a local failure mechanism. The original live HTML and cached script pair were unavailable, so the production trigger is unconfirmed.

The sender now establishes a dedicated text span inside the upload button before wiring selection, including on older markup. It preserves the SVG. The current template and versioned assets provide the selection list and controls. Picker and drop input share validation and rendering. File rows include names, types, sizes and previews or file icons. Users can add, remove and clear selections. Duplicate checks compare contents for matching metadata. Removed previews release their object URLs. The existing encrypted transport still requires an explicit upload action.

The previous expiry message directed people to reconnect without offering that action. The terminal state now exposes restart links outside the cleared workspace. Recoverable network errors use the existing bounded retry and manual retry paths. An expired session requires new credentials.

## Workspace behavior · FIXED AND VERIFIED

- QuickQR previously treated a result-rendering exception as a decoding failure. A missing result-action icon template could produce an error after the decoded text was visible. Rendering now has an SVG fallback and separate error handling. Starting a new scan invalidates previous asynchronous work and clears stale feedback.
- QuickConvert previously put equal lengths into the increase branch. Comparisons now use raw bytes and separate unchanged, reduced and increased results. Size feedback includes exact differences and explains overhead. Results include dimensions and target-size feedback.
- A compatible switch could clear the queue and start a second asynchronous import that raced a new selection. QuickConvert now retains compatible decoded inputs during tool switches. The previously failing crop-to-conversion multi-input case and batch ZIP now pass.
- Workspace changes used to update local controls without updating the address or page information. Shared navigation now records public destinations and synchronizes page content. See [navigation results](NAVIGATION_TEST_REPORT.md).
- The same search text had different results across entry points. Shared matching now covers the requested aliases. Trimmed whitespace in the SVG macro so translated navigation labels remain recognizable.

## Additional controls · IMPLEMENTED BUT NOT VERIFIED

The full matrix of mid-operation cancellation, reset, switching with unsaved outputs, every file-type preview, and failure during metadata retrieval has not been exercised. QuickPassport reuses compatible source photos. Exact crop and editing settings may be tool-specific. No claim is made about preserving unsaved work across a full browser reload.

## Source inventory

Changes are relative to the local source snapshot taken before this functionality pass. It already included the restored icons. The project had no separate version history available for comparison.

### Modified files

- `CHANGELOG.md`
- `app.py`
- `config/tools.py`
- `static/css/home-classic.css`
- `static/css/platform.css`
- `static/css/transfer.css`
- `static/js/home-classic.js`
- `static/js/navigation.js`
- `static/js/quickconvert.js`
- `static/js/quickpassport.js`
- `static/js/quickqr.js`
- `static/js/theme.js`
- `static/js/transfer/session.js`
- `templates/components/site_nav.html`
- `templates/components/tool_intro.html`
- `templates/components/ui.html`
- `templates/converter.html`
- `templates/home.html`
- `templates/index.html`
- `templates/passport.html`
- `templates/qr_generator.html`
- `templates/quickevent.html`
- `templates/scanner.html`
- `templates/seo_landing.html`
- `templates/transfer/screen.html`
- `tests/guide_checks.cjs`
- `tests/icons.cjs`
- `tests/image_outputs.cjs`
- `tests/local_tools.cjs`
- `tests/test_publishing.py`
- `tests/transfer_browser.cjs`

### Added files

- `BUG_FIX_REPORT.md`
- `FUNCTIONALITY_TEST_REPORT.md`
- `NAVIGATION_TEST_REPORT.md`
- `static/js/tool-router.js`
- `static/js/tool-search.js`
- `tests/paired_transfer.cjs`
- `tests/workspace_flows.cjs`

### Local review artifacts

[Before and after screenshots](../../local/functional-review/index.html) use synthetic files, with the sender pairing code and QR hidden. Logs and the source snapshot stay outside the [release ZIP](../../local/releases/SHUBH-SHARE-web.zip). See [functional evidence and limitations](FUNCTIONALITY_TEST_REPORT.md).
