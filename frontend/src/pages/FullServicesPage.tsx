import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import * as catalogApi from "../api/catalog";
import type { Service, ServiceCategory } from "../api/types";
import { apiErrorMessage } from "../api/client";
import { formatMinutes } from "../utils/duration";
import { formatMoney } from "../utils/money";
import { VEHICLE_TYPES, vehicleTypeLabel } from "../config/vehicleTypes";
import { CreateServiceModal, EditServiceModal } from "./CatalogPage";
import { FullServiceRecords, FullServiceReminders } from "../components/FullServiceWorkspace";

type Tab = "records" | "reminders" | "catalog";
const TABS: { value: Tab; label: string }[] = [
  { value: "records", label: "Service Records" },
  { value: "reminders", label: "Reminders" },
  { value: "catalog", label: "Service Catalog" },
];

/**
 * Full Services page: the workshop's engine/oil full-service workflow
 * (intake → in progress → quality check → ready → completed, with the
 * "whichever comes first" next-service target, windshield sticker,
 * WhatsApp report and reminders), plus the catalog of full services.
 */
export function FullServicesPage() {
  return (
    <div>
      <div className="mb-5">
        <h1 className="text-2xl font-semibold text-white">Full Services</h1>
        <p className="mt-1 text-sm text-neutral-400">
          Intake, oil & filter details, next-service calculation (km or date — whichever comes first), sticker and WhatsApp follow-up.
        </p>
      </div>
      <FullServicesTabs />
    </div>
  );
}

/**
 * Service Records / Reminders / Service Catalog — the whole Full Services
 * workspace without the page heading. Shown on the Full Services page and
 * under the Service Catalog's "Full Services" tab, so both stay identical.
 */
export function FullServicesTabs() {
  const [tab, setTab] = useState<Tab>("records");
  // Linked from an invoice: /full-services?record=<id> opens that record.
  const [params] = useSearchParams();
  const recordId = params.get("record");
  return (
    <div>
      <div className="mb-5 flex gap-1 overflow-x-auto border-b border-neutral-800">
        {TABS.map((t) => (
          <button
            key={t.value}
            onClick={() => setTab(t.value)}
            className={`-mb-px shrink-0 whitespace-nowrap border-b-2 px-3 py-2 text-sm sm:px-4 ${tab === t.value ? "border-red-600 text-white" : "border-transparent text-neutral-400 hover:text-white"}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tab === "records" && <FullServiceRecords key={recordId ?? "list"} initialRecordId={recordId} />}
      {tab === "reminders" && <FullServiceReminders />}
      {tab === "catalog" && <FullServiceCatalog />}
    </div>
  );
}

/**
 * The services flagged isFullService. They are ordinary services
 * underneath, so they are booked, job-carded and invoiced like any other.
 */
export function FullServiceCatalog() {
  const [categories, setCategories] = useState<ServiceCategory[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Service | null>(null);
  const [showInactive, setShowInactive] = useState(false);

  async function load() {
    setError(null);
    try {
      const [cats, svcs] = await Promise.all([catalogApi.listCategories(), catalogApi.listServices()]);
      setCategories(cats);
      setServices(svcs.filter((s) => s.isFullService));
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setLoaded(true);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function setActive(s: Service, active: boolean) {
    try {
      if (active) await catalogApi.updateService(s.id, { active: true });
      else await catalogApi.deactivateService(s.id);
      load();
    } catch (err) {
      setError(apiErrorMessage(err));
    }
  }

  const activeCount = services.filter((s) => s.active).length;
  const shown = services.filter((s) => showInactive || s.active);

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm text-neutral-400">
            Engine & mechanical full services ·{" "}
            {loaded ? `${activeCount} active` : "Loading…"} · bookable from Bookings, Daily Jobs and the customer portal
          </p>
        </div>
        <button
          onClick={() => setCreating(true)}
          className="rounded-md bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700"
        >
          + New Full Service
        </button>
      </div>

      {error && <div className="mb-4 rounded-md bg-red-950 px-3 py-2 text-sm text-red-300 ring-1 ring-red-900">{error}</div>}

      <label className="mb-3 flex items-center gap-2 text-xs text-neutral-400">
        <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} className="accent-red-600" />
        Show inactive
      </label>

      <div className="grid gap-3 md:grid-cols-2">
        {loaded && shown.length === 0 && (
          <div className="rounded-lg border border-dashed border-neutral-800 p-8 text-center text-neutral-500 md:col-span-2">
            No full services yet. Click <span className="text-neutral-300">+ New Full Service</span> to add one.
          </div>
        )}
        {shown.map((s) => (
          <div key={s.id} className={`rounded-lg border border-neutral-800 bg-neutral-900 p-4 ${s.active ? "" : "opacity-60"}`}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="font-medium text-white">
                  {s.name} {!s.active && <span className="text-xs text-red-500">(inactive)</span>}
                </div>
                <div className="text-xs text-neutral-500">⏱ {formatMinutes(s.durationMinutes)} default</div>
              </div>
              <div className="flex shrink-0 items-center gap-3">
                <button onClick={() => setEditing(s)} className="text-xs text-neutral-300 hover:underline">
                  Edit
                </button>
                <button
                  onClick={() => setActive(s, !s.active)}
                  className={`text-xs hover:underline ${s.active ? "text-red-500" : "text-red-400"}`}
                >
                  {s.active ? "Deactivate" : "Activate"}
                </button>
              </div>
            </div>
            {s.description && <p className="mt-2 text-sm text-neutral-300">{s.description}</p>}
            <dl className="mt-3 divide-y divide-neutral-800 rounded-md border border-neutral-800 text-sm">
              {VEHICLE_TYPES.map((t) => {
                const p = s.pricing.find((x) => x.vehicleType === t);
                return (
                  <div key={t} className="flex items-center justify-between px-3 py-1.5">
                    <dt className="text-neutral-400">{vehicleTypeLabel(t)}</dt>
                    <dd className={p ? "font-medium text-white" : "text-neutral-600"}>
                      {p ? formatMoney(p.price) : "Not offered"}
                      {p && <span className="ml-2 text-xs font-normal text-neutral-500">⏱ {formatMinutes(p.durationMinutes ?? s.durationMinutes)}</span>}
                    </dd>
                  </div>
                );
              })}
            </dl>
          </div>
        ))}
      </div>

      {creating && (
        <CreateServiceModal
          categories={categories}
          isFullService
          onClose={() => setCreating(false)}
          onCreated={() => {
            setCreating(false);
            load();
          }}
        />
      )}
      {editing && (
        <EditServiceModal
          service={editing}
          categories={categories}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            load();
          }}
        />
      )}
    </div>
  );
}
