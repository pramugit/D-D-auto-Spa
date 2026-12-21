import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { apiErrorMessage } from "../api/client";
import { getDemoInfo, type DemoAccount, type DemoInfo } from "../api/demo";
import { staffHomePath } from "../config/permissions";
import { useAuth } from "../hooks/useAuth";
import { useCustomerAuth } from "../hooks/useCustomerAuth";
import type { StaffUser } from "../api/types";

/**
 * /demo — live-demo role picker. /demo?role=<role> signs straight in as that demo account
 * (this is where the RenderedBy website's role buttons link to). Only works when the server
 * runs in DEMO_MODE; otherwise it just says the demo is off.
 */
export function DemoLoginPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { login, logout } = useAuth();
  const customerAuth = useCustomerAuth();
  const [info, setInfo] = useState<DemoInfo | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const autoStarted = useRef(false);

  async function signIn(account: DemoAccount) {
    setBusy(account.role);
    setError(null);
    try {
      if (account.portal === "customer") {
        await customerAuth.login(account.email, account.password);
        navigate("/portal/bookings", { replace: true });
      } else {
        logout();
        await login(account.email, account.password);
        const user = JSON.parse(sessionStorage.getItem("autobody_user") ?? "null") as StaffUser | null;
        navigate(user ? staffHomePath(user.role) : "/", { replace: true });
      }
    } catch (err) {
      setError(apiErrorMessage(err));
      setBusy(null);
    }
  }

  useEffect(() => {
    getDemoInfo().then((d) => {
      setInfo(d);
      const wanted = params.get("role");
      const account = d.accounts?.find((a) => a.role === wanted);
      if (d.demo && account && !autoStarted.current) {
        autoStarted.current = true;
        void signIn(account);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="min-h-screen bg-slate-950 px-4 py-12 text-slate-200">
      <div className="mx-auto max-w-3xl">
        <p className="text-xs font-semibold uppercase tracking-[0.25em] text-cyan-400">Live demo</p>
        <h1 className="mt-2 text-3xl font-bold text-white">Vehicle Service Station System</h1>
        {info === null ? (
          <p className="mt-6 text-slate-400">Loading…</p>
        ) : !info.demo ? (
          <p className="mt-6 text-slate-400">The live demo is not turned on for this server.</p>
        ) : (
          <>
            <p className="mt-3 text-slate-400">
              Pick a role to explore <b className="text-slate-200">{info.business}</b>. Services, prices and stock are set up;
              add your own customers and jobs. Everything resets every night.
            </p>
            {error && <p className="mt-4 rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-2 text-sm text-red-300">{error}</p>}
            <div className="mt-8 grid gap-4 sm:grid-cols-2">
              {info.accounts?.map((a) => (
                <button
                  key={a.role}
                  type="button"
                  disabled={busy !== null}
                  onClick={() => signIn(a)}
                  className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 text-left transition hover:border-cyan-500/60 hover:bg-slate-900 disabled:opacity-60"
                >
                  <span className="block text-lg font-semibold text-white">{busy === a.role ? "Signing in…" : a.label}</span>
                  <span className="mt-1 block text-sm text-slate-400">{a.description}</span>
                  <span className="mt-3 block text-xs text-slate-500">{a.email}</span>
                </button>
              ))}
            </div>
            <p className="mt-6 text-xs text-slate-500">{info.blocked}</p>
          </>
        )}
      </div>
    </div>
  );
}
