import json
import logging
import os
import secrets
import time
from datetime import datetime, timezone
from urllib.parse import urlsplit

import requests
from flask import (
    Blueprint,
    abort,
    jsonify,
    redirect,
    render_template,
    request,
    session,
    url_for,
)
from google.auth.exceptions import RefreshError, TransportError
from googleapiclient.errors import HttpError
from oauthlib.oauth2 import InvalidGrantError, TokenExpiredError

from config.quickevent_urls import (
    CALLBACK_PATH,
    LOOPBACK,
    local_callback,
    public_callback,
)
from quickevent_accounts import (
    connect,
    csrf_token,
    digest,
    end_session,
    owner_id,
    require_organizer,
    start_session,
    valid_csrf,
)
from quickevent_drive_store import (
    IncompleteSearch,
    MappingConflict,
    RootReviewRequired,
    UnsafeFolder,
    commit_root,
    drive_pause,
    ensure_root_folder,
    execute,
    inspect_roots,
    lookup,
    my_drive,
    pause_drive,
    replace_missing_root,
    verify_root,
)
from quickevent_drive_store import (
    create_or_update_json_file as create_or_update_json_file,
)
from quickevent_drive_store import ensure_event_folders as ensure_event_folders

try:
    from cryptography.fernet import Fernet, InvalidToken
    from google.auth.transport.requests import Request
    from google.oauth2.credentials import Credentials
    from google_auth_oauthlib.flow import Flow
    from googleapiclient.discovery import build
except ImportError:
    Fernet = InvalidToken = Request = Credentials = Flow = build = None


logger = logging.getLogger(__name__)
# The client library can include request URLs and response details in warnings.
logging.getLogger("googleapiclient.http").setLevel(logging.CRITICAL)

google_drive_bp = Blueprint("google_drive", __name__)
SCOPES = ["https://www.googleapis.com/auth/drive.file"]


class UploadSessionExpired(RuntimeError):
    pass


def _configured():
    secret = os.environ.get("GOOGLE_CLIENT_SECRET", "").strip()
    return bool(
        os.environ.get("GOOGLE_CLIENT_ID", "").strip()
        and secret
        and secret not in {"ENTER_NEW_CLIENT_SECRET_HERE", "your-client-secret"}
    )


def configuration_ready():
    """Return whether the OAuth client settings needed for Drive are present."""
    return _configured()


def sign_in_available():
    """Mirror the local prerequisites for starting OAuth without contacting Google."""
    if not configuration_ready() or Flow is None or not _redirect_uri():
        return False
    try:
        _token_cipher()
    except RuntimeError:
        return False
    return True


def _redirect_uri():
    if urlsplit(request.host_url).hostname in LOOPBACK:
        return local_callback()
    public = public_callback()
    if public and request.is_secure and request.host.lower() == urlsplit(public).netloc:
        return public
    # A phone's localhost is the phone itself, never the QuickShare server.
    return ""


def _token_cipher():
    if Fernet is None:
        raise RuntimeError("Install the cryptography package to secure Google Drive tokens")
    key = (os.environ.get("QUICKEVENT_TOKEN_ENCRYPTION_KEY", "").strip()
           or os.environ.get("GOOGLE_TOKEN_ENCRYPTION_KEY", "").strip())
    if not key:
        raise RuntimeError(
            "QUICKEVENT_TOKEN_ENCRYPTION_KEY is required to store Google Drive OAuth tokens"
        )
    try:
        return Fernet(key.encode("ascii"))
    except (ValueError, UnicodeEncodeError) as exc:
        raise RuntimeError("GOOGLE_TOKEN_ENCRYPTION_KEY is invalid") from exc


def encrypt_sensitive(value):
    return _token_cipher().encrypt(str(value).encode("utf-8")).decode("ascii")


def decrypt_sensitive(value):
    return _token_cipher().decrypt(str(value).encode("ascii")).decode("utf-8")


def _credentials(tokens):
    expires = tokens.get("token_expiry")
    expiry = datetime.fromisoformat(expires.replace("Z", "+00:00")) if expires else None
    if expiry and expiry.tzinfo:
        expiry = expiry.astimezone(timezone.utc).replace(tzinfo=None)
    return Credentials(
        token=tokens.get("access_token"), refresh_token=tokens["refresh_token"],
        token_uri="https://oauth2.googleapis.com/token",
        client_id=os.environ["GOOGLE_CLIENT_ID"], client_secret=os.environ["GOOGLE_CLIENT_SECRET"],
        scopes=SCOPES, expiry=expiry,
    )


