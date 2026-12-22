# Feature inventory

Baseline 35f8905 and current working tree share the same 61 registry entries. The homepage renders the six promoted keys first and then every remaining key once. Public URLs below come from config/tools.py. Search, filters, directory links and saved tool IDs still use the existing registry. This inventory records code preservation, not an end-to-end pass for each entry.

| Tool | Key | Public link |
| --- | --- | --- |
| Scan to PDF | scan | /scanner |
| Convert files | convert | /image-converter |
| Create QR code | qr | /qr-code-generator |
| Scan QR code | qr-scan | /qr-code-scanner |
| Passport photos | photo | /passport-size-photo-maker |
| Event photos | wedding | /quickevent |
| Send files | transfer | /send |
| Receive files | receive | /receive |
| UPI QR code | qr-upi | /upi-qr-code-generator |
| WhatsApp QR code | qr-whatsapp | /whatsapp-qr-code-generator |
| Wi-Fi QR code | qr-wifi | /wifi-qr-code-generator |
| URL QR code | qr-url | /url-qr-code-generator |
| Text QR code | qr-text | /text-qr-code-generator |
| Email QR code | qr-email | /qr-generator?type=email |
| Contact QR code | qr-contact | /qr-generator?type=contact |
| Location QR code | qr-location | /qr-generator?type=location |
| Phone QR code | qr-phone | /qr-generator?type=phone |
| SMS QR code | qr-sms | /qr-generator?type=sms |
| Social media QR code | qr-social | /qr-generator?type=social |
| File transfer QR code | qr-quickshare | /qr-generator?type=quickshare |
| Bulk QR codes | bulk-qr | /bulk-qr-code-generator |
| Image converter | image-converter | /image-converter |
| Image resizer | image-resizer | /image-resizer |
| Image compressor | image-compressor | /image-compressor |
| Image cropper | image-cropper | /image-cropper |
| Image rotator | image-rotator | /image-rotator |
| Bulk image converter | bulk-image-converter | /bulk-image-converter |
| JPG to PNG | jpg_to_png | /jpg-to-png |
| PNG to JPG | png_to_jpg | /png-to-jpg |
| JPG to WebP | jpg_to_webp | /jpg-to-webp |
| PNG to WebP | png_to_webp | /png-to-webp |
| WebP to JPG | webp_to_jpg | /webp-to-jpg |
| WebP to PNG | webp_to_png | /webp-to-png |
| JPG to PDF | jpg_to_pdf | /jpg-to-pdf |
| PNG to PDF | png_to_pdf | /png-to-pdf |
| PDF to JPG | pdf_to_jpg | /pdf-to-jpg |
| PDF to PNG | pdf_to_png | /pdf-to-png |
| 8 passport photos | 8-passport-size-photos | /8-passport-size-photos |
| Remove image background | remove-image-background | /remove-image-background |
| Passport background | passport-photo-background-changer | /passport-photo-background-changer |
| Passport photo resizer | passport-photo-resizer | /passport-photo-resizer |
| Passport photo editor | passport-photo-editor | /passport-photo-editor |
| Passport photo compressor | passport-photo-compressor | /passport-photo-compressor |
| Passport print sheet | passport-photo-print-sheet | /passport-photo-print-sheet |
| Merge PDF | pdf-merge | /merge-pdf |
| Split PDF | pdf-split | /split-pdf |
| Compress PDF | pdf-compress | /compress-pdf |
| Image to PDF | image-to-pdf | /image-to-pdf |
| PDF to Image | pdf-to-image | /pdf-to-image |
| Smart Form QR | smart-form | /qr/smart-form |
| QR Doctor | doctor | /qr/doctor |
| QR Safety Scanner | safety-scanner | /qr/safety-scanner |
| Smart Event QR | smart-event | /qr/smart-event |
| One-Time QR | one-time | /qr/one-time |
| Multi-Action QR | multi-action | /qr/multi-action |
| Dynamic QR | dynamic | /qr/dynamic |
| QR Analytics | analytics | /qr/analytics |
| QR Print Studio | print-studio | /qr/print-studio |
| IT Support QR | it-support | /qr/it-support |
| Digital Visiting Card | digital-card | /qr/digital-card |
| My QR Dashboard | dashboard | /qr/dashboard |

## Other retained features

- Browser encryption, six-digit and QR pairing, transfer sessions, progress, cancellation, expiry, limits, uploads and downloads. No changes to transfer.py, transfer_store.py or browser transfer logic.
- QuickEvent organizer and guest access, Google login, Drive albums, permissions, PIN, search, galleries and downloads. No changes to authentication, storage or database code.
- Favorites, recent tools, clearing history, categories, help, guides, FAQs, SEO, consent choices, advertising, legal and reporting links, app installation and theme preferences.
- Shared navigation, menu keyboard controls, English and Hindi markup, existing editor controls and task help. The mobile dock is homepage-only to keep it away from editors, transfer and camera controls.
