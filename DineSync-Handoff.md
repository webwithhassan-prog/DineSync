# DineSync completion handoff

Updated 10 November 2026. This handoff is for Hassan or the next person working in the Windows project at `D:\Ai automation\DineSync`.

## Open the app

1. Double-click `run.bat` in the project folder. It opens the [owner homepage](http://localhost:5173/) and shows the address for phones and tablets on the same Wi-Fi. The [complete owner’s guide](http://localhost:5173/guide) is available before sign-in and can be downloaded. Leave the computer running and awake during service. Use `stop.bat` to stop it.
2. For the main restaurant's developer dashboard, open [Restaurants](http://localhost:5173/developer?restaurant=main). Sign in with the individual account you already created.
3. For guided restaurant setup, open [Manage → Setup](http://localhost:5173/manage?restaurant=main&section=Setup) with an admin or developer account. For a different restaurant, use the workspace link from its administrator.
4. Guests enter through their table's own QR link. Keep both the restaurant and QR parameters when printing or sharing it.

## What is in the app

| Area | Working workflow |
|---|---|
| Guest ordering | English and Urdu menus, dish details, favorites, a four-hour saved cart, reorders, order tracking, service requests, receipts and private feedback. |
| Floor and kitchen | Waiters open tables and take orders. Kitchen staff move tickets through preparation. The app checks prices, modifiers and stock on the server and protects order retries. |
| Cashier | Record cash or an in-person terminal payment after receiving the money. Reopen a receipt and record a manually issued refund. |
| Owner tools | Guided setup, staff roles, service insights, optional visit rewards, activity history and backup checks. |
| Multiple restaurants | A developer manages restaurants in one dashboard. Each restaurant has its own database, staff and service records. |

## Standard pricing

| Plan | Standard monthly fee per restaurant | Main fit |
|---|---:|---|
| Lite | PKR 2,500 | Guest QR ordering and a shared kitchen queue |
| Pro | PKR 5,500 | Waiter and QR ordering with table codes |
| Enterprise | PKR 9,500 | A floor plan and station-specific kitchen views |

The platform administrator can set a custom monthly fee for an individual restaurant. Existing account terms can differ from the standard prices.

## Owner homepage handoff

The public homepage and guide are implemented. Visitors can follow an example ticket from the table through the kitchen to the cashier, compare monthly prices and read the owner handbook. Standard pricing was checked against the backend defaults. The example ticket is illustrative and stays separate from live restaurant records.

| Address | Where it goes |
|---|---|
| `/` | Public benefits, service preview and standard pricing |
| `/guide` | Ten guide chapters and a Markdown download |
| `/staff` | Staff sign-in, then the workspace for the account’s role |
| `/manage?section=Setup` | Guided setup for an authorized account |
| `/table/<number>?restaurant=…&qr=…` | The table-specific guest menu from its printed QR |

Public pages open independently of restaurant state and sockets. Public navigation keeps a supplied restaurant ID and omits table credentials. The owner guide source is `frontend/src/content/DineSync-Owner-Guide.md`. The page and its styles are in `frontend/src/views/OwnerPages.jsx` and `frontend/src/views/owner.css`.

## Verification and open work

The 10 November 2026 verification passed all **393 automated checks** and the production frontend build. The suites reported 107 core API checks, 88 growth checks and 198 frontend rendering, translation and order-recovery checks. The public-page checks cover prices, restaurant-scoped links, the guide download and chapter anchors. The suites use disposable data or fixtures.

### Browser dry run of the pilot

On 10 November 2026 one practice meal was run through a disposable copy of the app (separate ports and a throwaway database with sample dishes; no restaurant data was touched). The guest side ran in a browser emulating a phone. The staff side was driven through the same server requests the staff screens send.

| Check | Result |
|---|---|
| QR link opens the right restaurant and table; guest joins with the table code | Passed |
| Urdu menu at 375 px and 320 px: right-to-left, Favorites control fully visible, no sideways page scroll, heart buttons 44 px | Passed |
| Order sent while the connection was cut: warning shown, cart kept | Passed |
| Same order retried after the server had already accepted it once (reply lost): three attempts, one request reference, **one kitchen ticket** | Passed |
| Phone follows the ticket from received to ready; water request reaches staff and clears | Passed |
| Cash settlement of PKR 380 at 5% tax gives PKR 399; a repeated settlement returns the same receipt | Passed |
| Phone shows the settled bill with receipt and feedback links | Passed |

One fault was found and fixed. A dropped connection showed guests the raw text “Network Error” in English and a generic failure line in Urdu. It now reads “No connection to the restaurant. Check your Wi-Fi and try again.” with its own Urdu wording, and a check was added for it.

One thing was noticed and left alone. In Urdu order tracking, a dish without an owner-supplied Urdu name shows its English name. Enter Urdu names during setup.

The dry run could not cover a real camera scan, touch input, a real Wi-Fi drop on a phone, kitchen sound, the staff screens on a tablet or a printed receipt.

### Edge-case sweep of every screen

Later on 10 November 2026 the unusual cases were tried on a second disposable copy, in a browser at phone (375 px) and tablet (768 px) widths, signed in as each role in turn. The real restaurant data was not used.

| Area | What was tried | Result |
|---|---|---|
| Guest entry | Table that does not exist; wrong, empty, short and over-long table codes; table not yet opened by staff; sending a cart before connecting | Each refused with a clear message |
| Guest cart | More portions than stock; dish switched off while in the cart; another table taking the last portions; triple-tapping send | Capped or blocked with a message; one order only |
| Lite plan | Correct QR connects without a code; wrong QR is refused; paused restaurant blocks new orders but still shows the menu and bill | Passed |
| Sign-in and roles | Wrong password; disabled account; forged session; every role opening every other role's screens | Refused or sent to sign-in |
| Waiter | Open a table, take an order on the handheld screen, sold-out dish | Passed |
| Kitchen | Start, ready and delivered, including double taps; station filter | Passed; each ticket moved once |
| Cashier | Settling with food still being prepared; cash and card totals; double-tapped settlement; receipt | Passed; one receipt |
| Refunds | Zero, negative, no reason, more than the balance, one paisa over the remainder, exact remainder, refund after a full refund | Only the two valid refunds were recorded |
| Restaurants and staff | Blank name, negative fee, HTML and Urdu in a name; short password, bad or duplicate username; disabling an account | Refused or stored safely as plain text |
| Layout | All staff and manage screens at both widths | No sideways scrolling, no cut-off controls |

Five faults were found and fixed in this sweep and the QR step before it:

- **Table QR pointed at `localhost`.** A QR made while signed in on the restaurant computer could not open on a phone. The dialog now fills in the computer's Wi-Fi address and warns if the host is still `localhost`.
- **Cashier tax override accepted any number.** Typing −5 or 150 changed the bill preview and the amount in the confirmation prompt; only the server then refused it, with a technical message. The cashier screen now refuses values outside 0–100 and keeps showing the standard rate.
- **Cashier showed a made-up best seller.** With no orders, the “Top selling dish” card showed “Loaded Peri Fries, 8 portions served”. It now says there are no orders yet. The neighbouring card called every kitchen round a “completed order”; it is now “Orders today”.
- **Unknown addresses sent everyone to the cashier.** A waiter or kitchen account that mistyped an address landed on “This workspace needs a different role”. Unknown addresses now lead to each role's own workspace.
- **Smaller wording and display fixes.** Validation messages now name the field they refer to, and a dish photo that fails to load no longer spills its name over the waiter's order screen.

Six smaller items from the sweep were then fixed and re-checked on the disposable copy:

- **Lite guests connect in one tap.** With a valid table QR, “Connect to your table” now connects directly. The code dialog appears only if the QR is refused.
- **Cashier rounds are numbered oldest first**, on the bill and on the receipt, so “Round 1” is the ticket the kitchen saw first.
- **A table address that does not exist** no longer shows the “cannot reach the restaurant server” banner; only the “let us find your table” message remains.
- **An empty guest cart** now says it is empty, in English and Urdu.
- **The receipts list** says “1 receipt”, not “1 receipts”.
- **Sample data** gives its seeded table a four-digit code like real tables.

A stricter phone check, using a browser that behaves like a real handset, then found one more fault. The **Receipts** page was about 90 px wider than a phone screen, so it could be dragged sideways and the receipt pop-up opened off-centre and cut off. The cashier's tab row was 10 px too wide. Both now fit; the cause was a table and a hidden screen-reader label stretching the page. The earlier layout checks in this document could not see this kind of overflow, so treat them as weaker than this one.

Two videos were also made from a demo copy and are in the `marketing` folder: a 31-second advertisement and a 2-minute setup guide, both vertical with English and Urdu captions. See `marketing/README.md` before publishing them.

### How guests join a table (changed 11 November 2026)

The owner found the table code confusing for first-time guests, so joining was made easier:

- **Default: no code.** On Pro and Enterprise, a guest who scans the QR of a table that staff have opened connects with one tap. Scanning a table that is not open shows “This table is not open yet. Please ask your waiter.”
- **Optional code.** **Cashier → Tax & Settings → Guests need a table code** brings back the old behaviour for that restaurant: QR plus the four-digit code.
- **The code always works on its own**, so a damaged or reprinted QR never locks a guest out.
- **Lite is unchanged**: the QR connects directly and starts the visit.

The trade-off with the default: anyone holding a copy of a table's QR can order to that table while staff have it open. A restaurant that sees unwanted orders should switch the code on.

Every existing restaurant gets the new default (code off) the first time the updated server starts. The server takes its usual snapshot under `backups/before-upgrade` before adding the setting. **The running app must be restarted for this to take effect**; until then guests are still asked for the code.

Fourteen checks were added for this, bringing the core API suite to 103.

### Notes for the kitchen (added 11 November 2026)

Guests and waiters can now type a short request for any dish, such as “no onions”, on top of the fixed options.

- **Guest:** a box in the dish options dialog, and a note field under every dish in the cart. Dishes without options get the note in the cart.
- **Waiter:** a note field under each dish on the handheld order screen.
- **Kitchen:** the note shows on the ticket in a yellow strip under the dish. The guest sees it in order tracking too.
- A note is at most 140 characters, is tidied to one line by the server, and never changes price or stock. Retrying an order with a different note counts as a different order, so a retry cannot silently change what the kitchen was told.
- Notes do not appear on the cashier's bill or the printed receipt, and are not carried into “order my usual”.

**The running app must be restarted for notes to be saved.** Until then the note box appears but the older server drops what is typed.

Checks now total **393**: 107 core API, 88 growth and 198 frontend.

### Production readiness pass (3 December 2026)

**Bugs fixed**

- The restaurant edit screen accepted any plan or status text (for example “GOLD”), negative monthly fees and blank names. These are now refused.
- The quick status/plan change accepted any extra field and passed it straight into the restaurant’s settings. It now accepts only status and plan.
- The table edit form created 2-digit codes such as “00”, which are easy to guess. Table codes are now always 4 digits, checked by both the screen and the server. Table status and floor-plan positions are validated too.
- Clearing a guest request on a table with no visit marked the table as occupied. It now stays free.
- Saving tax rates without a service charge silently reset the service charge to 0. It is now left unchanged.
- `stop.bat` did not stop the server, because Python’s environment launcher starts the real server as a separate process. Stop now finds and stops every DineSync process, and never touches other programs.
- Unused code that could create fake sample restaurants was removed.

**Production changes**

- `run.bat` now serves the optimised production build instead of the developer server. Pages are smaller and faster on phones, and there is no live-reload connection.
- `run.bat` allows phones on the same Wi-Fi by default, shows the phone address, stays open so it can be read, and restarts cleanly if DineSync is already running. `run.bat -Local` limits it to this computer; `run.ps1 -Dev` is for development.
- Server packages are pinned to the exact tested versions, and a fresh install was checked.
- The hosting configuration adds HTTPS-only (HSTS), a permissions policy, and long caching for built files.
- 48 unused imports and variables were removed from the screens. The 17 lint notes that remain are React style suggestions, not errors.

**Landing page**

The public homepage now explains everything an owner needs: how a meal works in five steps, what each person (guest, waiter, kitchen, cashier, owner, several branches) sees, the main features, a seven-step setup checklist, the equipment needed, pricing, eleven frequently asked questions with honest answers, and a WhatsApp button for Creative Sites (0325-4794440).

**Testing**

- 129 core API checks (22 new for the fixes above), 88 growth checks, 198 frontend checks: **415** in total, all passing.
- A browser test of the production build on a disposable copy, at phone size, passed all 31 steps: no-code joining, the “not open yet” message, kitchen notes in English and Urdu, the kitchen moving a ticket, the 4-digit table code form, the waiter’s note, every staff and manage screen fitting a phone, and no script errors.
- The launcher was tested for start, start while already running, stop, stop when not running, and computer-only mode.
- The landing page was checked at phone and desktop width: nothing wider than the screen, every link reaches its section, no script errors.

**Not done**

- Docker was not running, so the hosting images were not built. The configuration itself validates.
- A cleanup of leftover files (old test databases, old upload scripts, unused images and an out-of-date PDF) was prepared but not carried out; it needs the owner's confirmation.
- The five sample restaurants in the live directory (Butt Karahi Express, Cafe Aylanto Lounge, Burger Hub and two “Spice Bazaar Lahore”) are still there. They count towards the monthly revenue figure on the Restaurants page.

### Still open

- **Real-device pilot.** Work through [PILOT.md](PILOT.md) in a training restaurant from a guest phone, through the staff tablet, to a printed receipt. It needs the devices and a printer in hand.
- **Hosting.** The deployment files are prepared. An always-on server, domain and live deployment still need to be selected and verified.
- **Off-device backups.** Choose a separate protected destination, verify its copy and restore a known training receipt. Local backups already work while the backend runs.
- **Online payments.** Current checkout records cash and in-person card terminal settlements. Online card charging needs a merchant provider and integration.

## Files for the next person

- `README.md` covers installation, routes and regression commands.
- `OPERATIONS.md` covers access recovery, daily service, refunds and backups.
- `deploy/README.md` covers HTTPS deployment and encrypted remote backups.
- `frontend/src/content/DineSync-Owner-Guide.md` is the source for both the in-app handbook and its downloadable copy.
- `PILOT.md` contains the physical-device acceptance checks. It replaces the earlier link to a private online copy, which the README, operations and deployment notes pointed to but which was missing from the project folder.

## Repeat the checks

Run from the project folder in PowerShell.

```powershell
.\backend\venv\Scripts\python.exe .\backend\test_api.py
.\backend\venv\Scripts\python.exe .\backend\test_growth.py
npm --prefix frontend run check:render
npm --prefix frontend run build
```

### Cleanup done (8 December 2026)

- The five sample restaurants (Butt Karahi Express, Cafe Aylanto Lounge, Burger Hub and two "Spice Bazaar Lahore") were deleted from the directory, together with their databases and backups. None had orders, receipts or staff. The Restaurants page now starts empty, so its revenue figure counts only real restaurants.
- The leftover files were removed: three old test databases, the old upload scripts in `.runtime`, and the out-of-date `docs/DineSync-Completion-Guide.pdf`.
- Everything removed was copied first to `D:\Ai automation\DineSync-backup-before-cleanup-2026-12-08` and checked to be identical. Keep that folder until the first live service has gone well.
- Afterwards all 415 checks passed and the app started cleanly with `run.ps1`.

### Demo restaurant and fresh sign-ins (8 December 2026)

**Sign-ins.** All earlier accounts (and the unused PIN users 1111/2222/3333) were removed. There is now one account per role: `developer`, `admin` (owner and cashier screens), `waiter` and `kitchen`. The passwords are in `D:\Ai automation\DineSync-Logins.txt`, outside the project folder so they never travel with the code. A backup from before the change is in `backend/backups/before-account-reset/`.

**Demo data for presentations.** The main restaurant, "DineSync Grill & Café", is a showcase. Rebuild it any time, with the app stopped:

```powershell
.\backend\venv\Scripts\python.exe .\backend\demo_data.py
```

- It backs up the database to `backend/backups/before-demo/` first, and keeps every sign-in.
- 16 dishes with photos, English and Urdu names, descriptions, portions, dietary labels and allergens. One dish is sold out and one is nearly sold out, to show those badges.
- 8 tables in three sections with 4-digit codes.
- Three weeks of settled bills (busier at weekends), kitchen timings, guest requests, feedback, rewards members and two refunds.
- "Today" is always a busy service so far, with 5 tables live: one cooking, one just ordered, one ready to serve, one asking for water and one asking for the bill.
- History is built around the moment it runs, so run it on the morning of a demo.
- The original demo data is kept in `backend/backups/before-demo/dinesync-20261208T140713.db`.

Also fixed: the cashier screen said "1 rounds placed"; it now says "1 round placed".

### Screen polish (8 December 2026)

- **Floor plan:** tables are laid out in rows of four and never overlap, however many tables there are. Saved positions use a new storage key, so old overlapping layouts are not reused. Reset returns to the grid.
- **Guest requests in plain words** on Floor, Insights and alerts: "Bill requested", "Water requested", "Napkins requested", "Waiter called" (`frontend/src/utils/alerts.js`).
- **Cashier** opens on the table asking for the bill, or else the first table with a running bill. Tables asking for the bill show a "Bill requested" badge. On phones the four summary cards sit two per row. Today's revenue is shown in whole rupees.
- **Wording:** "Take order", "Open table", "Subtotal", "Send to kitchen", "Code 1234" instead of "PIN" on staff screens, and pop-ups such as "2 tables are waiting for staff" instead of "delayed item(s) pending response!".
- The sidebar's "Restaurant setup" link lines up with the menu. Browser tabs are named after the screen ("Cashier · DineSync"). Receipts show the time as well as the date. Rating-only feedback shows a quiet "Rating only, no comment." line.
- Demo data: food leads the top-seller card, comments do not repeat side by side, and no bill is ever settled later than the current time.

### Simple staff screens (8 December 2026)

The restaurant's "simple mode" setting was stored but no screen used it. It now does, and it is on by default.

- **Switch:** Cashier → Tax & settings → **Simple screens**. It saves at once for the whole team.
- **Cashier, simple:** only tables with a bill are listed, the table asking for the bill first. Free tables fold into one row of numbered buttons. The custom tax box is hidden. Tabs read Bills, Menu, Tax & settings, Tables.
- **Kitchen, simple:** one queue with no station filters. Buttons read Start cooking, Food ready, Mark as served. When there are no orders: "No orders waiting".
- **Advanced (switch off):** every table in number order, the custom tax box, and the kitchen station filters on the Enterprise plan.
- `demo_data.py` always turns simple screens back on.

## One-click demo reset (2026-12-08)

- **`reset-demo.bat`** (double-click) asks once, then stops DineSync, rebuilds the demo restaurant with `backend/demo_data.py`, and starts DineSync again.
- Sign-ins are kept. A backup goes to `backend/backups/before-demo/` first.
- Options for `reset-demo.ps1`:
  - `-Yes` skips the question.
  - `-Local` and `-NoBrowser` are passed through to `run.ps1`.
- If the rebuild fails, DineSync is left stopped and nothing else changes.
- `demo_data.py` now keeps the first backup in `before-demo` (the data from before the demo existed) plus the newest five, so repeated resets don't fill the disk.
- Tested on a throwaway copy of the database:
  - Reset from stopped.
  - Reset while running.
  - Cancel with N.
  - Pruning of old backups.

## New logo and landing page (2026-12-10)

- **Logo:**
  - The new mark is three QR corner squares plus a plate (`LogoMark` in `components/Ui.jsx`).
  - It is used on the landing page, the staff sign-in page and the staff sidebar.
  - The browser tab icon is `public/favicon.svg`, which replaces the inline "DS" icon.
- **Hero:**
  - A phone shows the guest menu with demo dishes and photos, with the kitchen ticket and a "food ready" notice on top.
  - It steps through Table, Kitchen and Cashier on its own, and the visitor can pick a stage with buttons.
  - It respects the reduce-motion setting.
  - A strip of four facts sits under the hero.
- **Rest of the page:**
  - How it works is now a timeline.
  - The role section is a dark band with drawn previews of the kitchen and floor screens.
  - The middle pricing plan is a dark card.
  - The FAQ is in two columns.
  - The page ends with a green contact band.
- **Fonts:** Fraunces is loaded for headlines.
- **Design notes:** written in `DESIGN.md`.
- **Checks:**
  - `scripts/render-check.mjs` now looks for the new section names.
  - The render check (198) and the build pass.
  - Checked at 375, 768 and 1440 px, plus a keyboard pass.

## Moved to PostgreSQL (2026-12-10)

**Where the data is now**
- **PostgreSQL 17** runs in Docker Desktop as the container `dinesync-postgres`. Its data is in the Docker volume `dinesync-pgdata`, and it accepts connections only from this computer (127.0.0.1:5432).
- The main restaurant is in schema `public`. Each extra restaurant gets its own schema, `restaurant_N`.
- `backend/.env` holds `DATABASE_URL`, including a randomly generated password. Keep that file private.

**Starting it**
- `setup-postgres.ps1` creates the database once; after that it only starts it.
- `run.bat` and `reset-demo.bat` call it automatically, and start Docker Desktop if it isn't running.

**SQLite is still supported**
- With no PostgreSQL address in `backend/.env`, the app uses the SQLite files exactly as before.
- `backend/dinesync.db` was left untouched as a fallback. To switch back, remove the `DATABASE_URL` line from `backend/.env`.
- The SQLite copy stops getting new orders from the moment of the move.

**The real data move**
- Done with `backend/move_to_postgres.py`.
- All 23 tables have matching row counts: 841 orders, 495 table visits, 490 receipts, 4 sign-ins, 16 audit events and the rest.
- The script refuses to overwrite data unless given `--replace`.

**Backups**
- Automatic backups, Manage > Backups and the external-drive copy all work as before.
- On PostgreSQL each snapshot is exported as a self-contained SQLite file (`backend/dbcopy.py`), so it can be checked and opened without a server.
- The first automatic backup from PostgreSQL was checked: integrity ok, 841 orders.

**Demo reset**
- Works on PostgreSQL. It exports to a SQLite file (which is also the backup), rebuilds that copy with the same demo code, then loads it back in one transaction.
- Sign-ins and the audit log are kept.

**Upgrades**
- Column upgrades work on PostgreSQL, using PostgreSQL types. A snapshot is taken first, into `backups/before-upgrade`.

**Tests**
- Set `DINESYNC_TEST_DATABASE_URL` (see `backend/test_support.py`) to run both suites on a throwaway PostgreSQL database, which is dropped afterwards.
- Results: 129 + 88 checks pass on SQLite and on PostgreSQL, the 198 render checks pass, and the build succeeds.

**Hosting**
- `deploy/compose.yml` now has a `db` service (postgres:17-alpine, with a health check). It needs `DINESYNC_DB_PASSWORD` in `production.env`.
- Snapshots still go to `/data/backups` for the restic backup service.

**Docker Desktop note**
- On 2026-12-10 Docker Desktop crashed on start because of leftover socket files from an unclean shutdown.
- Fixed by renaming `%LOCALAPPDATA%\Docker\run` and `%LOCALAPPDATA%\docker-secrets-engine`. The old folders are kept with an `-old-20261210` suffix and can be deleted.
- If Docker won't start after a power cut, do the same. Never use "Reset to factory defaults": it erases the database volume.

**New dependency:** `psycopg[binary]==3.3.10`.

## Fresh sign-ins (2026-12-10)

All staff accounts were replaced with one new account per role (developer, admin, waiter, kitchen), with new random passwords in `D:\Ai automation\DineSync-Logins.txt`. Old passwords no longer work. Backup taken first: `backend/backups/before-account-reset/dinesync-20261210T123136.db`. Each new sign-in was checked against the running app.

## Staff design, phone polish and easier ordering (2026-12-10)

**Staff screens match the website**
- Tailwind's `zinc` and `emerald` scales are now the website's forest greens and warm off-whites (`frontend/tailwind.config.js`), so every staff screen changed colour at once. Page titles use Fraunces (`font-display`).
- `zinc-500` (#627066) and `emerald-500` (#3d8456) were darkened so small grey text and white-on-green buttons pass the 4.5:1 contrast rule.

**Phones**
- Alert banners now sit at the top of the screen on phones, not over the action buttons.
- The bottom bar has bigger labels.
- Cashier: the tabs scroll sideways on one line. Tapping a table scrolls down to its bill.
- Floor: cards are shorter, and buttons are at least 44px tall.
- Kitchen: ticket headers wrap instead of squeezing the table name.
- Receipts: each row becomes a small card on a phone, with no sideways scrolling.
- Manage: the tabs scroll without a visible scrollbar.
- Guest menu: dish cards are shorter on phones (descriptions are clamped to 2 lines).

**Ordering**
- One-tap note chips for guests and waiters: Less spicy, Extra spicy, No onions, Sauce on the side, Extra crispy (`components/NoteChips.jsx`).
  - They add to or remove from the existing note, and typed text is kept.
  - The words are always sent in English so the kitchen reads the same words.
  - A chip is hidden when the dish already offers it as an option.
- The guest dish window has a quantity picker ("Add 2 for PKR 1,180").
- A dish without options shows a − / + stepper on its menu card once it's in the cart.
- Guest bill: rows are aligned, amounts always show two decimals when there are paisa, and Request bill is brand green.

**Fixes found while testing**
- Kitchen timers switch to hours and days ("1h 05m", "1d 22h") instead of "2797:11".
- The receipt no longer prints the hard-coded "Hybrid QR & Smart POS Solutions" line. The phone line appears only when a phone is set.
- The waiter's Add buttons now name the dish for screen readers.

**Tested**
- Full order on a copy of the database, on a phone:
  - The guest added 2 fries with "Less spicy", the waiter opened the table, the guest connected and sent the order.
  - The kitchen saw the note, then the order went through start cooking, food ready and served.
  - The cashier settled it (PKR 1,180 + 5% = 1,239). The receipt appeared in Receipts and the guest page showed the thank-you.
- Backend: 129 + 88 checks pass on SQLite and on a throwaway PostgreSQL database. Render check: 208. Lint: warnings only. The build succeeds.

**Before a demo:** run the demo reset (desktop shortcut). The demo's open orders are two days old and show as late.

**Before going live with a real restaurant**
1. Change the four staff passwords. The current ones follow an easy pattern.
2. Fill in `deploy/production.env`: `DINESYNC_DOMAIN` and a strong `DINESYNC_DB_PASSWORD`.
3. Fill in `deploy/backup.env` for off-site backups.
4. Start from a clean database, not the demo one. Enter the real menu, tables, tax rates, restaurant name and phone in Manage > Setup.
5. Point the domain's DNS at the server. Caddy gets the HTTPS certificate on its own.
6. Print the table QR codes from the live domain (Table QR button) and test one with a phone.

## Online test copy on Render (2026-12-10)

- **Code:** https://github.com/webwithhassan-prog/DineSync (private), branch `main`. Render deploys every push.
- **Screens:** https://dinesync-web-b39r.onrender.com
- **Backend:** https://dinesync-api-0tve.onrender.com
- **Database:** Neon (free plan), project "DineSync" in AWS US West 2 (Oregon), moved there on 2026-12-10. It holds a copy of the demo restaurant, loaded with `move_to_postgres.py`. The address is set only in Render (dinesync-api → Environment → `DATABASE_URL`). Use Neon's direct address, not the `-pooler` one: the pooled address rejects the per-restaurant `search_path` setting. Render's own `dinesync-db` was deleted on 2026-12-10.
- **Sign-ins:** the same easy passwords as on this computer, set at the user's request. Change them before showing the copy to anyone outside.
- **How it's set up:** `render.yaml`, a blueprint named "DineSync". The public addresses are written in directly. Render's `fromService` host reference gives an internal name that browsers can't reach, so it isn't used.
- **Free plan limits:**
  - The backend sleeps after about 15 minutes idle; the first visit then takes up to a minute.
  - Neon's free database doesn't expire, but it pauses when idle, so the first query after a pause is a little slower.
  - The app's own file backups are turned off there.
