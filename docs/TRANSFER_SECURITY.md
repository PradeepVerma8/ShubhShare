# SHUBH SHARE temporary transfer implementation

**Status on 17 December 2026** — Implemented and tested locally in the existing Flask project. No deployment or server restart. The earlier server can pick up files from this workspace while its older Python processes are still running. Treat any current public link as unverified. Do not use it for sensitive transfers.

## 1. New files

| Files | Purpose |
| --- | --- |
| `transfer.py`, `transfer_store.py` | Routes, authorization, envelope checks, expiry and transaction handling |
| `scripts/cleanup_transfers.py` | WSGI cleanup task and optional MySQL initialization |
| `templates/transfer/screen.html`, `static/css/transfer.css` | Shared transfer layout, status and responsive controls |
| `static/js/transfer/crypto.js`, `static/js/transfer/session.js` | Web Crypto, envelope, secure links, pairing, upload, progress and teardown |
| `static/js/transfer/handoff.js` | Local tool output handoff to Send files |
| `tests/test_transfer.py`, `tests/transfer_crypto.cjs` | Flask and cryptographic regression tests |
| `tests/transfer_browser.cjs`, `tests/transfer_server.py` | Isolated browser test and its temporary loopback fixture |
| `docs/TRANSFER_SECURITY.md`, `docs/TRANSFER_POLICY_DRAFT.md` | This report, hosting instructions and proposed public wording |

## 2. Modified files

- `app.py` registers the revised transfer routes, delegates cleanup, removes legacy plaintext and query-string pairing, and preserves the existing application entry point.
- `templates/index.html` is the existing sender template. There was no separate `send.html`. `templates/receive.html`, `templates/connect.html`, `templates/components/available_files.html` and `static/js/receive.js` implement pairing, local key input, file status, authenticated downloads and ZIP saves. `templates/home.html` explains the second manual step.
- `templates/scanner.html`, `templates/converter.html`, `templates/passport.html`, `templates/qr_generator.html`, `static/js/scanner.js`, `static/js/quickconvert.js`, `static/js/quickpassport.js` and `static/js/quickqr.js` change only the temporary-transfer integrations. No original output goes into the old upload handler.
- `tests/receive.cjs`, `tests/test_publishing.py` and `tests/test_quickevent.py` adapt transfer fixtures and assertions. Former plaintext success tests have encrypted equivalents in `tests/test_transfer.py`.

The project had no Git history available here. I reviewed changes against a pre-edit snapshot of the existing code and inspected the new files separately.

## 3. Encryption and file format

The browser uses native Web Crypto AES-256-GCM with a 96-bit random IV and 128-bit tag. Each encryption samples an IV with `crypto.getRandomValues`. A per-key set rejects repeats, including retries. The server also rejects duplicate IDs or IVs within an upload.

