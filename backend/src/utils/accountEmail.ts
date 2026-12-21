import { prisma } from "./prisma";
import { AppError } from "./AppError";

/**
 * One email = one login. An address used by a staff account (admin portal)
 * can't also belong to a customer (customer portal), and vice versa, so the
 * same email never signs in to both sides.
 */

/** Throws 409 unless `email` is free for this customer record. */
export async function assertCustomerEmailAvailable(email: string | null | undefined, exceptCustomerId?: string) {
  if (!email) return;
  await assertEmailNotStaff(email);
  const other = await prisma.customer.findFirst({
    where: { email: { equals: email, mode: "insensitive" }, ...(exceptCustomerId ? { id: { not: exceptCustomerId } } : {}) },
    select: { id: true },
  });
  if (other) throw new AppError(409, "Another customer already uses this email");
}

/** Throws 409 if `email` belongs to a staff account. */
export async function assertEmailNotStaff(email: string | null | undefined) {
  if (!email) return;
  const staff = await prisma.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } }, select: { id: true } });
  if (staff) throw new AppError(409, "This email belongs to a staff account — use a different email");
}

/** Throws 409 if `email` already belongs to a customer. */
export async function assertEmailNotACustomer(email: string | null | undefined) {
  if (!email) return;
  const customer = await prisma.customer.findFirst({ where: { email: { equals: email, mode: "insensitive" } }, select: { id: true } });
  if (customer) throw new AppError(409, "This email belongs to a customer account — use a different email for staff");
}
