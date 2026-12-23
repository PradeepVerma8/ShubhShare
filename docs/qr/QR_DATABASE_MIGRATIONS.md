# QuickQR schema and recovery

The existing database.py connection selects QuickEvent SQLite storage or PostgreSQL. The new tables use the organizer ID and event ID of the same database. Existing QuickEvent, transfer, Drive and support tables are unchanged. No existing data conversion is needed.

## Forward path

Run the existing QuickEvent initialization first on a new installation. App startup does this before qr_store.migrate(). The migration runs CREATE TABLE and CREATE INDEX IF NOT EXISTS in one write transaction. To repeat it explicitly on an initialized database, load the same environment as the WSGI app and run `python qr_store.py migrate`. The standalone command reads process variables. It does not load .env by itself.

| Table | Contents and deletion |
|---|---|
| qr_records | Opaque primary ID, owner, type, JSON configuration, activation, time limits, visit counter, hashed capability and optional PIN hash. Temporary records expire. Persistent records remain until deleted. |
| qr_versions | Dynamic destination versions by record and version. Dashboard shows the last 30. |
| qr_documents | One latest file per record and slot, increasing version, decision and feedback. A replacement overwrites the prior file. Final one-time download removes its row. |
| qr_tickets | Ticket and assignment history, scoped to an asset. |
| qr_staff | Per-asset organizer role. Membership does not grant access to the account dashboard or analytics. |
| qr_photos | Guest request metadata attached to a code and event. Cleared 30 days after the last status change. |
| qr_visits | Hosted page visit timestamp and coarse browser, device and platform. Default retention 30 days. |

Indexes support owner lists, expiry, membership, issue lookup and time-based visit queries. Foreign keys cascade on parent deletion. A SQLite immediate transaction or the shared PostgreSQL advisory lock serializes mutations. One-time delivery also uses a conditional update on limit and expiry. A network failure after commit can consume an access.

## Backup and rollback

Back up the database separately from the source checkpoint. For SQLite use the SQLite backup API or a consistent snapshot while the application is stopped. For PostgreSQL use the normal host backup process. Restrict access, encrypt backups and limit retention. Backups can contain uploaded documents and message text.

To roll back, stop new requests, return to the pre-upgrade application version and reload WSGI. Leave the additive tables intact. Keep the cleanup command from this revision scheduled while temporary records remain. The old app ignores the new tables. If schema removal is necessary, first preserve authorized new records, test a restore in isolation and remove only the new tables in child-first order. No destructive rollback runs automatically. Never replace the live database with a stale snapshot that would lose unrelated changes.

SQLite migrations and cleanup were tested against isolated temporary storage. PostgreSQL needs a separate staging run before release.