def _pack(uid, credentials):
    if not uid or not credentials.refresh_token:
        raise RuntimeError("Missing Google account or offline grant")
    return encrypt_sensitive(json.dumps({
        "owner_id": uid, "refresh_token": credentials.refresh_token,
        "access_token": credentials.token,
        "token_expiry": credentials.expiry.isoformat() if credentials.expiry else None,
    }, separators=(",", ":")))


def _unpack(uid, encrypted):
    tokens = json.loads(decrypt_sensitive(encrypted))
    if not uid or tokens.get("owner_id") != uid:
        raise RuntimeError("Incorrect Drive connection")
    return tokens


def _connection(uid):
    """Read one organizer's grant. Never infer an account from a session or a legacy file."""
    if not uid:
        return None
    with connect() as db:
        return db.execute(
            "SELECT d.encrypted_tokens FROM drive_connections d JOIN organizers o ON o.id=d.owner_id "
            "WHERE o.id=?", (uid,),
        ).fetchone()


def is_connected(uid):
    if not uid or not _configured():
        return False
    with connect() as db:
        return db.execute(
            "SELECT 1 FROM organizers o JOIN drive_connections d ON d.owner_id=o.id WHERE o.id=?",
            (uid,),
        ).fetchone() is not None


def _account(service):
    info = service.about().get(
        fields="user(me,permissionId,displayName,emailAddress,photoLink),storageQuota"
    ).execute()
    user = info.get("user") or {}
    if not user.get("permissionId") or not user.get("emailAddress") or user.get("me") is not True:
        raise RuntimeError("Unable to identify this Google Drive")
    return user, info.get("storageQuota", {})


def save_account(db, user, credentials):
    uid = user["permissionId"]
    db.execute("DELETE FROM qe_root_reviews WHERE owner_id=?", (uid,))
    now = int(time.time())
    photo = user.get("photoLink") or ""
    target = urlsplit(photo)
    if target.scheme != "https" or not (target.hostname or "").endswith(".googleusercontent.com"):
        photo = ""
    db.execute(
        """INSERT INTO organizers(id,email,display_name,picture,created_at) VALUES (?,?,?,?,?)
           ON CONFLICT(id) DO UPDATE SET email=excluded.email,display_name=excluded.display_name,
           picture=excluded.picture""",
        (uid, user["emailAddress"], user.get("displayName") or user["emailAddress"], photo, now),
    )
    db.execute(
        """INSERT INTO drive_connections VALUES (?,?,?)
           ON CONFLICT(owner_id) DO UPDATE SET encrypted_tokens=excluded.encrypted_tokens,
           connected_at=excluded.connected_at""", (uid, _pack(uid, credentials), now),
    )


def get_credentials(uid):
    # A stored grant is bound to a single immutable Drive permission ID.
    row = _connection(uid)
    if not row or not _configured():
        raise RuntimeError("Google Drive is disconnected")
    encrypted = row["encrypted_tokens"]
    credentials = _credentials(_unpack(uid, encrypted))
    if not credentials.valid or credentials.expiry is None:
        credentials.refresh(Request())
        user, _ = _account(_service(credentials))
        if user["permissionId"] != uid:
            raise RuntimeError("Drive account changed")
        with connect() as db:
            # A concurrent disconnect must never be undone by a late refresh.
            updated = db.execute(
                "UPDATE drive_connections SET encrypted_tokens=? WHERE owner_id=? AND encrypted_tokens=?",
                (_pack(uid, credentials), uid, encrypted),
            )
        if not updated.rowcount:
            # Only use a concurrent refresh if the same organizer is still connected.
            current = _connection(uid)
            if not current:
                raise RuntimeError("Drive disconnected")
            credentials = _credentials(_unpack(uid, current["encrypted_tokens"]))
            if not credentials.valid:
                raise RuntimeError("Drive authorization changed. Retry the request.")
    return credentials


def _service(credentials):
    return build("drive", "v3", credentials=credentials, cache_discovery=False)


def get_service(uid):
    service = _service(get_credentials(uid))
    service._qe_owner = uid
    return service


