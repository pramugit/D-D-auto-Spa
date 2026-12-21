import axios from "axios";
import { API_URL } from "./client";

export type DemoPortal = "staff" | "customer";
export interface DemoAccount {
  role: string;
  label: string;
  description: string;
  portal: DemoPortal;
}
export interface DemoInfo {
  demo: boolean;
  business?: string;
  resetsAt?: string;
  timezone?: string;
  inventoryPin?: string;
  accounts?: DemoAccount[];
  /** RenderedBy page where visitors get access ("Continue with Google"). */
  accessPage?: string;
  /** true: anyone can open the demo (role buttons); false: only with a ticket from RenderedBy. */
  open?: boolean;
  blocked?: string;
}

let cached: Promise<DemoInfo> | null = null;

/** Live-demo details, or { demo: false } on a normal install. Fetched once per page load. */
export function getDemoInfo(): Promise<DemoInfo> {
  cached ??= axios
    .get<DemoInfo>(`${API_URL}/demo/info`)
    .then((r) => r.data)
    .catch(() => ({ demo: false }));
  return cached;
}

export type DemoSession =
  | { portal: "staff"; token: string; user: import("./types").StaffUser }
  | { portal: "customer"; token: string; customer: import("./portal").CustomerSummary };

/** Signs in as a demo role (the ticket from the RenderedBy website is needed only when the server requires one). */
export async function startDemoSession(role: string, ticket: string): Promise<DemoSession> {
  const { data } = await axios.post<DemoSession>(`${API_URL}/demo/session`, { role, ticket });
  return data;
}
