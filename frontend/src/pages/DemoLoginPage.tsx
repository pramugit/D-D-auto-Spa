import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { apiErrorMessage } from "../api/client";
import { getDemoInfo, startDemoSession, type DemoInfo } from "../api/demo";
import { staffHomePath } from "../config/permissions";
import { useAuth } from "../hooks/useAuth";
import { useCustomerAuth } from "../hooks/useCustomerAuth";

const RENDEREDBY = "https://renderedby.com/products/pos-systems";

/**
 * /demo — the way into the live demo. /demo?role=<role> signs straight in as that role (the
 * RenderedBy website's role buttons link here); /demo alone shows one button per role. The demo is
 * free for everyone unless the server requires a RenderedBy ticket (DEMO_REQUIRE_TICKET): then
 * links carry &ticket=… and visitors without one are sent to RenderedBy. Only works in DEMO_MODE.
 */
export function DemoLoginPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { signInWith, logout } = useAuth();
  const customerAuth = useCustomerAuth();
  const [info, setInfo] = useState<DemoInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const started = useRef(false);
  const [busyRole, setBusyRole] = useState<string | null>(null);

  const role = params.get("role") ?? "";
  const ticket = params.get("ticket") ?? "";

  async function signIn(wanted: string, auto: boolean) {
    setError(null);
    if (auto) setBusy(true); else setBusyRole(wanted);
    try {
      const session = await startDemoSession(wanted, ticket);
      if (session.portal === "customer") {
        customerAuth.signInWith({ token: session.token, customer: session.customer });
        navigate("/portal/bookings", { replace: true });
      } else {
        logout();
        signInWith({ token: session.token, user: session.user });
        navigate(staffHomePath(session.user.role), { replace: true });
      }
    } catch (err) {
      setError(apiErrorMessage(err));
      setBusy(false);
      setBusyRole(null);
      // Drop the used link from the address bar.
      navigate("/demo", { replace: true });
    }
  }

  useEffect(() => {
    getDemoInfo().then((d) => {
      setInfo(d);
      if (!d.demo || !role || (!d.open && !ticket) || started.current) return;
      started.current = true;
      void signIn(role, true);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const accessPage = info?.accessPage || RENDEREDBY;

  return (
    <div className="min-h-screen bg-slate-950 px-4 py-12 text-slate-200">
      <div className="mx-auto max-w-xl">
        <p className="text-xs font-semibold uppercase tracking-[0.25em] text-cyan-400">Live demo</p>
        <h1 className="mt-2 text-3xl font-bold text-white">{info?.business ?? "Vehicle Service Station"}</h1>
        {info === null || busy ? (
          <p className="mt-6 text-slate-400">{busy ? "Opening the demo…" : "Loading…"}</p>
        ) : !info.demo ? (
          <p className="mt-6 text-slate-400">The live demo is not turned on for this server.</p>
        ) : (
          <>
            {error && <p className="mt-6 rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-2 text-sm text-red-300">{error}</p>}
            {info.open ? (
              <>
                <p className="mt-6 text-slate-300">
                  Free live demo — pick a role to explore. Services, prices and stock are set up; add your own customers
                  and jobs. Everything resets every night.
                </p>
                <div className="mt-8 grid gap-4 sm:grid-cols-2">
                  {info.accounts?.map((a) => (
                    <button
                      key={a.role}
                      type="button"
                      disabled={busyRole !== null}
                      onClick={() => signIn(a.role, false)}
                      className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 text-left transition hover:border-cyan-500/60 hover:bg-slate-900 disabled:opacity-60"
                    >
                      <span className="block text-lg font-semibold text-white">{busyRole === a.role ? "Signing in…" : a.label}</span>
                      <span className="mt-1 block text-sm text-slate-400">{a.description}</span>
                    </button>
                  ))}
                </div>
                <p className="mt-6 text-xs text-slate-500">{info.blocked}</p>
              </>
            ) : (
              <>
            <p className="mt-6 text-slate-300">
              This live demo opens from the RenderedBy website. Confirm your email there with Google, then pick a role:
              you'll come straight back here, already signed in.
            </p>
            <a
              href={accessPage}
              className="mt-8 inline-flex items-center gap-2 rounded-xl bg-cyan-500 px-6 py-3 font-semibold text-slate-950 transition hover:bg-cyan-400"
            >
              Get access on RenderedBy →
            </a>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