def create_drive_file(service, name, parent_id, content, mime_type, app_properties=None):
    from googleapiclient.http import MediaInMemoryUpload

    return service.files().create(
        body={"name": name, "parents": [parent_id], "appProperties": app_properties or {}},
        media_body=MediaInMemoryUpload(content, mimetype=mime_type, resumable=False),
        fields="id,name,size,mimeType,parents,appProperties", supportsAllDrives=True,
    ).execute()


def update_json_file(service, file_id, data, app_properties=None):
    from googleapiclient.http import MediaInMemoryUpload

    item = lookup(service, file_id)
    props = item.get("appProperties", {})
    if (not item.get("ownedByMe") or item.get("shared") is not False or item.get("trashed") is not False
            or item.get("mimeType") != "application/json" or props.get("quickevent_type") != "media_manifest"
            or props.get("quickevent_media_id") != data.get("media_id", data.get("id"))
            or props.get("quickevent_event_id") != data.get("event_id")):
        raise RuntimeError("Unexpected Drive manifest identity")
    payload = json.dumps(data, ensure_ascii=False, indent=2).encode("utf-8")
    media = MediaInMemoryUpload(payload, mimetype="application/json", resumable=False)
    body = {"appProperties": app_properties} if app_properties else None
    return execute(service.files().update(
        fileId=file_id, body=body, media_body=media,
        fields="id,name,size,md5Checksum,parents,appProperties",
        supportsAllDrives=True,
    ))


def move_drive_file(service, file_id, new_parent_id, app_properties=None):
    current = service.files().get(
        fileId=file_id, fields="id,parents", supportsAllDrives=True,
    ).execute()
    parents = current.get("parents", [])
    if new_parent_id in parents:
        if not app_properties:
            return current
        return service.files().update(
            fileId=file_id, body={"appProperties": app_properties},
            fields="id,parents,appProperties", supportsAllDrives=True,
        ).execute()
    return service.files().update(
        fileId=file_id,
        addParents=new_parent_id,
        removeParents=",".join(parents) if parents else None,
        body={"appProperties": app_properties} if app_properties else None,
        fields="id,parents",
        supportsAllDrives=True,
    ).execute()


def create_resumable_upload_session(uid, filename, mime_type, folder_id, app_properties=None, total_size=None):
    credentials = get_credentials(uid)
    metadata = {
        "name": filename,
        "parents": [folder_id],
        "mimeType": mime_type,
    }
    if app_properties:
        metadata["appProperties"] = app_properties
    response = requests.post(
        "https://www.googleapis.com/upload/drive/v3/files",
        params={"uploadType": "resumable", "fields": "id,name,size,md5Checksum"},
        headers={
            "Authorization": f"Bearer {credentials.token}",
            "Content-Type": "application/json; charset=UTF-8",
            "X-Upload-Content-Type": mime_type,
            **({"X-Upload-Content-Length": str(int(total_size))} if total_size is not None else {}),
        },
        json=metadata,
        timeout=60,
    )
    if response.status_code not in (200, 201):
        raise RuntimeError(f"Google Drive refused the upload session ({response.status_code})")
    upload_url = response.headers.get("Location")
    if not upload_url or urlsplit(upload_url).scheme != "https" or not (
        (urlsplit(upload_url).hostname or "").endswith(".googleapis.com")
    ):
        raise RuntimeError("Google Drive did not return an upload session URL")
    return upload_url


def _upload_range(response, total_size):
    if response.status_code in (200, 201):
        return {"complete": True, "next_offset": total_size, "file": response.json()}
    if response.status_code != 308:
        if response.status_code in (404, 410):
            raise UploadSessionExpired("Google Drive upload session expired; start a new upload session")
        try:
            detail = response.json().get("error", {}).get("message", "")
        except (ValueError, AttributeError):
            detail = ""
        raise RuntimeError(f"Google Drive upload failed ({response.status_code}) {detail}".strip())
    accepted = response.headers.get("Range", "")
    if not accepted:
        return {"complete": False, "next_offset": 0}
    try:
        return {"complete": False, "next_offset": int(accepted.rsplit("-", 1)[1]) + 1}
    except (ValueError, IndexError) as exc:
        raise RuntimeError("Google Drive returned an invalid resumable upload range") from exc


