# DineSync operations

## How one dashboard handles multiple databases

Run one backend and one frontend. Do not start a server per restaurant. The application automatically selects the restaurant database from the restaurant link and checks the staff account on each request.

| Item | Default location | Managed through |
|---|---|---|
| Original restaurant and platform directory | PostgreSQL schema `public` (SQLite: backend/dinesync.db) | Restaurants / main restaurant |
| Additional restaurant data | PostgreSQL schema `restaurant_ID` (SQLite: backend/restaurants/restaurant-ID.db) | Restaurants > Manage |
| Consistent database snapshots | backend/backups/RESTAURANT/ | Manage > Backups |
| Staff accounts and activity | Inside the corresponding restaurant database | Manage > Staff / Activity |

`DATABASE_URL` in `backend/.env` decides the database: a `postgresql+psycopg://` address (written by `setup-postgres.ps1`, PostgreSQL 17 in the Docker container `dinesync-postgres`, data in the Docker volume `dinesync-pgdata`, reachable only from this computer) or, when it is absent, the SQLite files. Keep it unchanged when upgrading. Docker Desktop must be installed for PostgreSQL; `run.bat` starts it and the database when needed. Do not rename restaurant files or change directory IDs. The directory and individual restaurant databases must all be included in disaster recovery.

## Daily service

1. Start the app and confirm the menu, available portions, tax rates and table layout.
2. Staff open a table. Guests who scan its QR can then connect; if **Guests need a table code** is switched on (Cashier > Tax & Settings), staff also give them the table's current code. New sessions receive a fresh four-digit code, which always works as a fallback when a QR is damaged. A guest token is tied to that session and expires after eight hours.
3. Kitchen moves orders forward from received to cooking to ready. Waiters serve the food and handle table alerts.
4. The cashier receives funds, confirms the amount, and closes the table. Receipt snapshots are available under Receipts, where they can be reopened for printing or sharing.
5. Record any manually returned refund with its amount and reason. Review guest feedback and **Manage > Insights** before the next service. Unanswered requests and measured wait times identify problems your team can act on.
6. If rewards are enabled, guests claim their stamp after payment. Waiters use **Rewards** to check the private card code and record a reward they have actually provided. Do not photograph or publish card codes.
7. Verify a recent local backup exists and check the separate destination status under **Manage > Backups**.

A connection error leaves an explicit warning. Pending cart submissions retain the same request key on retry, including after consent or displayed-price changes. An edited unconfirmed cart is restored for review before another submission. Explicit validation failures allow corrections. Prices, stock and selected dish options are checked on the server. Offline ordering is not supported; a success message requires a server response. WebSocket updates recover on reconnect; polling every 15 seconds provides a fallback. Repeated READY requests do not duplicate kitchen notifications or reset preparation timing.

## Staff access and recovery

Each person has a separate username and role. Passwords use a random salt and PBKDF2-SHA256 with 600,000 iterations. Access tokens are stored hashed in the database and expire after eight hours. Disabling an account or resetting its password revokes its existing sessions. The login/guest-entry rate limits are stored in the database rather than only in process memory.

Create or recover an account locally with:

```powershell
backend/venv/Scripts/python backend/configure_staff.py
```

For a particular restaurant:

```powershell
backend/venv/Scripts/python backend/configure_staff.py --restaurant restaurant-1
```

Developer accounts are created only through this local tool in `main`. Do not share one developer account with restaurant staff. Protect access to the server filesystem: someone who can run the recovery tool can administer accounts.

## Backups and restore drills

The backend creates snapshots when due, by default every six hours while running. It keeps the latest 14 per restaurant and checks their integrity. Every snapshot is a self-contained SQLite file, also when the live data is in PostgreSQL, so a snapshot can be opened, tested and copied without a database server. This is local backup scheduling, not an external cloud backup service. Sleeping or switching off the computer stops the schedule.

Use **Create verified backup now** to make an immediate snapshot. **Test restore** copies a snapshot into a temporary database and checks integrity and foreign keys without replacing live data. The API integration suite also restores a snapshot and verifies a stored receipt.

A disk failure can destroy both the live database and local snapshots. To enable copying on this local installation, set `DINESYNC_BACKUP_MIRROR_DIR` in `backend/.env` to an existing absolute path on a separate protected drive or mounted destination, then restart. Do not overwrite existing environment settings. The app copies each snapshot under `DineSync-backups/RESTAURANT`, compares SHA-256 checksums and reports the copy separately from the local snapshot. A missing destination preserves the local backup and reports failure. Changing the destination requires a new verified copy. A failure for one restaurant does not stop scheduled backup attempts for the others.

