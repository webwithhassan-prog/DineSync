# Production package

Prepared for a single Linux server with Docker Compose, PostgreSQL 17, Caddy HTTPS, and an optional encrypted restic backup repository. It has not been deployed. Choose a server, domain and backup destination before connecting it.

## Start a fresh installation

1. Point a domain you control at the server. Allow inbound TCP 80 and 443; the API's port 8000 is not published.
2. Copy `deploy/production.env.example` to `deploy/production.env`, enter the domain, and set `DINESYNC_DB_PASSWORD` (letters and digits only, for example from `openssl rand -hex 24`). Keep that file private.
3. From the project root, run:

   ```sh
   docker compose --env-file deploy/production.env -f deploy/compose.yml up -d --build
   docker compose --env-file deploy/production.env -f deploy/compose.yml exec api python configure_staff.py
   ```

4. Create the DEVELOPER account through the interactive prompts. Open `https://YOUR_DOMAIN/developer?restaurant=main`, sign in, and use Manage > Setup.
5. Complete the phone/tablet pilot in `../PILOT.md`. HTTPS certificate issuance requires the domain to resolve correctly and the server to be reachable.

The named `postgres_data` volume holds the database: the main restaurant in the `public` schema and each extra restaurant in its own schema (`restaurant_N`). The `restaurant_data` volume holds the verified snapshots in `/data/backups`; each snapshot is a self-contained SQLite file per restaurant, which is what the backup service uploads. Do not use `docker compose down -v`: it removes both persistent volumes. PostgreSQL is not published outside the Compose network.

The API trusts forwarded headers because only Caddy reaches it through the dedicated Compose network. Keep port 8000 unpublished and do not attach unrelated containers to that network. If that boundary changes, restrict trusted proxy addresses before exposing the API.

## Move the existing restaurant data

Use a planned service break. Make verified snapshots of the main database AND every restaurant (Manage > Backups, or `backup.py`). Preserve the current installation. Copy the snapshot files to the server, start only the `db` service, then load them with `docker compose ... run --rm -v /path/to/snapshots:/import api python move_to_postgres.py --source /import/dinesync.db --restaurants /import/restaurants` (name the files `dinesync.db` and `restaurant-ID.db`). It compares every table's row count. Preserve restaurant directory IDs and verify staff access, menu, table numbers and recent receipts before serving guests.

The app applies additive schema upgrades when each restaurant opens. Take a full verified snapshot before updating an installation. Rollback requires a matching source version and its pre-update snapshots.

## Encrypted off-device backups

1. Choose a private S3-compatible bucket or another supported restic repository. Copy `backup.env.example` to `backup.env` and enter that provider's details. For non-S3 repositories, replace `RESTIC_REPOSITORY` and remove unused AWS settings.
2. Create `deploy/backup-password.txt` with a strong repository password. Protect it and the environment files; these files are ignored by source control and excluded from build contexts. Keep a recovery copy of the password separately from the server.
3. Initialize the chosen empty repository once:

   ```sh
   docker compose --env-file deploy/production.env -f deploy/compose.yml --profile backup run --rm backup init
   ```

4. Run `sh deploy/backup.sh`. It creates consistent per-restaurant snapshots, uploads encrypted copies, then checks the repository. Schedule this script on the chosen host only after the first successful upload. No schedule or provider connection is enabled by this package.
5. Check `backup snapshots`, then test `backup restore latest --target /restore` with a separate writable recovery volume added to the backup service. Validate the restored snapshot's integrity and a known receipt; a snapshot can be loaded back with `move_to_postgres.py --replace`. Repository checks alone do not prove an end-to-end restore.

This script does not prune remote copies. Establish a retention policy after checking your available storage and recovery requirements.

For a local installation, `DINESYNC_BACKUP_MIRROR_DIR` can point to an existing external drive or mounted backup folder. Each snapshot is copied into `DineSync-backups/RESTAURANT`, hash-verified, and its status shown under Manage > Backups. A disconnected destination reports failure while preserving the local snapshot. Filesystem copies are not encrypted by the app; use an encrypted drive or protected destination. A cloud-sync folder is only a local copy until its sync provider confirms upload.

## Research references

- https://fastapi.tiangolo.com/deployment/https/
- https://caddyserver.com/docs/caddyfile/patterns
- https://restic.readthedocs.io/en/stable/030_preparing_a_new_repo.html

`docker compose --env-file deploy/production.env.example -f deploy/compose.yml config --quiet` passes. Images, TLS issuance, remote uploads and recovery still require validation on the chosen host; no live deployment or provider connection has been made.
