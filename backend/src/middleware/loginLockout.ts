import type { NextFunction, Request, Response } from "express";

/**
 * Failed-login lockout for the sign-in endpoints (brute-force protection).
 *
 * - 5 wrong passwords for the same account from the same IP within 15
 *   minutes locks that account/IP pair for 15 minutes.
 * - 20 wrong passwords from one IP (any accounts) within 15 minutes locks
 *   that IP, which stops guessing across many emails.
 * A successful sign-in clears the account's counter.
 *
 * Counters live in memory, so they reset when the backend restarts and
 * aren't shared between several backend instances. Move them to Redis or
 * the database before running more than one instance.
 */

const WINDOW_MS = 15 * 60 * 1000;
const MAX_PER_ACCOUNT = 5;
const MAX_PER_IP = 20;

interface Counter {
  failures: number;
  firstAt: number;
  lockedUntil: number;
}

const counters = new Map<string, Counter>();

function current(key: string, now: number): Counter | undefined {
  const c = counters.get(key);
  if (c && c.lockedUntil <= now && now - c.firstAt > WINDOW_MS) {
    counters.delete(key);
    return undefined;
  }
  return c;
}

function recordFailure(key: string, max: number, now: number) {
  const c = current(key, now) ?? { failures: 0, firstAt: now, lockedUntil: 0 };
  c.failures += 1;
  if (c.failures >= max) c.lockedUntil = now + WINDOW_MS;
  counters.set(key, c);
}

// Drop stale entries now and then so the map can't grow without bound.
setInterval(() => {
  const now = Date.now();
  for (const key of counters.keys()) current(key, now);
}, WINDOW_MS).unref();

export function loginLockout(scope: "staff" | "customer") {
  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    const ip = req.ip ?? "unknown";
    const email = String(req.body?.email ?? "").trim().toLowerCase();
    const accountKey = `${scope}:acct:${ip}:${email}`;
    const ipKey = `${scope}:ip:${ip}`;

    const locked = [current(accountKey, now), current(ipKey, now)].find((c) => c && c.lockedUntil > now);
    if (locked) {
      const minutes = Math.ceil((locked.lockedUntil - now) / 60000);
      res.setHeader("Retry-After", String(Math.ceil((locked.lockedUntil - now) / 1000)));
      return res.status(429).json({
        error: `Too many failed sign-in attempts. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`,
      });
    }

    res.on("finish", () => {
      const at = Date.now();
      if (res.statusCode === 401) {
        recordFailure(accountKey, MAX_PER_ACCOUNT, at);
        recordFailure(ipKey, MAX_PER_IP, at);
      } else if (res.statusCode >= 200 && res.statusCode < 300) {
        counters.delete(accountKey);
      }
    });
    next();
  };
}
