import { apiClient } from "./client";
import type { SalaryPayment } from "./types";

export async function listPayroll(month: string): Promise<SalaryPayment[]> {
  const { data } = await apiClient.get<SalaryPayment[]>("/payroll", { params: { month } });
  return data;
}

export interface MySalaryProfile {
  name: string;
  role: string;
  employeeCode: string | null;
  monthlySalary: string | number | null;
  payType: "MONTHLY" | "WEEKLY" | "DAILY";
  dailyRate: string | number | null;
  weeklyRate: string | number | null;
  hourlyRate: string | number | null;
  shiftStart: string;
  shiftEnd: string;
  joinedAt: string | null;
  epfMember: boolean;
  epfNumber: string | null;
  bankName: string | null;
  bankAccount: string | null;
}

/** The signed-in staff member's own salary setup and payroll history. */
export async function getMyPayroll(): Promise<{ profile: MySalaryProfile; records: SalaryPayment[] }> {
  const { data } = await apiClient.get<{ profile: MySalaryProfile; records: SalaryPayment[] }>("/payroll/mine");
  return data;
}

export async function generatePayroll(month: string): Promise<SalaryPayment[]> {
  const { data } = await apiClient.post<SalaryPayment[]>("/payroll/generate", { month });
  return data;
}

export async function markPayrollPaid(id: string): Promise<SalaryPayment> {
  const { data } = await apiClient.patch<SalaryPayment>(`/payroll/${id}/pay`);
  return data;
}
