/**
 * Live-demo mode for the RenderedBy website ("Try the live demo").
 *
 * Off unless DEMO_MODE=true. When on:
 *  - sample data (./demoSeed.ts) is loaded on first start and reset every night at DEMO_RESET_HOUR
 *    (default 3, shop time Asia/Colombo), so visitors can click anything;
 *  - a guard turns off the few actions that would spoil the demo for the next visitor
 *    (staff accounts, passwords, PINs, landing-page edits, outgoing report e-mails);
 *  - GET /demo/info (also reachable as /api/v1/demo/info through nginx) lists the demo accounts so
 *    the website can show one button per role. It is public and read-only.
 * WhatsApp and e-mail stay unconfigured in the demo stack, so messages are only logged, never sent.
 */
import type { Express, NextFunction, Request, Response } from "express";
import { prisma } from "../utils/prisma";
import { DEMO_ACCOUNTS, DEMO_INVENTORY_PIN, seedDemo } from "./demoSeed";
import { BUSINESS } from "../config/business";

export const DEMO_MODE = (process.env.DEMO_MODE ?? "").toLowerCase() === "true";
const RESET_HOUR = Number(process.env.DEMO_RESET_HOUR ?? 3);
const TIMEZONE = process.env.DEMO_TIMEZONE ?? "Asia/Colombo";
const BLOCKED_MESSAGE = "This action is turned off in the live demo.";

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

export function isBlocked(method: string, path: string): boolean {
  return BLOCKED.some(([m, prefix]) => (m === "*" || m === method) && (path === prefix || path.startsWith(prefix + "/")));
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
    accounts: DEMO_ACCOUNTS,
    blocked:
      "Staff accounts, passwords, PINs and website content are locked. " +
      "WhatsApp and e-mail are simulated — nothing is really sent.",
  });
}

/** Call once, right after `express()` and before any other middleware. */
export function installDemo(app: Express): void {
  app.get(["/demo/info", "/v1/demo/info", "/api/v1/demo/info"], demoInfo);
  if (!DEMO_MODE) return;

  // Behind proxies: use the visitor's address for the sign-in lockout, not a proxy's
  // (otherwise a few wrong passwords would lock every visitor out). One hop = nginx;
  // behind the Caddy edge as well, set DEMO_TRUST_PROXY=2.
  app.set("trust proxy", Number(process.env.DEMO_TRUST_PROXY ?? 1));

  app.use((req: Request, res: Response, next: NextFunction) => {
    const path = req.path.replace(/\/+$/, "") || "/";
    if (isBlocked(req.method.toUpperCase(), path)) {
      return res.status(403).json({ error: BLOCKED_MESSAGE, demo: true });
    }
    next();
  });

  void startDemo();
}
