# Unified Send File

## Current behavior

On HTTPS, select one or multiple files on Send File. The existing picker, validation, tool handoff and QR renderer now start one direct sharing room automatically. No mode, count, validity or generation step is required. Receive File recognizes this QR and legacy links. The first ten devices join automatically unless the sender enables manual approval. Keep the QR private and both tabs open. Use Add More Files and Upload Files to send again. Each receiver gets all batches in order, including earlier batches for late arrivals. The sender sees the current filename and transfer speed. Copy Link, sound, lock and stop are primary controls. Advanced controls include PIN, manual approval, rotation, pause, removal and timer extension.

The server fixes the initial lifetime at 600 seconds. A monotonic countdown uses server samples. The MultiScan queue and approval logic run under a lock with 10 lifetime slots, 20 extra waiting places and no slot refunds. Pending approvals expire with the invitation. Rotation invalidates the previous link. A five-minute extension is deliberate. Admission has a 30-minute overall cap and authorized transfers have a one-hour limit. Duplicate protection identifies browser sessions. Separate profiles or cleared cookies can create different identities.

## Architecture and storage audit

The earlier version below staged encrypted files, stored metadata and polled HTTPS. It had no WebRTC or WebSocket implementation. The unified picker bypasses legacy bootstrap and upload endpoints. The new /transfer/live page and /transfer/live/api use the existing HTTPS, origin, CSRF, no-store and no-referrer guards. The invitation carries a 256-bit token in its fragment. The page removes it from the address bar. Server room state holds a digest. Only the authorized peers see their signaling data. SDP may include network addresses. Do not record headers, bodies or credentials in proxy or application logs.

Each approved device gets a separate ordered WebRTC DataChannel. Existing RSA-OAEP key exchange and AES-256-GCM sealed parts run inside encrypted transport. The sender reads a maximum of 1 MiB per part per peer with 16 KiB frames and buffered-amount backpressure. File names, sizes, bytes and proof material stay on the device channel. The receiver checks authenticated indices, lengths, tags and total bytes. The sender validates SHA-256 commitments to the decrypted part proofs and the complete set before recording a receipt for the active peer attempt. This establishes application receipt. It cannot verify permanent saving to the device.

Success is deduplicated by receiver. Queued Web Audio tones distinguish connection, failure, receipt, the 30-second reminder and all-complete. Enable Sound handles blocked audio. Only the mute preference is stored. The service worker allowlist excludes these transfers. Receiver Blob fallback can use substantial device memory. Supported browsers can stream large files to a selected file handle. Browser downloads and operating-system buffers remain outside application control.

New rooms use a bounded volatile registry, with no database, file, cloud, persistent queue or history writes in the signaling API. Signed session cookies provide temporary credentials. The registry tracks up to 128 rooms and at most 150 device identities per room. Stop revokes the room immediately. Completion closes the peer and clears signaling. Closed rooms allow 30 seconds for receipt retries. A five-second sweep and access checks remove stale state. Sender absence has a 90-second grace period and receiver recovery has 120 seconds. Process restart loses rooms. A sender reload retains management and counts but loses file access, so stop and reselect to start again. Same-tab retry can resume from a verified boundary. Reloading a receiver can restart an unfinished selection. No guaranteed physical RAM erasure is claimed.

A read-only local audit found one pre-existing legacy room, five object rows, two encrypted-name rows and no legacy MultiScan payload rows. They were left intact. Older clients and existing links still use the historical temporary storage model. The direct privacy statement is scoped to new sends. Let legacy sessions expire and verify the target storage before using the existing scheduled cleaner or python scripts/cleanup_transfers.py --once. Do not drop tables or remove upload directories.

## Verification and limitations

