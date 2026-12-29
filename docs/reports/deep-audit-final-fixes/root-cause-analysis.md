# Root causes and implementation

1. static/js/qr-hosted.js generated a static summary without edit listeners. Invalidate the preview on edits, paste, drop, file changes and reset. Empty payloads now fail validation.
2. The custom preview bypassed native form submission. The editor validates HTTPS destinations before reading them. qr_validation.py checks raw address boundaries and rejects malformed ports.
3. config/guides.py used a generic converter action after specialized button names changed. tests/deep.cjs compares actual labels to the steps.
4. static/js/tool-search.js matched generic terms regardless of intent. A normalized lookup built once selects a specific existing card before broad matching.
5. templates/how_it_works.html had its own invitation instructions independent of policy copy. Both languages now mention optional PINs.
6. templates/converter.html and static/js/quickconvert.js shared controls across encoders. Disable irrelevant inputs and update visibility on preset, reset and format changes. Batch JPEG uses the selected matte.
7. static/js/qr-form.js built the same fields for every request. Each row now updates itself and excludes disabled values. qr_validation.py normalizes irrelevant dimensions or page counts.
8. templates/home.html and static/js/home-classic.js shared one empty state. Separate text nodes preserve the icon and existing button behavior.
9. static/js/qr-print.js and static/js/qr-form.js used unconditional suffixes. static/js/qr-core.js supplies a count helper.
10. config/guides.py lacked a dedicated article. templates/components/seo_tool_content.html and templates/seo_landing.html add contextual actions. templates/components/policy_content.html explains hosted records separately from transfers.
