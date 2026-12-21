import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useLocation } from "react-router-dom";
import * as jobNotificationsApi from "../api/jobNotifications";
import type { JobNotification, JobNotificationType } from "../api/types";

/**
 * Live job-notification alerts for the staff navigation bar: a bell with an
 * unread count, a dropdown of the latest notifications, and a pop-up toast
 * whenever a new one arrives. Polls the same /job-notifications feed the
 * Job Notifications page uses (which also raises the 15-minute
 * photos-overdue warnings). "Seen" is remembered per user in localStorage.
 */

const POLL_MS = 30_000;
const TOAST_MS = 9_000;
const MAX_TOASTS = 3;

export const JOB_NOTIFICATION_META: Record<JobNotificationType, { label: string; icon: string; tone: "info" | "warn" | "ok" }> = {
  PHOTOS_UPLOADED: { label: "Photos uploaded", icon: "📷", tone: "info" },
  PHOTOS_SENT: { label: "Images sent", icon: "📤", tone: "ok" },
  PHOTOS_OVERDUE: { label: "Photos overdue", icon: "⚠", tone: "warn" },
  DAMAGE_MARKING_DECIDED: { label: "Customer decided on repair", icon: "🛠", tone: "info" },
  INSPECTION_CONFIRMED: { label: "Inspection confirmed", icon: "✅", tone: "ok" },
};

const TONE_CLS = {
  info: "bg-sky-950 text-sky-300 ring-sky-900",
  ok: "bg-emerald-950 text-emerald-300 ring-emerald-900",
  warn: "bg-red-950 text-red-300 ring-red-800",
};

export function timeAgo(iso: string): string {
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return new Date(iso).toLocaleString();
}

/** A short two-note chime. Silently skipped if the browser blocks audio. */
function chime() {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    [880, 1320].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      const t = ctx.currentTime + i * 0.14;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.18, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.3);
    });
    setTimeout(() => ctx.close(), 800);
  } catch {
    /* no audio — the pop-up still shows */
  }
}

export interface JobNotificationFeed {
  items: JobNotification[];
  unread: number;
  isUnread: (n: JobNotification) => boolean;
  toasts: JobNotification[];
  dismissToast: (id: string) => void;
  markAllSeen: () => void;
  refresh: () => void;
}

export function useJobNotificationFeed(userId: string | undefined, enabled: boolean): JobNotificationFeed {
  const storageKey = `jobNotif.lastSeen.${userId ?? "anon"}`;
  const [items, setItems] = useState<JobNotification[]>([]);
  const [lastSeen, setLastSeen] = useState<string | null>(() => localStorage.getItem(storageKey));
  const [toasts, setToasts] = useState<JobNotification[]>([]);
  const knownIds = useRef<Set<string> | null>(null);
  const timers = useRef(new Map<string, number>());
  const location = useLocation();

  const dismissToast = useCallback((id: string) => {
    setToasts((t) => t.filter((x) => x.id !== id));
    const h = timers.current.get(id);
    if (h) window.clearTimeout(h);
    timers.current.delete(id);
  }, []);

  const markAllSeen = useCallback(() => {
    setItems((current) => {
      const newest = current[0]?.createdAt ?? new Date().toISOString();
      localStorage.setItem(storageKey, newest);
      setLastSeen(newest);
      return current;
    });
  }, [storageKey]);

  const poll = useCallback(async () => {
    try {
      const data = await jobNotificationsApi.listJobNotifications();
      setItems(data);
      if (knownIds.current === null) {
        // First load: remember what's already there; never pop up a backlog.
        knownIds.current = new Set(data.map((n) => n.id));
        if (!localStorage.getItem(storageKey)) {
          const newest = data[0]?.createdAt ?? new Date().toISOString();
          localStorage.setItem(storageKey, newest);
          setLastSeen(newest);
        }
        return;
      }
      const fresh = data.filter((n) => !knownIds.current!.has(n.id));
      fresh.forEach((n) => knownIds.current!.add(n.id));
      if (fresh.length === 0) return;
      chime();
      const shown = fresh.slice(0, MAX_TOASTS);
      setToasts((t) => [...shown, ...t].slice(0, MAX_TOASTS));
      shown.forEach((n) => {
        timers.current.set(n.id, window.setTimeout(() => dismissToast(n.id), TOAST_MS));
      });
    } catch {
      /* offline or signed out — try again next tick */
    }
  }, [storageKey, dismissToast]);

  useEffect(() => {
    if (!enabled) return;
    poll();
    const h = window.setInterval(poll, POLL_MS);
    const onFocus = () => poll();
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearInterval(h);
      window.removeEventListener("focus", onFocus);
    };
  }, [enabled, poll]);

  useEffect(() => {
    const t = timers.current;
    return () => t.forEach((h) => window.clearTimeout(h));
  }, []);

  // Opening the Job Notifications page counts as seeing everything.
  const onNotificationsPage = location.pathname === "/job-notifications";
  useEffect(() => {
    if (enabled && onNotificationsPage && items.length) markAllSeen();
  }, [enabled, onNotificationsPage, items, markAllSeen]);

  const isUnread = useCallback((n: JobNotification) => !lastSeen || n.createdAt > lastSeen, [lastSeen]);
  const unread = items.filter(isUnread).length;

  return { items, unread, isUnread, toasts, dismissToast, markAllSeen, refresh: poll };
}

