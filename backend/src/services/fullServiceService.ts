import type { BookingStatus, FullServiceRecord, FullServiceStage, OilType, Prisma, UsagePattern } from "@prisma/client";
import { prisma } from "../utils/prisma";
import { AppError } from "../utils/AppError";
import { createAndSendNotification } from "./notificationService";
import { createWalkInJob, transitionBookingStatus } from "./bookingService";
import { ensureInvoiceForBooking } from "./invoiceService";
import { BUSINESS } from "../config/business";

// ─────────────────────────────────────────────────────────────────────
// "Whichever comes first" next-service rules
//
// Counting kilometres alone is the classic mistake: a car driven 4–5
// times a month can take two years to cover 5,000 km, by which time the
// oil has aged out and is damaging the engine. So every record gets BOTH
// a km target and a date target, and the reminder goes out for whichever
// is reached first.
// ─────────────────────────────────────────────────────────────────────

/** Default oil-change interval (km) by oil type. Staff can override per record. */
export const OIL_INTERVAL_KM: Record<OilType, number> = {
  MINERAL: 3_000,
  SEMI_SYNTHETIC: 5_000,
  FULLY_SYNTHETIC: 7_000,
};

/**
 * Time limit by usage pattern, and the checkpoint where the reminder goes
 * out. The reminder is sent at the EARLIER of the pattern's checkpoint and
 * two weeks before the due date:
 *  - HIGH (daily, high running):     due in 2 months, nudge at 45 days
 *  - NORMAL (regular running):       due in 6 months, reminder at 4 months
 *  - LOW (weekend / occasional):     due in 6 months (mandatory), reminder
 *                                    2 weeks before, km reached or not
 */
export const USAGE_RULES: Record<UsagePattern, { timeLimitMonths: number; reminderAfterDays: number | null }> = {
  HIGH: { timeLimitMonths: 2, reminderAfterDays: 45 },
  NORMAL: { timeLimitMonths: 6, reminderAfterDays: 120 },
  LOW: { timeLimitMonths: 6, reminderAfterDays: null },
};

const REMINDER_DAYS_BEFORE_DUE = 14;
// Fewer days than this between visits gives a meaningless daily average.
const MIN_DAYS_FOR_AVERAGE = 7;

export const USAGE_LABELS: Record<UsagePattern, string> = {
  HIGH: "Daily High Running",
  NORMAL: "Normal / Regular Running",
  LOW: "Weekend / Occasional Running",
};

export const OIL_TYPE_LABELS: Record<OilType, string> = {
  MINERAL: "Mineral",
  SEMI_SYNTHETIC: "Semi-Synthetic",
  FULLY_SYNTHETIC: "Fully Synthetic",
};

// ── Date helpers (calendar dates in server local time, stored as @db.Date) ──

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function addDays(d: Date, days: number): Date {
  const r = startOfDay(d);
  r.setDate(r.getDate() + days);
  return r;
}

function addMonths(d: Date, months: number): Date {
  const r = startOfDay(d);
  const day = r.getDate();
  r.setDate(1);
  r.setMonth(r.getMonth() + months);
  // Clamp 31 Jan + 1 month to 28/29 Feb rather than rolling into March.
  const lastDay = new Date(r.getFullYear(), r.getMonth() + 1, 0).getDate();
  r.setDate(Math.min(day, lastDay));
  return r;
}

function daysBetween(a: Date, b: Date): number {
  return Math.round((startOfDay(b).getTime() - startOfDay(a).getTime()) / 86_400_000);
}

