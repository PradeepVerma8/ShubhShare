# All tools speed report

27 December 2026 · Local Chrome HTTPS · [CSV with every timing and counter](all-tools-performance.csv)

## Results

The directory median went from **391 to 304 ms**. 56 of 63 entries loaded faster in this sample. 63 were under one second after the changes. Median readiness was 374 → 303 ms. The Tab response was 16 → 17 ms. First contentful paint was 312 → 216 ms.

| Group | Load B | Load A | Ready B | Ready A | TTFB B | TTFB A | Req B | Req A | Wire B | Wire A |
|---|---|---|---|---|---|---|---|---|---|---|
| Directory cold | 391 | 304 | 374 | 303 | 26 | 30 | 20 | 8 | 188923 | 124685 |
| Directory warm | 202 | 180 | 130 | 122 | 26 | 28 | 1 | 1 | 72686 | 14789 |
| public (5) | 270 | 225 | 268 | 172 | 24 | 25 | 12 | 7 | 71986 | 30633 |
| qr (27) | 440 | 311 | 416 | 318 | 25 | 30 | 23 | 9 | 190382 | 179837 |
| converter (21) | 349 | 291 | 309 | 276 | 28 | 32 | 18 | 8 | 139116 | 62985 |
| passport (8) | 429 | 326 | 369 | 287 | 26 | 29 | 20 | 9 | 221724 | 124626 |
| event (1) | 271 | 204 | 231 | 157 | 54 | 49 | 14 | 7 | 124006 | 115815 |
| transfer (1) | 931 | 421 | 528 | 366 | 69 | 70 | 26 | 21 | 207266 | 200583 |

The slowest five after optimization were `/passport-size-photo-maker` (979 ms), `/qr/multi-action` (471 ms), `/qr-code-generator` (449 ms), `/file-transfer` (433 ms), `/receive` (421 ms).

Entries still taking one second or more were none.


Fastest cold loads were /document-scanner (204 ms) → /qr-code-file-transfer (171 ms). Slowest were /passport-size-photo-maker (3,128 ms) → /passport-size-photo-maker (979 ms). The one-second goal is assessed per directory URL. The separate 500 ms target concerns the median.

**PASSED** Median cold requests to first-party document and static paths changed from 20 → 8. Encoded JS went from 38,064 → 36,371 bytes, CSS from 24,027 → 16,913 bytes. Median cold transfer including the document and local static assets went from 188,923 → 124,685 bytes. The median warm load was 202 → 180 ms. These are independent medians. The sums need not agree.

**UNVERIFIED** A single pair cannot establish the speed change for an individual route. Slower cold observations were `/file-transfer`, `/document-scanner`, `/png-to-jpg`, `/webp-to-png`, `/image-compressor`, `/qr/multi-action`, `/qr/print-studio`. Review their request counts, readiness, TTFB and repeat timings alongside load. Even when time increases, fewer blocking files can be verified directly. No first interaction was held behind a newly added loader.

## Coverage and measurement

The inventory combines the actual 63-entry directory with distinct route/public URLs from the tool catalog, 14 information pages, 32 guides, the homepage and four transfer entry paths. It yielded 126 unique URLs. The tool preset suite independently verified 58 workspaces and two launch links. Shared actions such as OCR, encrypted file transfer, print sheets and PDF output are tested within those workspaces. Admin, OAuth callbacks, session APIs and signed files were excluded from public speed testing. `/transfer/live` reaches `/receive` when there is no live session.

**PASSED** The final comparison alternated which build ran first by URL. It used two local HTTPS servers, the pre-edit snapshot and the final sources, one fresh browser profile per batch and separate cold and immediate warm navigations. Cookies were cleared before each build's pair. Cold cleared Chrome's HTTP cache. Warm retained it. Sockets, OS filesystem caches and Flask workers can be warm even when the browser cache is cold. The 1440 × 850 tool sweep used no added latency or CPU slowdown. Five homepage cold/warm pairs were measured per width and build. The 390 × 850 viewport used 100 ms latency and 500,000 / 200,000 bytes per second download / upload. These are browser lab measurements. Lighthouse mobile emulation is a different workload.

