import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { formatMoney } from "../utils/money";
import * as fs from "../api/fullServices";
import type { FullServiceRecord, FullServiceStage, OilType, ServiceCalculation, UsagePattern, VehicleContext } from "../api/fullServices";
import * as customersApi from "../api/customers";
import * as catalogApi from "../api/catalog";
import type { Customer, Service, Vehicle, VehicleType } from "../api/types";
import { apiErrorMessage, resolveMediaUrl } from "../api/client";
import { downloadServiceReport } from "./serviceReportDocument";
import { EmailField, NameField, PhoneField, PlateNumberField, VehicleModelField } from "./FormFields";
import { VEHICLE_TYPES, vehicleTypeLabel } from "../config/vehicleTypes";
import { useAuth } from "../hooks/useAuth";
import { canEdit } from "../config/permissions";
import { BRAND } from "../config/brand";

const inputCls =
  "w-full rounded-md border border-neutral-700 bg-black px-3 py-2 text-sm text-white focus:border-red-600 focus:outline-none disabled:opacity-60";
const labelCls = "mb-1 block text-xs font-medium text-neutral-400";
const km = (n: number | null | undefined) => (n == null ? "—" : `${n.toLocaleString("en-US")} km`);

function stageLabel(s: FullServiceStage) {
  return fs.STAGES.find((x) => x.value === s)?.label ?? s;
}

function StageBadge({ stage }: { stage: FullServiceStage }) {
  const color: Record<FullServiceStage, string> = {
    WAITING: "bg-amber-950 text-amber-300 ring-amber-900",
    IN_PROGRESS: "bg-sky-950 text-sky-300 ring-sky-900",
    QUALITY_CHECK: "bg-violet-950 text-violet-300 ring-violet-900",
    READY: "bg-emerald-950 text-emerald-300 ring-emerald-900",
    COMPLETED: "bg-neutral-800 text-neutral-300 ring-neutral-700",
  };
  return <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ${color[stage]}`}>{stageLabel(stage)}</span>;
}

function Section({ letter, title, children }: { letter: string; title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border border-neutral-800 bg-neutral-900 p-4">
      <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-white">
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-red-600 text-xs">{letter}</span>
        {title}
      </h3>
      {children}
    </section>
  );
}

// ─────────────────────────────────────────────────────────────
// Windshield sticker (printed at Quality Check)
// ─────────────────────────────────────────────────────────────

export function printSticker(r: FullServiceRecord) {
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
  const oilType = fs.OIL_TYPE_OPTIONS.find((o) => o.value === r.oilType)?.label ?? r.oilType;
  const oil = [r.oilBrand, r.oilGrade].filter(Boolean).join(" ");
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>Service sticker ${esc(r.vehicle.plateNumber)}</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Jost:ital,wght@0,100..900;1,100..900&display=swap">
<style>
  @page { size: 80mm 60mm; margin: 0; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: "Jost", "Segoe UI", Arial, Helvetica, sans-serif; font-weight: 300; font-feature-settings: "lnum" 1; color: #000; }
  .s { width: 80mm; height: 60mm; padding: 3mm 4mm; border: 0.6mm solid #000; display: flex; flex-direction: column; }
  .h { display: flex; justify-content: space-between; align-items: baseline; border-bottom: 0.4mm solid #000; padding-bottom: 1mm; }
  .brand { font-weight: 800; font-size: 11pt; letter-spacing: .3px; }
  .plate { font-weight: 700; font-size: 10pt; }
  .row { display: flex; justify-content: space-between; font-size: 8.5pt; margin-top: 1mm; }
  .next { margin-top: 1.5mm; background: #000; color: #fff; padding: 1.5mm 2mm; text-align: center; }
  .next .k { font-size: 15pt; font-weight: 800; }
  .next .d { font-size: 10pt; font-weight: 700; }
  .foot { margin-top: auto; text-align: center; font-size: 7pt; }
  @media screen { body { padding: 10mm; background: #eee; } .s { background: #fff; } }
</style></head><body>
<div class="s">
  <div class="h"><span class="brand">${esc(BRAND.name.toUpperCase())}</span><span class="plate">${esc(r.vehicle.plateNumber)}</span></div>
  <div class="row"><span>Service date</span><b>${esc(fs.dateOnly(r.completedAt ?? r.createdAt))}</b></div>
  <div class="row"><span>Current mileage</span><b>${esc(km(r.odometerKm))}</b></div>
  <div class="row"><span>Oil</span><b>${esc(oil)} · ${esc(oilType)}</b></div>
  <div class="next">
    <div style="font-size:7.5pt">NEXT SERVICE</div>
    <div class="k">${esc(km(r.nextServiceKm))}</div>
    <div class="d">or ${esc(fs.dateOnly(r.nextServiceDate))}</div>
  </div>
  <div class="foot">Whichever comes first</div>
</div>
<script>window.onload = () => { window.print(); };</script>
</body></html>`;
  const w = window.open("", "_blank", "width=480,height=420");
  if (!w) return false;
  w.document.open();
  w.document.write(html);
  w.document.close();
  return true;
}

// ─────────────────────────────────────────────────────────────
// Customer / vehicle picker (registered customers, auto-fill)
// ─────────────────────────────────────────────────────────────

/**
 * Walk-in registration: a new customer and their vehicle (or, with
 * `existing`, just a vehicle for a customer who has none yet).
 */
