# Autobody Service Station

A full-stack management system for a vehicle **body & detailing** service
station — wash, wax, polish, paint correction, ceramic coating, dent/scratch
removal, and interior detailing. This is exterior/interior cosmetic work
only; there is no mechanical repair, engine work, or parts-replacement
functionality anywhere in the system, by design.

## Architecture overview

Monorepo with two independent apps sharing one Postgres database:

```
/backend    Node.js + Express + TypeScript + Prisma ORM, JWT auth
/frontend   React + TypeScript (Vite) + Tailwind CSS, React Router
```

- **Database**: PostgreSQL (via Docker Compose for local dev). Prisma manages
  the schema and migrations — see `backend/prisma/schema.prisma` for the full
  data model (staff, customers, vehicles, service catalog, bookings, job
  cards, damage inspections, photos, inventory, invoices/payments, reviews,
  notifications).
- **Auth**: two independent JWT flows sharing one signing secret —
  `/auth/*` for staff (role-gated: ADMIN, MANAGER, TECHNICIAN,
  RECEPTIONIST) and `/customer-auth/*` for customers. Staff registration is
  bootstrap-only: the very first account created becomes ADMIN and every
  registration after that requires an authenticated ADMIN caller.
- **File uploads** (job photos, payment slips): stored on local disk under
  `backend/uploads/` for this dev pass and served statically at `/uploads`.
  See **Next steps for production** below for where cloud storage plugs in.
- **Notifications**: SMS/EMAIL stay a stub (`backend/src/services/notificationService.ts`)
  that logs and marks records `SENT` — see **Next steps for production** for
  where a real provider plugs in. WhatsApp is a real integration
  (`backend/src/services/whatsappClient.ts`, Meta Cloud API) that falls back
  to the same stub when `WHATSAPP_API_TOKEN`/`WHATSAPP_PHONE_NUMBER_ID`
  aren't set. It fires automatically at every booking lifecycle milestone —
  request received, confirmed, technician assigned, job started, quality
  check, ready for pickup — and a technician can also send a specific job
  photo to the customer on demand from the job card's Photos section.
- **Payments**: bank transfer + slip upload only, verified manually by staff.
  No online payment gateway is integrated in this pass.
- **Frontend** is two separate single-page apps sharing one React Router
  tree and one Vite build:
  - `/…` — the staff/admin dashboard (login, customers, catalog, bookings,
    job-card Kanban board, damage-inspection tool, invoices/payment
    verification, inventory, reports, staff management)
  - `/portal/…` — the customer portal (register/login, book a service,
    booking history + status tracker, photos/damage diagrams, pay an
    invoice, loyalty points, reviews)

  The two use separate JWTs stored under separate `localStorage` keys, so a
  staff session and a customer session can coexist in the same browser
  (handy for testing both sides at once).

## Prerequisites

- Node.js 20+
- Docker (for local Postgres) — or substitute a free-tier hosted Postgres
  (see below)

## Setup

```bash
# 1. Start Postgres
docker compose up -d

# 2. Backend: install deps, configure env, migrate, seed
cd backend
npm install
cp .env.example .env        # defaults already match docker-compose.yml
npx prisma generate
npx prisma migrate deploy   # applies the committed migration
npm run seed                # creates the admin account + landing content

# 3. Frontend: install deps, configure env
cd ../frontend
npm install
cp .env.example .env        # defaults already point at the backend below
```

Run both dev servers (in separate terminals):

```bash
cd backend && npm run dev      # http://localhost:4001
cd frontend && npm run dev     # http://localhost:5180
```

The two portals have separate entry points and never link to each other:

- **Staff portal**: the private path set in `frontend/.env`
  `VITE_STAFF_PORTAL_PATH` (falls back to `/staff-portal/login`). It isn't
  linked from anywhere, and signed-out visits to dashboard pages go to the
  public home page, so share it only with staff.
- **Customer portal**: **http://localhost:5180/portal/login**

Both sign-in endpoints lock out after repeated wrong passwords (5 per
account or 20 per IP in 15 minutes, see `backend/src/middleware/loginLockout.ts`).

> **Ports**: the backend defaults to `4001` and the frontend to `5180`
> (set in `backend/.env` `PORT` and `frontend/vite.config.ts` respectively)
> rather than the more common `4000`/`5173`, only because those were already
> occupied by unrelated processes in the reference dev environment this was
> built in. Change them freely — just keep `backend/.env`'s `CORS_ORIGIN`
> and `frontend/.env`'s `VITE_API_URL` in sync with whatever you pick.

### Schema changes without an interactive terminal

`prisma migrate dev` requires a TTY (it prompts for confirmations) and will
refuse to run in a non-interactive shell/CI. If you need to add a migration
in such an environment, use the diff-and-deploy pattern instead:

```bash
npx prisma migrate diff --from-empty --to-schema-datamodel prisma/schema.prisma --script \
  > prisma/migrations/<timestamp>_<name>/migration.sql
npx prisma migrate deploy
```

(In a normal terminal, just use `npm run prisma:migrate` as usual.)

### Seeded account

| Role | Email | Password |
|---|---|---|
| Admin | `admin@autobody.test` | `StaffPass123!` |

Change this password after first login. The seed creates only this admin
account plus the default landing-page gallery and content — no demo staff,
customers, catalog, or bays. Add services, bays, inventory, and staff from
the Staff Portal. It's safe to re-run (`npm run seed`) — it upserts and
skips anything that already exists.

## Full Services workflow

`/full-services` → **Service Records** runs engine/oil full services:

