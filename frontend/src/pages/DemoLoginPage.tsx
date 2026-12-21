import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { apiErrorMessage } from "../api/client";
import { getDemoInfo, startDemoSession, type DemoInfo } from "../api/demo";
import { staffHomePath } from "../config/permissions";
import { useAuth } from "../hooks/useAuth";
import { useCustomerAuth } from "../hooks/useCustomerAuth";

const RENDEREDBY = "https://renderedby.com/products/pos-systems";

/**
 * /demo — the only way into the live demo. The RenderedBy website links here as
 * /demo?role=<role>&ticket=<ticket> after the visitor confirms their email with Google there;
 * the server checks the ticket with RenderedBy (POST /demo/session) and signs in as that role.
 * Without a valid ticket the page sends visitors to RenderedBy. Only works in DEMO_MODE.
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

  const role = params.get("role") ?? "";
  const ticket = params.get("ticket") ?? "";

  useEffect(() => {
    getDemoInfo().then(async (d) => {
      setInfo(d);
      if (!d.demo || !role || !ticket || started.current) return;
      started.current = true;
      setBusy(true);
      try {
        const session = await startDemoSession(role, ticket);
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
        // Drop the used ticket from the address bar.
        navigate("/demo", { replace: true });
      }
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
      </div>
    </div>
  );
}
