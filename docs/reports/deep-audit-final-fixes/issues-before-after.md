# Issue comparison

Issue | URL | Before | After | Evidence | Status
---|---|---|---|---|---
01 | /qr/one-time | Previous PIN and five reveals remained after edit | Preview cleared | deep.cjs and QR platform tests | PARTIALLY VERIFIED
02 | /qr/dynamic | Invalid demo text printed | Blocked before rendering | deep.cjs and test_deep_destinations | PARTIALLY VERIFIED
03 | Four guide URLs in the editorial CSV | Convert Now | Compress Image, Create PDF, Convert to Images, Resize Image | Browser button readings and source checks | PARTIALLY VERIFIED
04 | / | Three misses and three noisy sets | All six intended results, 120 correct top results | search-keyword-test-results.csv | VERIFIED FIXED
05 | /how-it-works | Mandatory PIN wording | Conditional invitation and session wording in English and Hindi | Template inspection | PARTIALLY VERIFIED
06 | /jpg-to-png and image presets | JPEG background visible | Hidden in browser on PNG | deep.cjs | PARTIALLY VERIFIED
07 | /qr/smart-form | Three PDF limits | One PDF limit for marksheet | deep.cjs | PARTIALLY VERIFIED
08 | / Favorites | Generic no match message | Separate bilingual heading, hint and action | deep_settings.cjs verified initial empty, add, final removal, action and no search results | VERIFIED FIXED
09 | /qr/print-studio | Fixed plural suffix | Shared count helper for page, column and row | qr_studio.cjs verified two labels on one page | VERIFIED FIXED
10 | /guides/compress-pdf, /guides/combine-split-pdfs, /data-deletion | Missing dedicated guide and contextual instructions | Guide, separate actions and QR retention section added | Local page and link CSVs | PARTIALLY VERIFIED
