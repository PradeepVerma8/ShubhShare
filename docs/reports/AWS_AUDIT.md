# AWS migration inventory

See [deployment and compatibility review](../../AWS_AMPLIFY_DEPLOYMENT.md) for runtime decisions, permissions, testing and rollback. This inventory uses an isolated local Flask instance with dotenv disabled. No production data or secret values are included.

## Delivery record

The workspace had an initialized Git repository with no tracked files. These paths describe the migration edits relative to the supplied working tree. Generated downloads, logs and disposable test fixtures are under ignored local/ paths.

| Change | Files |
| --- | --- |
| New infrastructure and build | `amplify/service.ts`, `amplify.yml`, `.github/workflows/image.yml`, `Dockerfile`, `.dockerignore`, `requirements-aws.txt` |
| New runtime | `aws_server.py`, `aws_store.py` |
| New checks and documentation | `tests/test_aws.py`, `tests/aws-stack.ts`, `AWS_AMPLIFY_DEPLOYMENT.md`, `docs/reports/AWS_AUDIT.md` |
| Updated | `amplify/backend.ts`, `package-lock.json`, `.env.example`, `.gitignore`, `postgres.sql`, `support.py`, `transfer.py`, `transfer_store.py`, `scripts/build_release.py` |

The lockfile was repaired additively. The original npm ci dry run reported four missing OpenTelemetry dependencies. All original package entries were compared for equality before accepting the repaired file. The working .env, sample auth and data sources, original application factory, static assets and templates remain unchanged.

## Local acceptance results

| Check | Result |
| --- | --- |
| Python discovery | 90 discovered, 89 passed, one loopback PostgreSQL test skipped by default. |
| AWS test module with a disposable PostgreSQL 17 instance | 6/6 passed, including that skipped test. Verified repeated schema startup, support submission and duplicate detection, mocked OAuth, event creation, Drive upload, dashboard, gallery, authorization, transfer receipts and multipart retrieval. S3 and Google were simulated. Connection used loopback with a synthetic login. RDS certificate validation still needs staging. |
| Optional GiB transfer | Verified 1,073,741,897 bytes across 257 encrypted parts and subsequent removal on local storage. |
| Browser and Node | 24 of 25 scripts completed successfully including the measurement harness. Retried discovery after a local socket buffer error. QR Unicode and portrait tests required the separate download directory and synthetic photo fixture. Icon checks passed. Navigation covered 15 pages at 10 widths in both themes. |
| Open browser regression | tests/workspace_flows.cjs failed twice on mobile Escape focus at 320 px. A separate diagnostic that waited for the menu transition passed Escape but found both /compress-pdf and /image-converter for Compress PDF, where the test expects one result. Later assertions in that script remain unverified. No UI or assertion changes were made. |
| QR independent decode | The native PyMuPDF SVG render failed for text9.svg. With Chrome rendering the same SVG, all 33 payload comparisons passed. |
| Build checks | TypeScript no-emit, CDK fixture synthesis and assertions, npm ci dry run and Linux CPython 3.13 x86-64 wheel resolution passed. The CDK test instantiates the service stack locally without a live Amplify environment. |
| Pending release checks | Docker Desktop Linux engine unavailable. No image build, GitHub push, real workflow, AWS deployment, public DNS, RDS TLS, real S3, Google consent or live end-to-end tests. |

### Browser scripts

Passed after fixture setup and retries where applicable.

`discovery.cjs`, `gallery.cjs`, `guide_checks.cjs`, `icons.cjs`, `image_outputs.cjs`, `large_transfer.cjs`, `local_tools.cjs`, `measure.cjs`, `navigation.cjs`, `ocr.cjs`, `offline.cjs`, `paired_transfer.cjs`, `passport_vision.cjs`, `pdf_compression.cjs`, `privacy_choices.cjs`, `public_browser.cjs`, `qr_readiness.cjs`, `qr_unicode.cjs`, `receive.cjs`, `recovery.cjs`, `scanner.cjs`, `tool_presets.cjs`, `transfer_browser.cjs`, `transfer_crypto.cjs`

## Python source and runtime variables

The following keys were found in environment lookups and configuration helpers with literal names. The CDK allowlist and .env.example also cover indirect settings. HTTP request fields are excluded.

