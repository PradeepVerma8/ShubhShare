# QuickEvent Sync Android Application

This directory contains the QuickEvent Sync Android pairing prototype.

Requirements:

- Android Studio current stable release
- Android API 26+; target the current stable SDK
- A server URL using HTTPS in production
- A short-lived photographer pairing token

The current app can submit a short-lived photographer QR link/token to the QuickEvent pairing API, show authorized albums, and launch the phone camera. Automatic MediaStore synchronization, durable upload queue, and WorkManager retry are not implemented. The app says so in its UI and must not be treated as auto-sync. Website manual upload remains the supported upload path.

No Google OAuth client secret or administrator token belongs in this application. Pair only with an HTTPS server and revoke photographer tokens after the event.
