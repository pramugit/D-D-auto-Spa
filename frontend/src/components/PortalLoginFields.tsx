import { useState } from "react";

export interface PortalLogin {
  password: string;
  confirm: string;
}

export const emptyPortalLogin: PortalLogin = { password: "", confirm: "" };

/**
 * Returns an error message, or null when the portal login is valid
 * (or left blank — it's optional).
 */
export function portalLoginError(login: PortalLogin, email: string): string | null {
  if (!login.password && !login.confirm) return null;
  if (!email.trim()) return "Enter the customer's email — they sign in to the portal with email + password";
  if (login.password.length < 8) return "Portal password must be at least 8 characters";
  if (login.password !== login.confirm) return "Portal passwords don't match";
  return null;
}

/** Staff-set password for the customer portal (/portal). */
export function PortalLoginFields({
  value,
  onChange,
  hasLogin,
}: {
  value: PortalLogin;
  onChange: (v: PortalLogin) => void;
  /** The customer already has a portal password (editing). */
  hasLogin?: boolean;
}) {
  const [show, setShow] = useState(false);
  const inputCls = "w-full rounded-md border border-neutral-700 px-3 py-2 text-sm";
  return (
    <div className="space-y-3 rounded-xl border border-neutral-800 bg-black p-3">
      <div className="flex items-baseline justify-between gap-2">
        <div className="text-sm font-semibold text-neutral-200">Customer portal login</div>
        <button type="button" onClick={() => setShow((s) => !s)} className="text-xs text-neutral-400 hover:text-white">
          {show ? "Hide" : "Show"} password
        </button>
      </div>
      <p className="text-xs text-neutral-500">
        {hasLogin
          ? "This customer can already sign in. Enter a new password only to reset it."
          : "Optional. Set a password and the customer can sign in to the customer portal with their email and this password. Staff emails can't be used."}
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label className="mb-1 block text-sm font-medium text-neutral-300">{hasLogin ? "New password" : "Password"}</label>
          <input
            type={show ? "text" : "password"}
            autoComplete="new-password"
            value={value.password}
            onChange={(e) => onChange({ ...value, password: e.target.value })}
            placeholder="At least 8 characters"
            className={inputCls}
          />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium text-neutral-300">Confirm password</label>
          <input
            type={show ? "text" : "password"}
            autoComplete="new-password"
            value={value.confirm}
            onChange={(e) => onChange({ ...value, confirm: e.target.value })}
            className={inputCls}
          />
        </div>
      </div>
    </div>
  );
}