| Module | Literal keys |
| --- | --- |
| `app.py` | APP_ENV, BING_SITE_VERIFICATION, FLASK_SECRET_KEY, GOOGLE_SITE_VERIFICATION, QUICKSHARE_BIND_HOST, QUICKSHARE_SECRET_KEY, QUICKSHARE_TUNNEL_HOST, SHUBH_HTTPS_ONLY, SHUBH_TRANSFER_DIR |
| `aws_server.py` | AWS_LAMBDA_FUNCTION_NAME, OAUTHLIB_INSECURE_TRANSPORT, PUBLIC_BASE_URL, QUICKEVENT_TOKEN_ENCRYPTION_KEY, SITE_BASE_URL |
| `aws_store.py` | SHUBH_TRANSFER_BUCKET |
| `config/__init__.py` | None detected |
| `config/guides.py` | GUIDE_PUBLICATION_DATES |
| `config/publishing.py` | ADSENSE_ADS_TXT_ENABLED, ADSENSE_ADS_TXT_RECORD, ADSENSE_AUTO_ADS_ENABLED, ADSENSE_CLIENT_ID, ADSENSE_ENABLED, ADSENSE_MANUAL_ENABLED, ADSENSE_PUBLISHER_ID, ADSENSE_SITE_READY, ADSENSE_VERIFICATION_ENABLED, APP_ENV, CERTIFIED_CMP_VERIFIED, GA4_MEASUREMENT_ID, POLICIES_REVIEWED, POLICY_EFFECTIVE_DATE, PYTHONANYWHERE_PUBLISHING, REPORT_EMAIL, SHUBH_HTTPS_ONLY, SUPPORT_EMAIL |
| `config/quickevent_urls.py` | GOOGLE_PUBLIC_REDIRECT_URI, GOOGLE_REDIRECT_URI |
| `config/seo_config.py` | SEO_INDEXING_ENABLED, SITE_BASE_URL |
| `config/tools.py` | None detected |
| `config/transfer.py` | SHUBH_TRANSFER_LIMIT_MB, SHUBH_TRANSFER_MINUTES, SHUBH_TRANSFER_STORAGE_MB |
| `database.py` | APP_ENV, DATABASE_URL, PGSSLROOTCERT, QUICKEVENT_STORAGE_DIR |
| `google_drive.py` | GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_TOKEN_ENCRYPTION_KEY, QUICKEVENT_TOKEN_ENCRYPTION_KEY |
| `quickevent.py` | QUICKEVENT_ADMIN_PASSWORD, QUICKEVENT_PUBLIC_URL, QUICKSHARE_ADMIN_PASSWORD |
| `quickevent_accounts.py` | None detected |
| `quickevent_workspace.py` | None detected |
| `security.py` | FLASK_DEBUG, FLASK_SECRET_KEY, GA4_MEASUREMENT_ID, OAUTHLIB_INSECURE_TRANSPORT, PUBLIC_BASE_URL, QUICKEVENT_TOKEN_ENCRYPTION_KEY, QUICKSHARE_PUBLIC_URL, RENDER_EXTERNAL_URL, TRUSTED_PROXY_HOPS |
| `support.py` | MAIL_ENABLED, SHUBH_SUPPORT_BACKEND, SMTP_HOST, SMTP_PASSWORD, SMTP_PORT, SMTP_USERNAME, SUPPORT_SECRET_KEY |
| `transfer.py` | None detected |
| `transfer_store.py` | SHUBH_TRANSFER_BACKEND, SHUBH_TRANSFER_DATABASE, SHUBH_TRANSFER_HOST, SHUBH_TRANSFER_PASSWORD, SHUBH_TRANSFER_PORT, SHUBH_TRANSFER_USER |
| `wsgi.py` | APP_ENV, FLASK_DEBUG, FLASK_SECRET_KEY, GOOGLE_PUBLIC_REDIRECT_URI, QUICKSHARE_TUNNEL_HOST, SHUBH_HTTPS_ONLY |

## Flask routes

All 127 registered rules use the same HTTPS application origin. Flask adds HEAD for GET and handles OPTIONS where enabled. A registered route alone does not establish authorization or production availability. Some handlers are decorated.

