# Cloudflare Deployment Boundary

This Flask deployment is the local source of truth for event metadata and media.
Cloudflare R2 is optional and must use credentials supplied through environment variables.
No credentials are stored in source code or the browser.

Recommended bindings:

- `QUICKEVENT_STORAGE_MODE=hybrid`
- `QUICKEVENT_CLOUD_LIMIT_GB=9`
- `R2_ACCOUNT_ID`
- `R2_ACCESS_KEY_ID`
- `R2_SECRET_ACCESS_KEY`
- `R2_BUCKET_NAME`
- `R2_ENDPOINT_URL`
- `QUICKEVENT_PUBLIC_URL`
- `QUICKEVENT_ADMIN_PASSWORD`

Cloudflare Pages and Workers are not required for local testing. When deployed,
keep the R2 bucket private and expose media only through authenticated/authorized
server endpoints or short-lived signed URLs.