/** "YYYY-MM-DD" in local time. Prisma hands @db.Date back as UTC midnight, so read those with utc=true. */
export function ymd(d: Date, utc = false): string {
  const y = utc ? d.getUTCFullYear() : d.getFullYear();
  const m = (utc ? d.getUTCMonth() : d.getMonth()) + 1;
  const day = utc ? d.getUTCDate() : d.getDate();
  return `${y}-${String(m).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** A local calendar date as the UTC-midnight Date Prisma expects for a @db.Date column. */
function toDbDate(d: Date): Date {
  return new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
}

// ── Previous visit / average daily km ──

export interface PreviousVisit {
  date: Date;
  odometerKm: number;
  source: "FULL_SERVICE" | "BOOKING";
}

/**
 * The vehicle's most recent earlier odometer reading: its last full-service
 * record, or failing that its last booking with a mileage. Used for the
 * "(today's odometer − last odometer) ÷ days elapsed" daily average.
 */
export async function findPreviousVisit(vehicleId: string, before: Date, excludeRecordId?: string): Promise<PreviousVisit | null> {
  const [record, booking] = await Promise.all([
    prisma.fullServiceRecord.findFirst({
      where: { vehicleId, createdAt: { lt: before }, ...(excludeRecordId ? { id: { not: excludeRecordId } } : {}) },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true, odometerKm: true },
    }),
    prisma.booking.findFirst({
      where: { vehicleId, mileage: { not: null }, scheduledAt: { lt: before }, status: { not: "CANCELLED" } },
      orderBy: { scheduledAt: "desc" },
      select: { scheduledAt: true, mileage: true },
    }),
  ]);
  const candidates: PreviousVisit[] = [];
  if (record) candidates.push({ date: record.createdAt, odometerKm: record.odometerKm, source: "FULL_SERVICE" });
  if (booking?.mileage != null) candidates.push({ date: booking.scheduledAt, odometerKm: booking.mileage, source: "BOOKING" });
  candidates.sort((a, b) => b.date.getTime() - a.date.getTime());
  return candidates[0] ?? null;
}

export interface ServiceCalculation {
  intervalKm: number;
  timeLimitMonths: number;
  nextServiceKm: number;
  /** Date by time limit alone. */
  timeDueDate: string;
  /** Date the km target is predicted to be reached, from the daily average (null when unknown). */
  kmDueDate: string | null;
  /** Whichever comes first. */
  nextServiceDate: string;
  dueBy: "TIME" | "MILEAGE";
  reminderDate: string;
  avgDailyKm: number | null;
  previousVisit: { date: string; odometerKm: number; source: PreviousVisit["source"]; daysAgo: number } | null;
  /** Set when the entered odometer is lower than the last recorded one. */
  warning: string | null;
}

export function calculateNextService(input: {
  serviceDate: Date;
  odometerKm: number;
  usagePattern: UsagePattern;
  oilType: OilType;
  intervalKm?: number | null;
  previousVisit: PreviousVisit | null;
}): ServiceCalculation {
  const intervalKm = input.intervalKm && input.intervalKm > 0 ? input.intervalKm : OIL_INTERVAL_KM[input.oilType];
  const rule = USAGE_RULES[input.usagePattern];
  const serviceDate = startOfDay(input.serviceDate);

  let avgDailyKm: number | null = null;
  let warning: string | null = null;
  const prev = input.previousVisit;
  if (prev) {
    const days = daysBetween(prev.date, serviceDate);
    const km = input.odometerKm - prev.odometerKm;
    if (km < 0) {
      warning = `Odometer is lower than the last recorded reading (${prev.odometerKm.toLocaleString("en-US")} km on ${ymd(prev.date)}). Please double-check it.`;
    } else if (days >= MIN_DAYS_FOR_AVERAGE && km > 0) {
      avgDailyKm = Math.round((km / days) * 100) / 100;
    }
  }

  const timeDue = addMonths(serviceDate, rule.timeLimitMonths);
  const kmDue = avgDailyKm ? addDays(serviceDate, Math.max(1, Math.ceil(intervalKm / avgDailyKm))) : null;
  const dueByMileage = kmDue !== null && kmDue < timeDue;
  const nextDate = dueByMileage ? kmDue! : timeDue;

  // Reminder: the earlier of the pattern's checkpoint and two weeks before
  // the due date — but never before a week after the service, and never
  // after the due date itself.
  let reminder = addDays(nextDate, -REMINDER_DAYS_BEFORE_DUE);
  if (rule.reminderAfterDays !== null) {
    const checkpoint = addDays(serviceDate, rule.reminderAfterDays);
    if (checkpoint < reminder) reminder = checkpoint;
  }
  const earliest = addDays(serviceDate, Math.min(7, Math.max(1, daysBetween(serviceDate, nextDate) - 1)));
  if (reminder < earliest) reminder = earliest;
  if (reminder > nextDate) reminder = nextDate;

  return {
    intervalKm,
    timeLimitMonths: rule.timeLimitMonths,
    nextServiceKm: input.odometerKm + intervalKm,
    timeDueDate: ymd(timeDue),
    kmDueDate: kmDue ? ymd(kmDue) : null,
    nextServiceDate: ymd(nextDate),
    dueBy: dueByMileage ? "MILEAGE" : "TIME",
    reminderDate: ymd(reminder),
    avgDailyKm,
    previousVisit: prev
      ? { date: ymd(prev.date), odometerKm: prev.odometerKm, source: prev.source, daysAgo: daysBetween(prev.date, serviceDate) }
      : null,
    warning,
  };
}

function calcToDbFields(c: ServiceCalculation) {
  const parse = (s: string) => {
    const [y, m, d] = s.split("-").map(Number);
    return toDbDate(new Date(y, m - 1, d));
  };
  return {
    intervalKm: c.intervalKm,
    timeLimitMonths: c.timeLimitMonths,
    avgDailyKm: c.avgDailyKm,
    nextServiceKm: c.nextServiceKm,
    nextServiceDate: parse(c.nextServiceDate),
    reminderDate: parse(c.reminderDate),
  };
}

// ── CRUD ──

const bookingSummarySelect = {
  id: true,
  scheduledAt: true,
  status: true,
  isWalkIn: true,
  services: { select: { price: true, service: { select: { name: true } }, package: { select: { name: true } } } },
  jobCard: {
    select: {
      id: true,
      invoice: {
        select: {
          id: true,
          invoiceNumber: true,
          total: true,
          status: true,
          payments: { select: { amount: true, status: true } },
        },
      },
    },
  },
} satisfies Prisma.BookingSelect;

export const recordInclude = {
  customer: { select: { id: true, name: true, phone: true, email: true } },
  vehicle: true,
  createdBy: { select: { id: true, name: true } },
  booking: { select: bookingSummarySelect },
} satisfies Prisma.FullServiceRecordInclude;

type BookingSummary = Prisma.BookingGetPayload<{ select: typeof bookingSummarySelect }>;

/**
 * Bookings / walk-in jobs a full service can be done under: the vehicle's
 * open ones, plus any completed in the last 3 days (a record entered after
 * the fact), minus those already linked to another full service.
 */
async function linkableBookings(vehicleId: string, keepRecordId?: string): Promise<BookingSummary[]> {
  return prisma.booking.findMany({
    where: {
      vehicleId,
      OR: [
        { status: { in: ["PENDING", "CONFIRMED", "IN_PROGRESS", "QUALITY_CHECK", "READY"] } },
        { status: "COMPLETED", scheduledAt: { gte: addDays(new Date(), -3) } },
      ],
      AND: [{ OR: [{ fullServiceRecord: null }, ...(keepRecordId ? [{ fullServiceRecord: { id: keepRecordId } }] : [])] }],
    },
    orderBy: { scheduledAt: "desc" },
    take: 20,
    select: bookingSummarySelect,
  });
}

/** Throws unless the booking belongs to this vehicle and isn't another record's. */
async function assertLinkable(bookingId: string, vehicleId: string, recordId?: string) {
  const b = await prisma.booking.findUnique({
    where: { id: bookingId },
    select: { vehicleId: true, status: true, fullServiceRecord: { select: { id: true } } },
  });
  if (!b) throw new AppError(404, "Booking not found");
  if (b.vehicleId !== vehicleId) throw new AppError(400, "That booking is for a different vehicle");
  if (b.status === "CANCELLED") throw new AppError(400, "That booking was cancelled");
  if (b.fullServiceRecord && b.fullServiceRecord.id !== recordId) {
    throw new AppError(409, "That booking is already linked to another full service");
  }
}

/** Record the intake odometer on the booking too, if it doesn't have one yet. */
async function syncBookingMileage(bookingId: string, odometerKm: number) {
  await prisma.booking.updateMany({ where: { id: bookingId, mileage: null }, data: { mileage: odometerKm } });
}

/** Invoice figures for the report: total, verified payments, balance. */
export function billSummary(booking: BookingSummary | null) {
  const inv = booking?.jobCard?.invoice;
  if (!inv) return null;
  const total = Number(inv.total);
  const paid = inv.payments.filter((p) => p.status === "VERIFIED").reduce((sum, p) => sum + Number(p.amount), 0);
  return {
    invoiceId: inv.id,
    invoiceNumber: `INV-${String(inv.invoiceNumber).padStart(6, "0")}`,
    total,
    paid,
    balance: Math.max(0, Math.round((total - paid) * 100) / 100),
    status: inv.status,
  };
}

export type RecordWithRelations = Prisma.FullServiceRecordGetPayload<{ include: typeof recordInclude }>;

export interface RecordFields {
  bookingId?: string | null;
  /** No booking to link? The full-service catalog item to open a walk-in job for (it carries the price). */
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

export async function previewForVehicle(vehicleId: string, f: Pick<RecordFields, "odometerKm" | "usagePattern" | "oilType" | "intervalKm">, recordId?: string) {
  let serviceDate = new Date();
  if (recordId) {
    const existing = await prisma.fullServiceRecord.findUnique({ where: { id: recordId }, select: { createdAt: true } });
    if (existing) serviceDate = existing.createdAt;
  }
  const previousVisit = await findPreviousVisit(vehicleId, serviceDate, recordId);
  return calculateNextService({ serviceDate, ...f, previousVisit });
}

/** Everything the intake form needs to pre-fill once a registered vehicle is picked. */
export async function vehicleContext(vehicleId: string) {
  const vehicle = await prisma.vehicle.findUnique({
    where: { id: vehicleId },
    include: { customer: { select: { id: true, name: true, phone: true, email: true, address: true } } },
  });
  if (!vehicle) throw new AppError(404, "Vehicle not found");
  const history = await prisma.fullServiceRecord.findMany({
    where: { vehicleId },
    orderBy: { createdAt: "desc" },
    take: 10,
    include: recordInclude,
  });
  const previousVisit = await findPreviousVisit(vehicleId, new Date());
  const open = history.find((r) => r.stage !== "COMPLETED") ?? null;
  const bookings = await linkableBookings(vehicleId, open?.id);
  return { vehicle, customer: vehicle.customer, history, previousVisit, openRecordId: open?.id ?? null, bookings };
}

export async function createRecord(input: RecordFields & { vehicleId: string }, userId?: string) {
  const vehicle = await prisma.vehicle.findUnique({ where: { id: input.vehicleId } });
  if (!vehicle) throw new AppError(404, "Vehicle not found");
  const open = await prisma.fullServiceRecord.findFirst({
    where: { vehicleId: vehicle.id, stage: { not: "COMPLETED" } },
    select: { id: true },
  });
  if (open) throw new AppError(409, `${vehicle.plateNumber} already has a full service in progress — open that one instead.`);
  if (input.bookingId) await assertLinkable(input.bookingId, vehicle.id);

  const now = new Date();
  const calc = calculateNextService({ serviceDate: now, ...input, previousVisit: await findPreviousVisit(vehicle.id, now) });
  const { vehicleId, intervalKm: _i, serviceId, ...fields } = input;

  // No booking to do it under? Open the walk-in job (and so its job card and,
  // later, its invoice) right here, so the admin never has to go to Daily Jobs.
  const autoJob = !fields.bookingId && serviceId
    ? await createWalkInJob({ customerId: vehicle.customerId, vehicleId, items: [{ serviceId }], mileage: input.odometerKm, actor: { userId: userId ?? null } })
    : null;
  const bookingId = fields.bookingId ?? autoJob?.id ?? null;
  if (fields.bookingId) await syncBookingMileage(fields.bookingId, input.odometerKm);

  try {
    return await prisma.fullServiceRecord.create({
      data: {
        ...fields,
        bookingId,
        warningLights: fields.warningLights ?? [],
        vehicleId,
        customerId: vehicle.customerId,
        createdById: userId ?? null,
        ...calcToDbFields(calc),
      },
      include: recordInclude,
    });
  } catch (err) {
    // Don't leave an orphan job behind if the record itself couldn't be saved.
    if (autoJob) {
      await transitionBookingStatus(autoJob.id, "CANCELLED", { userId: userId ?? null, notes: "Full service could not be saved" }).catch(() => {});
    }
    throw err;
  }
}

export async function updateRecord(id: string, patch: Partial<RecordFields>, userId?: string) {
  const existing = await prisma.fullServiceRecord.findUnique({ where: { id } });
  if (!existing) throw new AppError(404, "Service record not found");

  // "Create job" on a record that has no booking: open the walk-in job now
  // and catch it up to the stage the service is already at.
  const { serviceId, ...rest } = patch;
  patch = rest;
  let jobWarning: string | null = null;
  if (serviceId && !patch.bookingId && !existing.bookingId) {
    if (existing.stage === "COMPLETED") throw new AppError(400, "This service is completed — link an existing job instead.");
    const job = await createWalkInJob({
      customerId: existing.customerId,
      vehicleId: existing.vehicleId,
      items: [{ serviceId }],
      mileage: patch.odometerKm ?? existing.odometerKm,
      actor: { userId: userId ?? null },
    });
    await prisma.fullServiceRecord.update({ where: { id }, data: { bookingId: job.id } });
    jobWarning = await syncLinkedJob(job.id, existing.stage, userId ?? null);
  }

  const recalcKeys: (keyof RecordFields)[] = ["odometerKm", "usagePattern", "oilType", "intervalKm"];
  const needsRecalc = recalcKeys.some((k) => patch[k] !== undefined);
  if (existing.stage === "COMPLETED" && needsRecalc) {
    throw new AppError(400, "This service is completed — its mileage and next-service target can no longer change.");
  }

  if (patch.bookingId) {
    await assertLinkable(patch.bookingId, existing.vehicleId, existing.id);
    await syncBookingMileage(patch.bookingId, patch.odometerKm ?? existing.odometerKm);
  }
  const { intervalKm, ...fields } = patch;
  let calcFields = {};
  if (needsRecalc) {
    const calc = calculateNextService({
      serviceDate: existing.createdAt,
      odometerKm: patch.odometerKm ?? existing.odometerKm,
      usagePattern: patch.usagePattern ?? existing.usagePattern,
      oilType: patch.oilType ?? existing.oilType,
      // Changing the oil type resets a custom interval back to that oil's default.
      intervalKm: intervalKm !== undefined ? intervalKm : patch.oilType && patch.oilType !== existing.oilType ? null : existing.intervalKm,
      previousVisit: await findPreviousVisit(existing.vehicleId, existing.createdAt, existing.id),
    });
    calcFields = calcToDbFields(calc);
  }
  const record = await prisma.fullServiceRecord.update({ where: { id }, data: { ...fields, ...calcFields }, include: recordInclude });
  return { ...record, jobWarning };
}

const STAGE_ORDER: FullServiceStage[] = ["WAITING", "IN_PROGRESS", "QUALITY_CHECK", "READY", "COMPLETED"];

// The linked job follows its full service: WAITING is a confirmed job, and
// each later stage is the job status of the same name.
const JOB_FLOW: BookingStatus[] = ["PENDING", "CONFIRMED", "IN_PROGRESS", "QUALITY_CHECK", "READY", "COMPLETED"];
const JOB_STATUS_FOR_STAGE: Record<FullServiceStage, BookingStatus> = {
  WAITING: "CONFIRMED",
  IN_PROGRESS: "IN_PROGRESS",
  QUALITY_CHECK: "QUALITY_CHECK",
  READY: "READY",
  COMPLETED: "COMPLETED",
};

/**
 * Steps the linked job forward (one status at a time, through the normal
 * booking state machine) until it matches the full service's stage, and
 * drafts its invoice from QUALITY_CHECK on. Never moves a job backwards.
 * Returns a message instead of throwing when the job can't follow (e.g. a
 * scheduled booking still waiting on its damage inspection, or an unpaid
 * walk-in that can't be marked completed yet); the full service still moves.
 */
async function syncLinkedJob(bookingId: string, stage: FullServiceStage, userId: string | null): Promise<string | null> {
  const target = JOB_FLOW.indexOf(JOB_STATUS_FOR_STAGE[stage]);
  try {
    for (let guard = 0; guard < JOB_FLOW.length; guard++) {
      const b = await prisma.booking.findUnique({ where: { id: bookingId }, select: { status: true } });
      if (!b || b.status === "CANCELLED") return "The linked job was cancelled, so it wasn't moved.";
      const at = JOB_FLOW.indexOf(b.status);
      if (at >= target) break;
      const next = JOB_FLOW[at + 1];
      if (next === "COMPLETED") {
        // A walk-in job closes only once paid; that's expected at handover, not an error.
        const job = await prisma.booking.findUnique({ where: { id: bookingId }, select: { isWalkIn: true, jobCard: { select: { invoice: { select: { status: true } } } } } });
        if (job?.isWalkIn && job.jobCard?.invoice?.status !== "PAID") {
          return "The bill isn't fully paid yet. The job will close automatically once the invoice is paid.";
        }
      }
      await transitionBookingStatus(bookingId, next, { userId, notes: "Moved along with its full service" });
      if (next === "QUALITY_CHECK") await ensureInvoiceForBooking(bookingId);
    }
    if (target >= JOB_FLOW.indexOf("QUALITY_CHECK")) await ensureInvoiceForBooking(bookingId);
    return null;
  } catch (err) {
    if (!(err instanceof AppError)) console.error("[full-service] job sync failed:", err);
    return `The linked job didn't move: ${err instanceof AppError ? err.message : "unexpected error"}`;
  }
}

