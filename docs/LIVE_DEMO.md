# Live demo

The public "Try the live demo" on the RenderedBy website (Products → POS Systems → Vehicle Service
Station System) runs this app in **demo mode**: an empty detailing station, *Vehicle Service Station* (neutral name and RenderedBy logo; `VITE_DEMO_BRAND` + `BUSINESS_NAME` in docker-compose.demo.yml), that
anyone can click through.

## What demo mode does (`DEMO_MODE=true`, see `backend/src/demo/`)

- Starts with the setup only: the demo logins (5 staff, 1 customer account with no vehicles),
  11 services and 2 packages with prices per vehicle type, 4 bays, damage types, stock items with
  opening stock, and the bank account. No sample customers, bookings, jobs or invoices: visitors
  create their own.
- Wipes everything visitors added and returns to that setup every night at `DEMO_RESET_HOUR` (default 3:00, Asia/Colombo).
- Turns off actions that would spoil the demo for the next visitor (403 "This action is turned off
  in the live demo."): staff accounts, passwords, inventory PIN and passkeys, website content and
  gallery, daily report e-mail settings.
- WhatsApp and e-mail are left unconfigured, so messages are only logged, never sent.
- `GET /demo/info` (through nginx: `/api/v1/demo/info`) lists the demo accounts. The website reads it
  to show one button per role. `/demo?role=<role>` signs straight in.
- The frontend shows a "Live demo" badge and an animated "© RenderedBy · LIVE DEMO" watermark on
  every screen. Neither shows on a normal install.

## Demo accounts

| Role | Email | Password |
|---|---|---|
| Owner / admin | admin@vss.demo | Demo@2026 |
| Manager | manager@vss.demo | Demo@2026 |
| Front desk | frontdesk@vss.demo | Demo@2026 |
| Technician | kasun@vss.demo | Demo@2026 |
| Customer (portal) | chaminda@demo.lk | Customer@2026 |

Inventory PIN for every staff account: `1234`.

## Run it

```bash
cp .env.demo.example .env.demo     # fill in DEMO_DB_PASSWORD and DEMO_JWT_SECRET
docker compose -f docker-compose.demo.yml --env-file .env.demo up -d --build
# → http://localhost:8091/demo
```

The demo stack has its own database (`vss-demo` project); it never touches your normal one.
Reset by hand: `docker exec vss-demo-api-1 node -e "require('./dist/demo/index').resetDemoData()"`.

## Putting it online

1. Run the stack on a server behind HTTPS (e.g. `vss-demo.renderedby.com` → port 8091).
2. In `.env.demo` set `DEMO_PUBLIC_URL=https://vss-demo.renderedby.com` and
   `DEMO_RP_ID=vss-demo.renderedby.com`, then rebuild.
3. In the RenderedBy admin → Products → Vehicle Service Station System, set
   **Live demo address** to `https://vss-demo.renderedby.com`.
4. Add that address to the website's Content-Security-Policy `connect-src`
   (`staticwebapp.config.json`), so the page can read `/api/v1/demo/info`.
