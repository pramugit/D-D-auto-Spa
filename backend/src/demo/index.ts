/**
 * Live-demo mode for the RenderedBy website ("Try the live demo").
 *
 * Off unless DEMO_MODE=true. When on:
 *  - sample data (./demoSeed.ts) is loaded on first start and reset every night at DEMO_RESET_HOUR
 *    (default 3, shop time Asia/Colombo), so visitors can click anything;
 *  - a guard turns off the few actions that would spoil the demo for the next visitor
 *    (staff accounts, passwords, PINs, landing-page edits, outgoing report e-mails);
 *  - GET /demo/info (also reachable as /api/v1/demo/info through nginx) lists the demo roles so
 *    the website can show one button per role. It is public and read-only, and gives no
 *    e-mails or passwords;
 *  - POST /demo/session { role } signs in as a demo role (the /demo page's role buttons). The demo
 *    is free and open to everyone by default; with DEMO_REQUIRE_TICKET=true it also needs a ticket
 *    that the RenderedBy website confirms (DEMO_ACCESS_VERIFY_URL). The normal sign-in pages and
 *    customer sign-up are turned off, so the demo passwords are never needed or shown.
 * WhatsApp and e-mail stay unconfigured in the demo stack, so messages are only logged, never sent.
 */
import express, { type Express, type NextFunction, type Request, type Response } from "express";
import { prisma } from "../utils/prisma";
import { DEMO_ACCOUNTS, DEMO_INVENTORY_PIN, seedDemo } from "./demoSeed";
import { BUSINESS } from "../config/business";
import { loginStaff } from "../services/authService";
import { loginCustomer } from "../services/customerAuthService";

export const DEMO_MODE = (process.env.DEMO_MODE ?? "").toLowerCase() === "true";
const RESET_HOUR = Number(process.env.DEMO_RESET_HOUR ?? 3);
const TIMEZONE = process.env.DEMO_TIMEZONE ?? "Asia/Colombo";
const BLOCKED_MESSAGE = "This action is turned off in the live demo.";

/** Off by default: anyone can open the demo. On: only with a ticket from the RenderedBy website. */
const REQUIRE_TICKET = (process.env.DEMO_REQUIRE_TICKET ?? "").toLowerCase() === "true";
/** Where visitors get access (the RenderedBy page with "Continue with Google"). */
const ACCESS_PAGE = process.env.DEMO_ACCESS_PAGE || "https://renderedby.com/products/pos-systems";
/** RenderedBy endpoint that confirms a ticket: GET <url>?ticket=… → { ok: true, email }. */
const VERIFY_URL = process.env.DEMO_ACCESS_VERIFY_URL || "https://renderedby.com/api/demo-access/verify";
const ENTRY_MESSAGE = (process.env.DEMO_REQUIRE_TICKET ?? "").toLowerCase() === "true"
  ? "The live demo opens from the RenderedBy website."
  : "In the live demo, sign in with the role buttons on the /demo page.";

/** Sign-in routes that are closed in the demo: the only way in is POST /demo/session. */
const ENTRY_BLOCKED: [string, string][] = [
  ["POST", "/auth/login"],
  ["POST", "/customer-auth/login"],
  ["*", "/customer-auth/register"],
];

/** [method or "*", path prefix] pairs that are refused in demo mode. */
const BLOCKED: [string, string][] = [
  ["*", "/auth/register"],
  ["POST", "/users"], ["PATCH", "/users"], ["PUT", "/users"], ["DELETE", "/users"],
  ["PATCH", "/customer-auth"], ["PUT", "/customer-auth"],
  ["POST", "/webauthn/pin"], ["POST", "/webauthn/register"], ["DELETE", "/webauthn/credentials"],
  ["PUT", "/site-images"], ["POST", "/site-images"], ["DELETE", "/site-images"],
  ["PUT", "/site-content"], ["POST", "/site-content"], ["DELETE", "/site-content"],
  ["PUT", "/reports/daily-settings"], ["POST", "/reports/daily-summary"],
];

const matches = (list: [string, string][], method: string, path: string) =>
  list.some(([m, prefix]) => (m === "*" || m === method) && (path === prefix || path.startsWith(prefix + "/")));

export function isBlocked(method: string, path: string): boolean {
  return matches(BLOCKED, method, path);
}

/** Current date (YYYY-MM-DD) and hour in the shop's time zone. */
function shopClock(now = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(now).map((p) => [p.type, p.value]),
  );
  return { day: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour), minute: Number(parts.minute) };
}

/** The next reset moment, as an ISO string. Searched in 15-minute steps, so half-hour time zones and DST work. */
function nextReset(): string {
  const t = new Date();
  t.setSeconds(0, 0);
  t.setMinutes(Math.floor(t.getMinutes() / 15) * 15);
  for (let i = 0; i < 4 * 49; i++) {
    t.setTime(t.getTime() + 15 * 60_000);
    const c = shopClock(t);
    if (c.hour === RESET_HOUR && c.minute === 0) return t.toISOString();
  }
  return t.toISOString();
}