function NotificationRow({ n, unread, onClick }: { n: JobNotification; unread?: boolean; onClick?: () => void }) {
  const meta = JOB_NOTIFICATION_META[n.type] ?? { label: n.type, icon: "•", tone: "info" as const };
  return (
    <Link
      to={`/job-board/${n.jobCardId}`}
      onClick={onClick}
      className={`flex gap-3 px-3 py-2.5 transition hover:bg-neutral-800/70 ${unread ? "bg-red-950/30" : ""}`}
    >
      <span className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm ring-1 ${TONE_CLS[meta.tone]}`}>{meta.icon}</span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center justify-between gap-2">
          <span className="truncate text-sm font-medium text-white">
            {n.jobCard.booking.vehicle.plateNumber} <span className="font-normal text-neutral-400">· {meta.label}</span>
          </span>
          {unread && <span className="h-2 w-2 shrink-0 rounded-full bg-red-500" />}
        </span>
        <span className="line-clamp-2 block text-xs text-neutral-400">{n.message}</span>
        <span className="block text-[11px] text-neutral-500">
          {n.jobCard.booking.customer.name} · {timeAgo(n.createdAt)}
        </span>
      </span>
    </Link>
  );
}

/** Bell button + dropdown. `align` picks which way the panel opens. */
export function NotificationBell({ feed, align = "left" }: { feed: JobNotificationFeed; align?: "left" | "right" }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left?: number; right?: number }>({ top: 0 });
  const ref = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const location = useLocation();

  // The panel is portalled to <body> (the sidebar scrolls and is
  // transformed, which would clip or mis-place it), so place it under the bell.
  function place() {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    setPos(
      align === "right"
        ? { top: r.bottom + 8, right: Math.max(8, window.innerWidth - r.right) }
        : { top: r.bottom + 8, left: Math.max(8, r.left) }
    );
  }

  useEffect(() => setOpen(false), [location.pathname]);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!ref.current?.contains(t) && !panelRef.current?.contains(t)) setOpen(false);
    };
    const onResize = () => place();
    window.addEventListener("resize", onResize);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResize);
    };
  }, [open]);

  const latest = feed.items.slice(0, 8);

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => {
          if (!open) {
            place();
            feed.refresh();
          }
          setOpen((o) => !o);
        }}
        aria-label={feed.unread ? `${feed.unread} new job notifications` : "Job notifications"}
        className={`relative rounded-md border p-2 transition ${
          feed.unread ? "border-red-700 bg-red-950/50 text-white" : "border-neutral-700 text-neutral-300 hover:bg-neutral-900 hover:text-white"
        }`}
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={`h-5 w-5 ${feed.unread ? "animate-bell" : ""}`}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M15 17h5l-1.4-1.4A2 2 0 0118 14.2V11a6 6 0 10-12 0v3.2a2 2 0 01-.6 1.4L4 17h5m6 0a3 3 0 11-6 0m6 0H9" />
        </svg>
        {feed.unread > 0 && (
          <span key={feed.unread} className="animate-count-pop absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1 text-[11px] font-bold text-white ring-2 ring-black">
            {feed.unread > 99 ? "99+" : feed.unread}
          </span>
        )}
      </button>

      {open &&
        createPortal(
        <div
          ref={panelRef}
          style={{ top: pos.top, left: pos.left, right: pos.right }}
          className="animate-pop-in fixed z-[60] w-[22rem] max-w-[calc(100vw-1rem)] overflow-hidden rounded-lg border border-neutral-700 bg-neutral-900 shadow-2xl"
        >
          <div className="flex items-center justify-between border-b border-neutral-800 bg-black px-3 py-2">
            <span className="text-sm font-semibold text-white">Job notifications</span>
            {feed.unread > 0 && (
              <button onClick={feed.markAllSeen} className="text-xs text-red-400 hover:underline">
                Mark all as read
              </button>
            )}
          </div>
          <div className="max-h-[60vh] divide-y divide-neutral-800 overflow-y-auto">
            {latest.length === 0 && <div className="px-3 py-6 text-center text-sm text-neutral-500">No job notifications yet.</div>}
            {latest.map((n) => (
              <NotificationRow key={n.id} n={n} unread={feed.isUnread(n)} onClick={() => setOpen(false)} />
            ))}
          </div>
          <Link to="/job-notifications" className="block border-t border-neutral-800 bg-black px-3 py-2 text-center text-xs font-medium text-red-400 hover:bg-neutral-950">
            View all job notifications →
          </Link>
        </div>,
          document.body
        )}
    </div>
  );
}

/** Pop-ups for newly arrived notifications, shown just right of the sidebar. */
export function NotificationToasts({ feed }: { feed: JobNotificationFeed }) {
  if (feed.toasts.length === 0) return null;
  return (
    <div className="no-print pointer-events-none fixed left-4 right-4 top-16 z-[70] flex flex-col gap-2 sm:left-auto sm:w-96 lg:left-64 lg:right-auto lg:top-4">
      {feed.toasts.map((n) => {
        const meta = JOB_NOTIFICATION_META[n.type] ?? { label: n.type, icon: "•", tone: "info" as const };
        return (
          <div
            key={n.id}
            role="status"
            className={`animate-toast-in pointer-events-auto overflow-hidden rounded-lg border bg-neutral-900 shadow-2xl ${
              meta.tone === "warn" ? "border-red-700" : "border-neutral-700"
            }`}
          >
            <div className="flex items-start gap-3 p-3">
              <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ring-1 ${TONE_CLS[meta.tone]}`}>{meta.icon}</span>
              <div className="min-w-0 flex-1">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-red-400">New · {meta.label}</div>
                <div className="text-sm font-medium text-white">{n.jobCard.booking.vehicle.plateNumber}</div>
                <div className="line-clamp-2 text-xs text-neutral-300">{n.message}</div>
                <Link to={`/job-board/${n.jobCardId}`} onClick={() => feed.dismissToast(n.id)} className="mt-1 inline-block text-xs font-medium text-red-400 hover:underline">
                  Open job →
                </Link>
              </div>
              <button onClick={() => feed.dismissToast(n.id)} aria-label="Dismiss" className="rounded p-1 text-neutral-500 hover:text-white">
                ✕
              </button>
            </div>
            <div className="animate-toast-timer h-0.5 origin-left bg-red-600" style={{ animationDuration: `${TOAST_MS}ms` }} />
          </div>
        );
      })}
    </div>
  );
}
