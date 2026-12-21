import { apiClient } from "./client";
import type { Vehicle } from "./types";

export type UsagePattern = "HIGH" | "NORMAL" | "LOW";
export type OilType = "MINERAL" | "SEMI_SYNTHETIC" | "FULLY_SYNTHETIC";
export type FullServiceStage = "WAITING" | "IN_PROGRESS" | "QUALITY_CHECK" | "READY" | "COMPLETED";

export const USAGE_OPTIONS: { value: UsagePattern; label: string; hint: string }[] = [
  { value: "HIGH", label: "Daily High Running", hint: "Every day, long distances · time limit 2 months" },
  { value: "NORMAL", label: "Normal / Regular Running", hint: "Regular use · time limit 6 months, reminder at 4" },
  { value: "LOW", label: "Weekend / Occasional Running", hint: "A few times a month · 6 months mandatory" },
];

export const OIL_TYPE_OPTIONS: { value: OilType; label: string; km: number }[] = [
  { value: "MINERAL", label: "Mineral", km: 3000 },
  { value: "SEMI_SYNTHETIC", label: "Semi-Synthetic", km: 5000 },
  { value: "FULLY_SYNTHETIC", label: "Fully Synthetic", km: 7000 },
];

export const STAGES: { value: FullServiceStage; label: string; hint: string }[] = [
  { value: "WAITING", label: "Intake & Inspection", hint: "Odometer, warning lights, usage & oil" },
  { value: "IN_PROGRESS", label: "In Progress", hint: "Service underway · mechanic notes" },
  { value: "QUALITY_CHECK", label: "Quality Check", hint: "Check work · print windshield sticker" },
  { value: "READY", label: "Ready", hint: "Ready for handover" },
  { value: "COMPLETED", label: "Completed", hint: "Handed over · report sent · reminder scheduled" },
];

export const WARNING_LIGHTS = [
  "Check Engine",
  "Oil Pressure",
  "Battery / Charging",
  "Coolant Temperature",
  "Brake System",
  "ABS",
  "Airbag",
  "Tyre Pressure (TPMS)",
  "Power Steering",
  "Traction Control",
  "Service Due",
  "Glow Plug / DPF",
];

export const COMMON_OIL_GRADES = ["0W-20", "5W-30", "5W-40", "10W-30", "10W-40", "15W-40", "20W-50"];
export const COMMON_OIL_BRANDS = ["Mobil", "Castrol", "Shell", "Caltex", "Valvoline", "Toyota Genuine", "Honda Genuine", "Laugfs", "Servo"];

export interface BookingSummary {
  id: string;
  scheduledAt: string;
  status: string;
  isWalkIn: boolean;
  services: { price: string; service: { name: string } | null; package: { name: string } | null }[];
  jobCard: {
    id: string;
    invoice: {
      id: string;
      invoiceNumber: number;
      total: string;
      status: string;
      payments: { amount: string; status: string }[];
    } | null;
  } | null;
}

export function bookingLabel(b: BookingSummary): string {
  const names = b.services.map((x) => x.service?.name ?? x.package?.name).filter(Boolean).join(", ");
  const inv = b.jobCard?.invoice;
  return [
    b.scheduledAt.slice(0, 10),
    b.isWalkIn ? "Walk-in" : "Booking",
    names || "No services",
    b.status.replace("_", " ").toLowerCase(),
    inv ? `INV-${String(inv.invoiceNumber).padStart(6, "0")}` : "no invoice yet",
  ].join(" · ");
}

export function billOf(b: BookingSummary | null | undefined) {
  const inv = b?.jobCard?.invoice;
  if (!inv) return null;
  const total = Number(inv.total);
  const paid = inv.payments.filter((p) => p.status === "VERIFIED").reduce((s, p) => s + Number(p.amount), 0);
  return { id: inv.id, number: `INV-${String(inv.invoiceNumber).padStart(6, "0")}`, total, paid, balance: Math.max(0, total - paid), status: inv.status };
}

export interface FullServiceRecord {
  id: string;
  customerId: string;
  vehicleId: string;
  bookingId: string | null;
  booking: BookingSummary | null;
  stage: FullServiceStage;
  odometerKm: number;
  usagePattern: UsagePattern;
  oilType: OilType;
  oilGrade: string;
  oilBrand: string | null;
  oilLiters: string | null;
  oilFilterReplaced: boolean;
  airFilterReplaced: boolean;
  warningLights: string[];
  dashboardPhotoUrl: string | null;
  serviceHistoryNotes: string | null;
  mechanicNotes: string | null;
  customerInstructions: string | null;
  intervalKm: number;
  timeLimitMonths: number;
  avgDailyKm: string | null;
  nextServiceKm: number;
  /** "YYYY-MM-DDT00:00:00.000Z" — a calendar date; read the first 10 chars. */
  nextServiceDate: string;
  reminderDate: string;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  stickerPrintedAt: string | null;
  reportSentAt: string | null;
  reminderSentAt: string | null;
  customer: { id: string; name: string; phone: string; email: string | null };
  vehicle: Vehicle;
  createdBy: { id: string; name: string } | null;
}

