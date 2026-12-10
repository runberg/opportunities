# Opportunities

Internal sales pipeline tracker — follows an opportunity from the first RFQ through quoting, engagement letters, and into production.

Built for small teams on a private network. All data stays on your own server.

## Features

Sign-in trims surrounding spaces and lowercases the email before looking up the account.

### Pipeline views
- **Quotes** — track opportunities from RFQ Received → Quote Sent
- **Engagement Letters** — dedicated EL view: EL Requested → Draft Shared ⇄ Draft Returned (comments loop, repeat as many times as needed) → Signed Shared → Countersigned
- **Production** — track progress from Pending Advance Payment → In Production → Delivered, with per-row phase indicators for advance payment, FAT, and SAT.

### Opportunity workflow
- **Modal-based editing** — create, view, and edit opportunities in a slide-over modal without leaving the list
- **Always-editable fields** — click any field to edit it; an "Apply Changes" bar appears when there are unsaved changes
- **One-click status transitions** — Quote Accepted promotes to EL flow; EL Countersigned promotes to Production
- **Skip to EL** — on RFQ Received opportunities, skip the quoting step entirely and move directly to the EL stage; the Quote Shared column shows N/A in the EL view
- **Document management** — upload and download Quote, EL, FAT, and SAT documents per opportunity; on EL and Production opportunities the EL Documents section is shown above Quote Documents
- **Opportunity IDs** — each opportunity is assigned a unique internal ID; the ID column is the default sort on all list views (highest first; opportunities without an ID sort to the top, newest first)

### Deliveries

- Plan deliveries by product, quantity, and the number of months after T0. T0 uses the advance payment date once recorded and rolls forward daily until then. You can override the calculated date.
- Record partial deliveries and attach delivery notes. Each plan shows how many units have been delivered out of the planned quantity.

### Dashboard
- **Pipeline snapshot** — live counts per status across all three pipeline stages; click any number to drill into that cohort
- **Quote Activity** — RFQs Received, Quotes Shared, avg days to quote; trend chart by period
- **EL Activity** — ELs Requested, Drafts Shared, Signed Shared, avg days EL requested → signed; trend chart
- **Production Activity** — Countersigned, Advance Payments, FAT Passed, Delivered; trend chart
- **Drill-down tables** — clicking any KPI or chart bar opens a filtered table showing the relevant date column
- **Configurable period** — 7 days / 30 days / 90 days / year-to-date / custom date range
- **Delivery Plan** — upcoming deliveries grouped by month, starting from the current month; shows unit type, quantity, and the associated opportunity; click any row to open the opportunity detail
- **Recent Activity** — the 10 most recently changed opportunities with a one-line description of the last change

### Data management
- **Audit log** — every status change, field edit, document upload and deletion is captured as a system event with actor and timestamp; user comments sit alongside system events in the same timeline
- **Status age** — every list view shows how long an opportunity has sat in its current status (e.g. "3 days ago") right after the status badge, so stalled items are easy to spot at a glance
- **Column sorting** — all tables across the app support click-to-sort on every column header
- **Full-text search** — search by title, customer, internal ID, or reference number
- **Status + pending filters** — multi-select status filter and waiting-on filter on all list views
- **CSV export** — export filtered results from any list view or drill-down modal

### Global Search

A search bar in the top bar (press **⌘K** / **Ctrl+K** to jump to it) searches across Opportunities and Ad Hoc work packages at once, so you don't need to know which pipeline stage or module something is in before you can find it.

