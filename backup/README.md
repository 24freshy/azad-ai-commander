# AZAD Commander encrypted PostgreSQL backup

This isolated container uses the PostgreSQL 18 client and Node.js built-in crypto.
It streams `pg_dump` directly through AES-256-GCM; no plaintext dump is written to disk.
Only the encrypted artifact is uploaded to a private OCI Object Storage bucket.

## Required runtime environment

- `DATABASE_URL`: Render PostgreSQL **internal** connection URL. Never expose it publicly.
- `OCI_OBJECT_STORAGE_NAMESPACE`
- `OCI_OBJECT_STORAGE_BUCKET`
- `OCI_OBJECT_STORAGE_REGION`
- `OCI_OBJECT_STORAGE_ACCESS_KEY`
- `OCI_OBJECT_STORAGE_SECRET_KEY`
- `BACKUP_ENCRYPTION_KEY`: 32 random bytes encoded as 64 hex characters or base64.

Generate an encryption key with `openssl rand -hex 32`. Store it as a secret in the backup job environment and keep a separate offline recovery copy. Losing this key makes every backup permanently unrecoverable.

## Run

Build from the repository root with `docker build -f backup/Dockerfile -t azad-commander-backup .`, then run the container with the required environment variables. A successful run uploads a dated `.dump.aes` object with its SHA-256 digest in signed object metadata, then performs a signed HEAD request. The run is accepted only when the remote HTTP status is 200, the remote content length exactly matches the local encrypted artifact, and the returned SHA-256 metadata exactly matches the locally calculated digest. A missing header or any mismatch fails the run.

## Restore

Restore is intentionally manual and must be performed against a separate, empty recovery database. Download the object privately, then run `BACKUP_ENCRYPTION_KEY=<same-key> node backup/decrypt.js backup.dump.aes decrypted.dump` (or run `node decrypt.js` inside the backup container after placing the files there). The decrypt utility verifies the AES-GCM authentication tag before accepting the plaintext; on authentication failure it removes the partial output. Then run `pg_restore --no-owner --no-acl --dbname="$RECOVERY_DATABASE_URL" decrypted.dump`. Never point a restore at production without an explicit reviewed recovery plan.

Encrypted object format: 8-byte magic `AZADBK01`, 12-byte random IV, ciphertext, then the 16-byte GCM authentication tag. Verify GCM authentication before passing any plaintext to pg_restore.

## Operational safety

- Use the database's internal connection URL from a same-region Render job; do not add public IP allowlist entries.
- Keep the OCI bucket private and enable object versioning/retention if available.
- Schedule the job only after confirming the selected Render plan and cost.
- This runner does not delete old backups and does not automatically restore or overwrite databases.