**FAILED** One first-pass baseline cold visit to `/qr/dynamic` logged ERR_NO_BUFFER_SPACE on platform.css. The same snapshot passed its separate cold/warm retry without console errors. The original observation remains in [first-pass rows](../reports/speed-20261227/tools-first-pass.csv). That first sweep saw a 1,037 → 315 ms median across the 63 entries, 20 → 8 median requests and 62/63 final entries below a second. Observed machine load varied between sweeps. Use the interleaved table below for the closer comparison. See the [first homepage samples](../reports/speed-20261227/homepage-browser.csv) and [interleaved homepage samples](../reports/speed-20261227/homepage-matched.csv).

**FAILED → PASSED** During the alternating run a /file-status poll returned 403 after a baseline Send visit when the harness cleared its session cookie. The console event was counted on the following baseline UPI shortcut. The UPI navigation itself returned 200. [Replaying Send and UPI](../reports/speed-20261227/transition-retest.csv) after leaving the prior document before clearing cookies produced eight clean cold and warm visits across the two builds. The original count stays in the CSV. None of the 252 final tool and page visits logged an error.

## Targeted repeats

**PASSED** All 72 additional navigations completed without a console error. The [repeat data](../reports/speed-20261227/slow-page-repeats.csv) retain the original samples plus two more alternating cold/warm pairs on the seven slower entries, the slowest final route and All Tools. Medians below use the three observations per build and mode for each selected route. These targeted checks are separate from the full 63-entry comparison. The original sweep visited home first and could reuse service-worker assets such as the public font. The repeat launched directly into tools, so request and byte counts can differ across batches.

| URL | Cold B | Cold A | Ready B | Ready A | Requests B | Requests A | Wire B | Wire A |
|---|---|---|---|---|---|---|---|---|
| /file-transfer | 333 | 433 | 319 | 423 | 14 | 9 | 121948 | 80072 |
| /document-scanner | 205 | 257 | 191 | 251 | 14 | 9 | 121313 | 79961 |
| /png-to-jpg | 381 | 346 | 384 | 352 | 20 | 10 | 188455 | 112251 |
| /webp-to-png | 316 | 277 | 277 | 272 | 20 | 10 | 188332 | 112237 |
| /image-compressor | 387 | 318 | 318 | 303 | 20 | 10 | 188785 | 112443 |
| /qr/multi-action | 386 | 370 | 394 | 381 | 23 | 15 | 189578 | 180032 |
| /qr/print-studio | 315 | 331 | 311 | 296 | 23 | 15 | 188923 | 179377 |
| /passport-size-photo-maker | 470 | 360 | 464 | 356 | 20 | 9 | 223282 | 125013 |
| /all-tools | 274 | 292 | 220 | 269 | 15 | 10 | 195496 | 90806 |


**UNVERIFIED** Four of the seven initial slowdowns reversed in the three-sample medians. The remaining directory entries with higher medians were file-transfer, document-scanner and QR Print Studio. The document-scanner landing page painted earlier (216 → 160 ms median FCP) but load ended later. Print Studio painted earlier too. File-transfer was first in the repeat batch and ranged from 247 to 1,131 ms on the snapshot and 224 to 806 ms on the current build. All Tools still showed a small load increase. The last completed assets differed between runs, including the font, footer, QR module and isolated ad stub. The observations do not identify a single bottleneck that can be safely removed. The official ad script and required tool modules remain in place.

## Why the older median moved

| Single visits in ms | Earlier baseline | Earlier candidate | Matched snapshot | Matched current |
|---|---|---|---|---|
| /all-tools | 682 | 843 | 247 | 267 |
| /converter | 868 | 1014 | 538 | 400 |
| /scanner | 420 | 477 | 2,783 | 824 |
| /passport | 449 | 640 | 592 | 326 |
| /qr-generator | 770 | 914 | 594 | 398 |
| Median | 682 | 843 | 592 | 398 |