- Baseline passed 7 MultiScan Python tests and 21 Node tests. The final PostgreSQL-enabled discovery ran 169 tests with 168 passes, one outdated help-copy assertion and zero skips. The corrected test checks the same 1,000-file limit and the absence of mode selection. It passed with all six live tests in a targeted rerun. No subsequent full discovery was run.
- The 35 existing browser scripts completed with 34 passing initially. The guide selection-limit check passed after restoring limit feedback for frozen selections. The 21 Node tests passed. Legacy browser tests explicitly exercise the old client against the retained APIs. The new tests/live.cjs exercises the ordinary unified client.
- The first concurrent run stalled on two peers. Bounded retry and connection handling were added. An additional run timed out checking the eleventh page. In the successful run, Chrome decoded the real QR, ten contexts received two files each, all 20 names and byte comparisons matched, and the eleventh was rejected. Ten notices and the expected scheduled tones were counted. Sampled combined window heap after receipt was about 62 MiB. The test observed zero upload calls, no new transfer files, no test markers in captured application logs or inspected browser storage and zero remaining rooms after cleanup.
- A corrupted GCM part initially surfaced as a connection failure. After correction, rejection, no success notice, retry, mute, refresh and stop passed. Layouts were checked at 320, 390, 768 and 1366 pixels in both themes. Phone, tablet and desktop screenshots were compared. Icons and navigation passed.
- Two receivers completed a 24 MiB plus 13 byte file and a small second file after an initial failed run. One channel was interrupted, invitation expiry was forced during transfer and a late join was rejected. New backend tests cover 20 competing joins and exact server-time boundaries. These checks ran across incremental revisions. The entire browser matrix was not repeated after the last retry and cleanup edits.
- Native production configuration passed create/stop for both APIs and 133 internal links/assets with zero HTTP errors among checked paths. The disposable PostgreSQL service logged teardown cleanup warnings. TypeScript, AWS stack, JavaScript syntax and Python parsing passed. No project lint command exists. Docker Desktop's engine pipe was unavailable. Earlier builds do not verify the unified code.
- The user subsequently requested an ngrok preview. The launcher served the unified page and the public homepage, Send File, Receive File, live receiver and QuickEvent returned HTTP 200. No production deployment occurred.
- Use one threaded application process. A shared volatile coordinator is still required before scaling across independent processes. Host candidates alone cannot cross all NATs. Operator-supplied SHUBH_STUN_URL, SHUBH_TURN_URL and SHUBH_TURN_SECRET enable optional connectivity support. TURN can relay encrypted traffic. No external relay was provisioned. Physical devices, actual speaker output, remote NAT traversal, proxy logs, sustained memory, real multi-GB direct transfers and production infrastructure remain unverified. Hold production rollout.

## Change set and rollback

Created transfer_live.py, static/js/transfer/direct.js, static/js/transfer/live.js, templates/transfer/live.html, tests/live.cjs and tests/test_live.py. Updated Dockerfile, transfer.py, static/js/transfer/session.js and scan.js, templates/index.html, templates/components/tool_help.html, templates/transfer/screen.html and join.html, tests/transfer_browser.cjs, tests/transfer_server.py, tests/multiscan.cjs, tests/test_readiness.py and this report.

The before.patch and unified.patch files are under %TEMP%/ss-unified-a9d091a9-82cc-4022-a415-c037a86a5a26. Keep a copy outside temporary storage. The first patch records pre-existing work relative to HEAD. To undo just this review, drain active sends, inspect subsequent edits and run git apply -R --check on unified.patch before git apply -R on the same patch. Avoid a blanket reset. The earlier rollback branch is unchanged.

---

# Historical MultiScan implementation and verification

The following describes the previous release and its legacy client. Current defaults and verification are above.

## Scope

MultiScan is available on HTTPS at Send File after the normal selection step. Single Share remains the default. There is no new homepage tool. No production deployment, public domain change or cloud provisioning was performed.

The existing app uses Flask, an expiring transfer store and HTTP chunk requests. The browser seals COSE objects with AES-256-GCM and uses temporary RSA-OAEP receiver keys. There is no WebRTC, STUN/TURN or WebSocket signaling in this path. MultiScan reuses the existing part upload, storage quota, crypto, scanner, templates and cleanup code. A separate room receives one encrypted batch. Streaming to a file handle is available for files over 32 MiB in browsers supporting the file picker. Other browsers accumulate authenticated Blob parts. File counts, part size and storage settings remain unchanged.

## Changes

Added files

- multiscan.py handles admission, approval, owner actions, file access, receipt checks and expiry.
- templates/transfer/modes.html, dashboard.html and join.html contain sharing options, sender dashboard and private receiver page.
- static/js/transfer/multiscan.js, static/css/multiscan.css and static/ms-pop.wav contain browser logic, scoped styles and one optional sound effect.
- tests/test_multiscan.py and tests/multiscan.cjs cover database and browser integration.
- docs/MULTISCAN.md is this report.

Modified files