def query_resumable_upload_session(uid, upload_url, total_size):
    credentials = get_credentials(uid)
    response = requests.put(
        upload_url,
        headers={
            "Authorization": f"Bearer {credentials.token}",
            "Content-Length": "0",
            "Content-Range": f"bytes */{total_size}",
        },
        timeout=60,
    )
    return _upload_range(response, total_size)


def forward_resumable_upload_chunk(uid, upload_url, content_type, chunk, start, total_size):
    credentials = get_credentials(uid)
    end = start + len(chunk) - 1
    response = requests.put(
        upload_url,
        headers={
            "Authorization": f"Bearer {credentials.token}",
            "Content-Type": content_type,
            "Content-Length": str(len(chunk)),
            "Content-Range": f"bytes {start}-{end}/{total_size}",
        },
        data=chunk,
        timeout=300,
    )
    return _upload_range(response, total_size)


def stream_file_to_resumable_session(uid, upload_url, stream, content_type, content_length,
                                     chunk_size=1024 * 1024, validate_header=None):
    credentials = get_credentials(uid)
    headers = {
        "Authorization": f"Bearer {credentials.token}",
        "Content-Type": content_type,
    }
    offset = 0
    response = None
    while True:
        chunk = stream.read(chunk_size)
        if not chunk:
            break
        if offset == 0 and validate_header and not validate_header(chunk[:64]):
            raise ValueError("The file content does not match its extension")
        end = offset + len(chunk) - 1
        headers["Content-Length"] = str(len(chunk))
        headers["Content-Range"] = f"bytes {offset}-{end}/{content_length}"
        response = requests.put(
            upload_url,
            headers=headers,
            data=chunk,
            timeout=300,
        )
        if response.status_code not in (200, 201, 308):
            raise RuntimeError(f"Google Drive upload failed ({response.status_code})")
        offset += len(chunk)
    if response is None or response.status_code not in (200, 201):
        raise RuntimeError("Google Drive did not complete the resumable upload")
    return response.json()


def verify_file(uid, file_id):
    service = get_service(uid)
    return service.files().get(
        fileId=file_id,
        fields="id,name,size,mimeType,md5Checksum,appProperties,parents,ownedByMe,shared,trashed",
        supportsAllDrives=True,
    ).execute()


def stream_drive_file(uid, file_id, range_header=None):
    credentials = get_credentials(uid)
    headers = {"Authorization": f"Bearer {credentials.token}"}
    if range_header:
        headers["Range"] = range_header
    response = requests.get(
        f"https://www.googleapis.com/drive/v3/files/{file_id}",
        params={"alt": "media"},
        headers=headers,
        stream=True,
        timeout=300,
    )
    if response.status_code not in (200, 206):
        response.close()
        raise RuntimeError(f"Google Drive returned HTTP {response.status_code}")
    return response


def drive_thumbnail(uid, service, file_id):
    """Fetch a generated Drive thumbnail server-side without sharing its URL."""
    info = service.files().get(fileId=file_id, fields="thumbnailLink").execute()
    link = info.get("thumbnailLink", "")
    target = urlsplit(link)
    host = target.hostname or ""
    if target.scheme != "https" or not host.endswith(".googleusercontent.com"):
        return None
    credentials = get_credentials(uid)
    with requests.get(link, headers={"Authorization": f"Bearer {credentials.token}"},
                      stream=True, allow_redirects=False, timeout=15) as response:
        if response.status_code != 200:
            return None
        return read_media_bytes(response, 2 * 1024 * 1024)


def read_media_bytes(response, limit):
    content = bytearray()
    for chunk in response.iter_content(chunk_size=64 * 1024):
        if len(content) + len(chunk) > limit:
            return None
        content.extend(chunk)
    return bytes(content)


def delete_drive_file(uid, file_id):
    service = get_service(uid)
    service.files().delete(fileId=file_id, supportsAllDrives=True).execute()


def storage_status(uid):
    service = get_service(uid)
    user, quota = _account(service)
    if user["permissionId"] != uid or "usage" not in quota:
        raise RuntimeError("Cannot verify account quota")
    total = int(quota.get("limit", 0) or 0)
    used = int(quota.get("usage", 0) or 0)
    drive_used = int(quota.get("usageInDrive", 0) or 0)
    available = max(total - used, 0)
    return {
        "connected": True,
        "account": user["emailAddress"],
        "total": total,
        "used": used,
        "drive_used": drive_used,
        "available": available,
        "percentage": round((used / total * 100), 2) if total else 0,
    }