The [earlier 682 → 843 ms numbers](PERFORMANCE_COMPARISON.md) came from five individual visits, and in both columns the middle observation was All Tools. Each of those five pages was slower on that pass. The historical samples do not isolate a source-code change. The earlier directory implementation synchronously loaded a theme script and seven stylesheets, then hid and reinserted every card even for empty search. It also rendered the full directory markup. These are measured or directly observable costs. The new version preserves the server order, compresses eligible anonymous responses and consolidates styles. Host variability, TLS setup, browser scheduling and cold versus warm app state constrain causal attribution.

## Tool-specific changes and processing

| Family | Result and remaining work |
|---|---|
| Transfer | FIXED · Six shared styles are combined. Session cleanup stays first and the original external theme, transfer logic, QR, zip and integrity checks remain separate. Large file processing and expiry were tested independently. |
| Scanner | FIXED · One ordered CSS file and a deferred first-party client. Camera, optional OCR and OpenCV stay demand-driven. Real English OCR passed. Permission prompts and physical camera performance remain UNVERIFIED. |
| PDF and images | FIXED · Converter modes reuse one hashed style and a deferred client in the original library order. Static Cropper assets remain available at first use. Large PDF/export libraries retain their existing demand loading and worker cleanup. Compression, link retention, rendering and image conversion tests passed. |
| Passport | FIXED · Distinct CSS cascade and client bundle for all eight directory modes. Cropper still initializes first. Face detection, quality checks, segmentation and manual fallback were exercised. The application still uses its existing model-loading path. |
| QR | FIXED · Generator presets reuse ordered styling, handoff, routing, vCard, generation and design scripts. Studio modes share the CSS and retain module and authentication boundaries. 108 independent file decodes matched the intended bytes. |
| QuickEvent | FIXED · Public landing styles are combined without changing private gallery, consent, Drive or sign-in flows. Live account access remains UNVERIFIED. |
| Directory, guides and information | FIXED · Shared CSS and eligible gzip, with conditional public information behavior and the final mobile cascade preserved. Search work reduces repeated comparisons. |

## Reading the individual table

B and A mean before and after. Times are milliseconds. A positive percentage means a lower cold load time. Load uses Navigation Timing loadEventEnd. Ready is the first animation frame after DOMContentLoaded with a visible enabled control, preferring workspace-specific selectors. A link, button or menu can be the fallback. The CSV names the actual matched control. Response is the lab interval from a real Tab keydown through two animation frames. Neither measure guarantees processing completion or measures field INP. PASSED in the control column means HTTP 200, a completed load, a visible enabled control and zero reported console errors on both final visits. The full functionality evidence comes from the [regression report](PRODUCTION_READINESS.md).

The delay indicator reports a high document response share, substantial time after static requests, a redirect, or the latest local static resource to finish by load. This is a triage hint. Concurrent resources can finish late without blocking. Resource counts distinguish timing entries from first-party network transfers. Wire totals include the document and local static transferSize. JS/CSS totals use encodedBodySize and exclude inline HTML. The CSV also includes decoded bytes, TTFB, FCP, DOM timing, response, observed LCP, short-window layout shift and long-task sums, status and console error counts. Missing metrics are UNVERIFIED. Browser long-task sums differ from Lighthouse TBT.

## Home (1)

| Name | URL | Cold B | Cold A | Warm B | Warm A | Ready A | Change | Remaining delay indicator | Control smoke |
|---|---|---|---|---|---|---|---|---|---|
| Home | `/` | 1098 | 841 | 326 | 276 | 913 | 23.4% | inter.woff2 | PASSED |

## Directory (63)