export async function setStage(id: string, stage: FullServiceStage, opts: { sendReport?: boolean; userId?: string }) {
  const existing = await prisma.fullServiceRecord.findUnique({ where: { id } });
  if (!existing) throw new AppError(404, "Service record not found");
  if (existing.stage === "COMPLETED") throw new AppError(400, "This service is already completed");
  if (STAGE_ORDER.indexOf(stage) < STAGE_ORDER.indexOf(existing.stage) - 1) {
    throw new AppError(400, "A service can only move back one stage at a time");
  }

  const completing = stage === "COMPLETED";
  const record = await prisma.$transaction(async (tx) => {
    const updated = await tx.fullServiceRecord.update({
      where: { id },
      data: { stage, ...(completing ? { completedAt: new Date() } : {}) },
      include: recordInclude,
    });
    if (completing) {
      // Keep the vehicle's "latest odometer" current, but never wind it back.
      const v = await tx.vehicle.findUnique({ where: { id: existing.vehicleId }, select: { mileage: true } });
      if (v && (v.mileage == null || v.mileage < existing.odometerKm)) {
        await tx.vehicle.update({ where: { id: existing.vehicleId }, data: { mileage: existing.odometerKm } });
      }
    }
    return updated;
  });

  // Move the job (and draft its invoice) before the report goes out, so the bill is in it.
  const jobWarning = existing.bookingId ? await syncLinkedJob(existing.bookingId, stage, opts.userId ?? null) : null;

  let reportStatus: string | null = null;
  if (completing && opts.sendReport) reportStatus = await sendServiceReport(id);
  return { record: existing.bookingId || reportStatus ? await getRecord(id) : record, reportStatus, jobWarning };
}

