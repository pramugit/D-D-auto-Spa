import * as fs from "../api/fullServices";
import type { FullServiceRecord } from "../api/fullServices";
import { resolveMediaUrl } from "../api/client";
import { BRAND } from "../config/brand";
import { vehicleTypeLabel } from "../config/vehicleTypes";
import { formatMoney } from "../utils/money";

/**
 * Full-colour Digital Service Report (A4), opened in its own window and
 * handed to the browser's print dialog — choose "Save as PDF" to download
 * it. Same print-to-PDF approach as invoices, but in a standalone window
 * so the colours are forced on (print-color-adjust: exact) and nothing
 * from the dashboard leaks into the page. Before the service is completed
 * the report carries a DRAFT mark.
 */

const esc = (v: unknown) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const km = (n: number | null | undefined) => (n == null ? "—" : `${n.toLocaleString("en-US")} km`);
const nl2br = (s: string) => esc(s).replace(/\n/g, "<br>");

function prettyDate(ymd: string) {
  if (!ymd) return "—";
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

export function reportNumber(r: FullServiceRecord) {
  return `FSR-${fs.dateOnly(r.createdAt).replace(/-/g, "")}-${r.id.slice(0, 4).toUpperCase()}`;
}

export function buildServiceReportHtml(r: FullServiceRecord): string {
  const origin = window.location.origin;
  const draft = r.stage !== "COMPLETED";
  const serviceDate = fs.dateOnly(r.completedAt ?? r.createdAt);
  const usage = fs.USAGE_OPTIONS.find((u) => u.value === r.usagePattern)?.label ?? r.usagePattern;
  const oilType = fs.OIL_TYPE_OPTIONS.find((o) => o.value === r.oilType)?.label ?? r.oilType;
  const oil = [r.oilBrand, r.oilGrade].filter(Boolean).join(" ");
  const bill = fs.billOf(r.booking);
  const v = r.vehicle;
  const title = `Service Report ${v.plateNumber} ${serviceDate}`;

  const yesNo = (on: boolean) =>
    on ? `<span class="pill ok">✓ Replaced</span>` : `<span class="pill muted">Not replaced</span>`;

  const lights = r.warningLights.length
    ? r.warningLights.map((w) => `<span class="pill warn">⚠ ${esc(w)}</span>`).join(" ")
    : `<span class="pill ok">✓ No warning lights on</span>`;

  const notes = [
    r.mechanicNotes && { cls: "red", title: "Mechanic Notes", body: r.mechanicNotes },
    r.customerInstructions && { cls: "blue", title: "Customer Special Instructions", body: r.customerInstructions },
    r.serviceHistoryNotes && { cls: "grey", title: "Service History", body: r.serviceHistoryNotes },
  ].filter(Boolean) as { cls: string; title: string; body: string }[];

  const billHtml = bill
    ? `<div class="card bill">
        <div class="card-h">Bill</div>
        <table class="kv">
          <tr><td>Invoice</td><td><b>${esc(bill.number)}</b></td></tr>
          <tr><td>Total</td><td><b>${esc(formatMoney(bill.total))}</b></td></tr>
          ${bill.paid > 0 && bill.balance > 0 ? `<tr><td>Paid</td><td>${esc(formatMoney(bill.paid))}</td></tr>` : ""}
          <tr><td>Status</td><td>${
            bill.balance <= 0
              ? `<span class="pill ok">PAID</span>`
              : `<span class="pill warn">Balance due ${esc(formatMoney(bill.balance))}</span>`
          }</td></tr>
        </table>
      </div>`
    : "";

  const photo = r.dashboardPhotoUrl
    ? `<div class="card"><div class="card-h">Dashboard at intake</div><img class="dash" src="${esc(resolveMediaUrl(r.dashboardPhotoUrl))}" alt="Dashboard"></div>`
    : "";

  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(title)}</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Jost:ital,wght@0,100..900;1,100..900&display=swap">
<style>
  @page { size: A4; margin: 0; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  html, body { margin: 0; background: #e5e7eb; }
  body { font-family: "Jost", "Segoe UI", Arial, Helvetica, sans-serif; font-weight: 300; font-feature-settings: "lnum" 1; color: #111827; font-size: 10.5pt; }
  .page { width: 210mm; min-height: 297mm; margin: 0 auto; background: #fff; position: relative; display: flex; flex-direction: column; overflow: hidden; }
  @media screen { .page { margin: 16px auto; box-shadow: 0 10px 30px rgba(0,0,0,.25); } .bar { display: flex; } }
  @media print { html, body { background: #fff; } .bar { display: none !important; } }

  .bar { display: none; justify-content: center; gap: 10px; padding: 12px; position: sticky; top: 0; background: #111827; z-index: 5; }
  .bar button { font: inherit; font-weight: 600; border: 0; border-radius: 6px; padding: 8px 16px; cursor: pointer; }
  .bar .p { background: #dc2626; color: #fff; } .bar .c { background: #374151; color: #fff; }
  .bar span { color: #9ca3af; font-size: 9.5pt; align-self: center; }

  .head { background: linear-gradient(120deg, #0a0a0a 0%, #1f1f1f 55%, #7f1d1d 100%); color: #fff; padding: 7mm 12mm 6mm; position: relative; }
  .head::after { content: ""; position: absolute; left: 0; right: 0; bottom: 0; height: 2.2mm; background: linear-gradient(90deg, #dc2626, #f97316, #dc2626); }
  .head-row { display: flex; align-items: center; justify-content: space-between; gap: 8mm; }
  .brand { display: flex; align-items: center; gap: 5mm; }
  .brand img { height: 17mm; }
  .brand .n { font-size: 17pt; font-weight: 800; letter-spacing: .3px; }
  .brand .t { font-size: 8.5pt; color: #fca5a5; line-height: 1.5; border-left: 0.3mm solid #7f1d1d; padding-left: 4mm; }
  .doc { text-align: right; white-space: nowrap; }
  .doc .k { font-size: 8pt; letter-spacing: 2px; color: #fca5a5; text-transform: uppercase; }
  .doc .v { font-size: 18pt; font-weight: 800; line-height: 1.1; }
  .doc .m { font-size: 9pt; color: #d1d5db; margin-top: 1mm; }
  .draft { display: inline-block; margin-top: 1.5mm; background: #f59e0b; color: #111; font-weight: 800; font-size: 8pt; padding: .6mm 2.5mm; border-radius: 99px; letter-spacing: 1px; }

  .body { padding: 6mm 12mm 3mm; flex: 1; }
  .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 4mm; align-items: start; }
  .card { border: 0.3mm solid #e5e7eb; border-radius: 3mm; padding: 3.2mm 4.5mm; margin-bottom: 4mm; break-inside: avoid; }
  .card-h { font-size: 8pt; font-weight: 800; letter-spacing: 1.5px; text-transform: uppercase; color: #dc2626; margin-bottom: 2.5mm; }
  .kv { width: 100%; border-collapse: collapse; }
  .kv td { padding: .7mm 0; vertical-align: top; }
  .kv td:first-child { color: #6b7280; width: 42%; }

  .stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 3mm; margin-bottom: 4mm; }
  .stat { border-radius: 3mm; padding: 3mm 3.5mm; color: #fff; break-inside: avoid; }
  .stat .k { font-size: 7.5pt; text-transform: uppercase; letter-spacing: 1px; opacity: .85; }
  .stat .v { font-size: 14pt; font-weight: 800; margin-top: 1mm; line-height: 1.15; }
  .stat .s { font-size: 8pt; opacity: .85; margin-top: .8mm; }
  .s1 { background: linear-gradient(135deg, #334155, #0f172a); }
  .s2 { background: linear-gradient(135deg, #ef4444, #b91c1c); }
  .s3 { background: linear-gradient(135deg, #f97316, #c2410c); }
  .s4 { background: linear-gradient(135deg, #0ea5e9, #0369a1); }

  .wcf { background: #fef2f2; border: 0.3mm solid #fecaca; color: #7f1d1d; border-radius: 3mm; padding: 2.2mm 4mm; margin: -1.5mm 0 4mm; font-size: 8.8pt; }

  .pill { display: inline-block; border-radius: 99px; padding: .7mm 2.6mm; font-size: 8.5pt; font-weight: 600; margin: .6mm .8mm .6mm 0; }
  .ok { background: #dcfce7; color: #166534; }
  .warn { background: #fef3c7; color: #92400e; }
  .muted { background: #f3f4f6; color: #6b7280; }
  .usage { background: #ede9fe; color: #5b21b6; }

  .note { border-left: 1.4mm solid; border-radius: 2mm; padding: 2.4mm 4mm; margin-bottom: 3mm; break-inside: avoid; }
  .note .h { font-size: 8pt; font-weight: 800; letter-spacing: 1px; text-transform: uppercase; margin-bottom: 1mm; }
  .note.red { background: #fef2f2; border-color: #dc2626; } .note.red .h { color: #b91c1c; }
  .note.blue { background: #eff6ff; border-color: #2563eb; } .note.blue .h { color: #1d4ed8; }
  .note.grey { background: #f9fafb; border-color: #9ca3af; } .note.grey .h { color: #4b5563; }

  .bill { background: linear-gradient(135deg, #fff7ed, #fff); border-color: #fed7aa; }
  .dash { width: 100%; max-height: 55mm; object-fit: cover; border-radius: 2mm; }

  .foot { background: #0a0a0a; color: #d1d5db; padding: 4mm 12mm; font-size: 8.5pt; display: flex; justify-content: space-between; gap: 6mm; border-top: 1.5mm solid #dc2626; }
  .foot b { color: #fff; }
  .thanks { text-align: center; color: #6b7280; font-size: 9pt; margin: 1mm 0 2mm; }
  .thanks b { color: #dc2626; }
</style></head><body>
<div class="bar">
  <button class="p" onclick="window.print()">⬇ Download PDF</button>
  <button class="c" onclick="window.close()">Close</button>
  <span>In the print dialog choose <b>Save as PDF</b> and keep <b>Background graphics</b> on for full colour.</span>
</div>
<div class="page">
  <div class="head">
    <div class="head-row">
      <div class="brand">
        <img src="${esc(origin + BRAND.logo)}" alt="${esc(BRAND.name)}">
        <div class="t">${esc(BRAND.tagline)}<br>${esc(BRAND.slogan)}</div>
      </div>
      <div class="doc">
        <div class="k">Digital Service Report</div>
        <div class="v">${esc(v.plateNumber)}</div>
        <div class="m">${esc(reportNumber(r))} · ${esc(prettyDate(serviceDate))}</div>
        ${draft ? `<div class="draft">DRAFT · ${esc(fs.STAGES.find((s) => s.value === r.stage)?.label ?? r.stage)}</div>` : ""}
      </div>
    </div>
  </div>

  <div class="body">
    <div class="grid2">
      <div class="card">
        <div class="card-h">Customer</div>
        <table class="kv">
          <tr><td>Name</td><td><b>${esc(r.customer.name)}</b></td></tr>
          <tr><td>Phone</td><td>${esc(r.customer.phone)}</td></tr>
          ${r.customer.email ? `<tr><td>Email</td><td>${esc(r.customer.email)}</td></tr>` : ""}
        </table>
      </div>
      <div class="card">
        <div class="card-h">Vehicle</div>
        <table class="kv">
          <tr><td>Vehicle</td><td><b>${esc(`${v.make} ${v.model}`)}</b> ${esc(v.year)}</td></tr>
          <tr><td>Plate · Type</td><td>${esc(v.plateNumber)} · ${esc(vehicleTypeLabel(v.vehicleType))}${v.color ? ` · ${esc(v.color)}` : ""}</td></tr>
          <tr><td>Usage pattern</td><td><span class="pill usage">${esc(usage)}</span></td></tr>
        </table>
      </div>
    </div>

    <div class="stats">
      <div class="stat s1"><div class="k">Current mileage</div><div class="v">${esc(km(r.odometerKm))}</div><div class="s">at this service</div></div>
      <div class="stat s2"><div class="k">Next service</div><div class="v">${esc(km(r.nextServiceKm))}</div><div class="s">+${esc(r.intervalKm.toLocaleString("en-US"))} km interval</div></div>
      <div class="stat s3"><div class="k">or by date</div><div class="v">${esc(prettyDate(fs.dateOnly(r.nextServiceDate)))}</div><div class="s">${esc(r.timeLimitMonths)}-month time limit</div></div>
      <div class="stat s4"><div class="k">Avg daily km</div><div class="v">${r.avgDailyKm != null ? esc(`${Number(r.avgDailyKm)} km`) : "—"}</div><div class="s">${r.avgDailyKm != null ? "since last visit" : "from 2nd visit"}</div></div>
    </div>
    <div class="wcf"><b>Whichever comes first:</b> please come in at <b>${esc(km(r.nextServiceKm))}</b> or on <b>${esc(prettyDate(fs.dateOnly(r.nextServiceDate)))}</b>, whichever you reach first. Engine oil ages even when the car isn't driven much. We'll remind you on WhatsApp before it's due.</div>

    <div class="grid2">
      <div class="card">
        <div class="card-h">Oil & Filters</div>
        <table class="kv">
          <tr><td>Engine oil</td><td><b>${esc(oil)}</b></td></tr>
          <tr><td>Oil type</td><td>${esc(oilType)}</td></tr>
          <tr><td>Quantity</td><td>${r.oilLiters ? esc(`${Number(r.oilLiters)} L`) : "—"}</td></tr>
          <tr><td>Oil filter</td><td>${yesNo(r.oilFilterReplaced)}</td></tr>
          <tr><td>Air filter</td><td>${yesNo(r.airFilterReplaced)}</td></tr>
        </table>
      </div>
      <div>
        <div class="card">
          <div class="card-h">Technical Check</div>
          <div style="color:#6b7280;font-size:9pt;margin-bottom:1.5mm">Dashboard warning lights at intake</div>
          <div>${lights}</div>
        </div>
        ${billHtml}
      </div>
    </div>

    ${notes.map((n) => `<div class="note ${n.cls}"><div class="h">${esc(n.title)}</div>${nl2br(n.body)}</div>`).join("")}

    ${photo ? `<div class="grid2">${photo}</div>` : ""}

    <div class="thanks">Thank you for choosing <b>${esc(BRAND.name)}</b> · ${esc(BRAND.slogan)}</div>
  </div>

  <div class="foot">
    <div><b>${esc(BRAND.name)}</b><br>${esc(BRAND.address)}</div>
    <div style="text-align:right">${BRAND.phones.map(esc).join("<br>")}</div>
  </div>
</div>
<script>
  // Open the print dialog once the logo and photo have loaded.
  window.addEventListener("load", () => setTimeout(() => window.print(), 300));
</script>
</body></html>`;
}

/** Opens the report and the print dialog ("Save as PDF"). Returns false if the pop-up was blocked. */
export function downloadServiceReport(r: FullServiceRecord): boolean {
  const w = window.open("", "_blank", "width=900,height=1000");
  if (!w) return false;
  w.document.open();
  w.document.write(buildServiceReportHtml(r));
  w.document.close();
  return true;
}