| Name | URL | Cold B | Cold A | Warm B | Warm A | Ready A | Change | Remaining delay indicator | Control smoke |
|---|---|---|---|---|---|---|---|---|---|
| Send Files Online Between Your Devices | `/file-transfer` | 333 | 433 | 152 | 137 | 423 | -30.1% | Work after assets | PASSED |
| Transfer Files from Phone to Laptop | `/mobile-to-laptop-file-transfer` | 272 | 182 | 152 | 139 | 172 | 33.2% | inter.woff2 | PASSED |
| Transfer Files from Laptop to Phone | `/laptop-to-mobile-file-transfer` | 254 | 225 | 166 | 135 | 129 | 11.5% | Work after assets | PASSED |
| Transfer Files with a QR Code | `/qr-code-file-transfer` | 270 | 171 | 136 | 149 | 165 | 36.8% | inter.woff2 | PASSED |
| Scan Documents and Create a PDF Online | `/document-scanner` | 204 | 257 | 133 | 130 | 251 | -25.8% | Work after assets | PASSED |
| Create a QR Code Online | `/qr-code-generator` | 820 | 449 | 219 | 214 | 420 | 45.2% | Work after assets | PASSED |
| Create a Wi-Fi QR Code | `/wifi-qr-code-generator` | 469 | 334 | 296 | 210 | 327 | 28.9% | Work after assets | PASSED |
| Create a WhatsApp QR Code | `/whatsapp-qr-code-generator` | 530 | 330 | 210 | 199 | 325 | 37.7% | Work after assets | PASSED |
| Create a QR Code for a Website | `/url-qr-code-generator` | 440 | 344 | 225 | 211 | 320 | 22.0% | Work after assets | PASSED |
| Create a QR Code for Text | `/text-qr-code-generator` | 548 | 301 | 281 | 233 | 297 | 45.1% | qr-code-styling.js | PASSED |
| Create a UPI Payment QR Code | `/upi-qr-code-generator` | 508 | 397 | 306 | 215 | 391 | 21.9% | tools-qr.js | PASSED |
| Scan a QR Code Online | `/qr-code-scanner` | 443 | 329 | 312 | 184 | 323 | 25.8% | tools-qr.js | PASSED |
| Generate QR Codes in Bulk | `/bulk-qr-code-generator` | 550 | 282 | 250 | 198 | 283 | 48.8% | Work after assets | PASSED |
| Convert Images Online | `/image-converter` | 502 | 304 | 193 | 216 | 314 | 39.4% | tool-libraries.js | PASSED |
| JPG to PNG Converter | `/jpg-to-png` | 316 | 293 | 291 | 171 | 295 | 7.3% | tool-libraries.js | PASSED |
| PNG to JPG Converter | `/png-to-jpg` | 335 | 346 | 216 | 189 | 352 | -3.2% | tools-converter.js | PASSED |
| JPG to WebP Converter | `/jpg-to-webp` | 340 | 271 | 197 | 171 | 246 | 20.3% | Work after assets | PASSED |
| PNG to WebP Converter | `/png-to-webp` | 454 | 364 | 197 | 187 | 366 | 19.7% | tool-libraries.js | PASSED |
| WebP to JPG Converter | `/webp-to-jpg` | 340 | 293 | 217 | 167 | 270 | 13.9% | Work after assets | PASSED |
| WebP to PNG Converter | `/webp-to-png` | 307 | 379 | 186 | 186 | 381 | -23.3% | cropper.min.js | PASSED |
| Resize an Image Online | `/image-resizer` | 333 | 291 | 208 | 187 | 264 | 12.6% | Work after assets | PASSED |
| Compress an Image Online | `/image-compressor` | 328 | 345 | 232 | 167 | 328 | -5.2% | Work after assets | PASSED |
| Crop an Image Online | `/image-cropper` | 338 | 284 | 278 | 191 | 258 | 16.1% | Work after assets | PASSED |
| Rotate an Image Online | `/image-rotator` | 440 | 328 | 233 | 170 | 325 | 25.4% | tool-libraries.js | PASSED |
| Convert Images in Bulk | `/bulk-image-converter` | 341 | 280 | 246 | 188 | 247 | 17.9% | Work after assets | PASSED |
| Convert Images to PDF | `/image-to-pdf` | 391 | 325 | 244 | 214 | 318 | 16.9% | tool-libraries.js | PASSED |
| JPG to PDF Converter | `/jpg-to-pdf` | 506 | 303 | 193 | 199 | 276 | 40.1% | Work after assets | PASSED |
| PNG to PDF Converter | `/png-to-pdf` | 349 | 286 | 236 | 168 | 281 | 18.2% | cropper.min.js | PASSED |
| Convert PDF Pages to Images | `/pdf-to-image` | 368 | 266 | 219 | 221 | 248 | 27.8% | Work after assets | PASSED |
| PDF to JPG Converter | `/pdf-to-jpg` | 421 | 259 | 231 | 209 | 248 | 38.4% | Work after assets | PASSED |
| PDF to PNG Converter | `/pdf-to-png` | 308 | 291 | 249 | 206 | 286 | 5.5% | tool-libraries.js | PASSED |
| Create Passport Size Photos Online | `/passport-size-photo-maker` | 3128 | 979 | 235 | 180 | 983 | 68.7% | cropper.min.js | PASSED |
| Generate 8 Passport Size Photos | `/8-passport-size-photos` | 338 | 323 | 208 | 221 | 326 | 4.4% | navigation.js | PASSED |
| Remove a Photo Background | `/remove-image-background` | 423 | 290 | 215 | 171 | 251 | 31.5% | navigation.js | PASSED |
| Change a Passport Photo Background | `/passport-photo-background-changer` | 436 | 350 | 256 | 199 | 311 | 19.7% | Work after assets | PASSED |
| Resize a Passport Photo | `/passport-photo-resizer` | 455 | 330 | 209 | 172 | 263 | 27.6% | Work after assets | PASSED |
| Edit a Passport Photo Online | `/passport-photo-editor` | 456 | 246 | 288 | 171 | 242 | 46.0% | Work after assets | PASSED |
| Compress a Passport Photo | `/passport-photo-compressor` | 392 | 306 | 192 | 170 | 250 | 22.1% | Work after assets | PASSED |
| Create a Passport Photo Print Sheet | `/passport-photo-print-sheet` | 367 | 329 | 241 | 190 | 324 | 10.1% | Work after assets | PASSED |
| Merge PDF | `/merge-pdf` | 471 | 284 | 190 | 164 | 260 | 39.7% | Work after assets | PASSED |
| Split PDF | `/split-pdf` | 376 | 244 | 171 | 168 | 234 | 35.1% | tools-converter.js | PASSED |
| Compress PDF | `/compress-pdf` | 369 | 248 | 186 | 176 | 236 | 32.7% | tools-converter.js | PASSED |
| QuickEvent | `/quickevent` | 271 | 204 | 171 | 126 | 157 | 24.6% | inter.woff2 | PASSED |
| Receive files | `/receive` | 931 | 421 | 134 | 91 | 366 | 54.8% | inter.woff2 | PASSED |
| Email QR code | `/qr-generator?type=email` | 561 | 340 | 194 | 181 | 343 | 39.4% | Work after assets | PASSED |
| Contact QR code | `/qr-generator?type=contact` | 435 | 310 | 195 | 196 | 304 | 28.8% | Work after assets | PASSED |
| Location QR code | `/qr-generator?type=location` | 390 | 361 | 174 | 164 | 337 | 7.3% | Work after assets | PASSED |
| Phone QR code | `/qr-generator?type=phone` | 518 | 296 | 185 | 181 | 289 | 42.8% | Work after assets | PASSED |
| SMS QR code | `/qr-generator?type=sms` | 477 | 310 | 246 | 167 | 305 | 35.1% | Work after assets | PASSED |
| Social media QR code | `/qr-generator?type=social` | 460 | 283 | 192 | 182 | 272 | 38.5% | Work after assets | PASSED |
| File transfer QR code | `/qr-generator?type=quickshare` | 702 | 335 | 221 | 185 | 340 | 52.3% | site-footer.js | PASSED |
| Smart Form QR | `/qr/smart-form` | 501 | 327 | 200 | 204 | 330 | 34.7% | qr-form.js | PASSED |
| QR Doctor | `/qr/doctor` | 365 | 311 | 178 | 194 | 289 | 14.7% | inter.woff2 | PASSED |
| QR Safety Scanner | `/qr/safety-scanner` | 432 | 297 | 167 | 152 | 305 | 31.2% | qr-core.js | PASSED |
| Smart Event QR | `/qr/smart-event` | 376 | 304 | 178 | 162 | 318 | 19.2% | qr-core.js | PASSED |
| One-Time QR | `/qr/one-time` | 392 | 295 | 190 | 192 | 303 | 24.7% | navigation.js | PASSED |
| Multi-Action QR | `/qr/multi-action` | 386 | 471 | 184 | 180 | 472 | -22.2% | site-footer.js | PASSED |
| Dynamic QR | `/qr/dynamic` | 382 | 289 | 206 | 171 | 281 | 24.5% | inter.woff2 | PASSED |
| QR Analytics | `/qr/analytics` | 288 | 238 | 113 | 114 | 232 | 17.5% | Work after assets | PASSED |
| QR Print Studio | `/qr/print-studio` | 315 | 346 | 190 | 160 | 349 | -9.9% | qr-core.js | PASSED |
| IT Support QR | `/qr/it-support` | 424 | 300 | 202 | 155 | 305 | 29.3% | qr-client.js | PASSED |
| Digital Visiting Card | `/qr/digital-card` | 388 | 315 | 186 | 158 | 318 | 18.7% | qr-client.js | PASSED |
| My QR Dashboard | `/qr/dashboard` | 222 | 214 | 136 | 110 | 175 | 3.5% | inter.woff2 | PASSED |