let resetting: Promise<void> | null = null;
export function resetDemoData(): Promise<void> {
  // One reset at a time; a second caller waits for the running one.
  resetting ??= seedDemo().finally(() => { resetting = null; });
  return resetting;
}

async function startDemo() {
  try {
    const seeded = await prisma.user.findUnique({ where: { email: DEMO_ACCOUNTS[0].email } });
    if (!seeded) await resetDemoData();
  } catch (err) {
    console.error("[demo] first seed failed:", err);
  }
  // Counts as "already reset today" only if we started after the reset hour; a start between
  // midnight and the reset hour still gets that night's reset, as /demo/info promises.
  const started = shopClock();
  let lastResetDay = started.hour >= RESET_HOUR ? started.day : "";
  setInterval(() => {
    const { day, hour } = shopClock();
    if (day !== lastResetDay && hour >= RESET_HOUR) {
      lastResetDay = day;
      resetDemoData().catch((err) => console.error("[demo] nightly reset failed:", err));
    }
  }, 5 * 60_000).unref();
  console.log(`[demo] live-demo mode on — data resets daily at ${RESET_HOUR}:00 ${TIMEZONE}`);
}

function demoInfo(_req: Request, res: Response) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Cache-Control", "no-store");
  if (!DEMO_MODE) return res.json({ demo: false });
  res.json({
    demo: true,
    business: BUSINESS.name,
    resetsAt: nextReset(),
    resetHour: RESET_HOUR,
    timezone: TIMEZONE,
    inventoryPin: DEMO_INVENTORY_PIN,
    accessPage: ACCESS_PAGE,
    open: !REQUIRE_TICKET,
    accounts: DEMO_ACCOUNTS.map(({ role, label, description, portal }) => ({ role, label, description, portal })),
    blocked:
      "Staff accounts, passwords, PINs and website content are locked. " +
      "WhatsApp and e-mail are simulated — nothing is really sent.",
  });
}

/** Asks the RenderedBy website whether a ticket is genuine and unexpired. */
async function ticketIsValid(ticket: string): Promise<boolean> {
  if (!ticket || ticket.length > 2000) return false;
  try {
    const res = await fetch(`${VERIFY_URL}?ticket=${encodeURIComponent(ticket)}`, { signal: AbortSignal.timeout(8_000) });
    const body = (await res.json().catch(() => null)) as { ok?: boolean } | null;
    return res.ok && body?.ok === true;
  } catch (err) {
    console.warn("[demo] could not check a ticket with", VERIFY_URL, err);
    return false;
  }
}

/** POST /demo/session { role, ticket } → the same response as a normal sign-in, plus `portal`. */
async function demoSession(req: Request, res: Response) {
  res.setHeader("Cache-Control", "no-store");
  const { role, ticket } = (req.body ?? {}) as { role?: unknown; ticket?: unknown };
  const account = DEMO_ACCOUNTS.find((a) => a.role === role);
  if (!account) return res.status(400).json({ error: "Unknown demo role." });
  if (REQUIRE_TICKET && (typeof ticket !== "string" || !(await ticketIsValid(ticket)))) {
    return res.status(401).json({ error: `${ENTRY_MESSAGE} Your access link has expired — open the demo there again.`, accessPage: ACCESS_PAGE });
  }
  try {
    if (account.portal === "customer") {
      return res.json({ portal: "customer", ...(await loginCustomer(account.email, account.password)) });
    }
    return res.json({ portal: "staff", ...(await loginStaff(account.email, account.password)) });
  } catch (err) {
    console.error("[demo] session sign-in failed:", err);
    return res.status(503).json({ error: "The demo is being reset. Please try again in a minute." });
  }
}

/** Call once, right after `express()` and before any other middleware. */
export function installDemo(app: Express): void {
  app.get(["/demo/info", "/v1/demo/info", "/api/v1/demo/info"], demoInfo);
  if (!DEMO_MODE) return;

  // Behind proxies: use the visitor's address for the sign-in lockout, not a proxy's
  // (otherwise a few wrong passwords would lock every visitor out). One hop = nginx;
  // behind the Caddy edge as well, set DEMO_TRUST_PROXY=2.
  app.set("trust proxy", Number(process.env.DEMO_TRUST_PROXY ?? 1));

  app.post(["/demo/session", "/v1/demo/session", "/api/v1/demo/session"], express.json({ limit: "8kb" }), demoSession);

  app.use((req: Request, res: Response, next: NextFunction) => {
    const path = req.path.replace(/\/+$/, "") || "/";
    if (matches(ENTRY_BLOCKED, req.method.toUpperCase(), path)) {
      return res.status(403).json({ error: ENTRY_MESSAGE, demo: true, accessPage: ACCESS_PAGE });
    }
    if (isBlocked(req.method.toUpperCase(), path)) {
      return res.status(403).json({ error: BLOCKED_MESSAGE, demo: true });
    }
    next();
  });

  void startDemo();
}