1. **Intake & Inspection** — search a registered customer (name, phone or
   plate); their details and vehicle fill in automatically, along with
   the last full service's oil and notes. Record the odometer, usage pattern
   (Daily High / Normal / Weekend-Occasional), oil type, grade, brand and
   liters, filters, dashboard warning lights (plus an optional photo), and notes.
   Link the record to the vehicle's booking or walk-in job. Its invoice
   becomes the bill in the report (number, total, paid or balance due, and
   a portal link to view and pay).
2. **In Progress** — mechanic notes.
3. **Quality Check** — print the 80×60 mm windshield sticker.
4. **Ready → Completed** — hand over; the digital service report goes to
   the customer on WhatsApp (this can be switched off per handover).

Next service is **whichever comes first**, km or date
(`backend/src/services/fullServiceService.ts`):

| Oil type | Interval |  | Usage | Time limit | Reminder |
|---|---|---|---|---|---|
| Mineral | 3,000 km | | Daily High | 2 months | day 45 |
| Semi-Synthetic | 5,000 km | | Normal | 6 months | month 4 |
| Fully Synthetic | 7,000 km | | Weekend / Occasional | 6 months | 2 weeks before due |

Staff can override the interval on a single record. From the second visit
on, the system works out average daily km as
(odometer − previous odometer) ÷ days since the previous visit, and moves
the due date earlier if the km target will be reached before the time limit.
A background job sends the WhatsApp reminder on the reminder date
(9am–7pm; `FULL_SERVICE_REMINDERS_ENABLED=false` turns it off). The job
skips any vehicle that has already come back for another full service.

## Environment variables

**`backend/.env`** (see `backend/.env.example`):

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | Postgres connection string |
| `JWT_SECRET` | Signing secret for both staff and customer JWTs — change this for any real deployment |
| `JWT_EXPIRES_IN` | Token lifetime (default `7d`) |
| `PORT` | Backend HTTP port |
| `UPLOAD_DIR` | Local directory for uploaded photos/slips (default `uploads`) |
| `CORS_ORIGIN` | Allowed frontend origin |

**`frontend/.env`** (see `frontend/.env.example`):

| Variable | Purpose |
|---|---|
| `VITE_API_URL` | Base URL of the backend API |

## Project structure

```
backend/
  prisma/
    schema.prisma       Full data model
    migrations/          Committed SQL migrations
    seed.ts              Initial admin + landing content seed
  src/
    index.ts             Express app entry point
    routes/               One file per resource, wires middleware to controllers
    controllers/          Request handling, calls services
    services/              Business logic (booking transitions, invoicing, reports, ...)
    middleware/           auth, role gating, validation, upload, error handling
    utils/                 prisma client, jwt, zod schemas, shared select shapes

frontend/
  src/
    api/                  One module per resource; axios clients (staff + customer)
    pages/                 Staff dashboard pages
    pages/portal/           Customer portal pages
    components/            Shared UI (layout, modal, status badge/stepper, car diagram, ...)
    context/ hooks/         Auth state for both staff and customer sessions
```

## Next steps for production

This build intentionally keeps a few things simple for local development.
Before deploying for real:

- **File storage**: photos and payment slips are written to local disk
  (`backend/uploads/`) and served statically. Swap
  `backend/src/middleware/upload.ts`'s disk storage for an S3-compatible
  adapter (AWS S3, Cloudflare R2, or Supabase Storage's S3-compatible API)
  that uploads the buffer and returns a signed/public URL instead of a
  local path. The upload middleware and the `Photo.url` / `Payment.slipUrl`
  fields don't need to change shape — just what populates them.
- **Notifications**: SMS/EMAIL in `backend/src/services/notificationService.ts`
  are still a stub that logs and marks records `SENT`. Plug in Twilio (SMS)
  and SendGrid/Postmark/Resend (email) there — the call sites (booking
  CONFIRMED, job READY) are already wired up. WhatsApp already sends for
  real via `backend/src/services/whatsappClient.ts` (Meta Cloud API) once
  you set `WHATSAPP_API_TOKEN` and `WHATSAPP_PHONE_NUMBER_ID` (see
  `backend/.env.example`) — no code changes needed. Two things to know
  before it's live for real customers:
  - **Photos need a public URL.** Meta's servers fetch the image link
    directly, so `PUBLIC_BASE_URL` must point at a publicly reachable
    HTTPS origin (a tunnel like ngrok while testing, your real domain in
    production) — `localhost` only works for the stub path.
  - **Meta's messaging-window rule.** WhatsApp Business only allows
    free-form messages (what this integration sends) to a number that
    messaged your business first within the last 24 hours, or to a
    handful of test recipient numbers Meta lets you verify during
    development. Anything else requires a pre-approved message
    **template**, which only you can create and get approved in Meta
    Business Manager — this integration doesn't use templates yet.
- **Online payments**: currently bank transfer + slip upload, verified
  manually by staff, is the only payment path. Add a real gateway (Stripe,
  PayHere, or a regional equivalent) as an additional `PaymentMethod`
  alongside `BANK_TRANSFER`, with a webhook to auto-verify instead of the
  manual staff review step.
- **Database**: swap the local Docker Postgres for a managed free-tier
  instance — Neon or Supabase both work as drop-in Postgres and only
  require updating `DATABASE_URL`.
- **Hosting**: Railway or Render's free tier both work well for the
  Express backend (with a managed Postgres add-on, or point at Neon/
  Supabase); Vercel or Netlify for the Vite frontend. Set `CORS_ORIGIN` on
  the backend and `VITE_API_URL` on the frontend to the deployed URLs.
- **Secrets**: rotate `JWT_SECRET` to a long random value and never commit
  `.env` files (already gitignored here).
