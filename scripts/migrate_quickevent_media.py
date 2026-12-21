"""Opt-in migration of existing local QuickEvent media to Google Drive.

This script never deletes source files. Run with --confirm after a successful
dry run. Existing media is uploaded through a resumable chunked request.
"""

import argparse
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from dotenv import load_dotenv
load_dotenv(ROOT / ".env")
from quickevent_accounts import connect
from google_drive import (  # noqa: E402
    create_or_update_json_file,
    create_resumable_upload_session,
    ensure_event_folders,
    get_service,
)


def _chunks(path, size=1024 * 1024):
    with path.open("rb") as handle:
        offset = 0
        while True:
            chunk = handle.read(size)
            if not chunk:
                break
            yield offset, chunk
            offset += len(chunk)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--confirm", action="store_true",
                        help="Perform the migration instead of a dry run")
    args = parser.parse_args()

    # Use the same catalog as the per-organizer credential lookup.
    conn = connect()
    rows = conn.execute(
        "SELECT m.*, e.owner_id, e.name AS event_name, a.name AS album_name "
        "FROM media m JOIN events e ON e.id=m.event_id "
        "JOIN albums a ON a.id=m.album_id AND a.event_id=m.event_id "
        "WHERE m.drive_file_id IS NULL AND m.original_path IS NOT NULL"
    ).fetchall()
    print(f"Found {len(rows)} local media rows eligible for migration")

    if not args.confirm:
        for row in rows:
            print(f"DRY RUN: {row['id']} | {row['album_name']} | {row['original_path']}")
        print("No files uploaded and no local files deleted.")
        return

    from google_drive import stream_file_to_resumable_session

    migrated = 0
    for row in rows:
        try:
            service = get_service(row["owner_id"])
        except Exception:
            print("SKIP: The owning organizer must connect their own Google Drive.")
            continue
        source = Path(row["original_path"])
        if not source.exists():
            print(f"SKIP missing source: {row['id']} ({source})")
            continue
        album_rows = conn.execute(
            "SELECT id,name FROM albums WHERE event_id=? ORDER BY sort_order",
            (row["event_id"],),
        ).fetchall()
        folders = ensure_event_folders(
            service,
            row["event_id"],
            row["event_name"],
            [(album["name"], album["id"]) for album in album_rows],
        )
        album_folder = folders["albums"][row["album_id"]]
        subfolder = "Photos" if row["media_type"] == "image" else "Videos"
        mime_type = row["mime_type"] or "application/octet-stream"
        session = create_resumable_upload_session(
            row["owner_id"],
            row["original_name"],
            mime_type,
            album_folder[subfolder],
            {"quickevent_app": "QuickShare", "quickevent_event_id": row["event_id"],
             "quickevent_album_id": row["album_id"], "quickevent_media_id": row["id"]},
            total_size=source.stat().st_size,
        )
        with source.open("rb") as handle:
            result = stream_file_to_resumable_session(
                row["owner_id"], session, handle, mime_type, source.stat().st_size
            )
        manifest = {
            "id": row["id"],
            "event_id": row["event_id"],
            "album_id": row["album_id"],
            "album_name": row["album_name"],
            "original_filename": row["original_name"],
            "media_type": row["media_type"],
            "mime_type": mime_type,
            "size_bytes": source.stat().st_size,
            "storage_provider": "google_drive",
            "drive_file_id": result["id"],
            "drive_folder_id": album_folder[subfolder],
            "thumbnail_file_id": None,
            "uploaded_at": row["uploaded_at"],
            "upload_status": "completed",
            "ai_processing_status": "pending",
        }
        manifest_file = create_or_update_json_file(
            service,
            f"{row['id']}.json",
            album_folder["Metadata"],
            manifest,
            {"quickevent_app": "QuickShare", "quickevent_media_id": row["id"],
             "quickevent_event_id": row["event_id"], "quickevent_type": "media_manifest"},
        )
        conn.execute(
            "UPDATE media SET storage_provider='google_drive', drive_file_id=?, "
            "manifest_file_id=?, drive_folder_id=?, upload_status='completed' WHERE id=?",
            (result["id"], manifest_file["id"], album_folder[subfolder], row["id"]),
        )
        conn.commit()
        migrated += 1
        print(f"MIGRATED: {row['id']} -> {result['id']}")

    print(f"Migration complete. Migrated={migrated}. Local files were not deleted.")


if __name__ == "__main__":
    main()