def _oauth_flow(redirect_uri, **kwargs):
    return Flow.from_client_config(
        {
            "web": {
                "client_id": os.environ.get("GOOGLE_CLIENT_ID"),
                "client_secret": os.environ.get("GOOGLE_CLIENT_SECRET"),
                "auth_uri": "https://accounts.google.com/o/oauth2/v2/auth",
                "token_uri": "https://oauth2.googleapis.com/token",
                "redirect_uris": [redirect_uri],
            }
        },
        scopes=SCOPES,
        redirect_uri=redirect_uri,
        **kwargs,
    )


def authorization_request(callback):
    flow = _oauth_flow(callback, autogenerate_code_verifier=True)
    url, state = flow.authorization_url(
        access_type="offline", include_granted_scopes="false", prompt="select_account consent",
    )
    return url, state, flow.code_verifier


def drive_failure(stage, exc):
    # Only constant labels may reach logs, including for malformed provider responses.
    reason = "internal"
    status = 503
    message = "QuickEvent could not complete the Drive connection. Retry later or contact support."
    if isinstance(exc, IncompleteSearch):
        reason = "incomplete_search"
        message = "Drive returned an incomplete folder search. Wait a moment and retry."
    elif isinstance(exc, UnsafeFolder):
        reason, status = "unsafe_folder", 403
        message = ("Use the Google account that owns QuickEvent. In Drive, open Share on the folder, "
                   "set General access to Restricted and remove other viewers or editors before retrying.")
    elif isinstance(exc, MappingConflict):
        messages = {
            "trashed": "QuickEvent found a folder in Google Drive Trash. Restore it in Google Drive, or reconnect with the same account and choose Create a new QuickEvent folder on your dashboard for new events.",
            "paused": "Uploads are paused. Return to your dashboard and check your Google Drive folder again.",
            "missing_root": "Google Drive cannot access the saved folder. Check the Trash and your account.",
            "duplicates": "Drive returned multiple QuickEvent folders. Leave them unchanged and ask support to review the folder IDs.",
            "missing_history": "Your events are saved, but Google did not return their original folder. Check the Google account and reconnect using the original app.",
            "untagged_root": "A folder named QuickEvent has no verified app identity. Ask support to review it before creating an event.",
            "root_membership": "Google could not confirm that QuickEvent is directly in My Drive. Check the folder location and contact support.",
            "parent_mismatch": "Drive returned inconsistent folder locations. Retry later or contact support.",
        }
        reason = exc.reason if exc.reason in messages else "identity_mismatch"
        status = 409
        message = messages.get(reason, "QuickEvent could not verify the original folder metadata. Contact support for a folder audit.")
    elif isinstance(exc, HttpError):
        code = exc.resp.status
        try:
            raw = json.loads(exc.content)["error"]["errors"][0]["reason"]
        except (ValueError, TypeError, KeyError, IndexError):
            raw = None
        quota = ("rateLimitExceeded", "userRateLimitExceeded", "dailyLimitExceeded",
                 "storageQuotaExceeded", "quotaExceeded")
        reason = raw if raw in quota + ("notFound", "authError", "insufficientPermissions",
                 "appNotAuthorizedToFile", "insufficientFilePermissions", "accessNotConfigured",
                 "backendError", "forbidden") else "http_error"
        if code == 429 or reason in quota:
            status = 429
            message = ("Drive storage is full. Free space before trying again." if reason == "storageQuotaExceeded"
                       else "Google Drive quota reached. Wait before retrying.")
        elif code == 404:
            status, message = 404, "Drive cannot find or access the original folder. Check Trash and account access."
        elif code == 403:
            status = 403
            message = ("Ask the site owner to enable the Google Drive API." if reason == "accessNotConfigured"
                       else "Drive denied access. Check your account permissions and grant QuickEvent file access.")
        elif code == 401:
            status, message = 401, "Google access expired. Sign in again to reconnect Drive."
        elif code >= 500:
            message = "Google Drive is temporarily unavailable. Try again later."
    elif isinstance(exc, (RefreshError, InvalidGrantError, TokenExpiredError)) and not getattr(exc, "retryable", False):
        reason, status = "grant_invalid", 401
        message = "Google authorization expired or was revoked. Start a new Google sign-in."
    elif isinstance(exc, (OSError, TransportError, RefreshError)):
        reason = "transport"
        message = "Drive could not be reached. Check your connection and retry later."
    elif isinstance(exc, InvalidToken):
        reason = "token_decryption"
        message = "The saved connection cannot be read. Contact the site owner before reconnecting."
    logger.warning("drive_failure stage=%s reason=%s http=%s", stage, reason,
                   exc.resp.status if isinstance(exc, HttpError) else "-")
    return message, status


