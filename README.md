# DineSync

**QR ordering and live restaurant management in one web app.**

Guests scan the QR code on their table, browse the menu in English or Urdu, and order from their own phone. The order appears on the kitchen display straight away, waiters see requests such as water or the bill as they happen, and the cashier settles the bill with tax and service charges worked out automatically. The owner manages the menu, tables, staff and reports from the same system, and one installation can serve several restaurants with their data kept apart.

**Live demo:** [dinesyncapp.store](https://dinesyncapp.store) (the backend sleeps when idle, so the first load can take up to a minute)

| Guest menu | Urdu menu | Kitchen display | Floor plan | Cashier |
|---|---|---|---|---|
| ![Guest menu](marketing/build/captures/guest-menu.png) | ![Urdu menu](marketing/build/captures/guest-menu-urdu.png) | ![Kitchen display](marketing/build/captures/kitchen.png) | ![Floor plan](marketing/build/captures/floor.png) | ![Cashier](marketing/build/captures/cashier-bill.png) |

## Features

**For guests**
- Order from the table by scanning its QR code, with no app to install.
- Search and filter dishes, choose options, and add a short note for the kitchen.
- Track each order round, and call for water, the waiter or the bill.
- See cash and card totals and a per-person split, then view the receipt and leave feedback.
- Use the menu in English or Urdu (right-to-left).
- An unfinished cart is kept on the phone for four hours, and an interrupted order can be retried without creating a duplicate.

**For staff**
- **Kitchen:** tickets by station, a timer on each, and an alert when one waits too long.
- **Waiters:** a floor plan with live table status and guest requests, and ordering on a guest's behalf.
- **Cashier:** settle bills in cash or card with separate tax rates and a service charge, print receipts and record refunds.
- **Owner:** manage the menu (photos, options, stock, allergens, Urdu text), tables and QR codes, staff accounts, backups, feedback, optional visit rewards and service insights.
- **Developer:** add and manage several restaurants from one portal.

**Under the hood**
- Every screen updates instantly over WebSockets.
- Individual staff accounts with roles, hashed passwords, rate limiting and an activity log.
- Stock is reserved safely, so two guests can't both buy the last portion, and two cashiers can't settle the same bill.
- Automatic, verified backups, with a snapshot before every database upgrade.

## Tech stack

| Part | Technology |
|---|---|
| Frontend | React 19, Vite, Tailwind CSS, React Router, Framer Motion |
| Backend | Python, FastAPI, Uvicorn, Pydantic |
| Database | PostgreSQL 17 with SQLAlchemy, one schema per restaurant (SQLite as a fallback) |
| Live updates | WebSockets |
| Hosting | Render (app) and Neon (database), see `render.yaml` |

## How it works

```
Guest phones  ─┐
               ├─> React frontend <──> FastAPI backend <──> PostgreSQL
Staff screens ─┘                       REST + WebSockets     one schema per restaurant
```

One backend and one frontend serve every restaurant. The restaurant is chosen from the link (`?restaurant=...`), and each request checks the staff account and role.

## Project structure

```
backend/      FastAPI app, database models, migrations, backups and tests
frontend/     React app: guest menu and all staff screens
deploy/       Docker Compose setup for a VPS (HTTPS with Caddy, encrypted backups)
marketing/    Promo and setup-guide videos, and the scripts that made them
render.yaml   One-click test deployment on Render
run.bat       Start on Windows (stop.bat to stop, reset-demo.bat for demo data)
```

## Run it locally

You need Python 3.14, Node.js 22 and, for PostgreSQL, Docker Desktop. Without a database address the app uses SQLite files instead, so Docker is optional.

1. Install the dependencies (from the project folder):

   ```powershell
   python -m venv backend/venv
   backend/venv/Scripts/python -m pip install -r backend/requirements.txt
   npm --prefix frontend ci
   ```

2. Create your first account. Pick the `DEVELOPER` role and a password of at least 12 characters. There are no default passwords.

   ```powershell
   backend/venv/Scripts/python backend/configure_staff.py
   ```

3. Double-click **run.bat**. It builds the app, starts it and opens the homepage. Phones on the same Wi-Fi can use the address it shows (for example `http://192.168.1.20:5173/`). Use `run.bat -Local` for this computer only, or `./run.ps1 -Dev` for live reload. **stop.bat** stops it.

   On Linux or macOS, use `./run.sh`.

To use PostgreSQL, run `setup-postgres.ps1` once. It creates the database in Docker and saves its address in `backend/.env`. To fill the main restaurant with realistic demo data (a menu, three weeks of history and a busy floor), run **reset-demo.bat**.

### First steps in the app

1. Sign in, open **Restaurants**, add a restaurant and choose **Manage**.
2. **Manage > Setup** walks through five steps: profile, dishes, tables, staff and a practice service.
3. Set the tax and service rates for the restaurant. New restaurants start at zero tax.
4. Print or share each table's QR code from **Table QR**.

## Tests

```powershell
backend/venv/Scripts/python backend/test_api.py
backend/venv/Scripts/python backend/test_growth.py
npm --prefix frontend run check:render
npm --prefix frontend run build
npm --prefix frontend run lint
```

- **129 API checks:** ordering, billing, stock, refunds, permissions and separation between restaurants.
- **88 growth checks:** rewards, feedback, insights, backups and database upgrades.
- **208 interface checks:** rendering, translation, cart recovery and order retries.

The tests always use temporary databases. They run on SQLite by default, or on PostgreSQL when `DINESYNC_TEST_DATABASE_URL` is set (see `backend/test_support.py`). Lint reports no errors.

## Payments

Cash and card-terminal payments are recorded by the cashier, who confirms the money was received before closing the table. DineSync doesn't charge cards itself, and recording a refund doesn't send money back.

## Deployment

- **Test copy:** `render.yaml` sets up the backend and screens on Render. The database runs on Neon, and its address is set only in Render's dashboard.
- **Production:** `deploy/` has a Docker Compose setup with HTTPS and encrypted off-site backups. See [deploy/README.md](deploy/README.md).

## More documentation

- [OPERATIONS.md](OPERATIONS.md): daily service, backups and recovery
- [PILOT.md](PILOT.md): checklist for testing on real devices in a restaurant
- [DESIGN.md](DESIGN.md): colours, type and layout rules
- [Owner's guide](frontend/src/content/DineSync-Owner-Guide.md): setup and service for restaurant owners

## Author

Hassan Arslan. Built with help from Claude (an AI assistant by Anthropic) for parts of the code and documentation.