function RegisterCustomerForm({
  existing,
  onDone,
  onCancel,
}: {
  existing?: Customer;
  onDone: (c: Customer, v: Vehicle) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [plate, setPlate] = useState("");
  const [make, setMake] = useState("");
  const [model, setModel] = useState("");
  const [year, setYear] = useState(new Date().getFullYear());
  const [color, setColor] = useState("");
  const [vehicleType, setVehicleType] = useState<VehicleType>("SEDAN");
  // If the customer saves but the vehicle doesn't (e.g. duplicate plate),
  // a retry only creates the vehicle instead of a duplicate customer.
  const [savedCustomer, setSavedCustomer] = useState<Customer | null>(existing ?? null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit() {
    setError(null);
    if ((!savedCustomer && (!name.trim() || !phone.trim())) || !plate.trim() || !make.trim() || !model.trim()) {
      setError(
        savedCustomer
          ? "Fill in the vehicle's plate number, make and model"
          : "Fill in the customer's name, phone, and the vehicle's plate number, make and model"
      );
      return;
    }
    setSaving(true);
    try {
      let customer = savedCustomer;
      if (!customer) {
        customer = await customersApi.createCustomer({ name, phone, email: email || undefined });
        setSavedCustomer(customer);
      }
      const vehicle = await customersApi.createVehicle(customer.id, {
        make,
        model,
        year,
        plateNumber: plate,
        color: color || undefined,
        vehicleType,
      });
      onDone(customer, vehicle);
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-3 rounded-md bg-black p-3 ring-1 ring-neutral-800">
      <div className="flex items-center justify-between">
        <div className="text-xs font-semibold uppercase text-neutral-500">
          {existing ? `Add a vehicle for ${existing.name}` : "Register new customer"}
        </div>
        <button type="button" onClick={onCancel} className="text-xs text-red-400 hover:underline">
          {existing ? "Cancel" : "Pick an existing customer instead"}
        </button>
      </div>
      {!existing &&
        (savedCustomer ? (
          <p className="text-xs text-neutral-400">
            Customer <span className="text-white">{savedCustomer.name}</span> saved — finish the vehicle details below.
          </p>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <NameField label="Customer name" required value={name} onChange={setName} />
              <PhoneField label="Phone (WhatsApp)" required value={phone} onChange={setPhone} />
            </div>
            <EmailField label="Email (optional)" value={email} onChange={setEmail} />
            <div className="border-t border-neutral-800 pt-3 text-xs font-semibold uppercase text-neutral-500">Vehicle details</div>
          </>
        ))}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <PlateNumberField label="Plate number" required value={plate} onChange={setPlate} />
        <NameField label="Make" required value={make} onChange={setMake} />
        <VehicleModelField label="Model" required value={model} onChange={setModel} />
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div>
          <label className={labelCls}>Year</label>
          <input type="number" min={1900} max={2100} value={year} onChange={(e) => setYear(Number(e.target.value))} className={inputCls} />
        </div>
        <div>
          <label className={labelCls}>Color (optional)</label>
          <input value={color} onChange={(e) => setColor(e.target.value)} className={inputCls} />
        </div>
        <div>
          <label className={labelCls}>Vehicle type</label>
          <select value={vehicleType} onChange={(e) => setVehicleType(e.target.value as VehicleType)} className={inputCls}>
            {VEHICLE_TYPES.map((t) => (
              <option key={t} value={t}>
                {vehicleTypeLabel(t)}
              </option>
            ))}
          </select>
        </div>
      </div>
      {error && <p className="text-sm text-red-400">{error}</p>}
      <div className="flex justify-end">
        <button
          type="button"
          onClick={submit}
          disabled={saving}
          className="rounded-md bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-60"
        >
          {saving ? "Saving…" : existing || savedCustomer ? "Add vehicle & continue" : "Register & continue"}
        </button>
      </div>
    </div>
  );
}

function CustomerVehiclePicker({ onPick }: { onPick: (c: Customer, v: Vehicle) => void }) {
  const { user } = useAuth();
  // Same rule as the backend's customer/vehicle create routes.
  const canRegister = !!user && (canEdit(user.role, "customersVehicles") || canEdit(user.role, "jobBoard"));
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(false);
  const [chosen, setChosen] = useState<Customer | null>(null);
  const [registering, setRegistering] = useState(false);

  useEffect(() => {
    if (chosen || q.trim().length < 2) {
      setResults([]);
      return;
    }
    setLoading(true);
    const t = setTimeout(async () => {
      try {
        setResults((await customersApi.listCustomers(q.trim())).slice(0, 8));
      } catch {
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, 300);
    return () => clearTimeout(t);
  }, [q, chosen]);

  function choose(c: Customer) {
    setChosen(c);
    const vs = c.vehicles ?? [];
    if (vs.length === 1) onPick(c, vs[0]);
  }

  if (registering) {
    return (
      <RegisterCustomerForm
        existing={chosen ?? undefined}
        onDone={(c, v) => {
          setRegistering(false);
          onPick(c, v);
        }}
        onCancel={() => setRegistering(false)}
      />
    );
  }

  if (chosen) {
    const vs = chosen.vehicles ?? [];
    return (
      <div className="space-y-2">
        <div className="flex items-center justify-between rounded-md bg-black px-3 py-2 ring-1 ring-neutral-800">
          <div className="text-sm text-white">
            {chosen.name} <span className="text-neutral-500">· {chosen.phone}</span>
          </div>
          <button type="button" onClick={() => { setChosen(null); setQ(""); }} className="text-xs text-red-400 hover:underline">
            Change
          </button>
        </div>
        {vs.length === 0 && (
          <p className="text-xs text-amber-400">
            This customer has no vehicles yet.{" "}
            {canRegister ? (
              <button type="button" onClick={() => setRegistering(true)} className="font-medium text-red-400 hover:underline">
                + Add a vehicle
              </button>
            ) : (
              "Ask an admin to add one on the Customers page."
            )}
          </p>
        )}
        {vs.length > 1 && (
          <div className="grid gap-2 sm:grid-cols-2">
            {vs.map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => onPick(chosen, v)}
                className="rounded-md border border-neutral-700 bg-black p-2 text-left text-sm hover:border-red-600"
              >
                <div className="font-medium text-white">{v.plateNumber}</div>
                <div className="text-xs text-neutral-400">
                  {v.make} {v.model} {v.year}
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="relative">
      {canRegister && (
        <div className="mb-2 flex justify-end">
          <button type="button" onClick={() => setRegistering(true)} className="text-xs font-medium text-red-500 hover:underline">
            + Register new customer
          </button>
        </div>
      )}
      <input
        autoFocus
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search registered customer by name, phone or plate number…"
        className={inputCls}
      />
      {(results.length > 0 || loading) && (
        <div className="absolute z-20 mt-1 w-full overflow-hidden rounded-md border border-neutral-700 bg-neutral-950 shadow-xl">
          {loading && <div className="px-3 py-2 text-xs text-neutral-500">Searching…</div>}
          {results.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => choose(c)}
              className="block w-full border-b border-neutral-900 px-3 py-2 text-left hover:bg-neutral-900"
            >
              <div className="text-sm text-white">
                {c.name} <span className="text-neutral-500">· {c.phone}</span>
              </div>
              <div className="text-xs text-neutral-500">
                {(c.vehicles ?? []).map((v) => `${v.plateNumber} (${v.make} ${v.model})`).join(", ") || "No vehicles"}
              </div>
            </button>
          ))}
        </div>
      )}
      {!loading && q.trim().length >= 2 && results.length === 0 && (
        <p className="mt-1 text-xs text-neutral-500">
          No registered customer matches “{q}”.
          {canRegister && (
            <>
              {" "}
              <button type="button" onClick={() => setRegistering(true)} className="font-medium text-red-400 hover:underline">
                Register them now
              </button>
            </>
          )}
        </p>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Intake / edit form
// ─────────────────────────────────────────────────────────────

/** Booking select value meaning "open a new walk-in job for this service". */
const NEW_JOB = "__new__";

interface FormState {
  bookingId: string;
  serviceId: string;
  odometerKm: string;
  usagePattern: UsagePattern | "";
  oilType: OilType;
  oilGrade: string;
  oilBrand: string;
  oilLiters: string;
  oilFilterReplaced: boolean;
  airFilterReplaced: boolean;
  intervalKm: string;
  warningLights: string[];
  dashboardPhotoUrl: string | null;
  serviceHistoryNotes: string;
  mechanicNotes: string;
  customerInstructions: string;
}

const emptyForm: FormState = {
  bookingId: "",
  serviceId: "",
  odometerKm: "",
  usagePattern: "",
  oilType: "SEMI_SYNTHETIC",
  oilGrade: "",
  oilBrand: "",
  oilLiters: "",
  oilFilterReplaced: true,
  airFilterReplaced: false,
  intervalKm: "",
  warningLights: [],
  dashboardPhotoUrl: null,
  serviceHistoryNotes: "",
  mechanicNotes: "",
  customerInstructions: "",
};

function fromRecord(r: FullServiceRecord): FormState {
  const defaultKm = fs.OIL_TYPE_OPTIONS.find((o) => o.value === r.oilType)?.km;
  return {
    bookingId: r.bookingId ?? "",
    serviceId: "",
    odometerKm: String(r.odometerKm),
    usagePattern: r.usagePattern,
    oilType: r.oilType,
    oilGrade: r.oilGrade,
    oilBrand: r.oilBrand ?? "",
    oilLiters: r.oilLiters ? String(Number(r.oilLiters)) : "",
    oilFilterReplaced: r.oilFilterReplaced,
    airFilterReplaced: r.airFilterReplaced,
    intervalKm: r.intervalKm === defaultKm ? "" : String(r.intervalKm),
    warningLights: r.warningLights,
    dashboardPhotoUrl: r.dashboardPhotoUrl,
    serviceHistoryNotes: r.serviceHistoryNotes ?? "",
    mechanicNotes: r.mechanicNotes ?? "",
    customerInstructions: r.customerInstructions ?? "",
  };
}

function toInput(f: FormState): fs.RecordInput {
  const nullIfEmpty = (s: string) => (s.trim() ? s.trim() : null);
  return {
    bookingId: f.bookingId && f.bookingId !== NEW_JOB ? f.bookingId : null,
    ...(f.bookingId === NEW_JOB && f.serviceId ? { serviceId: f.serviceId } : {}),
    odometerKm: Number(f.odometerKm),
    usagePattern: f.usagePattern as UsagePattern,
    oilType: f.oilType,
    oilGrade: f.oilGrade.trim().toUpperCase(),
    oilBrand: nullIfEmpty(f.oilBrand),
    oilLiters: f.oilLiters.trim() ? Number(f.oilLiters) : null,
    oilFilterReplaced: f.oilFilterReplaced,
    airFilterReplaced: f.airFilterReplaced,
    intervalKm: f.intervalKm.trim() ? Number(f.intervalKm) : null,
    warningLights: f.warningLights,
    dashboardPhotoUrl: f.dashboardPhotoUrl,
    serviceHistoryNotes: nullIfEmpty(f.serviceHistoryNotes),
    mechanicNotes: nullIfEmpty(f.mechanicNotes),
    customerInstructions: nullIfEmpty(f.customerInstructions),
  };
}

function historySummary(h: FullServiceRecord[]): string {
  return h
    .filter((r) => r.stage === "COMPLETED")
    .slice(0, 3)
    .map((r) => {
      const parts = [`${fs.dateOnly(r.completedAt ?? r.createdAt)} @ ${km(r.odometerKm)}: ${[r.oilBrand, r.oilGrade].filter(Boolean).join(" ")}`];
      if (r.mechanicNotes) parts.push(`Note: ${r.mechanicNotes}`);
      return parts.join(" — ");
    })
    .join(" | ");
}

function ServiceForm({
  record,
  onSaved,
  onCancel,
  onOpenExisting,
}: {
  record?: FullServiceRecord;
  onSaved: (r: FullServiceRecord) => void;
  onCancel?: () => void;
  onOpenExisting?: (id: string) => void;
}) {
  const [vehicle, setVehicle] = useState<Vehicle | null>(record?.vehicle ?? null);
  const [ctx, setCtx] = useState<VehicleContext | null>(null);
  const [f, setF] = useState<FormState>(record ? fromRecord(record) : emptyForm);
  const [calc, setCalc] = useState<ServiceCalculation | null>(null);
  const [calcError, setCalcError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const locked = record?.stage === "COMPLETED";
  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setF((p) => ({ ...p, [k]: v }));
  const [catalog, setCatalog] = useState<Service[]>([]);

  // Full-service catalog items: what a new walk-in job for this service is billed as.
  useEffect(() => {
    catalogApi
      .listServices()
      .then((s) => setCatalog(s.filter((x) => x.isFullService && x.active)))
      .catch(() => {});
  }, []);
  const priceFor = (s: Service) => (vehicle ? s.pricing.find((p) => p.vehicleType === vehicle.vehicleType) : undefined);
  const jobServices = catalog.filter((s) => priceFor(s));

  // Load the vehicle's context (customer details, last odometer, history).
  useEffect(() => {
    if (!vehicle) return;
    let alive = true;
    fs.vehicleContext(vehicle.id)
      .then((c) => {
        if (!alive) return;
        setCtx(c);
        if (!record) {
          // New intake: pre-fill from the last full service on this vehicle.
          const last = c.history.find((h) => h.stage === "COMPLETED");
          // Exactly one open booking/job for this car today? Link it.
          const open = c.bookings.filter((b) => b.status !== "COMPLETED");
          setF((p) => ({
            ...p,
            bookingId: p.bookingId || (open.length === 1 ? open[0].id : open.length === 0 ? NEW_JOB : ""),
            usagePattern: last?.usagePattern ?? p.usagePattern,
            oilType: last?.oilType ?? p.oilType,
            oilGrade: last?.oilGrade ?? p.oilGrade,
            oilBrand: last?.oilBrand ?? p.oilBrand,
            oilLiters: last?.oilLiters ? String(Number(last.oilLiters)) : p.oilLiters,
            serviceHistoryNotes: p.serviceHistoryNotes || historySummary(c.history),
          }));
        }
      })
      .catch((err) => alive && setError(apiErrorMessage(err)));
    return () => {
      alive = false;
    };
  }, [vehicle, record]);

  // Live "whichever comes first" calculation.
  const odo = Number(f.odometerKm);
  const intervalNum = f.intervalKm.trim() ? Number(f.intervalKm) : null;
  useEffect(() => {
    setCalcError(null);
    if (!vehicle || !f.odometerKm || !Number.isInteger(odo) || odo < 0 || !f.usagePattern) {
      setCalc(null);
      return;
    }
    if (intervalNum !== null && (!Number.isInteger(intervalNum) || intervalNum < 500)) {
      setCalc(null);
      return;
    }
    const t = setTimeout(async () => {
      try {
        setCalc(
          await fs.preview({
            vehicleId: vehicle.id,
            recordId: record?.id,
            odometerKm: odo,
            usagePattern: f.usagePattern as UsagePattern,
            oilType: f.oilType,
            intervalKm: intervalNum,
          })
        );
      } catch (err) {
        setCalcError(apiErrorMessage(err));
      }
    }, 350);
    return () => clearTimeout(t);
  }, [vehicle, record?.id, f.odometerKm, odo, f.usagePattern, f.oilType, intervalNum]);

  async function uploadPhoto(file: File) {
    setUploading(true);
    setError(null);
    try {
      set("dashboardPhotoUrl", await fs.uploadDashboardPhoto(file));
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setUploading(false);
    }
  }

  function validate(): string | null {
    if (!vehicle) return "Pick a registered customer and vehicle first.";
    if (!f.odometerKm || !Number.isInteger(odo) || odo < 0) return "Enter the current odometer reading (whole km).";
    if (!f.usagePattern) return "Select the usage pattern.";
    if (!f.oilGrade.trim()) return "Enter the engine oil grade (e.g. 10W-40).";
    if (f.oilLiters && !(Number(f.oilLiters) > 0)) return "Oil liters must be a number above 0.";
    if (f.bookingId === NEW_JOB && !f.serviceId) return "Pick which full service to bill, or choose an existing booking / job.";
    return null;
  }

  async function save() {
    const v = validate();
    if (v) {
      setError(v);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const input = toInput(f);
      const saved = record ? await fs.updateRecord(record.id, locked ? notesOnly(input) : input) : await fs.createRecord({ vehicleId: vehicle!.id, ...input });
      if ("jobWarning" in saved && saved.jobWarning) alert(`Saved. ${saved.jobWarning}`);
      onSaved(saved);
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  const customer = ctx?.customer ?? record?.customer;
  const lastOdo = ctx?.previousVisit?.odometerKm ?? null;
  const defaultKm = fs.OIL_TYPE_OPTIONS.find((o) => o.value === f.oilType)!.km;
  const openElsewhere = !record && ctx?.openRecordId;
  // The record's own booking may be older than the "linkable" window.
  const bookingOptions = [
    ...(record?.booking && !ctx?.bookings.some((b) => b.id === record.booking!.id) ? [record.booking] : []),
    ...(ctx?.bookings ?? []),
  ];
  const selectedBooking = bookingOptions.find((b) => b.id === f.bookingId) ?? null;

  return (
    <div className="space-y-4">
      <Section letter="A" title="Vehicle & Usage Profile">
        {!record && !vehicle && (
          <CustomerVehiclePicker
            onPick={(_c, v) => {
              setVehicle(v);
              setF(emptyForm);
              setCtx(null);
            }}
          />
        )}
        {vehicle && (
          <div className="space-y-4">
            <div className="grid gap-3 rounded-md bg-black p-3 text-sm ring-1 ring-neutral-800 sm:grid-cols-2 lg:grid-cols-4">
              <Info label="Customer" value={customer?.name} />
              <Info label="Phone (WhatsApp)" value={customer?.phone} />
              <Info label="Vehicle" value={`${vehicle.make} ${vehicle.model} ${vehicle.year}${vehicle.color ? ` · ${vehicle.color}` : ""}`} />
              <Info label="Plate" value={vehicle.plateNumber} />
              <Info label="Last recorded odometer" value={lastOdo != null ? `${km(lastOdo)} (${fs.dateOnly(ctx?.previousVisit?.date)})` : "No previous reading"} />
              <Info label="Full services on record" value={ctx ? String(ctx.history.filter((h) => h.stage === "COMPLETED").length) : "…"} />
              {!record && (
                <div className="flex items-end sm:col-span-2 sm:justify-end">
                  <button type="button" onClick={() => { setVehicle(null); setCtx(null); setF(emptyForm); }} className="text-xs text-red-400 hover:underline">
                    Change customer / vehicle
                  </button>
                </div>
              )}
            </div>

            {openElsewhere && (
              <div className="flex items-center justify-between rounded-md bg-amber-950 px-3 py-2 text-sm text-amber-200 ring-1 ring-amber-900">
                <span>{vehicle.plateNumber} already has a full service in progress.</span>
                <button type="button" onClick={() => onOpenExisting?.(ctx!.openRecordId!)} className="font-medium underline">
                  Open it
                </button>
              </div>
            )}

            <div>
              <label className={labelCls}>Booking / job (its invoice is the bill in the WhatsApp report)</label>
              <select value={f.bookingId} disabled={locked && !!record?.bookingId} onChange={(e) => set("bookingId", e.target.value)} className={inputCls}>
                {!record?.bookingId && !locked && <option value={NEW_JOB}>+ Open a new walk-in job for this service (recommended)</option>}
                {bookingOptions.map((b) => (
                  <option key={b.id} value={b.id}>
                    {fs.bookingLabel(b)}
                  </option>
                ))}
                <option value="">— Not linked (report goes without a bill) —</option>
              </select>
              {f.bookingId === NEW_JOB && (
                <div className="mt-2">
                  <label className={labelCls}>Full service to bill *</label>
                  <select value={f.serviceId} onChange={(e) => set("serviceId", e.target.value)} className={inputCls}>
                    <option value="">— Select —</option>
                    {jobServices.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} · {formatMoney(priceFor(s)!.price)}
                      </option>
                    ))}
                  </select>
                  {catalog.length > 0 && jobServices.length === 0 && (
                    <p className="mt-1 text-xs text-amber-400">No full service in the catalog has a price for this vehicle type. Add one under the Service Catalog tab.</p>
                  )}
                  {catalog.length === 0 && (
                    <p className="mt-1 text-xs text-amber-400">The full-service catalog is empty. Add a service under the Service Catalog tab first.</p>
                  )}
                  <p className="mt-1 text-xs text-neutral-500">
                    The job is created and linked when you save. It moves along with this service, and its invoice is made automatically at Quality Check.
                  </p>
                </div>
              )}
              {selectedBooking && !selectedBooking.jobCard?.invoice && (
                <p className="mt-1 text-xs text-neutral-500">The invoice is made automatically when this service reaches Quality Check.</p>
              )}
            </div>

            <div className="grid gap-4 md:grid-cols-3">
              <div>
                <label className={labelCls}>Current Odometer Reading (km) *</label>
                <input
                  inputMode="numeric"
                  value={f.odometerKm}
                  disabled={locked}
                  onChange={(e) => set("odometerKm", e.target.value.replace(/[^\d]/g, ""))}
                  placeholder={lastOdo != null ? `Last: ${lastOdo}` : "e.g. 40000"}
                  className={inputCls}
                />
                {f.odometerKm && Number.isInteger(odo) && <p className="mt-1 text-xs text-neutral-500">{km(odo)}</p>}
              </div>
              <div className="md:col-span-2">
                <label className={labelCls}>Usage Pattern *</label>
                <div className="grid gap-2 sm:grid-cols-3">
                  {fs.USAGE_OPTIONS.map((u) => (
                    <button
                      key={u.value}
                      type="button"
                      disabled={locked}
                      onClick={() => set("usagePattern", u.value)}
                      className={`rounded-md border p-2 text-left transition disabled:opacity-60 ${
                        f.usagePattern === u.value ? "border-red-600 bg-red-950/40" : "border-neutral-700 bg-black hover:border-neutral-500"
                      }`}
                    >
                      <div className="text-sm font-medium text-white">{u.label}</div>
                      <div className="text-[11px] text-neutral-400">{u.hint}</div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </Section>

      {vehicle && (
        <>
          <Section letter="B" title="Oil & Filter Details">
            <div className="grid gap-4 md:grid-cols-4">
              <div>
                <label className={labelCls}>Engine Oil Type *</label>
                <select value={f.oilType} disabled={locked} onChange={(e) => setF((p) => ({ ...p, oilType: e.target.value as OilType, intervalKm: "" }))} className={inputCls}>
                  {fs.OIL_TYPE_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label} ({o.km.toLocaleString()} km)
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelCls}>Engine Oil Grade *</label>
                <input list="fs-grades" value={f.oilGrade} disabled={locked} onChange={(e) => set("oilGrade", e.target.value)} placeholder="10W-40" className={inputCls} />
                <datalist id="fs-grades">{fs.COMMON_OIL_GRADES.map((g) => <option key={g} value={g} />)}</datalist>
              </div>
              <div>
                <label className={labelCls}>Oil Brand</label>
                <input list="fs-brands" value={f.oilBrand} disabled={locked} onChange={(e) => set("oilBrand", e.target.value)} placeholder="Mobil" className={inputCls} />
                <datalist id="fs-brands">{fs.COMMON_OIL_BRANDS.map((g) => <option key={g} value={g} />)}</datalist>
              </div>
              <div>
                <label className={labelCls}>Liters</label>
                <input inputMode="decimal" value={f.oilLiters} disabled={locked} onChange={(e) => set("oilLiters", e.target.value.replace(/[^\d.]/g, ""))} placeholder="4" className={inputCls} />
              </div>
            </div>
            <div className="mt-4 flex flex-wrap items-end gap-6">
              <label className="flex items-center gap-2 text-sm text-neutral-200">
                <input type="checkbox" disabled={locked} checked={f.oilFilterReplaced} onChange={(e) => set("oilFilterReplaced", e.target.checked)} className="accent-red-600" />
                Oil filter replaced
              </label>
              <label className="flex items-center gap-2 text-sm text-neutral-200">
                <input type="checkbox" disabled={locked} checked={f.airFilterReplaced} onChange={(e) => set("airFilterReplaced", e.target.checked)} className="accent-red-600" />
                Air filter replaced
              </label>
              <div className="w-48">
                <label className={labelCls}>Service interval (km)</label>
                <input inputMode="numeric" value={f.intervalKm} disabled={locked} onChange={(e) => set("intervalKm", e.target.value.replace(/[^\d]/g, ""))} placeholder={`${defaultKm} (default)`} className={inputCls} />
              </div>
            </div>
          </Section>

          <CalculationPanel calc={calc} error={calcError} usage={f.usagePattern} />

          <Section letter="C" title="Technical Check & Notes">
            <label className={labelCls}>Dashboard Warning Lights</label>
            <div className="flex flex-wrap gap-2">
              {fs.WARNING_LIGHTS.map((w) => {
                const on = f.warningLights.includes(w);
                return (
                  <button
                    key={w}
                    type="button"
                    disabled={locked}
                    onClick={() => set("warningLights", on ? f.warningLights.filter((x) => x !== w) : [...f.warningLights, w])}
                    className={`rounded-full px-3 py-1 text-xs ring-1 transition disabled:opacity-60 ${
                      on ? "bg-amber-500 text-black ring-amber-400" : "bg-black text-neutral-300 ring-neutral-700 hover:ring-neutral-500"
                    }`}
                  >
                    {on ? "⚠ " : ""}
                    {w}
                  </button>
                );
              })}
            </div>
            {f.warningLights.length === 0 && <p className="mt-1 text-xs text-emerald-400">No warning lights on.</p>}

            <div className="mt-4 flex flex-wrap items-center gap-3">
              <input ref={fileRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => e.target.files?.[0] && uploadPhoto(e.target.files[0])} />
              {!locked && (
                <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading} className="rounded-md border border-neutral-700 px-3 py-1.5 text-xs text-neutral-200 hover:border-red-600 disabled:opacity-50">
                  {uploading ? "Uploading…" : f.dashboardPhotoUrl ? "Replace dashboard photo" : "📷 Dashboard photo (odometer & lights)"}
                </button>
              )}
              {f.dashboardPhotoUrl && (
                <a href={resolveMediaUrl(f.dashboardPhotoUrl)} target="_blank" rel="noreferrer">
                  <img src={resolveMediaUrl(f.dashboardPhotoUrl)} alt="Dashboard" className="h-16 rounded ring-1 ring-neutral-700" />
                </a>
              )}
            </div>

            <div className="mt-4 grid gap-4 md:grid-cols-3">
              <div>
                <label className={labelCls}>Service History / Previous Notes</label>
                <textarea rows={4} value={f.serviceHistoryNotes} disabled={locked} onChange={(e) => set("serviceHistoryNotes", e.target.value)} placeholder="Previous services, parts replaced…" className={inputCls} />
              </div>
              <div>
                <label className={labelCls}>Mechanic Notes</label>
                <textarea rows={4} value={f.mechanicNotes} onChange={(e) => set("mechanicNotes", e.target.value)} placeholder="e.g. Wiper blades worn, brake fluid low. Check rear brake pads next visit." className={inputCls} />
              </div>
              <div>
                <label className={labelCls}>Customer Special Instructions</label>
                <textarea rows={4} value={f.customerInstructions} disabled={locked} onChange={(e) => set("customerInstructions", e.target.value)} placeholder="What the customer asked for…" className={inputCls} />
              </div>
            </div>
          </Section>

          {ctx && ctx.history.filter((h) => h.id !== record?.id).length > 0 && <HistoryTable rows={ctx.history.filter((h) => h.id !== record?.id)} />}
        </>
      )}

      {error && <div className="rounded-md bg-red-950 px-3 py-2 text-sm text-red-300 ring-1 ring-red-900">{error}</div>}

      {vehicle && !openElsewhere && (
        <div className="flex justify-end gap-2">
          {onCancel && (
            <button type="button" onClick={onCancel} className="rounded-md px-4 py-2 text-sm text-neutral-300 hover:bg-neutral-800">
              Cancel
            </button>
          )}
          <button type="button" onClick={save} disabled={saving} className="rounded-md bg-red-600 px-5 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50">
            {saving ? "Saving…" : record ? (locked ? "Save mechanic notes" : "Save changes") : "Start full service (Intake)"}
          </button>
        </div>
      )}
    </div>
  );
}

function notesOnly(i: fs.RecordInput): Partial<fs.RecordInput> {
  return { mechanicNotes: i.mechanicNotes, bookingId: i.bookingId };
}

function BillPanel({ record }: { record: FullServiceRecord }) {
  const b = record.booking;
  const bill = fs.billOf(b);
  const jobLink = b?.jobCard ? (b.isWalkIn ? "/daily-jobs" : `/job-board/${b.jobCard.id}`) : null;
  return (
    <div className="mt-4 rounded-md bg-black p-3 text-sm ring-1 ring-neutral-800">
      <div className="mb-1 text-[11px] uppercase tracking-wide text-neutral-500">Bill</div>
      {!b && (
        <div className="text-neutral-400">
          No job linked, so there's no invoice and the report goes without a bill. In section A below, choose “Open a new walk-in job” or pick an existing booking, then save.
        </div>
      )}
      {b && (
        <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
          <span className="text-neutral-300">{fs.bookingLabel(b)}</span>
          {bill ? (
            <>
              <Link to={`/invoices/${bill.id}`} className="font-medium text-white hover:underline">
                {bill.number}
              </Link>
              <span className="text-white">{formatMoney(bill.total)}</span>
              {bill.balance <= 0 ? (
                <span className="text-emerald-400">Paid</span>
              ) : (
                <>
                  <span className="text-amber-400">
                    Balance due {formatMoney(bill.balance)}
                    {bill.paid > 0 ? ` (paid ${formatMoney(bill.paid)})` : ""}
                  </span>
                  <Link to={`/invoices/${bill.id}`} className="rounded-md bg-red-600 px-3 py-1 text-xs font-medium text-white hover:bg-red-700">
                    Take payment →
                  </Link>
                </>
              )}
            </>
          ) : (
            <span className="text-neutral-400">
              The invoice is made automatically when this service moves to Quality Check.
              {jobLink && (
                <>
                  {" "}
                  <Link to={jobLink} className="underline">
                    Open the job
                  </Link>
                </>
              )}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

function Info({ label, value }: { label: string; value?: string | null }) {
  return (
    <div>
      <div className="text-[11px] uppercase tracking-wide text-neutral-500">{label}</div>
      <div className="text-white">{value || "—"}</div>
    </div>
  );
}

function CalculationPanel({ calc, error, usage }: { calc: ServiceCalculation | null; error: string | null; usage: UsagePattern | "" }) {
  return (
    <section className="rounded-lg border border-red-900/60 bg-gradient-to-br from-red-950/40 to-neutral-950 p-4">
      <h3 className="mb-1 text-sm font-semibold text-white">Next Service — whichever comes first</h3>
      <p className="mb-3 text-xs text-neutral-400">Auto-calculated from the odometer, oil type and usage pattern.</p>
      {error && <p className="text-sm text-red-300">{error}</p>}
      {!calc && !error && <p className="text-sm text-neutral-500">Enter the odometer reading and pick a usage pattern to calculate.</p>}
      {calc && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Next service mileage" value={km(calc.nextServiceKm)} sub={`+${calc.intervalKm.toLocaleString()} km interval`} />
            <Stat
              label="Next service date"
              value={calc.nextServiceDate}
              sub={calc.dueBy === "MILEAGE" ? "Predicted from daily km" : `${calc.timeLimitMonths}-month time limit`}
              highlight
            />
            <Stat label="WhatsApp reminder" value={calc.reminderDate} sub={usage === "HIGH" ? "45-day check-in" : usage === "NORMAL" ? "4-month check-in" : "2 weeks before due"} />
            <Stat
              label="Average daily km"
              value={calc.avgDailyKm != null ? `${calc.avgDailyKm} km/day` : "—"}
              sub={calc.previousVisit ? `vs ${km(calc.previousVisit.odometerKm)}, ${calc.previousVisit.daysAgo} days ago` : "Calculated from 2nd visit"}
            />
          </div>
          {calc.kmDueDate && (
            <p className="mt-3 text-xs text-neutral-400">
              Time limit reached {calc.timeDueDate} · km target predicted {calc.kmDueDate} → due <b className="text-white">{calc.nextServiceDate}</b>.
            </p>
          )}
          {calc.warning && <p className="mt-3 rounded bg-amber-950 px-3 py-2 text-xs text-amber-200 ring-1 ring-amber-900">⚠ {calc.warning}</p>}
        </>
      )}
    </section>
  );
}

function Stat({ label, value, sub, highlight }: { label: string; value: string; sub?: string; highlight?: boolean }) {
  return (
    <div className={`rounded-md p-3 ring-1 ${highlight ? "bg-red-600/15 ring-red-700" : "bg-black ring-neutral-800"}`}>
      <div className="text-[11px] uppercase tracking-wide text-neutral-500">{label}</div>
      <div className="text-lg font-semibold text-white">{value}</div>
      {sub && <div className="text-[11px] text-neutral-400">{sub}</div>}
    </div>
  );
}

function HistoryTable({ rows }: { rows: FullServiceRecord[] }) {
  return (
    <section className="rounded-lg border border-neutral-800 bg-neutral-900 p-4">
      <h3 className="mb-2 text-sm font-semibold text-white">Service history for this vehicle</h3>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="text-neutral-500">
            <tr>
              <th className="py-1 pr-3">Date</th>
              <th className="py-1 pr-3">Odometer</th>
              <th className="py-1 pr-3">Oil</th>
              <th className="py-1 pr-3">Next due</th>
              <th className="py-1">Mechanic notes</th>
            </tr>
          </thead>
          <tbody className="text-neutral-300">
            {rows.map((r) => (
              <tr key={r.id} className="border-t border-neutral-800">
                <td className="py-1.5 pr-3">{fs.dateOnly(r.completedAt ?? r.createdAt)} {r.stage !== "COMPLETED" && <StageBadge stage={r.stage} />}</td>
                <td className="py-1.5 pr-3">{km(r.odometerKm)}</td>
                <td className="py-1.5 pr-3">{[r.oilBrand, r.oilGrade].filter(Boolean).join(" ")}</td>
                <td className="py-1.5 pr-3">{km(r.nextServiceKm)} / {fs.dateOnly(r.nextServiceDate)}</td>
                <td className="py-1.5">{r.mechanicNotes || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

// ─────────────────────────────────────────────────────────────
// Record detail: stage workflow, sticker, report
// ─────────────────────────────────────────────────────────────

function RecordDetail({ id, onBack, onChanged }: { id: string; onBack: () => void; onChanged: () => void }) {
  const [record, setRecord] = useState<FullServiceRecord | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sendReport, setSendReport] = useState(true);
  const [reportText, setReportText] = useState<string | null>(null);
  const [formKey, setFormKey] = useState(0);

  async function load() {
    try {
      setRecord(await fs.getRecord(id));
    } catch (err) {
      setError(apiErrorMessage(err));
    }
  }
  useEffect(() => {
    load();
    setReportText(null);
  }, [id]);

  useEffect(() => {
    if (record && (record.stage === "READY" || record.stage === "COMPLETED")) {
      fs.messages(record.id).then((m) => setReportText(m.report)).catch(() => {});
    }
  }, [record?.id, record?.stage, record?.updatedAt]);

  if (!record) return <div className="text-sm text-neutral-500">{error ?? "Loading…"}</div>;

  const idx = fs.STAGES.findIndex((s) => s.value === record.stage);
  const next = fs.STAGES[idx + 1];
  const prev = idx > 0 && record.stage !== "COMPLETED" ? fs.STAGES[idx - 1] : null;

  async function move(stage: FullServiceStage) {
    if (stage === "COMPLETED" && sendReport && !record!.booking) {
      if (!confirm("No job is linked, so the WhatsApp report will go without a bill. Continue anyway?")) return;
    }
    if (stage === "COMPLETED" && !confirm(`Complete and hand over ${record!.vehicle.plateNumber}?${sendReport ? `\n\nThe digital service report will be sent on WhatsApp to ${record!.customer.phone}.` : ""}`)) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fs.setStage(record!.id, stage, stage === "COMPLETED" ? sendReport : undefined);
      setRecord(res.record);
      setFormKey((k) => k + 1);
      const notices: string[] = [];
      if (res.reportStatus) notices.push(res.reportStatus === "SENT" ? "Service completed — report sent on WhatsApp." : `Service completed, but the WhatsApp report ${res.reportStatus.toLowerCase()}. You can resend it below.`);
      if (res.jobWarning) notices.push(res.jobWarning);
      if (notices.length) setNotice(notices.join(" "));
      onChanged();
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function doPrint() {
    if (!printSticker(record!)) {
      setError("Pop-up blocked — allow pop-ups for this site to print the sticker.");
      return;
    }
    try {
      setRecord(await fs.markStickerPrinted(record!.id));
    } catch {
      /* printing still happened */
    }
  }

  async function resend(kind: "report" | "reminder") {
    if (!confirm(`Send the ${kind === "report" ? "service report" : "service reminder"} on WhatsApp to ${record!.customer.phone}?`)) return;
    setBusy(true);
    setError(null);
    try {
      const r = kind === "report" ? await fs.sendReport(record!.id) : await fs.sendReminder(record!.id);
      setNotice(r.status === "SENT" ? `WhatsApp ${kind} sent.` : `WhatsApp ${kind} ${r.status.toLowerCase()}.`);
      await load();
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!confirm(`Delete this in-progress full service for ${record!.vehicle.plateNumber}?`)) return;
    try {
      await fs.deleteRecord(record!.id);
      onChanged();
      onBack();
    } catch (err) {
      setError(apiErrorMessage(err));
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button onClick={onBack} className="text-sm text-neutral-400 hover:text-white">
          ← All full services
        </button>
        <div className="text-sm text-neutral-400">
          {record.vehicle.plateNumber} · {record.customer.name} · started {new Date(record.createdAt).toLocaleString()}
          {record.createdBy ? ` by ${record.createdBy.name}` : ""}
        </div>
      </div>

      {/* Workflow stepper */}
      <div className="rounded-lg border border-neutral-800 bg-neutral-900 p-4">
        <ol className="grid gap-2 sm:grid-cols-5">
          {fs.STAGES.map((s, i) => (
            <li key={s.value} className={`rounded-md p-2 ring-1 ${i < idx ? "bg-emerald-950/40 ring-emerald-900" : i === idx ? "bg-red-950/50 ring-red-700" : "bg-black ring-neutral-800"}`}>
              <div className={`text-xs font-semibold ${i <= idx ? "text-white" : "text-neutral-500"}`}>
                {i < idx ? "✓ " : `${i + 1}. `}
                {s.label}
              </div>
              <div className="text-[11px] text-neutral-500">{s.hint}</div>
            </li>
          ))}
        </ol>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            onClick={() => !downloadServiceReport(record) && setError("Pop-up blocked. Allow pop-ups for this site to download the report.")}
            className="rounded-md border border-red-700 bg-red-950/40 px-4 py-2 text-sm text-white hover:bg-red-900/50"
            title={record.stage === "COMPLETED" ? "Full-colour PDF report" : "Marked DRAFT until the service is completed"}
          >
            ⬇ Service report PDF{record.stage === "COMPLETED" ? "" : " (draft)"}
          </button>
          {(record.stage === "QUALITY_CHECK" || record.stage === "READY" || record.stage === "COMPLETED") && (
            <button onClick={doPrint} className="rounded-md border border-neutral-600 px-4 py-2 text-sm text-white hover:border-red-600">
              🖨 Print windshield sticker{record.stickerPrintedAt ? " (again)" : ""}
            </button>
          )}
          {record.stage === "READY" && (
            <label className="flex items-center gap-2 text-sm text-neutral-200">
              <input type="checkbox" checked={sendReport} onChange={(e) => setSendReport(e.target.checked)} className="accent-red-600" />
              Send digital service report on WhatsApp ({record.customer.phone})
            </label>
          )}
          <div className="ml-auto flex gap-2">
            {prev && (
              <button disabled={busy} onClick={() => move(prev.value)} className="rounded-md px-3 py-2 text-sm text-neutral-400 hover:bg-neutral-800 disabled:opacity-50">
                ← Back to {prev.label}
              </button>
            )}
            {next && (
              <button
                disabled={busy}
                onClick={() => {
                  if (next.value === "READY" && !record.stickerPrintedAt && !window.confirm("The windshield sticker hasn't been printed yet. Continue anyway?")) return;
                  move(next.value);
                }}
                className="rounded-md bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
              >
                {next.value === "COMPLETED" ? "Complete & hand over ✓" : `Move to ${next.label} →`}
              </button>
            )}
          </div>
        </div>

        <BillPanel record={record} />

        {record.stage === "COMPLETED" && (
          <div className="mt-4 grid gap-2 text-xs text-neutral-400 sm:grid-cols-3">
            <div>
              Report: {record.reportSentAt ? <span className="text-emerald-400">sent {new Date(record.reportSentAt).toLocaleString()}</span> : <span className="text-amber-400">not sent</span>}{" "}
              <button disabled={busy} onClick={() => resend("report")} className="ml-1 text-red-400 hover:underline">
                {record.reportSentAt ? "Resend" : "Send now"}
              </button>
            </div>
            <div>
              Reminder: {record.reminderSentAt ? <span className="text-emerald-400">sent {new Date(record.reminderSentAt).toLocaleString()}</span> : <span>scheduled for {fs.dateOnly(record.reminderDate)}</span>}{" "}
              <button disabled={busy} onClick={() => resend("reminder")} className="ml-1 text-red-400 hover:underline">
                Send now
              </button>
            </div>
            <div>Sticker: {record.stickerPrintedAt ? `printed ${new Date(record.stickerPrintedAt).toLocaleString()}` : "not printed"}</div>
          </div>
        )}
        {notice && <div className="mt-3 rounded-md bg-emerald-950 px-3 py-2 text-sm text-emerald-300 ring-1 ring-emerald-900">{notice}</div>}
        {error && <div className="mt-3 rounded-md bg-red-950 px-3 py-2 text-sm text-red-300 ring-1 ring-red-900">{error}</div>}
      </div>

      {reportText && (
        <section className="rounded-lg border border-neutral-800 bg-neutral-900 p-4">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-white">Digital Service Report {record.stage === "READY" ? "(WhatsApp preview, sent on handover)" : "(WhatsApp)"}</h3>
            <button
              onClick={() => !downloadServiceReport(record) && setError("Pop-up blocked. Allow pop-ups for this site to download the report.")}
              className="text-xs text-red-400 hover:underline"
            >
              ⬇ Download full-colour PDF
            </button>
          </div>
          <pre className="whitespace-pre-wrap rounded-md bg-[#0b141a] p-3 font-sans text-sm text-[#e9edef] ring-1 ring-neutral-800">{reportText}</pre>
        </section>
      )}

      <ServiceForm
        key={formKey}
        record={record}
        onSaved={(r) => {
          setRecord(r);
          setNotice("Saved.");
          onChanged();
        }}
      />

      {record.stage !== "COMPLETED" && (
        <div className="text-right">
          <button onClick={remove} className="text-xs text-neutral-500 hover:text-red-400">
            Delete this service record
          </button>
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Records list + reminders
// ─────────────────────────────────────────────────────────────

export function FullServiceRecords({ initialRecordId }: { initialRecordId?: string | null } = {}) {
  const [mode, setMode] = useState<{ kind: "list" } | { kind: "new" } | { kind: "detail"; id: string }>(
    initialRecordId ? { kind: "detail", id: initialRecordId } : { kind: "list" }
  );
  const [filter, setFilter] = useState<"ACTIVE" | "COMPLETED">("ACTIVE");
  const [search, setSearch] = useState("");
  const [rows, setRows] = useState<FullServiceRecord[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    setError(null);
    try {
      setRows(await fs.listRecords({ stage: filter, search: search.trim() || undefined }));
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setLoaded(true);
    }
  }
  useEffect(() => {
    const t = setTimeout(load, search ? 300 : 0);
    return () => clearTimeout(t);
  }, [filter, search]);

  const byStage = useMemo(() => {
    const m = new Map<FullServiceStage, FullServiceRecord[]>();
    for (const r of rows) m.set(r.stage, [...(m.get(r.stage) ?? []), r]);
    return m;
  }, [rows]);

  if (mode.kind === "new") {
    return (
      <div>
        <button onClick={() => setMode({ kind: "list" })} className="mb-3 text-sm text-neutral-400 hover:text-white">
          ← All full services
        </button>
        <h2 className="mb-3 text-lg font-semibold text-white">New full service — Intake & Inspection</h2>
        <ServiceForm
          onCancel={() => setMode({ kind: "list" })}
          onSaved={(r) => {
            load();
            setMode({ kind: "detail", id: r.id });
          }}
          onOpenExisting={(id) => setMode({ kind: "detail", id })}
        />
      </div>
    );
  }
  if (mode.kind === "detail") {
    return <RecordDetail id={mode.id} onBack={() => setMode({ kind: "list" })} onChanged={load} />;
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="flex rounded-md bg-neutral-900 p-0.5 ring-1 ring-neutral-800">
          {(["ACTIVE", "COMPLETED"] as const).map((f) => (
            <button key={f} onClick={() => setFilter(f)} className={`rounded px-3 py-1.5 text-xs ${filter === f ? "bg-red-600 text-white" : "text-neutral-400 hover:text-white"}`}>
              {f === "ACTIVE" ? "In the workshop" : "Completed"}
            </button>
          ))}
        </div>
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search customer, phone or plate…" className={`${inputCls} max-w-xs`} />
        <button onClick={() => setMode({ kind: "new" })} className="ml-auto rounded-md bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700">
          + New Full Service Intake
        </button>
      </div>
      {error && <div className="mb-4 rounded-md bg-red-950 px-3 py-2 text-sm text-red-300 ring-1 ring-red-900">{error}</div>}

      {filter === "ACTIVE" ? (
        <div className="grid gap-3 lg:grid-cols-4">
          {fs.STAGES.filter((s) => s.value !== "COMPLETED").map((s) => (
            <div key={s.value} className="rounded-lg border border-neutral-800 bg-neutral-950 p-2">
              <div className="mb-2 flex items-center justify-between px-1">
                <span className="text-xs font-semibold text-neutral-300">{s.label}</span>
                <span className="text-xs text-neutral-500">{byStage.get(s.value)?.length ?? 0}</span>
              </div>
              <div className="space-y-2">
                {(byStage.get(s.value) ?? []).map((r) => (
                  <RecordCard key={r.id} r={r} onOpen={() => setMode({ kind: "detail", id: r.id })} />
                ))}
                {loaded && !byStage.get(s.value)?.length && <div className="px-1 py-4 text-center text-xs text-neutral-600">—</div>}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-neutral-800">
          <table className="w-full text-left text-sm">
            <thead className="bg-neutral-900 text-xs text-neutral-500">
              <tr>
                <th className="px-3 py-2">Completed</th>
                <th className="px-3 py-2">Vehicle</th>
                <th className="px-3 py-2">Customer</th>
                <th className="px-3 py-2">Mileage</th>
                <th className="px-3 py-2">Next service</th>
                <th className="px-3 py-2">Report</th>
                <th className="px-3 py-2">Reminder</th>
              </tr>
            </thead>
            <tbody className="text-neutral-300">
              {rows.map((r) => (
                <tr key={r.id} onClick={() => setMode({ kind: "detail", id: r.id })} className="cursor-pointer border-t border-neutral-800 hover:bg-neutral-900">
                  <td className="px-3 py-2">{fs.dateOnly(r.completedAt)}</td>
                  <td className="px-3 py-2">
                    <div className="text-white">{r.vehicle.plateNumber}</div>
                    <div className="text-xs text-neutral-500">{r.vehicle.make} {r.vehicle.model}</div>
                  </td>
                  <td className="px-3 py-2">{r.customer.name}</td>
                  <td className="px-3 py-2">{km(r.odometerKm)}</td>
                  <td className="px-3 py-2">{km(r.nextServiceKm)} or {fs.dateOnly(r.nextServiceDate)}</td>
                  <td className="px-3 py-2">{r.reportSentAt ? <span className="text-emerald-400">Sent</span> : <span className="text-neutral-500">—</span>}</td>
                  <td className="px-3 py-2">{r.reminderSentAt ? <span className="text-emerald-400">Sent</span> : fs.dateOnly(r.reminderDate)}</td>
                </tr>
              ))}
              {loaded && rows.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-3 py-8 text-center text-neutral-500">No completed full services yet.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function RecordCard({ r, onOpen }: { r: FullServiceRecord; onOpen: () => void }) {
  return (
    <button onClick={onOpen} className="block w-full rounded-md border border-neutral-800 bg-neutral-900 p-3 text-left hover:border-red-700">
      <div className="flex items-center justify-between">
        <span className="font-medium text-white">{r.vehicle.plateNumber}</span>
        <span className="text-[11px] text-neutral-500">{new Date(r.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
      </div>
      <div className="text-xs text-neutral-400">
        {r.vehicle.make} {r.vehicle.model} · {r.customer.name}
      </div>
      <div className="mt-1 text-xs text-neutral-300">
        {km(r.odometerKm)} → <b>{km(r.nextServiceKm)}</b> / {fs.dateOnly(r.nextServiceDate)}
      </div>
      {r.warningLights.length > 0 && <div className="mt-1 text-[11px] text-amber-400">⚠ {r.warningLights.join(", ")}</div>}
    </button>
  );
}

export function FullServiceReminders() {
  const [rows, setRows] = useState<FullServiceRecord[]>([]);
  const [days, setDays] = useState(30);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function load() {
    try {
      setRows(await fs.upcomingReminders(days));
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setLoaded(true);
    }
  }
  useEffect(() => {
    load();
  }, [days]);

  async function send(r: FullServiceRecord) {
    if (!confirm(`Send the service reminder on WhatsApp to ${r.customer.name} (${r.customer.phone})?`)) return;
    setBusyId(r.id);
    try {
      await fs.sendReminder(r.id);
      await load();
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  }

  const today = new Date().toISOString().slice(0, 10);
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <p className="text-sm text-neutral-400">
          Reminders go out automatically on WhatsApp on their reminder date (9am–7pm). A vehicle that has come back for another full service drops off this list.
        </p>
        <select value={days} onChange={(e) => setDays(Number(e.target.value))} className={`${inputCls} ml-auto w-40`}>
          <option value={7}>Next 7 days</option>
          <option value={30}>Next 30 days</option>
          <option value={90}>Next 90 days</option>
          <option value={365}>Next 12 months</option>
        </select>
      </div>
      {error && <div className="mb-4 rounded-md bg-red-950 px-3 py-2 text-sm text-red-300 ring-1 ring-red-900">{error}</div>}
      <div className="overflow-x-auto rounded-lg border border-neutral-800">
        <table className="w-full text-left text-sm">
          <thead className="bg-neutral-900 text-xs text-neutral-500">
            <tr>
              <th className="px-3 py-2">Reminder date</th>
              <th className="px-3 py-2">Vehicle</th>
              <th className="px-3 py-2">Customer</th>
              <th className="px-3 py-2">Usage</th>
              <th className="px-3 py-2">Due</th>
              <th className="px-3 py-2">Status</th>
              <th className="px-3 py-2"></th>
            </tr>
          </thead>
          <tbody className="text-neutral-300">
            {rows.map((r) => {
              const rd = fs.dateOnly(r.reminderDate);
              return (
                <tr key={r.id} className="border-t border-neutral-800">
                  <td className={`px-3 py-2 ${!r.reminderSentAt && rd <= today ? "text-amber-400" : ""}`}>{rd}</td>
                  <td className="px-3 py-2 text-white">{r.vehicle.plateNumber}</td>
                  <td className="px-3 py-2">
                    {r.customer.name} <span className="text-xs text-neutral-500">{r.customer.phone}</span>
                  </td>
                  <td className="px-3 py-2 text-xs">{fs.USAGE_OPTIONS.find((u) => u.value === r.usagePattern)?.label}</td>
                  <td className="px-3 py-2">{km(r.nextServiceKm)} or {fs.dateOnly(r.nextServiceDate)}</td>
                  <td className="px-3 py-2">{r.reminderSentAt ? <span className="text-emerald-400">Sent {fs.dateOnly(r.reminderSentAt)}</span> : "Scheduled"}</td>
                  <td className="px-3 py-2 text-right">
                    <button disabled={busyId === r.id} onClick={() => send(r)} className="text-xs text-red-400 hover:underline disabled:opacity-50">
                      {r.reminderSentAt ? "Send again" : "Send now"}
                    </button>
                  </td>
                </tr>
              );
            })}
            {loaded && rows.length === 0 && (
              <tr>
                <td colSpan={7} className="px-3 py-8 text-center text-neutral-500">No reminders due in this window.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