## Shortcut (12)

| Name | URL | Cold B | Cold A | Warm B | Warm A | Ready A | Change | Remaining delay indicator | Control smoke |
|---|---|---|---|---|---|---|---|---|---|
| Scan to PDF | `/scanner` | 2783 | 824 | 134 | 133 | 774 | 70.4% | inter.woff2 | PASSED |
| Convert files | `/converter` | 538 | 400 | 200 | 231 | 396 | 25.7% | cropper.min.js | PASSED |
| Create QR code | `/qr-generator` | 594 | 398 | 224 | 168 | 394 | 33.0% | tools-qr.js | PASSED |
| Scan QR code | `/qr-generator?tab=scan` | 411 | 250 | 169 | 142 | 252 | 39.1% | site-footer.js | PASSED |
| Passport photos | `/passport` | 592 | 326 | 251 | 224 | 310 | 44.9% | Work after assets | PASSED |
| Send files | `/send` | 450 | 651 | 132 | 101 | 688 | -44.5% | inter.woff2 | PASSED |
| UPI QR code | `/qr-generator?type=upi` | 561 | 345 | 195 | 200 | 334 | 38.5% | Work after assets | PASSED |
| WhatsApp QR code | `/qr-generator?type=whatsapp` | 490 | 265 | 233 | 140 | 259 | 45.9% | Work after assets | PASSED |
| Wi-Fi QR code | `/qr-generator?type=wifi` | 582 | 328 | 212 | 148 | 331 | 43.7% | Work after assets | PASSED |
| URL QR code | `/qr-generator?type=url` | 447 | 285 | 166 | 156 | 274 | 36.3% | Work after assets | PASSED |
| Text QR code | `/qr-generator?type=text` | 440 | 265 | 230 | 147 | 256 | 39.9% | Work after assets | PASSED |
| Bulk QR codes | `/qr-generator?tab=bulk` | 457 | 370 | 184 | 151 | 355 | 19.0% | Work after assets | PASSED |