- transfer.py, transfer_store.py register HTTPS routes, apply the transfer guard, reuse staging and add a cascading room record. SQLite schema version is 4.
- Dockerfile and Dockerfile.ec2 include the new module in the runtime.
- templates/index.html and templates/transfer/screen.html load the new controls and updated scripts.
- static/js/transfer/session.js, pairing.js, crypto.js and scan.js share selection, support returned batch IDs, expose the existing safe-name helper and accept same-origin MultiScan QR codes.
- tests/transfer_browser.cjs keeps the fixture's ad script interception enabled when changing its OCR interception rules. The original browser run finished its transfer checks and failed on offline third-party ad requests. The site advertising configuration was untouched.

## Protocol and limits

The public invitation consists of an opaque room ID and a random 256-bit token in a URL fragment. The browser clears the fragment and sends it in the body of a same-origin request. The server stores the digest. Credentials are derived separately from the signed Flask session for sender and receiver. A receiver gets only its own authorization and transfer state. A public key request precedes the sender's encrypted key handoff. The QR carries no PIN, decryption key or storage path. Manual approval is the default. The sender tab must be available for key exchange even when automatic approval is enabled.

Admission uses the same writer transaction as cleanup and revocation, with SQLite BEGIN IMMEDIATE, MySQL guard row or PostgreSQL advisory lock. A lifetime count never decreases after completion or removal. The unit is an authorized browser session. Clearing cookies or switching profiles changes that identity. The queue allows 20 extra waiters. Requests idle for over 60 seconds lose their place. The abuse cap is 150 retained receiver records per room. The PIN is checked using the Werkzeug password hash, with increasing per-session delays and an additional address-based throttle. Creation and joining are rate limited. The existing HTTPS, CSRF, origin, private cache, no-referrer and no-index rules apply.

The server starts the invitation clock at publication after the upload. Validity is 120, 300 or 600 seconds. Extensions add 300 seconds before expiry. Renewal rotates the digest, invalidates pending requests and retains existing approvals. Admission is bounded to 30 minutes from first publication. Authorized transfers have up to one hour from publication. Abandoned staging uses the existing 30-minute idle cleanup. Stop revokes access and invokes the transfer purge. Automatic close, when selected, allows up to one minute for final receipt retries once admission is full or expired and all authorized recipients are complete. Expiry is enforced on access even if the sweeper runs later.

The dashboard polls about every 1.5 seconds. Receivers poll about every 2.2 seconds while waiting. A per-file lease isolates simultaneous requests. Confirmed part offsets and the final decrypted proof drive progress and completion. The browser verifies the authenticated encryption tag on each part. Integrity and byte comparisons are separate from OS-level save confirmation. Data already delivered or in flight cannot be recalled. The one-copy policy prevents redownloading a completed authorization. It cannot prevent copying received bytes.

## Follow-up review and fixes

The original implementation and rollback point are preserved. This review did not change Single Share, QuickEvent, branding, advertising, SEO settings, hosting, domains or navigation destinations. No deployment or ngrok restart was performed.

### What failed and why

- The original navigation output showed bounds and theme errors on the first homepage load only. The exact historical trigger cannot be established from that log. A fresh instrumented run passed with the unchanged homepage. Direct measurements showed working theme clicks and 44 px controls. The old browser runner counted any page load, even when it belonged to another document. It also measured most sizes before the breakpoint listener had a frame to run. The runner now checks the homepage loader ID, and the navigation test checks document and stylesheet readiness, waits a frame at every size and records failing geometry. The HTTP upgrade test intentionally crosses document loaders, so it retains its original navigation wait plus destination checks. Another run reported ERR_NO_BUFFER_SPACE while loading tool-search.js. That resource error cleared on rerun.
- A separate real phone-width issue was reproducible at the bottom of the homepage. The return button began at y=735 and the Legal & privacy trigger ended near y=741. Collision protection hid the return button. The mobile footer now reserves space for the button above the dock. The test opens the real dialog, checks the security link and button hit area, closes it, verifies menu dismissal and clicks Back to top. A broken quoting expression in the public-page ad check was also corrected without changing its selector.
- The design test expected an obsolete six-card arrangement. It now requires the actual nine shortcuts in their full order, consistent with the directory and search tests. Generic photo resize searches previously selected the passport preset through partial name matching. The generic query now prioritizes Image Resizer. Only the script cache version changed in the two loading templates.
- On the 768 by 1024 portrait layout the passport Generate button extended to y=1019 behind a fixed action bar starting at y=959. The preview height now accommodates the bar at tablet widths while preserving the existing controls.
- MultiScan now checks the invitation digest on repeat joins as well as new admissions. An existing approved grant can keep polling after rotation. The previous QR itself cannot be reused. Existing encrypted name rows are read for the authorized current file instead of copied into mutable room JSON. Heartbeats are coalesced over five seconds, within the existing 15-second presence window. Unchanged payloads skip database writes. A previous download object URL is released when replaced, after its timeout or when the receiver leaves the page.
- The isolated browser fixture no longer retains MultiScan requests containing PINs and ciphertext in its unrelated Single Share wire audit. New checks cover receiver isolation, one stored copy, receipt retries, revocation, extension caps, incorrect sender credentials, saved mute settings, a delayed receiver and real QR expiration.