def _oauth_error(message, status, *, show_trash=False):
    return render_template(
        "quickevent_error.html", title="Google connection", message=message, show_trash=show_trash,
        return_url=url_for("quickevent_home"), return_label="Back to QuickEvent",
    ), status


@google_drive_bp.route("/quickevent/google/connect")
def google_connect():
    callback = _redirect_uri()
    if not callback:
        return _oauth_error(
            "Google sign-in is unavailable at this address. Open the configured HTTPS QuickEvent "
            "link or use localhost on the computer running the site.", 400,
        )
    target = urlsplit(callback)
    if (request.scheme, request.host.lower()) != (target.scheme, target.netloc.lower()):
        return redirect(f"{target.scheme}://{target.netloc}{url_for('google_drive.google_connect')}")
    if not _configured() or Flow is None:
        return _oauth_error("Google sign-in is temporarily unavailable. Please try again later.", 503)
    try:
        _token_cipher()
        url, state, verifier = authorization_request(callback)
        now = int(time.time())
        with connect() as db:
            previous = session.pop("qe_review", None)
            if previous:
                db.execute("DELETE FROM qe_root_reviews WHERE digest=?", (digest(previous),))
            db.execute("DELETE FROM qe_root_reviews WHERE expires<=?", (now,))
            db.execute("DELETE FROM oauth_attempts WHERE expires<=?", (now,))
            db.execute("INSERT INTO oauth_attempts VALUES(?,?,?,?,?)",
                       (digest(state), verifier, callback, owner_id(), now + 600))
        session["qe_oauth_state"] = state
        return redirect(url)
    except Exception as exc:
        return _oauth_error(*drive_failure("start", exc))