export async function getRecord(id: string) {
  const r = await prisma.fullServiceRecord.findUnique({ where: { id }, include: recordInclude });
  if (!r) throw new AppError(404, "Service record not found");
  return r;
}

export async function listRecords(filter: { stage?: FullServiceStage | "ACTIVE"; search?: string }) {
  const where: Prisma.FullServiceRecordWhereInput = {};
  if (filter.stage === "ACTIVE") where.stage = { not: "COMPLETED" };
  else if (filter.stage) where.stage = filter.stage;
  if (filter.search) {
    const s = filter.search;
    where.OR = [
      { customer: { name: { contains: s, mode: "insensitive" } } },
      { customer: { phone: { contains: s } } },
      { vehicle: { plateNumber: { contains: s, mode: "insensitive" } } },
    ];
  }
  return prisma.fullServiceRecord.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: filter.stage === "ACTIVE" ? 200 : 100,
    include: recordInclude,
  });
}

/** Completed records whose reminder is due within the next N days (or overdue and not yet sent). */
export async function upcomingReminders(days = 30) {
  const until = toDbDate(addDays(new Date(), days));
  const rows = await prisma.fullServiceRecord.findMany({
    where: { stage: "COMPLETED", reminderDate: { lte: until } },
    orderBy: { reminderDate: "asc" },
    include: recordInclude,
    take: 200,
  });
  return filterLatestPerVehicle(rows);
}

