# Navigation test report

Local Chrome and Flask checks on 18 December 2026. The source of the page titles, instructions and related content is the existing page configuration.

| Phase | Status | Scope and evidence |
|---|---|---|
| 4 · PDF discovery | ALREADY WORKING AND VERIFIED | Merge, Split and Compress PDF were already registered locally. All three links rendered at visible widths within the PDF section of All Tools. No duplicate cards added. |
| 4 · Registry | FIXED AND VERIFIED | Shared tool metadata, URL selection, format information, icons, categories and aliases. The Flask registry test checked required fields and opened search, directory and public destinations with redirects followed. All returned 200 with a heading. |
| 5 · Workspace history | FIXED AND VERIFIED | Four transitions below passed in Chrome, including refresh and history. |
| 6 · Direct URLs | FIXED AND VERIFIED | Clean QR pages open functional workspaces. Generic image-to-PDF and PDF-to-image entries are available. Existing converter, passport and QR entry points still respond. Guide and policy links remain available. |
| 7 · Menu | FIXED AND VERIFIED | Expanded categories and checked link bounds and SVG widths at 320, 768 and 1366 in both themes. Escape restored focus and an outside click released scroll lock. |
| 8 · Breadcrumbs and Share Tool | FIXED AND VERIFIED | Current breadcrumb and H1 matched after switches. The link builder uses a public destination and excludes private input. A test clipboard received only the origin and /merge-pdf from a link containing a synthetic query and fragment. |
| 9 · Search | FIXED AND VERIFIED | Each query below produced one matching visible destination on both pages. Keyboard selection, categories and Hindi persisted through discovery tests. |
| 13 · Saved tools | ALREADY WORKING AND VERIFIED | Browser discovery checks covered favorites and recents with local preferences. |
| 13 · Additional history controls | IMPLEMENTED BUT NOT VERIFIED | Deep links now use registry identifiers, saved entries are filtered and recent history can be cleared. Full combinations of consent, unknown IDs, Hindi and clearing across tabs were not tested. |

## History cases

| Start | Control destination | Verified |
|---|---|---|
| /merge-pdf | /compress-pdf | Active PDF tab, address, title change, heading, breadcrumb, Back, Forward and refresh |
| /image-compressor | /image-resizer | Same checks with resize controls |
| /qr-code-scanner | /bulk-qr-code-generator | Same checks with the bulk tab |
| /passport-photo-editor | /passport-photo-resizer | Same checks with the resizer tab |

The router only records a mode, public URL, initial-page flag and position. It fetches public page information and cancels obsolete requests. It replaces relevant metadata, steps and related content without rebuilding the file inputs. The browser assertions check the original title on Back and the new title on reload. Exhaustive metadata and settings comparisons for every switch direction remain **IMPLEMENTED BUT NOT VERIFIED**.

## Search checks

| Queries entered on both / and /all-tools | Expected destination |
|---|---|
| Merge PDF, PDF Merge | Merge PDF |
| Split PDF | Split PDF |
| PDF Compressor, Compress PDF | Compress PDF |
| JPG to PDF | JPG to PDF |
| JPG to JPEG | Image converter with the existing equivalence explanation |
| PNG to JPG | PNG to JPG |
| QR Scanner, Bulk QR | Scanner and bulk QR respectively |
| Passport Photo, Background Remover | Passport maker and background removal respectively |
| Image Resize | Image resizer |
| File Transfer | File transfer |
| OCR, Scan Document | Document scanner |

## Coverage

The directory preset suite opened 51 entries, found 46 workspaces and checked two distinct launch links. It checked active presets and formats where specified at 320, 360, 375, 390, 412, 430, 768, 1024, 1366, 1440 and 1920 CSS pixels. Public-page validation followed internal links, anchors and assets including guides. No production crawler, live indexing, external destination or actual phone keyboard was tested.

See [functional test results](FUNCTIONALITY_TEST_REPORT.md) and [before and after captures](../../local/functional-review/index.html).