## Information (14)

| Name | URL | Cold B | Cold A | Warm B | Warm A | Ready A | Change | Remaining delay indicator | Control smoke |
|---|---|---|---|---|---|---|---|---|---|
| About SHUBH SHARE | `/about` | 578 | 386 | 208 | 133 | 351 | 33.1% | Document response | PASSED |
| Copyright complaints | `/copyright` | 270 | 306 | 142 | 131 | 214 | -13.4% | inter.woff2 | PASSED |
| Contact us | `/contact` | 229 | 230 | 135 | 139 | 201 | -0.3% | inter.woff2 | PASSED |
| Privacy Policy | `/privacy-policy` | 249 | 222 | 136 | 213 | 171 | 11.0% | inter.woff2 | PASSED |
| Cookies and advertising | `/cookies` | 258 | 205 | 148 | 123 | 168 | 20.6% | inter.woff2 | PASSED |
| Disclaimer | `/disclaimer` | 227 | 220 | 343 | 121 | 235 | 3.3% | navigation.js | PASSED |
| Terms and Conditions | `/terms` | 409 | 167 | 163 | 125 | 130 | 59.2% | inter.woff2 | PASSED |
| Report abuse or copyright concerns | `/report-abuse` | 263 | 218 | 126 | 179 | 184 | 17.2% | inter.woff2 | PASSED |
| Data deletion and Drive access | `/data-deletion` | 294 | 222 | 141 | 145 | 174 | 24.4% | inter.woff2 | PASSED |
| Security Policy | `/security-policy` | 452 | 237 | 161 | 124 | 238 | 47.6% | navigation.js | PASSED |
| SHUBH SHARE Help | `/help` | 235 | 204 | 126 | 145 | 175 | 13.3% | inter.woff2 | PASSED |
| All SHUBH SHARE Tools | `/all-tools` | 247 | 267 | 160 | 127 | 282 | -7.9% | tools-directory.js | PASSED |
| Guides and learning | `/guides` | 349 | 178 | 140 | 242 | 157 | 48.9% | inter.woff2 | PASSED |
| How it works | `/how-it-works` | 271 | 253 | 122 | 135 | 255 | 6.5% | navigation.js | PASSED |