export interface ServiceCalculation {
  intervalKm: number;
  timeLimitMonths: number;
  nextServiceKm: number;
  timeDueDate: string;
  kmDueDate: string | null;
  nextServiceDate: string;
  dueBy: "TIME" | "MILEAGE";
  reminderDate: string;
  avgDailyKm: number | null;
  previousVisit: { date: string; odometerKm: number; source: "FULL_SERVICE" | "BOOKING"; daysAgo: number } | null;
  warning: string | null;
}

export interface VehicleContext {
  vehicle: Vehicle;
  customer: { id: string; name: string; phone: string; email: string | null; address: string | null };
  history: FullServiceRecord[];
  previousVisit: { date: string; odometerKm: number; source: "FULL_SERVICE" | "BOOKING" } | null;
  openRecordId: string | null;
  bookings: BookingSummary[];
}

export interface RecordInput {
  bookingId?: string | null;
  /** With no booking: the full-service catalog item to open a walk-in job for. */
  serviceId?: string;
  odometerKm: number;
  usagePattern: UsagePattern;
  oilType: OilType;
  oilGrade: string;
  oilBrand?: string | null;
  oilLiters?: number | null;
  oilFilterReplaced?: boolean;
  airFilterReplaced?: boolean;
  intervalKm?: number | null;
  warningLights?: string[];
  dashboardPhotoUrl?: string | null;
  serviceHistoryNotes?: string | null;
  mechanicNotes?: string | null;
  customerInstructions?: string | null;
}

export const dateOnly = (s: string | null | undefined) => (s ? s.slice(0, 10) : "");

export async function listRecords(params: { stage?: FullServiceStage | "ACTIVE"; search?: string } = {}) {
  const { data } = await apiClient.get<FullServiceRecord[]>("/full-service-records", { params });
  return data;
}

export async function getRecord(id: string) {
  const { data } = await apiClient.get<FullServiceRecord>(`/full-service-records/${id}`);
  return data;
}

export async function vehicleContext(vehicleId: string) {
  const { data } = await apiClient.get<VehicleContext>(`/full-service-records/vehicle/${vehicleId}/context`);
  return data;
}

export async function preview(input: {
  vehicleId: string;
  recordId?: string;
  odometerKm: number;
  usagePattern: UsagePattern;
  oilType: OilType;
  intervalKm?: number | null;
}) {
  const { data } = await apiClient.post<ServiceCalculation>("/full-service-records/preview", input);
  return data;
}

export async function createRecord(input: RecordInput & { vehicleId: string }) {
  const { data } = await apiClient.post<FullServiceRecord>("/full-service-records", input);
  return data;
}

export async function updateRecord(id: string, input: Partial<RecordInput>) {
  const { data } = await apiClient.patch<FullServiceRecord & { jobWarning?: string | null }>(`/full-service-records/${id}`, input);
  return data;
}

export async function setStage(id: string, stage: FullServiceStage, sendReport?: boolean) {
  const { data } = await apiClient.post<{ record: FullServiceRecord; reportStatus: string | null; jobWarning: string | null }>(
    `/full-service-records/${id}/stage`,
    { stage, sendReport }
  );
  return data;
}

export async function deleteRecord(id: string) {
  await apiClient.delete(`/full-service-records/${id}`);
}

export async function markStickerPrinted(id: string) {
  const { data } = await apiClient.post<FullServiceRecord>(`/full-service-records/${id}/sticker-printed`);
  return data;
}

export async function messages(id: string) {
  const { data } = await apiClient.get<{ report: string; reminder: string }>(`/full-service-records/${id}/messages`);
  return data;
}

export async function sendReport(id: string) {
  const { data } = await apiClient.post<{ status: string }>(`/full-service-records/${id}/send-report`);
  return data;
}

export async function sendReminder(id: string) {
  const { data } = await apiClient.post<{ status: string }>(`/full-service-records/${id}/send-reminder`);
  return data;
}

export async function upcomingReminders(days = 30) {
  const { data } = await apiClient.get<FullServiceRecord[]>("/full-service-records/reminders", { params: { days } });
  return data;
}

export async function uploadDashboardPhoto(file: File) {
  const form = new FormData();
  form.append("photo", file);
  const { data } = await apiClient.post<{ url: string }>("/full-service-records/upload-dashboard-photo", form, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return data.url;
}