The wire format uses the tagged COSE_Encrypt0 structure and Enc_structure from [RFC 9052, sections 5.2 and 5.3](https://www.rfc-editor.org/rfc/rfc9052.html#section-5.2) and A256GCM from [RFC 9053, section 4.1](https://www.rfc-editor.org/rfc/rfc9053.html#section-4.1). This is a restricted application profile. The standards have been reviewed, but this implementation and its specific framing have not had an independent audit.

| Part | Version 1 encoding |
| --- | --- |
| COSE header | Tag 16, three-element array, protected algorithm 3, unprotected IV label 5 and 12 IV bytes |
| Ciphertext | Definite byte string with 32-bit length, including the authentication tag |
| External authenticated data | ASCII `SS1` followed by room, batch and file IDs, each exactly 32 lowercase hexadecimal characters. The COSE context and protected header are also authenticated. |
| Encrypted bytes | A 2,048-byte UTF-8 JSON block padded with spaces containing the name, MIME type and random receipt proof, followed by the original binary data |
| Fixed overhead | 26 header bytes + 2,048 encrypted metadata bytes + 16 tag bytes = 2,090 bytes per file |

The receiver checks framing, lengths and version, then waits for successful tag verification before parsing metadata or creating a Blob. It sanitizes unsafe characters, path separators, reserved names and risky extensions. Downloads use generic binary Blobs. The site does not preview received active content. The original MIME type stays inside the encrypted payload.

## 4. Keys

Each new sender page gets 32 independent random bytes from the sender's browser. Web Crypto imports non-extractable keys with encrypt-only or decrypt-only use. The sender retains a Base64URL copy in memory for deliberate sharing. Base64URL is only a transport encoding. The application clears mutable buffers where practical and drops key references when leaving, disconnecting or detecting expiration. JavaScript cannot guarantee complete memory erasure. No administrative key, key recovery service or persistent browser key store was added.

## 5. Private QR and secure link

Send files draws a local QR for the current HTTPS origin with the path `/pair#v1.<ticket>.<batch>.<secret>`. A [URL fragment is handled by the browser](https://developer.mozilla.org/en-US/docs/Web/URI/Reference/Fragment). A synchronous first script captures the fragment and immediately removes it from visible history before other scripts run. It validates the format and canonical 32-byte Base64URL secret, imports the key, then submits the invitation ticket alone to `/connect`. There is no server-generated secret QR or initial redirect. The complete link contains both credentials and must be kept private.

## 6. Six-digit pairing and further batches

Only the receiver enters the code. The sender uses **Copy Secret Key** and a separate trusted communication channel, or **Copy Secure Link**. The key input has no form submission and is cleared on use. QuickQR's File Transfer invitation contains only a temporary ticket and requires the separate key. Further uploads from that page use the same in-memory key, IV tracking set and batch ID. Each upload has a sequence number. Publication or cancellation consumes that number. The sender, paired receivers and anyone opening the same valid secure link see all pending files for that key in upload order. Reload Send files to create a fresh key before changing recipients. A lost key requires the matching link or key again, or a new transfer.

## 7. Flask storage and access control

- Existing routes include `/send`, `/connect`, `/pair`, `/receive`, `/upload`, `/file-status`, `/download/<filename>`, `/confirm-download` and `/disconnect`. New endpoints are `/transfer/start`, `/transfer/resume` and `/transfer/end`. Legacy query links and plaintext clients must be replaced.
- Random 128-bit room, batch and file identifiers are separate from access credentials. The signed Flask session carries the credentials. Storage contains hashed sender and receiver credentials, an expiring invitation, random IDs, expiry times, sizes, rate counters, receipt commitments and random disk names. The original name, MIME type and key are absent from the application protocol outside the encrypted bytes.
- Pairing credentials last up to five minutes. New transfers expire after 30 minutes of inactivity. Per-address limits include five failed code attempts and 15 failed ticket attempts per five minutes, plus a general pairing limit. The application uses the WSGI client address. A shared proxy address can group users.
- The sender uploads octet-stream COSE parts with opaque IDs and SHA-256 commitments. The files live under `uploads/sealed-v1/<backend>/` with random 48-hex-character names and a `.cose` extension. The first part can also include an encrypted name in the X-Encrypted-Name header. The client pads the JSON string to a multiple of 64 bytes and uses AES-GCM with a fresh IV and authenticated room, batch and file IDs. Receiver status includes the sealed name, which reveals its approximate size, and a neutral fallback identifier. Receiver grants and an explicit matching room ID guard the receiver paths. An owner can retrieve its encrypted bytes but cannot issue a receiver save receipt.
- The pre-existing limit is **10 MiB total per upload**, shown as 10 MB. Up to 1,000 parts are supported. Request limits allow 2,090 extra bytes per part and 1 MiB for multipart overhead. The global Flask limit for unrelated routes remains 5 GiB. Admitted ciphertext is capped at 1 GiB. Disk headroom is needed for temporary files, metadata, incomplete writes and the rest of the site.

## 8. Expiry, deletion and revocation

Starting a batch, renewing an invitation, pairing a receiver, uploading a part, fetching a part as the receiver or confirming a download refreshes the 30-minute idle deadline. Status polling leaves it unchanged. Earlier uploads with no deadline retain their original retention until confirmed or revoked. Legacy v1 uploads retain their configured expiry. The receiver needs its own signed, expiring receipt and a random 24-byte proof from inside the authenticated ciphertext. The browser sends both only after initiating the save. Flask checks the receiver, room, file, proof commitment, deadline and signed receipt. A code alone cannot supply the proof. A receiver with the key can generate a confirmation without saving to disk. The application cannot verify disk writes.

Confirmation removes the temporary object and leaves a short-lived completion marker. A missing or wrong key, a broken download and a cancelled ZIP do not acknowledge a file. Disconnect revokes that receiver. The sender revocation endpoint remains available to older clients. Revocation cannot retract bytes already delivered or stop a response that already took a snapshot.

The receiver’s × action posts a file ID and batch to `/transfer/decline`. A paired receiver can cancel a published file for everyone in its authorized batch without downloading it first. Cancellation removes the encrypted copy and name, and leaves a separate short-lived `cancelled` entry in the status response. The first cancellation or verified download wins under the storage lock. Closing a save dialog, failing a download or declining a browser warning does not trigger this action.

The app enforces access deadlines on requests. The standalone worker and the separate WSGI task sweep for expired and orphaned files about once a second. Locks serialize publication and cleanup. Persisted deadlines survive a restart. Failed unlinks are retried during sweeps. Physical removal can lag during downtime or storage failure. The cleaner only handles the new transfer area. Legacy plaintext must be retired separately during cutover.

## 9. Browser and HTTP protections

Transfer pages and API responses set private no-store/no-transform caching, no-referrer, nosniff, DENY framing, same-origin opener and resource policies and noindex. CSP denies by default, permits self-hosted scripts, styles, connections and fonts, allows local/data/blob images and forbids forms, workers, embedding and base changes. QR and ZIP libraries carry SHA-384 integrity attributes. No analytics or advertising scripts run on key pages. No caching service worker was found in the project or clean browser test.

HTTP and missing Web Crypto fail closed. State-changing routes check an unpredictable session CSRF token, the browser origin and Fetch Metadata when supplied. Session cookies use Secure on HTTPS, HttpOnly and SameSite=Lax. Server-side ownership checks remain necessary even with the encryption key.

## 10. Tests executed

From the project root on Windows with the existing virtual environment, Node 22 and installed Google Chrome, the final local checks used these commands.

```powershell
$env:PYTHON_DOTENV_DISABLED = "1"
.\.venv\Scripts\python.exe -B -m unittest discover -s tests -p 'test_*.py'
node --test tests/privacy_choices.cjs tests/receive.cjs tests/transfer_crypto.cjs
node tests/transfer_browser.cjs
```

The browser test creates its own temporary profile, self-signed HTTPS fixture and plain HTTP negative check on loopback. It bypasses certificate validation only in the disposable browser. It uses synthetic examples, simulated clipboard and save actions, fresh cookies for role changes and a stub for the unrelated external OCR script. It decodes the generated canvas with the existing local jsQR library. The test inspects Blobs presented to the save action, including the contents of the ZIP. It does not claim downloads reached disk.

I also ran the nine transfer cases in a separate disposable MySQL 8.0.43 process, initialized with its own temporary data directory, random loopback port, temporary credentials and fresh databases. I temporarily switched the test fixture to that backend. The checked-in tests select SQLite and do not connect to a configured hosting database. I ran Node syntax checks on all eight changed application scripts and the browser test.

## 11. Results

| Check | Final result | Coverage |
| --- | --- | --- |
| Python discovery | 40 passed, 0 failed | Publishing, privacy, QuickEvent, admin, mock Drive and nine transfer tests |
| MySQL rerun | 9 passed, 0 failed | Same nine transfer cases, including simultaneous submission and replay, on InnoDB |
| Node tests | 8 passed, 0 failed | Web Crypto and separate Node decipher check, wrong keys, IV and tag corruption, identifiers, malformed input, 100 IV samples, Unicode, empty and exact-limit files, ZIP cancellation and privacy settings |
| Chrome | Passed with no detected console or script errors in the final run | Local tool handoffs, real QR decode, fragment removal, manual pairing, multiple files and batches, individual and ZIP byte comparison, missing and wrong keys, modified tag, simulated network failure, receipt ordering, refresh, disconnect, ending, HTTP and missing crypto |
| Responsive checks | Passed at 320, 390, 768 and 1,366 CSS pixels | Sender, receiver and pairing views in headless desktop Chrome, including screenshot inspection |
| JavaScript syntax | Passed | Eight application scripts and browser test |

The fixture inspected request URLs, headers, bodies, decoded session cookies, captured application and HTTP logs, and temporary transfer files for the test key encodings and distinctive filename, MIME and content markers. No matching leakage was detected. Local and session storage and browser cookies were checked, and the fresh profile had no IndexedDB databases. These checks cover the local fixtures and code paths, not every possible endpoint, third-party app or hosting log.

During development, browser startup timed out in the sandbox and Windows held a test profile lock during cleanup. The harness now waits for Chrome to exit. The isolated rerun and cleanup succeeded. Existing QuickEvent code emitted Python UTC deprecation warnings. No real Google accounts, customer files, production database or live sessions were used in the tests.

## 12. Existing functionality

After unlocking, the receiver sees authenticated original names before downloading. Older uploads without an encrypted name label keep a neutral identifier until download. The sender monitors status and keeps the originals. Download All creates one ZIP. For more than 32 MiB of encrypted input the browser processes one file at a time and constructs an uncompressed ZIP from Blob parts, with ZIP64 records when needed. Duplicate basenames go into separate folders. Browser storage and file size limits still apply. Individual downloads remain available.

A local, randomly named BroadcastChannel passes tool output to a separate Send files tab for up to 60 seconds. The user then chooses Upload Files. If the browser cannot do this, save locally and select the output on Send files. Chrome tested the shared handoff on each of the four tool pages and the receiving side of that channel independently. It did not exercise every editor, camera, OCR, export or OS popup behavior.

Drive, OAuth, QuickEvent, admin, advertising and SEO implementation files and their database schemas were left unchanged. The existing mock-based integration tests cover these application paths to the extent described above. No public E2EE badge was added. The scoped indicator says “Browser encryption.” Existing published security and privacy statements still describe the old workflow. [Proposed policy and guide text](TRANSFER_POLICY_DRAFT.md) is separate for review before deployment.

## 13. Remaining limitations

- The link is a bearer credential. Verify the intended recipient separately. Pairing reports presence and cannot authenticate a person's identity. A holder of an active grant can fetch encrypted files in that room. Anyone with the key and room access can read files sent from the same open sender tab.
- The host sees timing, identifiers, IP information, counts, encrypted sizes and consequently the original byte length. Filenames and file types are private in the supplied workflow. Flask can check envelope shape but cannot prove that arbitrary hostile clients actually encrypted their input without possessing a key.
- A compromised origin, modified JavaScript, malicious browser extension or compromised device can capture plaintext and secrets. QR readers, clipboard managers, messaging tools, browser history sync and screenshots may retain a link outside the application's control. Sender and receiver must use trusted devices and channels.
- The app encrypts and decrypts whole files. Low-memory mobile browsers, popup blockers and OS save policies need real-device checks. Downloaded files remain untrusted. Reject oversized metadata and unsafe inputs instead of retrying in plaintext.
- The checks used local browsers and servers. No independent security audit, real PythonAnywhere staging test, load test, crash injection into a running production process, or physical mobile test was performed. An interrupted write was represented by a synthetic orphan. Restart handling was checked by reopening storage and running cleanup.

## 14. Dependencies

The default local setup uses the existing Flask, itsdangerous and Python standard library SQLite. The browser uses Web Crypto, Blob, Fetch, XHR and the existing locally hosted QR and JSZip bundles. Tool handoff uses BroadcastChannel. There is no external key or QR service.

For the optional MySQL configuration, install `PyMySQL==1.2.4`, the version used in the isolated test. It was installed in a disposable test directory only. The local default and unrelated project dependencies are unchanged. The test commands also require Node 22 or compatible, Chrome or Chromium, and the project's existing Python cryptography package. Set `TEST_CHROME` and `TEST_PYTHON` to executable paths where needed.

## 15. PythonAnywhere rollout instructions

**No steps below have been run against the hosted site.** First use a private staging copy with test settings and synthetic data. Keep the current production deployment separate until review.

1. Keep the existing Flask WSGI entry point and virtual environment. Enable HTTPS for the intended hostname. Check that Flask reports `request.is_secure` and that the browser gets a Secure cookie. Verify that the proxy supplies the intended client address before relying on IP limits. Do not trust arbitrary forwarded headers. See [PythonAnywhere client addresses](https://help.pythonanywhere.com/pages/WebAppClientIPAddresses/).
2. Use a **dedicated MySQL database** for transfer metadata on shared hosting. PythonAnywhere [warns about SQLite with simultaneous workers on its network filesystem](https://help.pythonanywhere.com/pages/MySiteIsSlow/). Local SQLite remains the default for a local disk. Check [database availability on your existing account](https://help.pythonanywhere.com/pages/KindsOfDatabases). No service or plan has been purchased.
3. Install the optional driver in that virtual environment. Set the following variables privately for both the WSGI process and cleaner. The cleaner also loads the project-root `.env`. Use the same stable, random Flask signing secret across web workers. Keep credentials outside public paths. Do not put transfer keys or real user data into configuration.

```dotenv
SHUBH_TRANSFER_BACKEND=mysql
SHUBH_TRANSFER_HOST=<dedicated database host>
SHUBH_TRANSFER_PORT=3306
SHUBH_TRANSFER_DATABASE=<dedicated transfer database name>
SHUBH_TRANSFER_USER=<transfer database user>
SHUBH_TRANSFER_PASSWORD=<private database password>
```

4. From the staging project root, run the following in the selected environment. Initialization creates only the transfer tables `ss1_rooms`, `ss1_grants`, `ss1_objects`, `ss1_names`, `ss1_limits` and `ss1_guard`. All web workers and the cleaner must share the same database and private upload directory. A missing configured backend must cause failure. There is no automatic failover to a different store.

```sh
python -m pip install PyMySQL==1.2.4
python scripts/cleanup_transfers.py --init-mysql
```

5. Keep `uploads/`, secrets, databases, test files and logs outside static mappings and public downloads. Ensure the app can write the private directory. Serve only the intended static files. Preserve vendor files byte-for-byte so integrity checks match. Keep request buffering, logs and proxy caches private. Allow a multipart body of at least 13,624,336 bytes for valid 10 MiB batches at maximum part count. The Flask route enforces its own limit.
6. Under WSGI the standalone worker does not run. Use the PythonAnywhere Tasks tab to run the following command continuously with the correct absolute paths. Monitor errors and restarts. [Always-on tasks require a paid account](https://help.pythonanywhere.com/pages/AlwaysOnTasks/). If continuous cleanup is unavailable, request-time expiration still denies downloads, but idle physical deletion can be delayed. Resolve this before launch if a continuous 60-second cleanup schedule is required.

```sh
/home/USER/.virtualenvs/ENV/bin/python /home/USER/PROJECT/scripts/cleanup_transfers.py
```

7. Verify manual and QR transfers with synthetic files across two separate devices. Check proxy and app logs for canary leakage, confirm CSRF and origin rejection, test simultaneous workers, and observe expiry with no page open. Test a cleaner restart and failed write. Verify CSP, headers and no added analytics or scripts from hosting infrastructure. Disable any caching or script injection on transfer pages. Use the canonical HTTPS origin for QR links with no intervening host redirect.
8. After review and explicit release approval, drain old sessions and stop legacy cleanup processes before introducing the new directory. The old recursive cleaner can remove new transfer state. Let previous uploads expire and confirm old temporary data is retired. Update application files, templates and static assets together. Clear stale caches, reload WSGI, check the cleaner, then repeat the synthetic smoke tests. Old plaintext clients and links are incompatible. Avoid rolling back to a plaintext transfer route while presenting encryption claims.

## 16. Review before production

Have a security reviewer check the COSE profile, browser key lifecycle, authenticated context, receipt protocol, QR dependency provenance, trusted origin and proxy configuration. Verify Safari on iOS and macOS, Firefox, Edge and Android hardware, including clipboard permission, camera QR scanning, privacy settings, memory pressure and blocked downloads. Validate monitoring, data retention and cross-worker behavior on the actual host. Review privacy wording with the site operator, reconcile old public text and remove contradictory guidance before publishing an E2EE claim.