| Methods | Route | Registered function |
| --- | --- | --- |
| GET | `/` | `app.home` |
| GET | `/8-passport-size-photos` | `app.seo_tool_8_passport_size_photos` |
| GET | `/about` | `app.seo_info_about` |
| GET | `/ads.txt` | `app.ads_txt` |
| GET | `/all-tools` | `app.seo_info_all_tools` |
| GET | `/bulk-image-converter` | `app.seo_tool_bulk_image_converter` |
| GET | `/bulk-qr-code-generator` | `app.seo_tool_bulk_qr_code_generator` |
| GET | `/compress-pdf` | `app.seo_tool_compress_pdf` |
| POST | `/confirm-download` | `transfer.confirm_download` |
| GET, POST | `/connect` | `transfer.connect` |
| GET, POST | `/contact` | `app.seo_info_contact` |
| GET | `/converter` | `app.converter` |
| GET | `/cookies` | `app.seo_info_cookies` |
| GET, POST | `/copyright` | `app.seo_info_copyright` |
| GET, POST | `/data-deletion` | `app.seo_info_data_deletion` |
| GET | `/disclaimer` | `app.seo_info_disclaimer` |
| POST | `/disconnect` | `transfer.disconnect` |
| GET | `/document-scanner` | `app.seo_tool_document_scanner` |
| GET | `/download/<filename>` | `transfer.download` |
| GET | `/favicon.ico` | `app.favicon` |
| GET | `/file-status` | `transfer.file_status` |
| GET | `/file-transfer` | `app.seo_tool_file_transfer` |
| GET | `/guides` | `app.seo_info_guides` |
| GET | `/guides/<slug>` | `app.seo_guide` |
| GET | `/help` | `app.seo_info_help` |
| GET | `/image-compressor` | `app.seo_tool_image_compressor` |
| GET | `/image-converter` | `app.seo_tool_image_converter` |
| GET | `/image-cropper` | `app.seo_tool_image_cropper` |
| GET | `/image-resizer` | `app.seo_tool_image_resizer` |
| GET | `/image-rotator` | `app.seo_tool_image_rotator` |
| GET | `/image-to-pdf` | `app.seo_tool_image_to_pdf` |
| GET | `/jpg-to-pdf` | `app.seo_tool_jpg_to_pdf` |
| GET | `/jpg-to-png` | `app.seo_tool_jpg_to_png` |
| GET | `/jpg-to-webp` | `app.seo_tool_jpg_to_webp` |
| GET | `/laptop-to-mobile-file-transfer` | `app.seo_tool_laptop_to_mobile_file_transfer` |
| GET | `/merge-pdf` | `app.seo_tool_merge_pdf` |
| GET | `/mobile-to-laptop-file-transfer` | `app.seo_tool_mobile_to_laptop_file_transfer` |
| GET | `/pair` | `transfer.page` |
| GET | `/passport` | `app.passport` |
| GET | `/passport-photo-background-changer` | `app.seo_tool_passport_photo_background_changer` |
| GET | `/passport-photo-compressor` | `app.seo_tool_passport_photo_compressor` |
| GET | `/passport-photo-editor` | `app.seo_tool_passport_photo_editor` |
| GET | `/passport-photo-print-sheet` | `app.seo_tool_passport_photo_print_sheet` |
| GET | `/passport-photo-resizer` | `app.seo_tool_passport_photo_resizer` |
| GET | `/passport-size-photo-maker` | `app.seo_tool_passport_size_photo_maker` |
| GET | `/pdf-to-image` | `app.seo_tool_pdf_to_image` |
| GET | `/pdf-to-jpg` | `app.seo_tool_pdf_to_jpg` |
| GET | `/pdf-to-png` | `app.seo_tool_pdf_to_png` |
| GET | `/png-to-jpg` | `app.seo_tool_png_to_jpg` |
| GET | `/png-to-pdf` | `app.seo_tool_png_to_pdf` |
| GET | `/png-to-webp` | `app.seo_tool_png_to_webp` |
| GET | `/privacy-policy` | `app.seo_info_privacy_policy` |
| GET | `/qr-code-file-transfer` | `app.seo_tool_qr_code_file_transfer` |
| GET | `/qr-code-generator` | `app.seo_tool_qr_code_generator` |
| GET | `/qr-code-scanner` | `app.seo_tool_qr_code_scanner` |
| GET | `/qr-generator` | `app.qr_generator` |
| GET | `/quickevent` | `quickevent.quickevent_home` |
| GET | `/quickevent/admin` | `quickevent.quickevent_admin` |
| GET, POST | `/quickevent/admin/login` | `quickevent.admin_login` |
| POST | `/quickevent/admin/logout` | `quickevent.admin_logout` |
| GET, POST | `/quickevent/admin/support` | `support.inbox` |
| POST | `/quickevent/api/photographer/pair` | `quickevent.photographer_pair_api` |
| GET | `/quickevent/dashboard` | `quickevent_workspace.dashboard` |
| GET | `/quickevent/dashboard/events` | `quickevent_workspace.catalog` |
| GET | `/quickevent/event/<event_id>` | `quickevent.event_gallery` |
| GET | `/quickevent/event/<event_id>/album/<album_id>/qr` | `quickevent.album_qr` |
| GET | `/quickevent/event/<event_id>/api/media` | `quickevent.event_media_api` |
| POST | `/quickevent/event/<event_id>/guests` | `quickevent.guest_access` |
| GET | `/quickevent/event/<event_id>/qr` | `quickevent.event_qr` |
| POST | `/quickevent/event/<event_id>/unlock` | `quickevent.unlock_event` |
| POST | `/quickevent/event/<event_id>/upload` | `quickevent.upload_media` |
| POST | `/quickevent/event/<event_id>/upload/<media_id>/cancel` | `quickevent.quickevent_upload_cancel` |
| PUT | `/quickevent/event/<event_id>/upload/<media_id>/chunk` | `quickevent.quickevent_upload_chunk` |
| POST | `/quickevent/event/<event_id>/upload/<media_id>/complete` | `quickevent.quickevent_upload_complete` |
| GET | `/quickevent/event/<event_id>/upload/<media_id>/status` | `quickevent.quickevent_upload_status` |
| PUT | `/quickevent/event/<event_id>/upload/<media_id>/stream` | `quickevent.quickevent_upload_stream` |
| POST | `/quickevent/event/<event_id>/upload/session` | `quickevent.quickevent_upload_session` |
| POST | `/quickevent/events/create` | `quickevent.create_event` |
| GET | `/quickevent/google/callback` | `google_drive.google_callback` |
| GET | `/quickevent/google/connect` | `google_drive.google_connect` |
| POST | `/quickevent/google/disconnect` | `google_drive.google_disconnect` |
| GET | `/quickevent/google/status` | `google_drive.google_status` |
| POST | `/quickevent/logout` | `quickevent.organizer_logout` |
| POST | `/quickevent/manage/album/<album_id>/cover` | `quickevent_workspace.album_cover` |
| POST | `/quickevent/manage/album/<album_id>/delete` | `quickevent_workspace.delete_album` |
| POST | `/quickevent/manage/album/<album_id>/update` | `quickevent.update_album` |
| POST | `/quickevent/manage/event/<event_id>/album` | `quickevent.create_album` |
| POST | `/quickevent/manage/event/<event_id>/archive` | `quickevent.archive_event` |
| GET, PUT | `/quickevent/manage/event/<event_id>/cover` | `quickevent_workspace.cover` |
| POST | `/quickevent/manage/event/<event_id>/delete` | `quickevent.delete_event` |
| POST | `/quickevent/manage/event/<event_id>/edit` | `quickevent_workspace.edit` |
| POST | `/quickevent/manage/event/<event_id>/photographer-token` | `quickevent.create_photographer_token` |
| POST | `/quickevent/manage/event/<event_id>/restore` | `quickevent.restore_event` |
| POST | `/quickevent/manage/event/<event_id>/rotate` | `quickevent_workspace.rotate` |
| POST | `/quickevent/manage/media/<media_id>/delete` | `quickevent.delete_media` |
| POST | `/quickevent/manage/media/<media_id>/move` | `quickevent.move_media` |
| GET | `/quickevent/media/<media_id>` | `quickevent.serve_media` |
| GET | `/quickevent/photographer` | `quickevent.photographer_dashboard` |
| GET, POST | `/quickevent/session` | `quickevent_accounts.login_status` |
| GET | `/receive` | `transfer.page` |
| GET | `/remove-image-background` | `app.seo_tool_remove_image_background` |
| GET, POST | `/report-abuse` | `app.seo_info_report_abuse` |
| GET | `/robots.txt` | `app.robots_txt` |
| GET | `/scanner` | `app.scanner` |
| GET | `/security-policy` | `app.seo_info_security_policy` |
| GET | `/send` | `transfer.page` |
| GET | `/sitemap.xml` | `app.sitemap_xml` |
| GET | `/split-pdf` | `app.seo_tool_split_pdf` |
| GET | `/static/<path:filename>` | `flask.app.<lambda>` |
| GET | `/sw.js` | `app.service_worker` |
| GET | `/terms` | `app.seo_info_terms` |
| GET | `/text-qr-code-generator` | `app.seo_tool_text_qr_code_generator` |
| POST | `/transfer/cancel` | `transfer.cancel_upload` |
| POST | `/transfer/complete-pairing` | `transfer.complete_pairing` |
| POST | `/transfer/decline` | `transfer.decline_file` |
| POST | `/transfer/end` | `transfer.disconnect` |
| POST | `/transfer/request-access` | `transfer.request_access` |
| GET | `/transfer/resume` | `transfer.resume` |
| GET | `/transfer/session` | `transfer.bootstrap` |
| POST | `/transfer/start` | `transfer.start` |
| GET | `/upi-qr-code-generator` | `app.seo_tool_upi_qr_code_generator` |
| POST | `/upload` | `transfer.upload` |
| GET | `/url-qr-code-generator` | `app.seo_tool_url_qr_code_generator` |
| GET | `/webp-to-jpg` | `app.seo_tool_webp_to_jpg` |
| GET | `/webp-to-png` | `app.seo_tool_webp_to_png` |
| GET | `/whatsapp-qr-code-generator` | `app.seo_tool_whatsapp_qr_code_generator` |
| GET | `/wifi-qr-code-generator` | `app.seo_tool_wifi_qr_code_generator` |