/** Drop records that a later full service on the same vehicle has superseded. */
async function filterLatestPerVehicle<T extends FullServiceRecord>(rows: T[]): Promise<T[]> {
  if (rows.length === 0) return rows;
  const latest = await prisma.fullServiceRecord.groupBy({
    by: ["vehicleId"],
    where: { vehicleId: { in: [...new Set(rows.map((r) => r.vehicleId))] } },
    _max: { createdAt: true },
  });
  const latestAt = new Map(latest.map((l) => [l.vehicleId, l._max.createdAt?.getTime()]));
  return rows.filter((r) => latestAt.get(r.vehicleId) === r.createdAt.getTime());
}

export async function deleteRecord(id: string) {
  const existing = await prisma.fullServiceRecord.findUnique({ where: { id }, select: { stage: true } });
  if (!existing) throw new AppError(404, "Service record not found");
  if (existing.stage === "COMPLETED") throw new AppError(400, "Completed service records are kept as the vehicle's history");
  await prisma.fullServiceRecord.delete({ where: { id } });
}

export async function markStickerPrinted(id: string) {
  await getRecord(id);
  return prisma.fullServiceRecord.update({ where: { id }, data: { stickerPrintedAt: new Date() }, include: recordInclude });
}

// ── WhatsApp: digital service report + automatic reminder ──