### Files changed in the follow-up

- Application code — multiscan.py, static/js/transfer/multiscan.js, static/js/tool-search.js, static/css/site-footer.css, static/css/workspace.css, templates/home.html, templates/seo_landing.html and templates/passport.html.
- Test code — tests/transfer_browser.cjs, tests/transfer_server.py, tests/navigation.cjs, tests/public_browser.cjs, tests/design.cjs, tests/multiscan.cjs and tests/test_multiscan.py.
- Documentation — docs/MULTISCAN.md.

### Three previously skipped Python tests

All three require a fresh PostgreSQL service. They were not disabled or replaced with SQLite. The pinned psycopg binary driver was installed in a temporary test directory. The first Docker database timed out. A private loopback PostgreSQL 17.12 instance with separate disposable databases and TLS was used for the final checks.

| Test | Prerequisite and coverage |
| --- | --- |
| test_aws.Deployment.test_postgres | SS_LOCAL_PG_PORT. Isolated schema, support queue, events and encrypted transfers with a test S3 client. The initial loaded run returned 503 during synthetic event creation. An isolated rerun and the final discovery run passed. |
| test_drive_recovery.RecoveryTests.test_postgres_recovery | QE_RECOVERY_TEST_POSTGRES. Empty recovery database and competing Drive recovery confirmations. |
| test_drive_store.StoreTests.test_postgres | QE_DISPOSABLE_POSTGRES_URL. Separate empty database and concurrent album submissions. |

### Verification results

| Area | Status | Evidence |
| --- | --- | --- |
| Existing transfer behavior | PASS | The pre-change Python and Receive suites passed. After correcting the offline fixture, Single Share browser tests verified local handoff, QR decode, HTTPS upgrade, wrong-key handling, repeat uploads, ZIP, bytes, confirmation and disconnect. The multipart test included a 36 MiB plus 13 byte streamed output. |
| One QR and admission | PASS | Chrome decoded the generated canvas and matched it to the copied invitation. Ten independent contexts joined the same room. The eleventh was refused. The Flask race test used 20 clients and approved ten. Rejoining, removing or completing did not reset lifetime admission. |
| Queue, authorization and privacy | PASS | Integration tests exercised queue promotion, individual and bulk decisions, lock, pause, unlock, extension caps, rotation, old token rejection, PIN cooldown, unauthorized owner commands, separate envelopes, one stored copy, removal and duplicate final acknowledgments. |
| Expiry | PASS | With the server clock controlled, the default was exactly 600 seconds. A request 0.01 seconds before expiry entered the queue. A new join and approval at expiry were refused. A previously started transfer continued. A real two-minute Chrome session also expired, blocked a late receiver and allowed an authorized download. |
| Recovery and throughput | PASS | All ten Chrome receivers downloaded an 8 MiB two-part file and a 15-byte file. All 20 filenames and contents matched. One connection was deliberately delayed. The other nine finished first. A dropped second chunk was retried without refetching the first. Both sender and receiver refresh preserved the lifetime count. Stop, reselection, generated PIN, custom PIN, incorrect PIN and rejection were verified. |
| Memory and cleanup | PASS for sampled checks | The summed Chrome window heap readings were approximately 39 MiB before joining, 48 MiB after pairing, 91 MiB at the first completion, 90 MiB after all transfers and 28 MiB with only the sender left. The test checked that receiver contexts closed. A simulated clock verified expired room and file cleanup. This does not measure whole-process RAM or establish absence of long-term leaks. |
| Layout and navigation | PASS | The MultiScan dashboard was checked at 320, 375, 390, 425, 768, 1024, 1366 and 1920 CSS pixels in both themes. Phone and tablet touch contexts were included. Compared light and dark phone, tablet and desktop navigation screenshots. The directory suite checked 63 entries and 58 workspaces at 11 widths. Public pages, menu controls, search, categories, favorites, recents, icons and translated labels were exercised. |
| Build checks | PASS on the implementation snapshot | Both production Dockerfiles built locally with Docker Desktop. The AWS and EC2 image tags were shubhshare:ms-review and shubhshare:ms-review-ec2. These builds predate the last changes. The engine pipe was unavailable at final recheck. The exact final tree still needs a fresh image build and container startup check. No registry push occurred. |
| Physical and hosted checks | NOT TESTED | No Android device was attached via ADB. No physical iPhone, camera scan, Safari, Firefox, Edge, load-balanced failover, external sign-in, live bucket, hosted origin, proxy, ngrok or production traffic was used. |
| Final tests | PASS | Python discovery ran 163 tests in 741 seconds with zero failures and zero skips. The separate large transfer verified and deleted 1,073,741,897 bytes in 257 encrypted parts. All 37 CJS files passed across the full run and targeted reruns, including 21 Node subtests across Receive and transfer crypto. QR output decoding and AWS stack checks passed. No new browser console errors were reported by the final checks. |
| Native production configuration | PASS locally | The EC2 WSGI app used synthetic secrets, HTTPS request settings, TLS PostgreSQL and local ciphertext storage. Seven main paths returned 200. The scan collected 132 internal URLs and found no HTTP errors among those checked, excluding external authentication and logout flows. Protected creation and stop passed. Five explicit cleanup cycles passed. A diagnostic rerun traced background cleanup errors at exit to PostgreSQL shutting down before the worker stopped. |