## Jinja dependencies

| Template | Static references |
| --- | --- |
| `components/QuickEventBanner.html` | None |
| `components/available_files.html` | components/ui.html |
| `components/breadcrumbs.html` | None |
| `components/event_welcome.html` | None |
| `components/guide_ad.html` | None |
| `components/hero_art.html` | None |
| `components/home_tools.html` | None |
| `components/policy_content.html` | None |
| `components/qe_details.html` | None |
| `components/qe_icons.html` | None |
| `components/qe_upload.html` | None |
| `components/qe_upload_button.html` | None |
| `components/qe_workspace_icons.html` | None |
| `components/seo_head.html` | None |
| `components/seo_tool_content.html` | components/ui.html |
| `components/site_footer.html` | components/ui.html |
| `components/site_nav.html` | components/ui.html |
| `components/support_form.html` | None |
| `components/tool_help.html` | components/seo_tool_content.html, components/ui.html |
| `components/tool_intro.html` | components/breadcrumbs.html, components/ui.html |
| `components/ui.html` | None |
| `connect.html` | components/ui.html |
| `converter.html` | components/seo_head.html, components/site_footer.html, components/site_nav.html, components/tool_help.html, components/tool_intro.html, components/ui.html |
| `home.html` | components/QuickEventBanner.html, components/home_tools.html, components/seo_head.html, components/site_footer.html, components/site_nav.html, components/ui.html |
| `index.html` | components/ui.html, transfer/screen.html |
| `passport.html` | components/seo_head.html, components/site_footer.html, components/site_nav.html, components/tool_help.html, components/tool_intro.html, components/ui.html |
| `qr_generator.html` | components/seo_head.html, components/site_footer.html, components/site_nav.html, components/tool_help.html, components/tool_intro.html, components/ui.html |
| `quickevent.html` | components/seo_head.html, components/site_footer.html, components/site_nav.html, components/tool_help.html, components/ui.html |
| `quickevent_admin.html` | components/seo_head.html |
| `quickevent_admin_login.html` | components/seo_head.html, components/site_nav.html, components/ui.html |
| `quickevent_dashboard.html` | components/qe_details.html, components/seo_head.html, components/site_nav.html |
| `quickevent_drive_setup.html` | components/seo_head.html |
| `quickevent_error.html` | components/seo_head.html |
| `quickevent_gallery.html` | components/qe_details.html, components/qe_icons.html, components/qe_upload.html, components/qe_upload_button.html, components/seo_head.html |
| `quickevent_photographer.html` | components/qe_icons.html, components/qe_upload.html, components/qe_upload_button.html, components/seo_head.html |
| `quickevent_photographer_login.html` | components/seo_head.html |
| `quickevent_pin.html` | components/seo_head.html, components/ui.html |
| `quickevent_workspace.html` | components/qe_icons.html, components/qe_upload.html, components/qe_workspace_icons.html, components/seo_head.html |
| `receive.html` | components/ui.html, connect.html, transfer/screen.html |
| `scanner.html` | components/seo_head.html, components/site_footer.html, components/site_nav.html, components/tool_help.html, components/tool_intro.html, components/ui.html |
| `seo_landing.html` | components/breadcrumbs.html, components/guide_ad.html, components/policy_content.html, components/seo_head.html, components/site_footer.html, components/site_nav.html, components/support_form.html, components/ui.html |
| `status.html` | components/site_footer.html, components/site_nav.html, components/ui.html |
| `support_inbox.html` | components/seo_head.html |
| `transfer/screen.html` | components/available_files.html, components/seo_head.html, components/site_footer.html, components/site_nav.html, components/tool_help.html, components/tool_intro.html, components/ui.html |
