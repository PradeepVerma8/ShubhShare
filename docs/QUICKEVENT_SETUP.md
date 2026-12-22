# QuickEvent Setup

## Local start

```powershell
Set-Location "C:\Users\Pardeep\Desktop\Quick Share"
python -m pip install -r requirements.txt
$env:QUICKEVENT_ADMIN_PASSWORD = "use-a-long-random-password"
python app.py
```

Open:

- Landing: `http://127.0.0.1:5000/quickevent`
- Admin login: `http://127.0.0.1:5000/quickevent/admin/login`

The event database is stored at `quickevent-storage/quickevent.db`. Local originals,
optimized copies, and thumbnails are stored under `quickevent-storage/events`.

## Security

Set `QUICKEVENT_ADMIN_PASSWORD` before the first server start. If it is missing,
no QuickEvent administrator account is created. The application does not print or
expose the configured password.

## Cloudflare R2

R2 credentials are optional for local operation. Configure `.env.example` values
only in a server-side environment. Do not place R2 secret keys in HTML,
JavaScript, or Android resources.

Cloudflare R2 account settings and current pricing must be verified in the official
Cloudflare dashboard before enabling production storage.
