# QuickEvent Sync Android Setup

## Current status

`quickevent-android` contains a Kotlin pairing prototype. It can check an expiring photographer QR token against the Flask API, show authorized albums, and open the normal camera app. Automatic MediaStore detection, upload queue, background uploads, and retry are not implemented; the UI explicitly says Auto Sync is unavailable. Website uploads are the supported upload path today.

## Open and build the scaffold

1. Install Android Studio, Android SDK Platform 35, Android SDK Build Tools 35.0.0, and JDK 17.
2. Set `ANDROID_HOME` to your Android SDK directory, then open `quickevent-android` as a Gradle project.
3. Allow Gradle sync, then select **Build > Build Bundle(s) / APK(s) > Build APK(s)**. This workspace built it with Gradle 8.11.1.
4. The verified debug APK is `app/build/outputs/apk/debug/app-debug.apk`.
5. Pair against an HTTPS QuickEvent server using a photographer pairing URL generated from the organizer dashboard. The app does not scan or upload media automatically.

## Requirements before native sync can be used

The implementation must add an authenticated pairing API that exchanges the short-lived QR token for a revocable credential, explicit sync-session start/stop, album assignment captured at enqueue time, MediaStore queries limited to newly captured files during that session, a durable WorkManager queue, foreground notification for long transfers, Wi-Fi-only/data options, retry/backoff, duplicate prevention, upload verification, and a visible history. It must never delete phone media or scan/upload outside an explicitly enabled event session.

Use a production HTTPS server URL. Do not put Google OAuth client secrets or administrator tokens in the APK. The Android client should upload through a server-authorized QuickEvent session or a narrowly scoped Drive upload capability and must bind every queued item to the album selected when it was captured.
