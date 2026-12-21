import { createContext, useCallback, useMemo, useState, type ReactNode } from "react";
import { getStoredToken, setStoredToken } from "../api/client";
import { login as loginRequest, type LoginResponse } from "../api/auth";
import type { StaffRole, StaffUser } from "../api/types";

const USER_KEY = "autobody_user";

interface AuthContextValue {
  user: StaffUser | null;
  token: string | null;
  isAuthenticated: boolean;
  /** With `expectedRole`, rejects (without signing in) if the account has a different role. */
  login: (email: string, password: string, expectedRole?: StaffRole) => Promise<void>;
  /** Use a sign-in the server already made (the live demo's POST /demo/session). */
  signInWith: (result: LoginResponse) => void;
  logout: () => void;
}

/** Thrown by login() when the account's role isn't the one chosen on the login screen. */
// eslint-disable-next-line react-refresh/only-export-components
export class RoleMismatchError extends Error {
  actualRole: StaffRole;
  constructor(actualRole: StaffRole) {
    super(`This is a ${actualRole.toLowerCase()} account. Choose that login instead.`);
    this.actualRole = actualRole;
  }
}

// eslint-disable-next-line react-refresh/only-export-components
export const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function loadStoredUser(): StaffUser | null {
  const raw = sessionStorage.getItem(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as StaffUser;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(getStoredToken());
  const [user, setUser] = useState<StaffUser | null>(loadStoredUser());

  const login = useCallback(async (email: string, password: string, expectedRole?: StaffRole) => {
    const result = await loginRequest(email, password);
    if (expectedRole && result.user.role !== expectedRole) {
      throw new RoleMismatchError(result.user.role);
    }
    setStoredToken(result.token);
    sessionStorage.setItem(USER_KEY, JSON.stringify(result.user));
    setToken(result.token);
    setUser(result.user);
  }, []);

  const signInWith = useCallback((result: LoginResponse) => {
    setStoredToken(result.token);
    sessionStorage.setItem(USER_KEY, JSON.stringify(result.user));
    setToken(result.token);
    setUser(result.user);
  }, []);

  const logout = useCallback(() => {
    setStoredToken(null);
    sessionStorage.removeItem(USER_KEY);
    setToken(null);
    setUser(null);
  }, []);

  const value = useMemo(
    () => ({ user, token, isAuthenticated: !!token && !!user, login, signInWith, logout }),
    [user, token, login, signInWith, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