No destination is configured yet. A folder on the same physical disk is not protection from disk failure. These filesystem copies are not encrypted by the app. A cloud-sync folder is not a verified remote upload. For encrypted remote backups, use the prepared restic package in [deploy/README.md](deploy/README.md). Remote copies are not automatically pruned; agree a retention policy after the first recovery drill.

Schema upgrades take an integrity-checked snapshot under `backups/before-upgrade` before adding columns. Keep a complete verified backup of main and all restaurant databases before updating the application. Pre-upgrade snapshots are not automatically pruned.

**PostgreSQL:** stop DineSync, then load a verified snapshot with `backend\venv\Scripts\python.exe backend\move_to_postgres.py --source PATH-TO-SNAPSHOT.db --replace` (for the main restaurant; put restaurant snapshots in a folder as `restaurant-ID.db` and pass `--restaurants FOLDER`). It replaces the data in one transaction and compares every table's row count. Make a fresh snapshot first if the current data may still be needed.

**SQLite:** to recover live data, stop all backend processes first. Preserve the current `.db`, `.db-wal` and `.db-shm` files together in a dated recovery folder. Use a verified snapshot as the replacement `.db`; never pair it with old WAL/SHM files. Retain the original files until recovery is verified. Restore the matching platform directory if recovering the whole installation. Restart, check staff access, dishes, tables and recent receipts, then resume service. Do not replace a database while the backend is running.

## Deployment boundary

This implementation targets one server. Live updates (WebSockets) are held in the backend process, so run one backend even on PostgreSQL; scaling to several backends first needs shared real-time notifications. Never put SQLite files on a network share. To move an existing SQLite installation to PostgreSQL, run `setup-postgres.ps1`, stop DineSync, then run `backend/move_to_postgres.py`; it copies every restaurant, checks row counts and leaves the SQLite files untouched as a fallback (remove `DATABASE_URL` from `backend/.env` to switch back).

The [production package](deploy/README.md) prepares a static frontend, Caddy HTTPS/API/WebSocket proxy, persistent data volume and optional encrypted restic backups. Compose configuration has been validated, but Docker images have not been built and no server/domain has been connected. The supplied Windows launcher is for local development and a controlled pilot. LAN origin access is enabled for private IP ranges by default and disabled in the production package. Never publicly expose the Vite development server.

No external payment gateway or remote backup destination has been connected. Those require the chosen provider/account and credentials. Cash and terminal settlement recording work without them. Tax percentages are configurable settings, not a determination of applicable law.

## Biggest next wins

1. **Complete the phone/tablet pilot.** Use [PILOT.md](PILOT.md) to verify QR entry, English/Urdu dialogs, small screens, kitchen sound, offline recovery and printed receipts. A phone-width browser dry run passed on 10 November 2026; physical-device interaction, sound and printing remain unverified.
2. **Connect production hosting and an off-device backup destination.** The configuration is prepared. Choose the server/domain and protected repository, run a real restore drill, then enable scheduling on that host.
3. **Use real service data to choose the next product change.** Review preparation/response times and feedback each service. Funnel numbers include consenting browser visits only; they cannot establish overall conversion or customer retention by themselves.
4. **Pilot the optional rewards program.** Agree the reward and target before enabling it, train waiters to fulfil it, and explain that one paid table visit earns one stamp. Keep the program disabled until the team is ready.

These are proposals for the next stage, not claims that customer retention has already increased.

## Research used

- OWASP Password Storage Cheat Sheet: https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html
- OWASP API object authorization guidance: https://owasp.org/API-Security/editions/2023/en/0xa1-broken-object-level-authorization/
- FastAPI CORS guidance: https://fastapi.tiangolo.com/tutorial/cors/
- W3C WCAG target size guidance: https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html
- W3C document direction: https://www.w3.org/International/questions/qa-html-dir
- OWASP file upload guidance: https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html
- FastAPI proxy configuration: https://fastapi.tiangolo.com/advanced/behind-a-proxy/
- Caddy deployment patterns: https://caddyserver.com/docs/caddyfile/patterns
- restic repository setup: https://restic.readthedocs.io/en/stable/030_preparing_a_new_repo.html

These informed password handling, permissions, uploads, RTL markup and deployment configuration. The photo flow re-encodes images in the browser; the server checks permitted formats, signatures and size bounds. It does not perform a complete server-side image decode or malware scan. No accessibility certification, penetration test or production load certification is claimed.