## Guide (32)

| Name | URL | Cold B | Cold A | Warm B | Warm A | Ready A | Change | Remaining delay indicator | Control smoke |
|---|---|---|---|---|---|---|---|---|---|
| How to transfer files from a phone to a laptop without USB | `/guides/transfer-phone-to-laptop` | 229 | 228 | 292 | 118 | 145 | 0.1% | Work after assets | PASSED |
| How to transfer files from a laptop to a phone | `/guides/transfer-laptop-to-phone` | 213 | 206 | 141 | 122 | 175 | 3.1% | inter.woff2 | PASSED |
| How to share files using a private QR code | `/guides/share-files-by-qr` | 208 | 172 | 121 | 117 | 156 | 17.4% | inter.woff2 | PASSED |
| How temporary file sharing works | `/guides/temporary-file-sharing` | 260 | 242 | 130 | 138 | 132 | 7.0% | Work after assets | PASSED |
| How to protect personal documents while sharing online | `/guides/protect-documents-online` | 231 | 202 | 123 | 125 | 177 | 12.7% | inter.woff2 | PASSED |
| How to scan documents with a mobile camera | `/guides/scan-documents-mobile` | 233 | 246 | 130 | 123 | 249 | -5.3% | navigation.js | PASSED |
| How to extract text from images with QuickScan OCR | `/guides/extract-text-from-images` | 1953 | 953 | 167 | 116 | 956 | 51.2% | navigation.js | PASSED |
| How to convert scanned documents into one PDF | `/guides/scans-to-pdf` | 235 | 206 | 152 | 170 | 133 | 12.4% | inter.woff2 | PASSED |
| How to combine multiple JPG images into one PDF | `/guides/multiple-jpg-to-pdf` | 224 | 169 | 119 | 111 | 166 | 24.6% | inter.woff2 | PASSED |
| How to convert PDF pages into images | `/guides/pdf-pages-to-images` | 278 | 183 | 307 | 111 | 149 | 34.2% | inter.woff2 | PASSED |
| How to generate and test a QR code online | `/guides/generate-test-qr` | 248 | 237 | 140 | 142 | 200 | 4.5% | inter.woff2 | PASSED |
| How to read a QR code from a screenshot on the same phone | `/guides/read-qr-screenshot` | 257 | 226 | 135 | 204 | 176 | 11.7% | scan-result.webp | PASSED |
| Make QR labels from a CSV and check the ZIP before printing | `/guides/bulk-qr-labels` | 238 | 295 | 141 | 134 | 293 | -24.2% | navigation.js | PASSED |
| How to create a Wi-Fi QR code for guests | `/guides/wifi-qr` | 243 | 176 | 151 | 117 | 128 | 27.5% | inter.woff2 | PASSED |
| How to create a WhatsApp QR code | `/guides/whatsapp-qr` | 234 | 228 | 146 | 115 | 254 | 2.5% | site-footer.js | PASSED |
| How to create and check a UPI payment QR safely | `/guides/upi-qr-safety` | 243 | 200 | 136 | 118 | 151 | 18.0% | inter.woff2 | PASSED |
| How to compress an image under 50 KB or 100 KB | `/guides/compress-image-to-target-size` | 218 | 224 | 133 | 165 | 195 | -2.8% | inter.woff2 | PASSED |
| How to convert JPG to PNG and PNG to JPG | `/guides/convert-jpg-png` | 245 | 169 | 151 | 172 | 121 | 31.1% | inter.woff2 | PASSED |
| How to resize images without unnecessary quality loss | `/guides/resize-images` | 220 | 174 | 168 | 131 | 137 | 20.8% | inter.woff2 | PASSED |
| JPG, PNG or WebP? Choose a format by testing your image | `/guides/image-formats` | 223 | 246 | 160 | 179 | 258 | -10.2% | site-footer.js | PASSED |
| Understanding pixels, resolution and DPI for printing | `/guides/pixels-resolution-dpi` | 291 | 175 | 138 | 130 | 146 | 40.1% | inter.woff2 | PASSED |
| How to remove a portrait background online | `/guides/remove-photo-background` | 261 | 190 | 141 | 112 | 143 | 27.3% | inter.woff2 | PASSED |
| How to create a passport-size photo online | `/guides/passport-size-photo` | 294 | 170 | 149 | 137 | 138 | 42.3% | inter.woff2 | PASSED |
| How to print eight passport-size photos on one sheet | `/guides/create-passport-photo-sheet` | 202 | 195 | 132 | 126 | 156 | 3.2% | inter.woff2 | PASSED |
| How to share wedding photos privately with Google Drive | `/guides/share-event-photos-privately` | 214 | 176 | 133 | 170 | 148 | 17.6% | inter.woff2 | PASSED |
| How to change guest downloads and replace a shared gallery link | `/guides/guest-download-permissions` | 245 | 221 | 148 | 118 | 234 | 10.0% | site-footer.js | PASSED |
| How to organize and share event photos in QuickEvent | `/guides/organize-quickevent` | 207 | 238 | 156 | 129 | 187 | -15.2% | inter.woff2 | PASSED |
| How to fix a transfer that connects but will not download | `/guides/resolve-transfer-problems` | 216 | 260 | 135 | 131 | 262 | -20.3% | navigation.js | PASSED |
| How to convert PNG to WebP and check transparent edges | `/guides/webp-for-transparent-graphics` | 280 | 180 | 147 | 156 | 123 | 35.6% | inter.woff2 | PASSED |
| How to merge PDFs and split out individual pages | `/guides/combine-split-pdfs` | 266 | 204 | 132 | 125 | 159 | 23.3% | inter.woff2 | PASSED |
| How to prepare one photo for an online application form | `/guides/photo-for-application-forms` | 314 | 280 | 122 | 128 | 276 | 10.9% | navigation.js | PASSED |
| How to report an unwanted transfer or gallery invitation | `/guides/report-private-sharing` | 276 | 250 | 148 | 176 | 254 | 9.7% | navigation.js | PASSED |

## Transfer (4)

| Name | URL | Cold B | Cold A | Warm B | Warm A | Ready A | Change | Remaining delay indicator | Control smoke |
|---|---|---|---|---|---|---|---|---|---|
| /connect | `/connect` | 1284 | 356 | 132 | 139 | 351 | 72.3% | inter.woff2 | PASSED |
| /pair | `/pair` | 420 | 318 | 103 | 134 | 277 | 24.3% | inter.woff2 | PASSED |
| /transfer/multi | `/transfer/multi` | 393 | 393 | 115 | 130 | 395 | -0.1% | scan.js | PASSED |
| /transfer/live | `/transfer/live` | 424 | 337 | 166 | 229 | 339 | 20.6% | Redirect to /receive | PASSED |
