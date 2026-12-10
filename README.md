# DineSync

DineSync combines table QR ordering, waiter ordering, a kitchen display, cashier settlement, and restaurant management. One backend and one frontend serve every restaurant. Data is kept in PostgreSQL (in Docker Desktop, set up by `setup-postgres.ps1` and started by `run.bat`), with each restaurant in its own schema. Without a PostgreSQL address in `backend/.env`, the app uses one SQLite file per restaurant instead. Either way the app creates and backs up each restaurant's data itself.

## For owners and handoff

Open the [public homepage](http://localhost:5173/) for benefits and monthly pricing. The [owner’s guide](http://localhost:5173/guide) covers setup, a practice service, checkout, rewards and recovery. Both pages open before sign-in. The guide is also available as [a Markdown file](frontend/src/content/DineSync-Owner-Guide.md). See the [completion handoff](DineSync-Handoff.md) for checks and remaining launch work.

## Start on Windows

Open PowerShell or VS Code > Terminal > New Terminal. Move into the project folder first:

```powershell
cd "D:\Ai automation\DineSync"
```

Run the following commands there. If dependencies are already installed, skip step 1.

1. Install dependencies:

   ```powershell
   python -m venv backend/venv
   backend/venv/Scripts/python -m pip install -r backend/requirements.txt
   npm --prefix frontend ci
   ```

2. Create your first account locally:

   ```powershell
   .\backend\venv\Scripts\python.exe .\backend\configure_staff.py
   ```

   Choose your username, the `DEVELOPER` role, and a password of at least 12 characters. Password entry is hidden. There are no default staff credentials. Existing role passwords from old `.env` files are no longer used.

3. Double-click **run.bat**. It prepares the optimised app, starts it, opens the homepage, and shows the address phones and tablets use (for example `http://192.168.1.20:5173/`). Choose **Staff sign in** to enter your workspace. Double-click **stop.bat** to stop it. Starting again while it is already running restarts it cleanly.

   Phones and tablets on the same Wi-Fi can connect by default; use it only on a Wi-Fi network you trust. If a phone cannot connect, allow Python and Node.js through Windows Firewall when asked. For this computer only, run `run.bat -Local`. For development with live reload, run `./run.ps1 -Dev`. Keep the computer awake during service.

If PowerShell script execution is restricted on your device, start two terminals without changing system policy:

```powershell
backend/venv/Scripts/python -m uvicorn main:app --app-dir backend --host 127.0.0.1 --port 8000
```

```powershell
npm --prefix frontend run dev -- --host 127.0.0.1 --strictPort
```

Open http://localhost:5173/. The direct platform dashboard is at http://localhost:5173/developer?restaurant=main. Launcher logs are in `.runtime`.

## Manage restaurants without managing database files

1. Sign in to **Restaurants** with your developer account.
2. Add a restaurant and choose **Manage**. Its data file is provisioned automatically.
3. Open **Manage > Setup**. The five steps cover the restaurant profile, dishes, tables, staff and a practice service. Create an ADMIN for the owner, plus individual WAITER and KITCHEN accounts.
4. Add dish descriptions, portions, dietary labels, allergens, Urdu text and your own photos. Later changes are available in **Cashier** and **Manage > Profile/Staff**. Set the correct tax and service rates for this restaurant; new restaurants start at zero tax.
5. Use **Table QR** to share or print each table's link. Keep the `restaurant` and `qr` parameters intact.
6. Use **Manage > Insights**, **Backups**, **Feedback**, and **Activity** for daily administration. Configure optional visit rewards under **Rewards**.

Your developer account can open any restaurant. Restaurant staff can access only their own restaurant. Pausing a restaurant stops new ordering while existing service, checkout, receipts and management remain accessible. Pausing does not erase records or overwrite local tax settings.

Existing data is preserved. Fresh installations start empty, with one table. Sample dishes and sales require `DINESYNC_DEMO_DATA=1` and should be used only with a separate disposable database.

## Interface

- Warm cream and evergreen styling across guest menus, staff sign-in, restaurant management, and receipts.
- Desktop staff sidebar and compact bottom navigation on phones.
- Menu photography with image fallbacks, clear favorites and category filters, a desktop order summary, and a fixed mobile cart button.
- Responsive forms and dialogs, keyboard focus, reduced-motion support, and browser zoom.
- Screens and optional QR/receipt dialogs load only when needed.

## Guest experience

- Search and filter dishes, save favorites, and add customizations.
- Type a short note for the kitchen on any dish (up to 140 characters). It appears on the kitchen ticket and never changes the price.
- Recover a cart for up to four hours on the same device.
- Reorder the previous meal using current prices and stock.
- Join a table that staff have opened by scanning its QR. Restaurants can switch on **Guests need a table code** (Cashier > Tax & Settings) to also require the waiter-provided code. LITE restaurants always join through the table QR key, which also starts the visit.
- Track order rounds and request water, a waiter or the bill.
- See cash/card estimates and a per-person split estimate.
- View the settled receipt and leave private feedback after the meal.
- Use English or Urdu for guest controls, cart, order tracking, receipt, feedback and rewards. Urdu declares right-to-left direction; owners supply their own dish and reward translations. Staff workspaces remain primarily English.
- Choose an optional rewards card without sharing a phone number. Save its private code to restore it on another device.
- Choose whether to contribute anonymous menu/cart counts. Consent starts unchecked; records expire after 30 days.

Favorites, previous orders and carts stay on the guest's device. Malformed or expired cart data is discarded. Unconfirmed order retries keep their reference even if consent, dish names or displayed prices change. If items are changed while confirmation is pending, the original cart is restored for review and retry. Dish prices and available options are checked by the server.

## Rewards and service insights

Rewards start disabled. In **Manage > Rewards**, choose the target (2–30 stamps), a reward your team can fulfil, and its optional Urdu wording. Each paid, net-positive table visit earns at most one stamp, on one card. Fully refunded visits stop counting. Once a stamp has been earned, the target and original reward are preserved; the owner can pause the program. Guests claim a visit after settlement. Waiters open **Rewards** in their navigation, check the guest's card code and confirm that the reward was provided. This records fulfilment; it does not charge a card or discount the bill.

Card codes are private bearer secrets. Anyone with a code can use its card; lost codes cannot be recovered. The app stores only a hash on the server, and the guest chooses whether to save the code on their device.

**Manage > Insights** shows actual preparation and service-response samples, waiting tickets, unresolved requests and the consenting-browser ordering funnel. Historical orders without recorded timestamps are excluded from timing averages. An unfinished cart is not proof of a lost sale. These features make service measurable; improved retention still needs evidence from real restaurant use.

## Payments

Cash and in-person card terminal payments are supported as recorded settlements. The cashier confirms that funds were received before closing the table. Selecting CARD does not charge a bank card. Refund recording does not send funds: staff must return money through the original method.

Receipts retain the actual settled prices, tax and service charges. Repeated requests cannot create a second receipt or duplicate the same refund. Pending kitchen tickets must be prepared before checkout. Daily revenue uses settled sessions and recorded refunds, with Pakistan's UTC+5 reporting day.

## Verification

```powershell
backend/venv/Scripts/python backend/test_api.py
backend/venv/Scripts/python backend/test_growth.py
npm --prefix frontend run build
npm --prefix frontend run check:render
npm --prefix frontend run lint
docker compose --env-file deploy/production.env.example -f deploy/compose.yml config --quiet
```

The isolated suites pass 129 core API checks and 88 growth checks, on SQLite and on PostgreSQL (set `DINESYNC_TEST_DATABASE_URL`; see `backend/test_support.py`), plus 198 frontend rendering, translation, cart-recovery and retry checks. They cover tenant isolation, staff permissions, stock contention, duplicate orders, settlement, refunds, concurrent rewards, photo validation, backup failure and repeatable migrations. They use temporary databases and simulated frontend requests, never restaurant data. The production build and Compose configuration validation pass. Lint reports 17 React style suggestions and no errors.

A browser dry run on 10 November 2026 took one practice meal through a disposable copy of the app at phone widths: QR entry, table code, English and Urdu ordering, an interrupted order retry, kitchen status, water request, cash settlement and the guest receipt. The results are in the [completion handoff](DineSync-Handoff.md). These checks do not prove a real camera scan, touch input, kitchen sound, a printed receipt, load capacity or a deployed production system. Complete [PILOT.md](PILOT.md) on actual devices before live service.

Restart the local app with **stop.bat**, then **run.bat**, to load the changes. Existing databases receive additive upgrades; a consistent pre-upgrade snapshot is taken before adding columns.

See [OPERATIONS.md](OPERATIONS.md) for daily operation and recovery, and [deploy/README.md](deploy/README.md) for the prepared HTTPS hosting and encrypted backup package. No live hosting account or external backup provider has been connected.