### Release assessment

Ready for staging validation. Hold production until the final images have been built and started, real device recovery and camera tests have run, and sustained memory and concurrency checks have been completed. Docker could not confirm removal of the temporary loopback database container shubh-mr-pg after its stop request timed out. Check its status when the engine is available.

## Limitations and operating instructions

- No deployed URL was changed. Production, physical devices, iPhone, Android, Edge, Firefox, Safari, hosted databases and MySQL and proxy behavior have not been verified. Load, maximum transfer sizes and long-running memory consumption still need staging tests. Several writers share a single database lock and polling skips unchanged room writes. Check contention before scaling.
- The invitation clock is authoritative on the server. A refresh does not reset it. The sender private key is only in memory. Reload restores room management and locks open admission. Stop and reselect the files for new key exchanges. A paired browser that still has its key can continue. Receiver refresh can restore the same grant through a new key exchange with the live sender. It restarts the unfinished file. Ordinary transient failures retry the affected chunk in the same tab. A stalled lease may require waiting 45 seconds. An interrupted sender upload must be repeated.
- The same short sound is used for all tracked events, subject to user activation and browser autoplay settings. The mute preference is local. Notification audibility and the camera on physical devices still need checking.
- The session uses a fixed lifetime. No new environment variables or runtime packages are required. Keep the existing shared Flask signing key, HTTPS, storage quota and transfer backend configuration. Keep proxy logs free of request bodies and session cookies. Use the existing scheduled transfer cleaner on WSGI hosts. The existing cleanup command is python scripts/cleanup_transfers.py --once. For SQLite, the schema is created automatically. Run the existing --init-mysql command before MySQL rollout. For PostgreSQL use the existing aws_store.initialize migration path before routing traffic. Multiple workers must share both metadata and private ciphertext storage.
- For the browser integration test, make playwright-core available via NODE_PATH and use installed Chrome. The test-only package was installed under the Windows temporary directory, outside the project. Use node tests/multiscan.cjs with TEST_PYTHON pointing at the virtual environment. For Python use python -B -m unittest discover -s tests. No project lint command exists. Use node --check on changed browser scripts and the existing Amplify type check.
- Before deployment, verify the image and host in staging. Drain active transfers before restarting workers. No production deployment has been authorized.

## Rollback

The local rollback branch rollback/pre-multiscan points to bf90a4f5729f5ee52a5ed973b9c76052d6351f31. The original working-tree changes to static/css/mobile-nav.css, templates/components/mobile_styles.html and templates/components/site_footer.html were left untouched. Their backup is %TEMP%\shubh-before-multiscan.patch. The original %TEMP%\shubh-multiscan-only.patch predates this review. To revert the feature and follow-up together, inspect subsequent edits first, then reverse the feature-only patch with git apply -R --check followed by git apply -R using %TEMP%\shubh-multiscan-reviewed.patch. Avoid a blanket reset. On a deployed host, stop admission, let live sessions expire, run the cleaner, and restore the prior application image. The additive table can remain. Do not delete the transfer database or uploads directory.