const fmtKm = (n: number) => `${n.toLocaleString("en-US")} km`;
const fmtMoney = (n: number) => `Rs. ${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const FRONTEND_URL = (process.env.FRONTEND_URL || "http://localhost:5180").replace(/\/$/, "");

export function buildServiceReport(r: RecordWithRelations): string {
  const v = r.vehicle;
  const oil = [r.oilBrand, r.oilGrade].filter(Boolean).join(" ");
  const oilExtra = [OIL_TYPE_LABELS[r.oilType], r.oilLiters ? `${Number(r.oilLiters)} L` : null].filter(Boolean).join(", ");
  const filters = [r.oilFilterReplaced ? "Oil filter" : null, r.airFilterReplaced ? "Air filter" : null].filter(Boolean);
  const lines = [
    `*${BUSINESS.name} — Digital Service Report*`,
    "",
    `Hi ${r.customer.name},`,
    `Vehicle: ${v.make} ${v.model} (${v.plateNumber})`,
    `Service date: ${ymd(r.completedAt ?? r.createdAt)}`,
    "",
    `Current Mileage: ${fmtKm(r.odometerKm)}`,
    `Next Service: ${fmtKm(r.nextServiceKm)} OR ${ymd(r.nextServiceDate, true)} (whichever comes first)`,
    `Oil Used: ${oil}${oilExtra ? ` (${oilExtra})` : ""}`,
    `Filters replaced: ${filters.length ? filters.join(", ") : "None"}`,
  ];
  if (r.warningLights.length) lines.push(`Dashboard warnings noted: ${r.warningLights.join(", ")}`);
  if (r.mechanicNotes) lines.push(`Mechanic Note: ${r.mechanicNotes}`);
  const bill = billSummary(r.booking);
  if (bill && r.booking) {
    lines.push("", `*Bill: ${bill.invoiceNumber}*`, `Total: ${fmtMoney(bill.total)}`);
    if (bill.balance <= 0) {
      lines.push("Status: Paid - thank you!");
    } else {
      if (bill.paid > 0) lines.push(`Paid: ${fmtMoney(bill.paid)}`);
      lines.push(`Balance due: ${fmtMoney(bill.balance)}`);
    }
    lines.push(`View${bill.balance > 0 ? " & pay" : ""} your bill: ${FRONTEND_URL}/portal/bookings/${r.booking.id}`);
  }
  lines.push("", `We'll send you a reminder before your next service is due. Thank you for choosing ${BUSINESS.name}!`);
  return lines.join("\n");
}

