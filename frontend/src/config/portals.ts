/**
 * Entry points for the two separate portals. They never link to each other.
 *
 * The staff sign-in path comes from VITE_STAFF_PORTAL_PATH (frontend/.env)
 * so each deployment can use its own private, hard-to-guess URL. It is only
 * shared with staff and isn't linked from anywhere public. Note this only
 * hides the page: the real protection is the backend (passwords, JWT role
 * checks, and the failed-login lockout).
 */
export const STAFF_LOGIN_PATH: string = import.meta.env.VITE_STAFF_PORTAL_PATH || "/staff-portal/login";

export const CUSTOMER_LOGIN_PATH = "/portal/login";
