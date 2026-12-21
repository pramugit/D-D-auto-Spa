import { useState, type FormEvent, type ReactNode } from "react";
import { BRAND } from "../config/brand";
import { PoweredBy } from "../components/PoweredBy";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { apiErrorMessage } from "../api/client";
import { staffHomePath } from "../config/permissions";
import { RoleMismatchError } from "../context/AuthContext";
import type { StaffRole } from "../api/types";

interface RoleOption {
  role: StaffRole;
  label: string;
  blurb: string;
  icon: ReactNode;
}

const iconProps = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.7,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  className: "h-7 w-7",
};

const ROLES: RoleOption[] = [
  {
    role: "ADMIN",
    label: "Admin",
    blurb: "Full system control",
    icon: (
      <svg {...iconProps}>
        <path d="M12 3l7 3v5c0 4.5-3 8.3-7 10-4-1.7-7-5.5-7-10V6l7-3z" />
        <path d="M9 12l2 2 4-4" />
      </svg>
    ),
  },
  {
    role: "MANAGER",
    label: "Manager",
    blurb: "Operations & reports",
    icon: (
      <svg {...iconProps}>
        <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
      </svg>
    ),
  },
  {
    role: "RECEPTIONIST",
    label: "Reception",
    blurb: "Customers & bookings",
    icon: (
      <svg {...iconProps}>
        <rect x="3" y="5" width="18" height="16" rx="2" />
        <path d="M3 10h18M8 3v4M16 3v4M8 14h3M8 17h6" />
      </svg>
    ),
  },
  {
    role: "TECHNICIAN",
    label: "Technician",
    blurb: "Job cards & work",
    icon: (
      <svg {...iconProps}>
        <path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18v3h3l6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4 2.5-2.5z" />
      </svg>
    ),
  },
];

const roleLabel = (r: StaffRole) => ROLES.find((o) => o.role === r)?.label ?? r;

export function LoginPage() {
  const { login, isAuthenticated, user } = useAuth();
  const location = useLocation();
  const [selected, setSelected] = useState<RoleOption | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  if (isAuthenticated) {
    // Each role starts on its own main page (see staffHomePath).
    const home = user ? staffHomePath(user.role) : "/";
    const redirectTo = (location.state as { from?: string } | null)?.from ?? home;
    return <Navigate to={redirectTo} replace />;
  }

  function choose(option: RoleOption | null) {
    setSelected(option);
    setError(null);
    setPassword("");
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!selected) return;
    setError(null);
    setLoading(true);
    try {
      // Once logged in, the isAuthenticated branch above redirects to the
      // role's start page. A login for a different role is refused.
      await login(email, password, selected.role);
    } catch (err) {
      setError(
        err instanceof RoleMismatchError
          ? `This is a ${roleLabel(err.actualRole)} account. Use the ${roleLabel(err.actualRole)} login instead.`
          : apiErrorMessage(err)
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="font-display relative flex min-h-screen items-center justify-center overflow-hidden bg-black px-4 py-10">
      {/* Animated background glows */}
      <div className="animate-blob pointer-events-none absolute -left-24 -top-24 h-80 w-80 rounded-full bg-red-700/20 blur-3xl" />
      <div
        className="animate-blob pointer-events-none absolute -bottom-24 -right-24 h-96 w-96 rounded-full bg-red-900/25 blur-3xl"
        style={{ animationDelay: "-4s" }}
      />

      <div className="animate-fade-in-up relative w-full max-w-md rounded-2xl border border-neutral-800 bg-neutral-900/90 p-6 shadow-2xl backdrop-blur sm:p-8">
        <h1 className="mb-2">
          <img src={BRAND.logo} alt={BRAND.name} className="h-auto w-full max-w-[260px]" />
        </h1>

        {!selected ? (
          <div key="roles">
            <p className="mb-5 text-sm text-neutral-400">Staff sign in: choose your login</p>
            <div className="grid grid-cols-2 gap-3">
              {ROLES.map((r, i) => (
                <button
                  key={r.role}
                  type="button"
                  onClick={() => choose(r)}
                  className="animate-pop-in group relative overflow-hidden rounded-xl border border-neutral-800 bg-neutral-950 p-4 text-left transition duration-300 hover:-translate-y-1 hover:border-red-600 hover:shadow-[0_10px_30px_-10px_rgba(220,38,38,0.6)] focus:border-red-600 focus:outline-none"
                  style={{ animationDelay: `${120 + i * 90}ms` }}
                >
                  <span className="pointer-events-none absolute inset-0 bg-gradient-to-br from-red-600/0 to-red-600/0 transition duration-300 group-hover:from-red-600/15 group-hover:to-transparent" />
                  <span className="relative flex h-12 w-12 items-center justify-center rounded-lg bg-red-950 text-red-400 transition duration-300 group-hover:scale-110 group-hover:bg-red-600 group-hover:text-white">
                    {r.icon}
                  </span>
                  <span className="relative mt-3 block font-bold text-white">{r.label}</span>
                  <span className="relative block text-xs text-neutral-500">{r.blurb}</span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div key={selected.role} className="animate-slide-in-soft">
            <div className="mb-5 flex items-center gap-3">
              <span className="animate-pop-in flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-red-600 text-white">
                {selected.icon}
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-lg font-bold text-white">{selected.label} login</div>
                <div className="text-xs text-neutral-500">{selected.blurb}</div>
              </div>
              <button
                type="button"
                onClick={() => choose(null)}
                className="shrink-0 rounded-md border border-neutral-700 px-2.5 py-1 text-xs text-neutral-300 transition hover:border-red-600 hover:text-white"
              >
                Change
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="mb-1 block text-sm font-medium text-neutral-300">Email</label>
                <input
                  type="email"
                  required
                  autoFocus
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-md border border-neutral-700 px-3 py-2 text-sm focus:border-red-600 focus:outline-none"
                  placeholder="you@autobody.test"
                />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-neutral-300">Password</label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-md border border-neutral-700 px-3 py-2 text-sm focus:border-red-600 focus:outline-none"
                  placeholder="••••••••"
                />
              </div>
              {error && <div className="animate-pop-in rounded-md bg-red-950 px-3 py-2 text-sm text-red-400">{error}</div>}
              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-full bg-red-600 px-3 py-2.5 text-sm font-semibold text-white transition hover:bg-red-700 active:scale-[0.98] disabled:opacity-50"
              >
                {loading ? "Signing in..." : `Sign in as ${selected.label}`}
              </button>
            </form>
          </div>
        )}

      </div>
      <PoweredBy className="absolute inset-x-0 bottom-3 px-4" />
    </div>
  );
}