export async function sendServiceReport(id: string): Promise<string> {
  const r = await getRecord(id);
  if (r.stage !== "COMPLETED") throw new AppError(400, "The service report is sent once the service is completed");
  const n = await createAndSendNotification({
    customerId: r.customerId,
    type: "SERVICE_REPORT",
    message: buildServiceReport(r),
    channel: "WHATSAPP",
  });
  if (n.status === "SENT") await prisma.fullServiceRecord.update({ where: { id }, data: { reportSentAt: new Date() } });
  return n.status;
}

export function buildReminder(r: RecordWithRelations): string {
  const v = r.vehicle;
  const vehicle = `${v.make} ${v.model} (${v.plateNumber})`;
  const due = ymd(r.nextServiceDate, true);
  let body: string;
  if (r.usagePattern === "LOW") {
    body = `Your engine oil's time limit is up on ${due} — even if you haven't reached ${fmtKm(r.nextServiceKm)}, oil ages and stops protecting the engine. Please book your next service.`;
  } else if (r.usagePattern === "HIGH") {
    body = `If your odometer has reached ${fmtKm(r.nextServiceKm)} (${fmtKm(r.intervalKm)} since your last service at ${fmtKm(r.odometerKm)}), it's time for your next service — and at the latest by ${due}.`;
  } else {
    body = `Your next service is due at ${fmtKm(r.nextServiceKm)} or on ${due}, whichever comes first.`;
  }
  return `Hi ${r.customer.name}, a friendly reminder from ${BUSINESS.name} about your ${vehicle}.\n\n${body}\n\nReply to this message or book online to reserve a slot.`;
}