@google_drive_bp.route(CALLBACK_PATH)
def google_callback():
    state = request.args.get("state", "")
    failure = ("This sign-in link is invalid or expired. Open QuickEvent and start a new sign-in "
               "in the same browser and tab. Do not reuse a Google callback link.")
    if not state or not state.isascii() or not secrets.compare_digest(state, session.get("qe_oauth_state", "")):
        return _oauth_error(failure, 400)
    session.pop("qe_oauth_state", None)
    try:
        with connect() as db:
            db.execute("BEGIN IMMEDIATE")
            pending = db.execute("SELECT * FROM oauth_attempts WHERE digest=?", (digest(state),)).fetchone()
            db.execute("DELETE FROM oauth_attempts WHERE digest=?", (digest(state),))
    except Exception as exc:
        return _oauth_error(*drive_failure("state_storage", exc))
    if (not pending or pending["expires"] <= time.time() or pending["owner_id"] != owner_id()
            or pending["callback"] != request.base_url or pending["callback"] != _redirect_uri()):
        return _oauth_error(failure, 400)
    error = request.args.get("error")
    if error:
        logger.warning("drive_failure stage=consent reason=%s", error if error in (
            "access_denied", "redirect_uri_mismatch", "invalid_request", "invalid_client",
            "org_internal", "admin_policy_enforced") else "rejected")
    if error in {"redirect_uri_mismatch", "invalid_request", "invalid_client"}:
        return _oauth_error(
            "Google rejected the sign-in request. Ask the site owner to check the Web application's "
            "authorized redirect URI for this address.", 400,
        )
    if error in {"access_denied", "org_internal", "admin_policy_enforced"}:
        return _oauth_error(
            "Google did not grant access. If you cancelled, try again. If Google blocked this "
            "account, ask the site owner or your Google Workspace administrator to check access.", 403,
        )
    if error or not request.args.get("code"):
        return _oauth_error("Google sign-in did not finish. Please try again.", 400)
    stage = "exchange"
    try:
        flow = _oauth_flow(pending["callback"], state=state, code_verifier=pending["verifier"])
        flow.fetch_token(code=request.args["code"], timeout=30)
        credentials = flow.credentials
        granted = credentials.granted_scopes
        if set(granted if granted is not None else (credentials.scopes or ())) != set(SCOPES):
            logger.warning("drive_failure stage=exchange reason=scope")
            return _oauth_error("Allow QuickEvent to manage the Drive files it creates, then try again.", 403)
        if not credentials.refresh_token:
            logger.warning("drive_failure stage=exchange reason=offline")
            return _oauth_error("Google did not grant offline access. Reconnect Google Drive.", 400)
        stage = "account"
        service = _service(credentials)
        user, _ = _account(service)
        uid = user["permissionId"]
        if pending["owner_id"] and uid != pending["owner_id"]:
            return _oauth_error("Use the same Google account to reconnect. Log out to switch accounts.", 403)
        service._qe_owner = uid
        stage = "root_validation"
        issue = None
        try:
            verified_root = ensure_root_folder(service, create=False)
            if not verified_root and drive_pause(uid):
                issue = "missing"
        except RootReviewRequired as conflict:
            drive_failure(stage, conflict)
            stage = "review_storage"
            end_session()
            ticket = secrets.token_urlsafe(32)
            with connect() as db:
                db.execute("BEGIN IMMEDIATE")
                pause_drive(db, uid, "duplicates")
                db.execute("INSERT INTO qe_root_reviews(digest,owner_id,grant_cipher,expires) VALUES(?,?,?,?)",
                           (digest(ticket), uid, _pack(uid, credentials), int(time.time()) + 600))
            session["qe_review"] = ticket
            return redirect(url_for("quickevent_dashboard"), code=303)
        except MappingConflict as conflict:
            if conflict.reason not in ("trashed", "missing_history", "missing_root"):
                raise
            drive_failure(stage, conflict)
            issue = "trashed" if conflict.reason == "trashed" else "missing"
        stage = "account_storage"
        with connect() as db:
            db.execute("BEGIN IMMEDIATE")
            save_account(db, user, credentials)
            if issue:
                pause_drive(db, uid, issue)
            elif verified_root:
                db.execute("DELETE FROM qe_drive_pauses WHERE owner_id=?", (uid,))
        stage = "session"
        start_session(uid)
    except Exception as exc:
        return _oauth_error(*drive_failure(stage, exc),
                            show_trash=isinstance(exc, MappingConflict) and exc.reason == "trashed")
    return redirect(url_for("quickevent_dashboard"))


def paused_status(uid):
    pause = drive_pause(uid)
    if pause:
        return dict(linked=is_connected(uid), connected=False, paused=pause["reason"],
                    challenge=pause["challenge"], error="Uploads paused until your Drive folder is verified.")


@google_drive_bp.post("/quickevent/google/new-folder")
def new_drive_folder():
    uid = require_organizer()
    if not valid_csrf() or request.form.get("confirm") != "deleted":
        abort(403)
    try:
        service = get_service(uid)
        if _account(service)[0]["permissionId"] != uid:
            return _oauth_error("Use your original Google account.", 403)
        replace_missing_root(service, request.form.get("challenge"))
    except Exception as exc:
        return _oauth_error(*drive_failure("new_root", exc))
    return redirect(url_for("quickevent_dashboard"), code=303)


@google_drive_bp.route("/quickevent/google/status")
def google_status():
    uid = require_organizer()
    try:
        if not is_connected(uid):
            return jsonify(connected=False)
        return jsonify(paused_status(uid) or storage_status(uid))
    except Exception as exc:
        message, status = drive_failure("status", exc)
        return jsonify(connected=False, error=message), status


