import type { StaffRole } from "../api/types";

/**
 * ============================================================================
 * SINGLE PERMISSIONS MATRIX — Admin Portal and Manager Portal are the same
 * codebase, scoped by this config. There is no separate "Manager Portal".
 *
 * This object MUST stay byte-for-byte identical (in meaning — TS syntax
 * naturally differs) to backend/src/config/permissions.ts's PERMISSIONS
 * export. There is no shared package between the two apps in this monorepo,
 * so a change here (or there) must be manually mirrored on the other side.
 * If you change one, change both, in the same commit.
 * ============================================================================
 *
 * A "section" is a coarse area of the app (a nav item / route group), not
 * every individual API endpoint. Endpoints that are shared utilities across
 * sections (e.g. "list services" needed by both the Service Catalog admin
 * page AND the booking-creation form) are NOT gated by this matrix — only
 * the section's own management actions are. Each such exception is called
 * out where it's implemented, in both frontend and backend.
 *
 * `edit` is always a subset of `view` — you can't edit what you can't see.
 *
 * MANAGER is view-only everywhere: they can open every section but never
 * change anything (no MANAGER in any `edit` list, nor in the backend's
 * hand-written write rules).
 */

export type PermissionSection =
  | "bookings"
  | "customersVehicles"
  | "jobBoard"
  | "serviceCatalog"
  | "invoicesPayments"
  | "inventory"
  | "opsDashboard"
  | "staff"
  | "siteGallery"
  | "jobNotifications"
  | "damageTypes"
  | "attendance"
  | "payroll";

export interface SectionPermission {
  label: string;
  view: StaffRole[];
  edit: StaffRole[];
}

export const PERMISSIONS: Record<PermissionSection, SectionPermission> = {
  bookings: {
    label: "Bookings",
    view: ["ADMIN", "MANAGER"],
    edit: ["ADMIN"],
  },
  customersVehicles: {
    label: "Customers & Vehicles",
    view: ["ADMIN", "MANAGER"],
    edit: ["ADMIN"],
  },
  jobBoard: {
    label: "Booking Job Board",
    view: ["ADMIN", "MANAGER", "TECHNICIAN"], // technician: only their assigned jobs (enforced in jobCardController)
    edit: ["ADMIN", "TECHNICIAN"],
  },
  serviceCatalog: {
    label: "Service Catalog",
    view: ["ADMIN", "MANAGER"],
    edit: ["ADMIN"],
  },
  invoicesPayments: {
    label: "Invoices & Payments",
    view: ["ADMIN", "MANAGER", "RECEPTIONIST"], // receptionist's only section, with full access
    edit: ["ADMIN", "RECEPTIONIST"],
  },
  inventory: {
    label: "Inventory",
    view: ["ADMIN", "MANAGER"],
    edit: ["ADMIN"],
  },
  opsDashboard: {
    label: "Ops Dashboard",
    view: ["ADMIN", "MANAGER"],
    edit: ["ADMIN"],
  },
  staff: {
    label: "Staff",
    view: ["ADMIN", "MANAGER"],
    edit: ["ADMIN"],
  },
  siteGallery: {
    label: "Website Gallery",
    view: ["ADMIN", "MANAGER"],
    edit: ["ADMIN"],
  },
  jobNotifications: {
    label: "Job Notifications",
    view: ["ADMIN", "MANAGER"],
    edit: ["ADMIN"],
  },
  damageTypes: {
    label: "Damage Type Catalog",
    view: ["ADMIN", "MANAGER"],
    edit: ["ADMIN"],
  },
  // The Attendance page is admin/manager only. Clocking in/out itself
  // (attendanceRoutes.ts /clock-in, /clock-out, kiosk) isn't gated by this
  // matrix, so every role can still punch in at the kiosk.
  attendance: {
    label: "Attendance",
    view: ["ADMIN", "MANAGER"], // others clock in at the kiosk
    edit: ["ADMIN"],
  },
  // Salary figures for everyone — only admin can generate/pay.
  payroll: {
    label: "Payroll",
    view: ["ADMIN", "MANAGER"], // technicians see their own pay on My Salary
    edit: ["ADMIN"],
  },
};

export function canView(role: StaffRole, section: PermissionSection): boolean {
  return PERMISSIONS[section].view.includes(role);
}

export function canEdit(role: StaffRole, section: PermissionSection): boolean {
  return PERMISSIONS[section].edit.includes(role);
}

/**
 * Where each role lands after signing in (and when it opens a page it
 * can't see): admin/manager → Customers & Vehicles, technician → their
 * Booking Job Board, receptionist → Invoices & Payments.
 */
export function staffHomePath(role: StaffRole): string {
  if (canView(role, "customersVehicles")) return "/customers";
  if (canView(role, "jobBoard")) return "/job-board";
  if (canView(role, "invoicesPayments")) return "/invoices";
  return "/";
}
