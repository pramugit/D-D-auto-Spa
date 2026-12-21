import { useEffect, useState } from "react";
import * as payrollApi from "../api/payroll";
import * as staffApi from "../api/staff";
import type { SalaryPayment } from "../api/types";
import { apiErrorMessage } from "../api/client";
import { PayslipModal } from "./PayrollPage";

const money = (n: number | string) =>
  `Rs. ${Number(n).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/**
 * A staff member's own salary: their pay setup (salary, rates, shift, EPF,
 * bank) and every payroll month with the full breakdown and payslip.
 * Shown to technicians as "My Salary". Data comes from GET /payroll/mine,
 * which only ever returns the signed-in person's own records.
 */
export function MySalaryPage() {
  const [data, setData] = useState<Awaited<ReturnType<typeof payrollApi.getMyPayroll>> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [slip, setSlip] = useState<SalaryPayment | null>(null);

  useEffect(() => {
    payrollApi
      .getMyPayroll()
      .then(setData)
      .catch((err) => setError(apiErrorMessage(err)));
  }, []);

  if (error) return <div className="rounded-md bg-red-950 px-3 py-2 text-sm text-red-300 ring-1 ring-red-900">{error}</div>;
  if (!data) return <div className="text-sm text-neutral-500">Loading…</div>;

  const { profile, records } = data;
  const monthOf = (r: SalaryPayment) => r.month.slice(0, 7);
  const latest = records[0];
  const paidThisYear = records
    .filter((r) => r.status === "PAID" && r.month.slice(0, 4) === String(new Date().getFullYear()))
    .reduce((s, r) => s + Number(r.netPay), 0);

  const facts: [string, string][] = [
    profile.payType === "DAILY"
      ? ["Daily wage", profile.dailyRate != null ? `${money(profile.dailyRate)} / day` : "Not set"]
      : profile.payType === "WEEKLY"
        ? ["Weekly wage", profile.weeklyRate != null ? `${money(profile.weeklyRate)} / week` : "Not set"]
        : ["Monthly salary", profile.monthlySalary != null ? money(profile.monthlySalary) : "Not set"],
    ["Hourly rate (overtime at 1.5×)", profile.hourlyRate != null ? money(profile.hourlyRate) : "Not set"],
    ["Shift", `${profile.shiftStart} – ${profile.shiftEnd}`],
    ["Employee code", profile.employeeCode ?? "—"],
    ["Joined", profile.joinedAt ? new Date(profile.joinedAt).toLocaleDateString() : "—"],
    ["EPF", profile.epfMember ? (profile.epfNumber ? `Member · no. ${profile.epfNumber}` : "Member") : "Not a member"],
    ["Paid to", [profile.bankName, profile.bankAccount].filter(Boolean).join(" · ") || "—"],
  ];

  return (
    <div>
      <div className="relative mb-6 overflow-hidden rounded-2xl bg-gradient-to-br from-red-600 to-red-800 px-6 py-6 text-white shadow-lg shadow-red-950/40">
        <div className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-white/10 animate-blob" aria-hidden />
        <p className="relative text-xs font-semibold uppercase tracking-[0.2em] text-white/70">My Salary</p>
        <h1 className="relative mt-1 text-3xl font-bold">{profile.name}</h1>
        <div className="relative mt-5 flex flex-wrap gap-3">
          {[
            ["Latest net pay", latest ? `${money(latest.netPay)} · ${staffApi.monthLabel(monthOf(latest))}` : "—"],
            ["Latest status", latest ? (latest.status === "PAID" ? "✓ Paid" : "Not paid yet") : "—"],
            [`Paid in ${new Date().getFullYear()}`, money(paidThisYear)],
          ].map(([l, v], i) => (
            <div key={l} className="rounded-xl bg-white/15 px-4 py-2 ring-1 ring-white/20">
              <div className="text-lg font-bold animate-count-pop" style={{ animationDelay: `${i * 60}ms` }}>
                {v}
              </div>
              <div className="text-[11px] uppercase tracking-wide text-white/75">{l}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="mb-6 grid gap-3 rounded-2xl bg-neutral-950 p-5 ring-1 ring-red-900/30 sm:grid-cols-2 lg:grid-cols-4">
        {facts.map(([l, v]) => (
          <div key={l}>
            <div className="text-[11px] uppercase tracking-wide text-neutral-500">{l}</div>
            <div className="mt-0.5 text-sm font-semibold text-white">{v}</div>
          </div>
        ))}
      </div>

      {records.length === 0 ? (
        <div className="rounded-2xl bg-neutral-950 p-8 text-center text-sm text-neutral-400 ring-1 ring-red-900/30">
          No payroll yet. Your monthly pay will show here once the admin works out payroll.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl bg-neutral-950 ring-1 ring-red-900/30">
          <table className="w-full text-sm">
            <thead className="text-left text-[11px] uppercase tracking-wider text-red-500">
              <tr className="border-b border-neutral-800">
                <th className="px-4 py-3">Month</th>
                <th className="px-3 py-3 text-right" title="Days present / working days">Present</th>
                <th className="px-3 py-3 text-right">Late</th>
                <th className="px-3 py-3 text-right" title="Absences + unpaid leave">Unpaid days</th>
                <th className="px-3 py-3 text-right">OT hrs</th>
                <th className="px-3 py-3 text-right">Base</th>
                <th className="px-3 py-3 text-right">+ OT</th>
                <th className="px-3 py-3 text-right">+ Bonus</th>
                <th className="px-3 py-3 text-right">− Absence</th>
                <th className="px-3 py-3 text-right">− EPF</th>
                <th className="px-3 py-3 text-right">− Other</th>
                <th className="px-3 py-3 text-right">Net pay</th>
                <th className="px-4 py-3 text-right">Status</th>
              </tr>
            </thead>
            <tbody>
              {records.map((r, i) => (
                <tr key={r.id} className="border-b border-neutral-800/80 hover:bg-red-950/20 animate-row-in" style={{ animationDelay: `${i * 35}ms` }}>
                  <td className="px-4 py-3 font-semibold text-white">{staffApi.monthLabel(monthOf(r))}</td>
                  <td className="px-3 py-3 text-right text-neutral-200">
                    {r.daysPresent}/{r.workingDays}
                    {Number(r.paidLeaveDays) > 0 && <div className="text-[10px] text-sky-400">+{Number(r.paidLeaveDays)} paid leave</div>}
                  </td>
                  <td className={`px-3 py-3 text-right ${r.lateDays ? "text-yellow-400" : "text-neutral-500"}`}>{r.lateDays}</td>
                  <td className={`px-3 py-3 text-right ${Number(r.unpaidDays) ? "text-red-400" : "text-neutral-500"}`}>{Number(r.unpaidDays)}</td>
                  <td className="px-3 py-3 text-right text-neutral-300">{Number(r.overtimeHours)}</td>
                  <td className="px-3 py-3 text-right text-neutral-300">
                    {money(r.baseSalary)}
                    {r.payType === "DAILY" && r.dailyRate && (
                      <div className="text-[10px] text-amber-400">{money(r.dailyRate)}/day</div>
                    )}
                    {r.payType === "WEEKLY" && r.weeklyRate && (
                      <div className="text-[10px] text-sky-400">{money(r.weeklyRate)}/week</div>
                    )}
                  </td>
                  <td className="px-3 py-3 text-right text-green-400">{Number(r.overtimePay) ? money(r.overtimePay) : "—"}</td>
                  <td className="px-3 py-3 text-right text-green-400" title={r.note ?? undefined}>
                    {Number(r.bonus) ? money(r.bonus) : "—"}
                  </td>
                  <td className="px-3 py-3 text-right text-red-400">{Number(r.absenceDeduction) ? money(r.absenceDeduction) : "—"}</td>
                  <td className="px-3 py-3 text-right text-red-400">{Number(r.epfEmployee) ? money(r.epfEmployee) : "—"}</td>
                  <td className="px-3 py-3 text-right text-red-400" title={r.note ?? undefined}>
                    {Number(r.otherDeductions) ? money(r.otherDeductions) : "—"}
                  </td>
                  <td className="px-3 py-3 text-right text-base font-bold text-white">{money(r.netPay)}</td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex items-center justify-end gap-2 text-xs">
                      {r.status === "PAID" ? (
                        <span className="rounded-full bg-green-950 px-2 py-0.5 font-semibold text-green-300">✓ Paid</span>
                      ) : (
                        <span className="rounded-full bg-neutral-800 px-2 py-0.5 text-neutral-300">Pending</span>
                      )}
                      <button onClick={() => setSlip(r)} className="text-neutral-400 hover:text-white">
                        Payslip
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-2 text-xs text-neutral-500">
        Daily rate = monthly salary ÷ working days (Mon–Sat). Unpaid days = absences without leave + unpaid leave. Overtime = hours
        beyond your shift, paid at 1.5× the hourly rate.
      </p>

      {slip && <PayslipModal r={slip} month={monthOf(slip)} onClose={() => setSlip(null)} />}
    </div>
  );
}