@google_drive_bp.route("/quickevent/google/disconnect", methods=["POST"])
def google_disconnect():
    uid = require_organizer()
    if not valid_csrf():
        abort(403)
    with connect() as db:
        db.execute("BEGIN IMMEDIATE")
        row = db.execute("SELECT encrypted_tokens FROM drive_connections WHERE owner_id=?", (uid,)).fetchone()
        db.execute("DELETE FROM drive_connections WHERE owner_id=?", (uid,))
        db.execute("DELETE FROM qe_root_reviews WHERE owner_id=?", (uid,))
        db.execute("DELETE FROM oauth_attempts WHERE owner_id=?", (uid,))
        db.execute("DELETE FROM upload_sessions WHERE event_id IN (SELECT id FROM events WHERE owner_id=?)", (uid,))
        # Don't let an old upload invitation resume writing when the organizer reconnects.
        db.execute("UPDATE photographer_tokens SET revoked=1 WHERE event_id IN "
                   "(SELECT id FROM events WHERE owner_id=?)", (uid,))
    revoked = True
    if row:
        try:
            refresh = _unpack(uid, row["encrypted_tokens"])["refresh_token"]
            response = requests.post("https://oauth2.googleapis.com/revoke", data={"token": refresh},
                                     timeout=12, allow_redirects=False)
            revoked = response.status_code == 200
        except Exception:
            revoked = False
    if request.accept_mimetypes.best == "application/json":
        return jsonify(success=True, revoked=revoked)
    return redirect(url_for("quickevent_dashboard", revoke_warning=None if revoked else "1"))


def _review_options(review, ticket):
    # Opaque, per-session choices bound to the complete reviewed candidate set.
    snapshot = json.dumps(sorted(
        (fid, c.name, c.created, sorted(c.events), sorted(c.albums), c.photos)
        for fid, c in review.candidates.items()))
    return {digest(ticket + digest(snapshot) + fid): fid for fid in review.candidates}


@google_drive_bp.route("/quickevent/google/recovery", methods=["GET", "POST"])
def root_recovery():
    ticket = session.get("qe_review")
    expired = "Folder review expired. Sign in to QuickEvent again to continue."
    if not ticket or owner_id() or session.get("qe_admin_sid"):
        return _oauth_error(expired, 403)
    if request.method == "POST" and (not valid_csrf() or request.form.get("confirm") != "yes"):
        return _oauth_error("Confirm your choice on the folder review page.", 403)
    stage = "review_session"
    try:
        key = digest(ticket)
        with connect() as db:
            row = db.execute("SELECT * FROM qe_root_reviews WHERE digest=? AND expires>?",
                             (key, int(time.time()))).fetchone()
        if not row:
            session.pop("qe_review", None)
            return _oauth_error(expired, 403)
        uid = row["owner_id"]
        credentials = _credentials(_unpack(uid, row["grant_cipher"]))
        service = _service(credentials)
        stage = "review_account"
        user, _ = _account(service)
        if user["permissionId"] != uid:
            return _oauth_error("Sign in again with the original Google account.", 403)
        service._qe_owner = uid
        stage = "review_candidates"
        review = inspect_roots(service, my_drive(service))
        if not review.manual:
            return _oauth_error("The folder list changed. Sign in again to verify your Drive.", 409)
        options = _review_options(review, ticket)
        if request.method == "GET":
            with connect() as db:
                events = db.execute("SELECT name FROM events WHERE owner_id=? ORDER BY created_at DESC",
                                    (uid,)).fetchall()
            return render_template("quickevent_recovery.html", csrf=csrf_token(), events=events,
                                   options=[(token, review.candidates[fid]) for token, fid in options.items()])
        chosen = options.get(request.form.get("choice"))
        if not chosen:
            return _oauth_error("That choice is no longer available. Review your folders again.", 409)
        stage = "review_validation"
        verified = verify_root(service, chosen, review.parent)
        stage = "review_storage"
        with connect() as db:
            db.execute("BEGIN IMMEDIATE")
            consumed = db.execute("DELETE FROM qe_root_reviews WHERE digest=? AND owner_id=? AND expires>?",
                                  (key, uid, int(time.time())))
            if consumed.rowcount != 1:
                return _oauth_error(expired, 409)
            commit_root(db, review, chosen, verified)
            save_account(db, user, credentials)
            db.execute("DELETE FROM qe_drive_pauses WHERE owner_id=?", (uid,))
        logger.warning("drive_root verified=%d mapped=true manual=true resolved=true", len(options))
        stage = "session"
        start_session(uid)
        return redirect(url_for("quickevent_dashboard"), code=303)
    except Exception as exc:
        return _oauth_error(*drive_failure(stage, exc),
                            show_trash=isinstance(exc, MappingConflict) and exc.reason == "trashed")


@google_drive_bp.after_request
def _private_review(response):
    if request.endpoint == "google_drive.root_recovery":
        response.headers["Cache-Control"] = "private, no-store"
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["X-Robots-Tag"] = "noindex, nofollow"
    return response
