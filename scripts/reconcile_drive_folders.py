"""Reviewed, additive mapping recovery only. Never moves, renames or edits Drive content."""
import argparse
import hashlib
import json
from pathlib import Path
import sys
import time

if __package__:
    from . import audit_drive_duplicates as audit
else:
    import audit_drive_duplicates as audit


def plan(report):
    rows = []
    for group in report["groups"]:
        if not group["recommended"] or group["warnings"]:
            continue
        if group["missing_mapping"] or group["duplicate"]:
            rows.append(group)
    return {"owner": report["owner"], "additive_only": rows}


def digest(path):
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest()


def apply_plan(reviewed, db):
    owner = reviewed["owner"]
    now = int(time.time())
    changes = {"owner": owner, "proposed_insertions": [], "instruction":
               "Check committed rows against this manifest before rolling back only these mapping additions."}
    db.execute("BEGIN IMMEDIATE")
    for group in reviewed["additive_only"]:
        canonical = group["recommended"]
        key = owner, group["kind"], group["logical_id"]
        row = db.execute("SELECT * FROM qe_drive_objects WHERE owner_id=? AND kind=? AND logical_id=?", key).fetchone()
        if row:
            if row["drive_id"] != canonical or row["state"] != "ready" or row["parent_id"] != group["parent_id"]:
                raise ValueError("Mapping changed")
        else:
            values = (*key, group["event_id"], group["album_id"], canonical, group["parent_id"], "ready", now, now)
            db.execute("INSERT INTO qe_drive_objects VALUES (?,?,?,?,?,?,?,?,?,?)", values)
            changes["proposed_insertions"].append(["qe_drive_objects", values])
        for legacy in group["verified"]:
            if legacy == canonical:
                continue
            values = (owner, legacy, canonical, group["parent_id"], *key[1:])
            inserted = db.execute("INSERT INTO qe_drive_legacy VALUES (?,?,?,?,?,?) ON CONFLICT DO NOTHING", values)
            if inserted.rowcount:
                changes["proposed_insertions"].append(["qe_drive_legacy", values])
            elif db.execute("SELECT canonical_id FROM qe_drive_legacy WHERE owner_id=? AND drive_id=?",
                            (owner, legacy)).fetchone()[0] != canonical:
                raise ValueError("Legacy identity changed")
    return audit.write_private(changes, "rollback")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--owner", required=True)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--dry-run", action="store_true")
    mode.add_argument("--apply", action="store_true")
    parser.add_argument("--reviewed-plan", type=Path)
    parser.add_argument("--approved-sha256")
    parser.add_argument("--backup", type=Path)
    parser.add_argument("--verified-backup-sha256")
    parser.add_argument("--confirm-restore-tested", action="store_true")
    args = parser.parse_args()
    current = plan(audit.snapshot(args.owner))
    if not args.apply:
        print(audit.write_private(current, "plan"))
        return
    if not (args.confirm_restore_tested and args.reviewed_plan and args.backup and args.backup.stat().st_size
            and digest(args.backup) == args.verified_backup_sha256
            and digest(args.reviewed_plan) == args.approved_sha256
            and json.loads(args.reviewed_plan.read_text(encoding="utf8")) == current):
        sys.exit("A reviewed unchanged plan and a verified restore-tested backup are required.")
    with audit.database.connect() as db:
        manifest = apply_plan(current, db)
    print(manifest)


if __name__ == "__main__":
    try:
        main()
    except Exception:
        sys.exit("Recovery stopped. Review the private inventory and any rollback manifest before retrying.")