export async function sendReminder(id: string): Promise<string> {
  const r = await getRecord(id);
  if (r.stage !== "COMPLETED") throw new AppError(400, "Reminders are for completed services");
  const n = await createAndSendNotification({
    customerId: r.customerId,
    type: "SERVICE_REMINDER",
    message: buildReminder(r),
    channel: "WHATSAPP",
  });
  await prisma.fullServiceRecord.update({ where: { id }, data: { reminderSentAt: new Date() } });
  return n.status;
}

/**
 * Background job: every 30 minutes during business hours, WhatsApp the
 * reminder for each completed service whose reminder date has arrived,
 * unless the vehicle has since come back for another full service.
 * Disable with FULL_SERVICE_REMINDERS_ENABLED=false.
 */
export function startServiceReminderScheduler() {
  if (process.env.FULL_SERVICE_REMINDERS_ENABLED === "false") {
    console.log("[full-service] reminder scheduler disabled (FULL_SERVICE_REMINDERS_ENABLED=false)");
    return;
  }
  const tick = async () => {
    const now = new Date();
    if (now.getHours() < 9 || now.getHours() >= 19) return;
    try {
      const due = await prisma.fullServiceRecord.findMany({
        where: { stage: "COMPLETED", reminderSentAt: null, reminderDate: { lte: toDbDate(now) } },
        take: 50,
      });
      for (const r of await filterLatestPerVehicle(due)) {
        // Claim first so a slow send can't double-fire on the next tick.
        const claimed = await prisma.fullServiceRecord.updateMany({
          where: { id: r.id, reminderSentAt: null },
          data: { reminderSentAt: new Date() },
        });
        if (claimed.count === 0) continue;
        const full = await getRecord(r.id);
        const n = await createAndSendNotification({
          customerId: full.customerId,
          type: "SERVICE_REMINDER",
          message: buildReminder(full),
          channel: "WHATSAPP",
        });
        console.log(`[full-service] reminder for ${full.vehicle.plateNumber}: ${n.status}`);
      }
    } catch (err) {
      console.error("[full-service] reminder run failed:", err);
    }
  };
  setInterval(tick, 30 * 60_000);
  setTimeout(tick, 60_000);
}