- **Cross-module results** — a single query returns matching opportunities (with a badge showing which stage they're in — Quote, Engagement Letter, or Production) and Ad Hoc work packages side by side, grouped by type
- **Jump straight to the record** — selecting a result opens the opportunity in its usual modal, or takes you to the matching agreement/work package in Ad Hoc Deliveries; opportunities are matched regardless of their current status
- **Keyboard-friendly** — arrow keys to move through results, Enter to open, Escape to close

### Clients

Open a client to see linked Opportunities and Ad Hoc packages in separate sortable tables. Each table appears when it has linked records. Opportunities show ID, title, product, request date, and status. Ad Hoc packages show ID, title, agreement, created date, and status. Select a title to open the record. The client page also shows logged communications and comments from linked work.

### Ad Hoc Agreements

Manage agreements that fall outside the main sales pipeline — retainers, one-off work orders, or any engagement that needs its own budget and deliverable tracking.

- **Agreement lifecycle** — DRAFT → SIGNED → CLOSED; the signed state is the active state (no separate activation step)
- **Budget tracking** — set a total agreement amount; committed and remaining amounts update live as work packages are approved
- **Work packages** — add deliverables once an agreement is signed; each work package has an approval amount, its own line items, and document attachments; documents support Delivery Note, Other, and generic types
- **Work package lifecycle** — Not Approved → Approved (or Partially Approved, if line items exceed the approved amount) → Delivered → **Closed Finance**; once a work package is delivered, finance can close it out with a date (defaults to today, editable) and an optional note — visible afterwards as an inline-editable "Finance Note"; both the delivered→closed transition and its reverse are available to anyone with write access, matching how delivery itself can be reverted
- **Status colors** — Not Approved (red), Partially Approved (amber), Approved (blue), Delivered (green), Closed Finance (gray)
- **Work package IDs** — each work package is assigned a unique internal ID (`YYYYMMNNNN` format) once created; IDs are shown in the table and are the default sort key (highest first; packages without an ID sort to the top, newest first)
- **Editable dates** — the Created date and all milestone dates (Partially Approved, Approved, Delivered, Closed Finance) are directly editable on each work package
- **Comments and changelog** — each work package has a combined activity feed showing system events alongside user comments; comments can also be added directly from the table without opening the work package
- **Search, filter, and pagination** — filter work packages by status badge and free-text search; results are paginated at 10 per page
- **Agreement documents** — upload draft agreements on DRAFT agreements; upload counter-signed copies when marking as signed or at any time afterwards
- **Signed date** — required when marking an agreement as signed; defaults to today
- **Audit log** — all agreement, work package, and document events appear in the system log under the Ad Hoc filter

### Inventory

Track stock as it is drawn down over the life of a project.

- **Packages → Items → Utilizations** — an Inventory Package (e.g. a shipment or stock allocation) holds one or more Items, each with a product name and an original/remaining quantity; drawing down an item's stock is recorded as a Utilization
- **Package cards** — a saved comment appears directly below the package name. Expand an item to see its utilization history, including the date, quantity, delivery note, linked work, and comment.
- **Linked work** — one optional search field finds both Opportunities and Ad Hoc packages. Choose one record when creating an inventory package or recording an item utilization. A utilization has its own link, independent of the package's link.
- **Utilize an item** — record a quantity and date, with an optional delivery note. The app validates the quantity against available stock. Selecting an Opportunity defaults the allocation to **Reserved** or **Allocated** based on its signed status, and you can change it before saving.
- **Delivery notes** — Word (.docx), PDF, or Excel only, with an optional display name; open in the same in-browser viewer used for every other document in the app rather than downloading
- **Own access level** — Inventory has its own per-user access level (Full / Read-only / None), managed in Admin → Users alongside Opportunities and Ad Hoc access
- **Admin-only deletion** — deleting a package, item, or utilization is restricted to admins; deleting a utilization restores its quantity back to the item
- **Audit log** — package, item, and utilization events appear in the system log under the Inventory filter

### Email notifications
- Admins can edit the welcome-email subject and body in **Admin → Email / SMTP**, using `{{email}}`, `{{password}}`, `{{loginUrl}}`, and `{{profileUrl}}`. Blank fields use the default template. Saved changes apply to emails queued afterwards.
- New users receive a generated temporary password by email or from an admin. Users must change it after signing in. Email delivery requires enabled SMTP and a `NEXTAUTH_URL` that points to the application.
- Users choose a notification level per module from their profile page (only visible when an admin has configured and enabled SMTP)
- Three levels per module: **Off**, **Status changes only**, and **All updates**. Status-only emails cover workflow transitions and newly recorded opportunity milestones such as payment, FAT, and SAT. Recipients need access to the corresponding module.
- Emails are sent individually per recipient — no group emails
- Changes within a configurable window (default 15 minutes) are batched into a single email; the window resets on each new change
- Update emails go to other active subscribers with access to the module. The person who made the change is skipped.
- Separate editable templates for Opportunities and Ad Hoc work packages, with placeholders: `{{title}}`, `{{internalId}}`, `{{customer}}`, `{{changes}}`, `{{link}}`

### UI
- **Dark theme** — deep navy palette throughout; no light mode
- **Custom date picker** — all date inputs use a bespoke calendar component with prev/next month navigation; works consistently across all browsers and avoids native date-picker quirks
- **Favicon** — 🎯 emoji favicon displayed in the browser tab

## Tech stack

| Layer | Technology |
|---|---|
| Frontend / API | Next.js 15 (App Router), TypeScript, Tailwind CSS |
| Database | PostgreSQL 16 |
| ORM | Prisma |
| Auth | NextAuth.js (credentials, JWT) |
| Reverse proxy | Nginx |
| Runtime | Docker + Docker Compose |

---

## Deployment

The application ships as a pre-built Docker image published to the GitHub Container Registry on every release. No build step is required on the server — you only need Docker and the compose file.

Three deployment paths are covered below: standard (server has internet access), air-gapped (server has no internet access), and updating an existing installation.

---

### Standard deployment (server has internet access)

#### Prerequisites

- [Docker Desktop](https://www.docker.com/products/docker-desktop/) (or Docker Engine + Compose plugin on Linux)

#### 1. Download the required files

You do not need to clone the repository. Download only the files needed to run the stack:

```bash
mkdir -p opportunities/nginx/certs && cd opportunities
curl -O https://raw.githubusercontent.com/runberg/opportunities/main/docker-compose.yml
curl -O https://raw.githubusercontent.com/runberg/opportunities/main/.env.example
curl -o nginx/nginx.conf https://raw.githubusercontent.com/runberg/opportunities/main/nginx/nginx.conf
```

#### 2. Create the environment file

```bash
cp .env.example .env
```

Open `.env` and fill in all values:

```env
# Database credentials — choose any strong password
POSTGRES_USER=opportunities
POSTGRES_PASSWORD=your_strong_db_password

# Admin account — created/synced automatically on every startup
ADMIN_EMAIL=admin@yourdomain.com
ADMIN_PASSWORD=your_strong_admin_password

# Auth secret — generate a random value (see command below)
NEXTAUTH_SECRET=replace_with_random_secret

# The URL users will use to reach the app
NEXTAUTH_URL=http://192.168.1.100
```

Generate a secure `NEXTAUTH_SECRET`:

```bash
openssl rand -base64 32
```

> On Windows without OpenSSL: run this inside a Git Bash terminal, or use any password manager to generate a 32+ character random string.

> **Admin password recovery:** if you ever need to reset the admin password, update `ADMIN_PASSWORD` in `.env` and restart the stack — the seed runs on every startup and will update the account.

#### 3. Create a dedicated system user for Docker

The app container runs as a non-root user. Create a matching OS user on the server so that host-mounted directories (uploads, database data) are owned by a dedicated account with no other privileges:

```bash
# Create user — choose any name and a free UID/GID (e.g. 1500)
sudo useradd -r -u 1500 -g 1500 -m -s /sbin/nologin dockerapp
# Or on systems where the group must be created first:
sudo groupadd -g 1500 dockerapp && sudo useradd -r -u 1500 -g 1500 -M -s /sbin/nologin dockerapp
```

Find the UID and GID:

```bash
id -u dockerapp   # e.g. 1500
id -g dockerapp   # e.g. 1500
```

Set these values in `.env`:

```env
APP_UID=1500
APP_GID=1500
```

Create the uploads directory and assign ownership:

```bash
mkdir -p ./data/uploads
sudo chown -R 1500:1500 ./data/uploads
```

> The `./data/postgres` directory is managed by the Postgres container which runs as its own internal user — no manual chown needed there.

#### 4. Start

```bash
docker compose up -d
```

This pulls the pre-built app image from `ghcr.io`, starts PostgreSQL and Nginx, applies database migrations, and creates (or syncs) the admin account from the env vars you set. Check progress with:

```bash
docker compose logs -f app
```

Wait until you see `✓ Ready` in the app logs.

#### 5. Open the app

Navigate to `http://<your-server-ip>` in a browser and log in with the `ADMIN_EMAIL` and `ADMIN_PASSWORD` you set in `.env`.

#### 6. Create user accounts

Go to **Admin → Users** to create accounts for your team. Users need an account to log in — there is no self-registration.

---

### Air-gapped deployment (server has no internet access)

The server never needs to reach the internet. All three Docker images are saved on a machine that does have access, transferred to the server (USB key, file share, or any other means), and loaded locally before starting the stack.

#### Step 1 — Save images on a machine with internet access

```bash
# Pull the images you want to transfer
docker pull ghcr.io/runberg/opportunities:latest
docker pull postgres:16-alpine
docker pull nginx:alpine

# Save them to tar archives
docker save ghcr.io/runberg/opportunities:latest -o opportunities-app.tar
docker save postgres:16-alpine                   -o opportunities-postgres.tar
docker save nginx:alpine                         -o opportunities-nginx.tar
```

To pin a specific release instead of `latest`, replace `latest` with the version tag (e.g. `v0.1.0`). The matching tag is available on every GitHub release.

#### Step 2 — Transfer files to the server

Copy the following to the server (USB key, SCP, shared drive, etc.):

```
opportunities-app.tar
opportunities-postgres.tar
opportunities-nginx.tar
docker-compose.yml
.env                  ← create from .env.example and fill in values (including APP_UID / APP_GID)
nginx/nginx.conf
nginx/certs/          ← required directory, can be empty unless using HTTPS
```

Before starting the stack, follow step 3 from the standard deployment section above to create a dedicated OS user and set `APP_UID`/`APP_GID` in `.env`.

You do **not** need Git or the full source repository on the server.

#### Step 3 — Load images on the server

```bash
docker load -i opportunities-app.tar
docker load -i opportunities-postgres.tar
docker load -i opportunities-nginx.tar
```

#### Step 4 — Start the stack

```bash
docker compose up -d --pull never
```

The `--pull never` flag tells Docker Compose not to attempt pulling any images from the internet — it will use only what is already loaded locally.

Database migrations and the admin account are created automatically on first start.

---

### Updating to a new version

#### Server with internet access

```bash
docker compose pull          # pull the new app image
docker compose up -d         # restart with the new image
```

#### Air-gapped server

Repeat the save/transfer/load steps from above with the new image tag, then:

```bash
# Update the image tag in .env or docker-compose.yml if pinning a specific version
docker compose up -d --pull never
```

Database migrations run automatically on startup. All data is stored in the `./data/` directory on the host and is not affected by image updates.

> **Upgrading from an earlier version?** Run migrations manually if needed: `docker compose exec app npx prisma migrate deploy`.

---

## HTTPS (optional)

The Nginx config includes a commented-out HTTPS block. To enable it:

1. Place your certificate and key in `nginx/certs/`:
   ```
   nginx/certs/cert.pem
   nginx/certs/key.pem
   ```
   Self-signed certificates work fine on an internal network. Generate one with:
   ```bash
   openssl req -x509 -nodes -days 3650 -newkey rsa:2048 \
     -keyout nginx/certs/key.pem \
     -out nginx/certs/cert.pem \
     -subj "/CN=your-internal-hostname"
   ```

2. Edit `nginx/nginx.conf` — uncomment the `443 ssl` server block and set `server_name` to your hostname.

3. Optionally uncomment the HTTP→HTTPS redirect in the port 80 block.

4. Update `.env` to use `https://`:
   ```env
   NEXTAUTH_URL=https://your-internal-hostname
   ```

5. Restart Nginx:
   ```bash
   docker compose restart nginx
   ```

---

## Backup

Run this from the directory that contains your `docker-compose.yml` to create a timestamped zip of everything you need to restore the app on a new server: the compose file, env config, nginx config, uploaded files, and a dump of the database.

```bash
# Stop is not required — Postgres is safe to dump while running
docker compose exec postgres pg_dump -U opportunities opportunities > opportunities-db.sql

zip -r "opportunities-backup-$(date +%Y%m%d).zip" \
  docker-compose.yml \
  .env \
  nginx/ \
  data/uploads/ \
  opportunities-db.sql

rm opportunities-db.sql
```

To restore on a new server, follow the standard deployment steps, start the stack, then load the database dump:

```bash
docker compose exec -T postgres psql -U opportunities opportunities < opportunities-db.sql
```

> The `data/postgres/` directory is managed by the Postgres container and should not be zipped directly — always use `pg_dump` for a portable, version-independent backup.

---

## Local development

For development you run Next.js directly on your machine and only run the database in Docker.

### 1. Start the database and document conversion service

The production compose file does not expose port 5432 (Postgres) or 3000 (Gotenberg, used to convert Word/Excel documents to PDF for in-browser preview) to the host. Create a local override file first so the dev server can reach both:

```bash
cat > docker-compose.override.yml << 'EOF'
services:
  postgres:
    ports:
      - "5432:5432"

  gotenberg:
    ports:
      - "3001:3000"
EOF
```

Then start both services:

```bash
docker compose up postgres gotenberg -d
```

### 2. Configure the app environment

```bash
cp .env.example app/.env
```

Edit `app/.env`:

```env
DATABASE_URL=postgresql://opportunities:changeme@localhost:5432/opportunities
NEXTAUTH_SECRET=any-random-string-for-dev
NEXTAUTH_URL=http://localhost:3000
UPLOAD_DIR=./uploads
ADMIN_EMAIL=admin@dev.local
ADMIN_PASSWORD=change_me
GOTENBERG_URL=http://localhost:3001
```

> Without `GOTENBERG_URL`, the app defaults to `http://gotenberg:3000` — a Docker-network-internal hostname that only resolves from inside another container, not from `next dev` running on the host. Word/Excel preview will fail silently without this override.

### 3. Install dependencies and set up the database

```bash
cd app
npm install
npx prisma db push
npx prisma db seed
```

### 4. Start the development server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) and log in with the `ADMIN_EMAIL` and `ADMIN_PASSWORD` you set above.
