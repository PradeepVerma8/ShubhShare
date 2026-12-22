# QuickEvent Google Drive integration report

## Implementation

- Imported the matching downloaded Google Web OAuth credential into the existing ignored `.env`. Kept the existing admin, Flask, and encryption settings. Verified that the current app loads the file using python-dotenv.
- Updated the administrator-only Drive connection flow to use OAuth state, PKCE, offline access, and the callback for the current website. The callback handles declined consent, an expired request, an invalid code, and missing credentials. QuickEvent strips callback query strings from its server access log.
- Preserved Fernet-encrypted Drive token storage with restricted Windows file permissions. The app refreshes expired access tokens and saves the result for subsequent requests and restarts.
- Wired private Drive root and album provisioning to the successful OAuth callback and wedding creation. Fixed the metadata write path for event, album, and media JSON. A wedding starts with Engagement, Tilak, Haldi, Mehndi, Sangeet, Baraat, Wedding, Vidai, Reception, and Other Memories.
- Kept media uploads and downloads on the resumable and streaming paths. QuickEvent holds media chunks and generated images in memory. SQLite holds the local catalog and encrypted upload-session records. New weddings require an access PIN.
- Added separate Drive JPEG thumbnails for supported photos. QuickEvent can also copy a Drive-generated thumbnail when Google makes it available, including for supported videos. QuickEvent tries again when the gallery requests a missing thumbnail. Video viewing can proceed while its poster is unavailable.
- Kept the existing quota dashboard backed by Google Drive's account and quota response. Protected album changes and Drive disconnect with form tokens, and blocked direct guest access to media from hidden albums.
- Updated the startup scripts for localhost and optional ngrok HTTPS. HTTPS requests receive Secure session cookies. Both modes use HttpOnly and SameSite=Lax cookies. ngrok inspection is disabled in the public startup command.

The existing Find My Photos entry and opt-in flag are present. The inspected QuickEvent code has no working selfie-matching backend to validate. Existing wedding records and media were retained.

## Actual test results

| Check | Result |
| --- | --- |
| Dependency verification and Python syntax checks | Passed in the project virtual environment. |
| Local startup and restart | QuickEvent and the admin dashboard returned HTTP 200 after restart. Admin sign-in succeeded. |
| Live Google OAuth entry | The authorization URL used the expected localhost callback, PKCE, and offline access. Google accepted the authorization entry. |
| Callback error handling | The local server rejected invalid state, handled a denied-consent callback, and handled a real Google `invalid_grant` response to an intentionally invalid test code. The test code was absent from the server log. |
| Isolated application checks | Passed Windows encrypted-token file write, read, and refresh persistence using fixture data, localhost and forwarded HTTPS cookie behavior, CSRF, image thumbnail conversion, default album ordering, PIN and hidden-album access checks, event and album QR generation, and multipart upload rejection. Download streaming and Drive JSON create/update were checked with controlled test responses. |
| Isolated album management and uploads | Wedding setup, album creation and renaming, photo and video header validation, chunk forwarding, upload completion, and duplicate-completion recovery passed with test responses in place of Drive. |
| Live Drive storage and Google account | The local status endpoint returned `connected: false` and there was no saved Google token file. |
| Live Drive wedding and media tests | Pending successful Google consent on this server. This includes actual root and album creation, quota and account values, photo and video uploads, cloud gallery delivery, real token refresh, and connection persistence across restart. |
| Public HTTPS and public OAuth | Startup configuration prepared. Launch and verification are pending the localhost Drive test. |

## URLs and remaining manual step

- [Local QuickEvent](http://localhost:5000/quickevent) is running.
- [Connect Google Drive](http://localhost:5000/quickevent/google/connect) on localhost.
- Keep `http://localhost:5000/quickevent/google/callback` registered as the local callback.
- The configured public address is `https://unranked-snowman-humility.ngrok-free.dev/quickevent`.
- Register `https://unranked-snowman-humility.ngrok-free.dev/quickevent/google/callback` as an additional authorized redirect URI on the same Google OAuth client.

On the PC running QuickShare, sign in at the localhost connection URL and grant Drive access using the personal Google account. Then check `http://localhost:5000/quickevent/google/status` while signed in. If Google Auth Platform is in Testing, the account must be on its test-user list. Once the local flow has passed, stop the local server and use `.\start.ps1 -Public` to launch ngrok.

Google documents the exact redirect and offline refresh requirements. [Google OAuth for web server applications](https://developers.google.com/identity/protocols/oauth2/web-server)

## Modified files

- The application changes are in `app.py`, `google_drive.py`, and `quickevent.py`.
- The interface changes are in `templates/quickevent.html`, `templates/quickevent_admin.html`, `templates/quickevent_drive_setup.html`, `templates/quickevent_gallery.html`, and `static/js/quickevent.js`.
- Configuration and startup changes are in `.env`, `.env.example`, `.gitignore`, `start.ps1`, and `Start_QuickShare.bat`.
- See the [Google Drive setup guide](../GOOGLE_DRIVE_SETUP.md) and this report for verification details.
