import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { getDemoInfo, type DemoInfo } from "../../api/demo";

const Flask = () => (
  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M10 2v7.31L4.2 19.2A2 2 0 0 0 5.9 22h12.2a2 2 0 0 0 1.7-2.8L14 9.31V2M8.5 2h7M7 16h10" />
  </svg>
);

/** Small floating badge shown on every screen when the server runs as the public live demo. */
export default function DemoBadge() {
  const [info, setInfo] = useState<DemoInfo | null>(null);
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();

  useEffect(() => {
    getDemoInfo().then(setInfo);
  }, []);
  if (!info?.demo || pathname === "/demo") return null;

  const resets = info.resetsAt
    ? new Date(info.resetsAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
    : null;

  return (
    <div className="fixed bottom-4 right-4 z-[9999] text-xs">
      {open ? (
        <div className="w-72 rounded-2xl border border-cyan-500/30 bg-slate-950/95 p-4 text-slate-300 shadow-2xl backdrop-blur">
          <div className="mb-2 flex items-center justify-between">
            <span className="flex items-center gap-1.5 font-semibold text-cyan-300"><Flask /> Live demo</span>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="text-lg leading-none text-slate-500 hover:text-white">×</button>
          </div>
          <p className="leading-relaxed">
            Demo of {info.business}. Everything you add is wiped every night{resets ? ` (at ${resets})` : ""}.
          </p>
          {info.inventoryPin && <p className="mt-2 leading-relaxed">Inventory PIN: <b className="text-white">{info.inventoryPin}</b></p>}
          <p className="mt-2 leading-relaxed text-slate-500">{info.blocked}</p>
          <Link
            to="/demo"
            onClick={() => setOpen(false)}
            className="mt-3 inline-flex rounded-lg bg-cyan-500/15 px-3 py-1.5 font-semibold text-cyan-300 hover:bg-cyan-500/25"
          >
            Switch role
          </Link>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="flex items-center gap-1.5 rounded-full border border-cyan-500/40 bg-slate-950/90 px-3 py-1.5 font-semibold text-cyan-300 shadow-lg backdrop-blur hover:bg-slate-900"
        >
          <Flask /> Live demo
        </button>
      )}
    </div>
  );
}
