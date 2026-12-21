import type { ReactNode } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import type { StaffRole } from "../api/types";
import { staffHomePath } from "../config/permissions";

export function ProtectedRoute({ children, roles }: { children: ReactNode; roles?: StaffRole[] }) {
  const { isAuthenticated, user } = useAuth();

  // Signed-out visitors go to the public home page, never to the staff
  // sign-in page, so the private staff URL isn't revealed to anyone who
  // types a dashboard address.
  if (!isAuthenticated || !user) {
    return <Navigate to="/" replace />;
  }
  if (roles && !roles.includes(user.role)) {
    return <Navigate to={staffHomePath(user.role)} replace />;
  }
  return <>{children}</>;
}
