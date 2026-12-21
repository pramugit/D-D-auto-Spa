import axios from "axios";
import { API_URL } from "./client";

export type DemoPortal = "staff" | "customer";
export interface DemoAccount {
  role: string;
  label: string;
  description: string;
  email: string;
  password: string;
  portal: DemoPortal;
}
export interface DemoInfo {
  demo: boolean;
  business?: string;
  resetsAt?: string;
  timezone?: string;
  inventoryPin?: string;
  accounts?: DemoAccount[];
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
