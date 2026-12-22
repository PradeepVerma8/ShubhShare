# QuickEvent Wedding Day Guide

## Before the event

1. The operator completes the [Google Drive setup](GOOGLE_DRIVE_SETUP.md) once. Each organizer uses Continue with Google at `/quickevent`.
2. Create the event at `/quickevent/dashboard` and check its folders in your own Google Drive.
3. Confirm the event's PIN and guest download settings. Keep the event private and share QR codes only with intended guests.
4. Upload a small test photo to each active album and verify it appears in Drive and the guest gallery.
5. Test guest QR access, viewing, and download from a phone on mobile data and a different device/network.
6. Save the event QR from My Events. Use Invite a photographer for a short-lived, event-specific upload link.
7. Keep the Flask server and HTTPS tunnel reachable for the event. Make sure the host remains powered, connected, and not set to sleep.
8. Use the website's manual multi-file picker for photographer uploads. QuickEvent Sync's automatic native camera sync is not implemented yet.

## During the event

- Open the intended event album before each batch and verify the album selection in the upload control.
- Keep the upload page open until each file is confirmed. A success message means the server verified the Drive file and saved its JSON media record.
- If upload fails, retain the originals on the phone and retry when connectivity returns. Do not treat a browser's local progress as a completed Drive upload.
- Check Drive storage from the organizer dashboard if uploads are refused.

## After the event

- Verify the final albums, counts, and representative downloads from a guest device.
- Keep the Drive account, OAuth encryption key, Flask signing key, SQLite database, and server backups secure.
- Do not delete source media from photographer devices until the owner independently confirms the Drive copies and backups.
- Revoke unused photographer pairing tokens and archive the event when appropriate.

## Recovery notes

Drive holds the uploaded media and media JSON manifests. The current app also requires its local SQLite database for event/gallery indexing and its encrypted SQLite upload-session records for an upload not yet finalized. If the Flask process restarts during an upload, retry the affected item after confirming whether it reached Drive. Never remove the originals during recovery.
