# Functional verification

The [existing registry-level matrix](../local-qa-2026-12-28/README.md) lists one local scenario per entry. Combined with this session's functional reruns, 61 registered entries represent 60 destinations. The earlier Convert files row is now a search alias. Counting each destination once gives 59 PASSED, 1 PARTIALLY TESTED (QuickEvent), 0 FAILED and 0 NOT TESTED for the listed basic workflows. These counts reuse earlier evidence, including variant coverage. They do not certify all edge cases, external providers or direct WebRTC connectivity.

| Tool name | Test input | Expected result | Actual result | Status |
|---|---|---|---|---|
| Send and Receive | Two Chrome contexts, tiny text, JPG, PNG, multiple PDF files | Matching downloaded files, cancel and reconnect | Verified by paired_transfer.log | PASSED |
| Direct WebRTC | QR, ten receivers, eleventh attempt, follow-up download | Exact bytes, receiver limit, cleanup | Default isolated Chrome timed out. Same-host diagnostic passed with local mDNS hiding disabled | PARTIALLY TESTED |
| Receive ZIP | Cancel during packaging, retry | No false acknowledgement | 14 receive checks passed | PASSED |
| Image Compressor | Synthetic PNG, JPEG and WebP, 1–1024 KiB, malformed images and duplicate names | Honest status and output bytes | All five states, reset, rejection and real blobs verified | PASSED |
| Image conversion | Six format pairs and alpha | Decode correct image | All six verified | PASSED |
| Resize, crop, rotate and batch | Pixel values, percentages, ZIP | Retain intended proportions and contents | Reopened outputs in image_outputs.log | PASSED |
| Passport maker and print | 35 × 45 mm at 300 DPI | 413 × 531 pixels and print sheet | Reopened JPEG, PNG, PDF and eight ZIP portraits | PASSED |
| Passport compressor | 500 × 600 synthetic image | JPEG within 100 KiB | Dimensions and bytes verified | PASSED |
| Background and portrait editing | Prior synthetic portrait fixture | Alpha, masks, face crop and editor handling | Color, mobile, multiple face and manual edit checks passed | PASSED |
| Merge, Split, Compress and PDF to Image | PDF clipboard, corrupt, password and oversized fixtures | Reject invalid batch, retain valid PDF | Checked four routes and 251-page rejection | PASSED |
| PDF conversion | JPG, PNG, two-page PDF | Correct raster, page counts and order | Validated generated files, individual pages and ZIP | PASSED |
| Scan to PDF | Synthetic photos and different orientations | Correct geometry | Corners, drag, rotation, margins and A4 passed | PASSED |
| QR generation and scanning | Unicode, PNG, JPEG, PDF, SVG and bulk ZIP | Exact payload | 36 independent ZXing matches plus browser scan | PASSED |
| Hosted QR tools | Temporary owner, synthetic records | Reopen and inspect records | Digital card, event, multi-action, analytics and QR studio passed | PASSED |
| QuickEvent | Temporary events, PIN, permissions and mocked Drive | Enforce access, handle retries | Guest, gallery, consent and album tests passed. Live providers untested | PARTIALLY TESTED |

See [attempt history](suites.csv), individual logs, [decoder output](decode.log), [Python results](python-final.log) and [visual checks](visual.csv). One Node suite can contain many actions. Each suite counts once. The initial workspace assertion expected a discarded larger candidate to be a downloaded size increase. The updated assertion checks the visible warning, actual larger candidate and retention of the original. QR export and exact URL scan then passed.

Remaining manual checks include physical camera capture, real keyboards, cross-network connectivity, signed-in Google OAuth, Drive permissions and expiry on real infrastructure. No live account was used.

Final counts are 182 Python cases, 179 passed, three PostgreSQL fixture skips, zero failures. Of 31 Node suite entry points, 28 use a browser and three are standalone. The last recorded attempt passed for all 31. The live test needed a local-only flag after the default offline setup failed. This gives 27 standard browser passes plus one diagnostic pass. The independent decoder was checked separately. There is no single assertion count across these runners.
