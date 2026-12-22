# QuickEvent Google Drive setup for the site operator

The app already uses one Web OAuth client. Keep this client and its existing secret. Organizers select **Continue with Google** on the QuickEvent page. Each organizer grants access to their own Drive. Guests open the event QR and enter the PIN. Neither needs Google Cloud Console.

## Fix the public callback

On the host PC, double-click `Check_Google_Login.bat` to check the local and public callbacks with Google. If Google rejects either one, the check opens the project's Clients page in your browser. The check stops before sign-in. It does not read your Drive or change any Google Cloud settings.

1. In [Google Auth Platform → Clients](https://console.cloud.google.com/auth/clients), select the existing QuickEvent project and its **Web application** client. Match the client ID privately against the local configuration.
2. Under **Authorized redirect URIs**, keep the local URI. Add the public URI as another entry. Use these exact values, with no trailing slash. The JavaScript origins field is separate.

   ```text
   http://localhost:5000/quickevent/google/callback
   https://unranked-snowman-humility.ngrok-free.dev/quickevent/google/callback
   ```

3. Save the client. After Google applies the change, start again from [QuickEvent](https://unranked-snowman-humility.ngrok-free.dev/quickevent). Avoid reusing an old authorization URL. Google returns `redirect_uri_mismatch` when its client registration differs from the URI sent by the app. See [Google's server OAuth guide](https://developers.google.com/identity/protocols/oauth2/web-server).
4. During testing on the host PC, open [localhost](http://localhost:5000/quickevent) in separate browser profiles. Start and finish each login on the same hostname. New consent attempts expire in ten minutes.
5. If the temporary tunnel domain is unavailable for registration or verification, use a stable HTTPS domain you control. Keep the callback path. Set `QUICKEVENT_PUBLIC_URL` to the new HTTPS origin in `.env` and update `GOOGLE_PUBLIC_REDIRECT_URI` to match it. The public launcher reads this origin and sets the QuickShare address and tunnel host for its process. Register the same callback on the Web client.

## Start the website

1. For use on the host computer, open [QuickEvent on localhost](http://localhost:5000/quickevent) and use **Continue with Google**. Run `Start_QuickShare.bat` if the local server is offline.
2. For phones and guests, double-click `Start_Public_QuickShare.bat`. It checks whether this installation is already running on port 5000 and can reuse that server. Keep the public window open and the PC awake. If it reuses a local server, keep that server running too.
3. Open the public QuickEvent link printed in the window from a phone on mobile data. If [ngrok reports ERR_NGROK_3200](https://ngrok.com/docs/errors/err_ngrok_3200), the public address is offline. Check the public window before sending an invitation.
4. Run `Check_Google_Login.bat` after saving the Google client. Wait for both checks to report **sign-in page reached**. Then start a new sign-in from QuickEvent. The Google callback is only for Google to return the browser to the app. Never share or bookmark a callback or consent link.
5. If Google specifically reports `403 access_denied` after account selection, check the Audience settings below. If it reports `disallowed_useragent`, open the QuickEvent link directly in Chrome or Safari.

## Google Auth Platform launch checklist

- Keep the [Google Drive API](https://console.cloud.google.com/apis/library/drive.googleapis.com) enabled in the existing project. This workflow uses no paid cloud storage service, billing account or service account.
- In **Audience**, select **External**. While in Testing, add both test accounts to **Test users**. An external app in Testing receives [short-lived refresh grants](https://developers.google.com/identity/protocols/oauth2#expiration) for Drive, normally seven days. Plan to reconnect after publishing.
- In **Data Access**, use only `https://www.googleapis.com/auth/drive.file`. Google lists it as [non-sensitive, per-file access](https://developers.google.com/workspace/drive/api/guides/api-specific-auth). The app identifies the consenting Drive through [about.get](https://developers.google.com/workspace/drive/api/reference/rest/v3/about/get) with that same permission. The Drive user permission ID is the account key. Changing an email or display name does not transfer ownership.
- In **Branding**, supply the real app name, support email, developer contact, public home page at `/quickevent`, privacy page at `/privacy-policy` and terms at `/terms`. Set `CONTACT_EMAIL` for the site's contact page. Review the published privacy, retention and removal process against your actual operation.
- Verify domain ownership in Google Search Console and add your authorized domain as required. The development tunnel is temporary and may be unsuitable for verification. Before broad launch, use an HTTPS host you control and a production WSGI server that streams request bodies without spooling event media to disk. Keep forwarded headers restricted to your trusted proxy. The development server on this PC is for testing.
- Use **Publish app** in Audience when ready. Complete any **Verification Center** or [brand verification](https://developers.google.com/identity/protocols/oauth2/production-readiness/brand-verification) requests from Google. Confirm sign-in from an account outside the test list after approval. Google Workspace administrators may have separate restrictions.

## Two-account acceptance check

1. Use two browser profiles and Google accounts A and B. Each should show its own photo if available, name, email and storage. Both should see only their own event list.
2. In each dashboard, create an event using the same name and different PINs. Upload a small test photo and video in the gallery. In each Drive check the private event folder, source files, JSON metadata and generated thumbnails. The existing installation reuses its private wedding root to preserve prior data.
3. Try the other event URL without its guest PIN. Titles, albums, media, QR management and editing must stay private. Use a signed-out profile and the correct invitation to test guest viewing, download permission and revocation. Revoking does not erase existing copies. Any media displayed on a device can be recorded.
4. Disconnect a disposable test account. Check that the other still uploads. Reconnect with the same Google account. Logging out ends a browser session and keeps the Drive grant for guest access. Disconnecting removes the active grant, asks Google to revoke it and keeps event data.
5. After both uploads, run `.\.venv\Scripts\python.exe scripts\check_quickevent.py --verify-two-drives` privately on the host. It checks account IDs and the latest original file metadata per connected Drive without downloading photos or printing personal details. Exit code 2 means fewer than two Drives have a verified sample. Use it only with participating test accounts during setup.
6. After a restart, repeat the dashboard and QR checks. Super Admin at `/quickevent/admin/login` should show aggregate counts only. To manage a personal wedding, use the corresponding Google account.

## Independent storage

- The website and Super Admin statistics work with zero connected Drives. The Cloud project supplies the OAuth client and Drive API. Each organizer authorizes their own storage. There is no shared Drive grant or global destination folder.
- Disconnecting a Drive removes only that account's active authorization, pending uploads and photographer invitations. Its catalog and Drive files remain. Reconnecting the same account restores gallery access. Issue fresh photographer invitations if needed.
- Run `.\.venv\Scripts\python.exe scripts\check_quickevent.py` for a local database and ownership check. It never contacts Google. The separate `--verify-two-drives` test is optional and is not a readiness check for the website.
- A login error such as `redirect_uri_mismatch` concerns the web OAuth client. Connecting the platform owner's Drive will not fix it. Use the callback instructions above.

## Operations

- The PowerShell equivalent of the public launcher is `.\Start_QuickShare.bat -Public`. The command-line login check is `.\.venv\Scripts\python.exe -B scripts\check_google_login.py`.
- Keep the existing Flask and Fernet keys stable and private. Back up the SQLite database using SQLite's backup API. Keep the database, credentials, keys and historical backups outside public directories and source control. Limit access and retain backups according to your privacy policy.
- The original one-time migration was performed with `scripts/import_quickevent_owner.py`. It checks the encrypted legacy grant and ownership of original Drive files before binding existing events. It refuses reassignment after import. The runtime never consults the old token file. The offline importer requires an explicitly selected encrypted export for an unassigned legacy catalog. Do not run migration against another account or an active installation.
- Event media passes through memory to the organizer's Drive. SQLite holds account details, event and media indexes, hashed PINs, session records, and encrypted grants and resumable upload information. Successful uploads preserve the original bytes. Google can take time to generate video thumbnails.
- Run `.\.venv\Scripts\python.exe -B -m unittest discover -s tests -v` for isolated integration tests. Google services are simulated in that suite. It does not constitute real Google consent or live upload verification.
