/**
 * Live-demo starting state: a detailing station (BUSINESS_NAME) with its setup only.
 *
 * Wipes every table except the landing-page ones (site_images, site_content) and the migration
 * history, then inserts the demo logins (staff + one customer account with no vehicles), the service
 * catalogue and prices, packages, bays, damage types, stock items with opening stock, and the bank
 * account. No customers' vehicles, bookings, jobs, invoices or attendance — visitors create those.
 *
 * Only used when DEMO_MODE=true (see ./index.ts).
 */
import bcrypt from "bcryptjs";
import type { Prisma, VehicleType } from "@prisma/client";
import { prisma } from "../utils/prisma";
import { BUSINESS } from "../config/business";

export const DEMO_STAFF_PASSWORD = "Demo@2026";
export const DEMO_CUSTOMER_PASSWORD = "Customer@2026";
export const DEMO_INVENTORY_PIN = "1234";

export const DEMO_ACCOUNTS = [
  { role: "admin", label: "Owner / admin", description: "Everything: dashboard, bookings, jobs, invoices, inventory, staff and payroll.",
    email: "admin@vss.demo", password: DEMO_STAFF_PASSWORD, portal: "staff" },
  { role: "manager", label: "Manager", description: "Job board, quality checks, reports and daily operations.",
    email: "manager@vss.demo", password: DEMO_STAFF_PASSWORD, portal: "staff" },
  { role: "frontdesk", label: "Front desk", description: "Bookings, walk-ins, customers, invoices and payments.",
    email: "frontdesk@vss.demo", password: DEMO_STAFF_PASSWORD, portal: "staff" },
  { role: "technician", label: "Technician", description: "Assigned jobs, damage inspection on the 3D car, photos.",
    email: "kasun@vss.demo", password: DEMO_STAFF_PASSWORD, portal: "staff" },
  { role: "customer", label: "Customer", description: "Book a service, track the car live, approve repairs, pay.",
    email: "chaminda@demo.lk", password: DEMO_CUSTOMER_PASSWORD, portal: "customer" },
] as const;

const KEEP_TABLES = ["_prisma_migrations", "site_images", "site_content"];

const VEHICLE_FACTOR: Record<VehicleType, number> = {
  SEDAN: 1, HATCHBACK: 0.9, SUV: 1.3, VAN: 1.45, JEEP: 1.3, CAB: 1.35, LORRY: 1.8,
  SEVEN_SEATER: 1.4, BUS: 2.2, THREE_WHEELER: 0.6, MOTORBIKE: 0.4,
};
const priceFor = (base: number, t: VehicleType) => Math.round((base * VEHICLE_FACTOR[t]) / 50) * 50;

function at(dayOffset: number, hour: number, minute = 0): Date {
  const d = new Date();
  d.setDate(d.getDate() + dayOffset);
  d.setHours(hour, minute, 0, 0);
  return d;
}
const dateOnly = (dayOffset: number) => { const d = at(dayOffset, 0); return new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())); };

async function wipe() {
  const rows = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public'`;
  const tables = rows.map((r) => r.tablename).filter((t) => !KEEP_TABLES.includes(t));
  if (tables.length) {
    await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${tables.map((t) => `"${t}"`).join(", ")} RESTART IDENTITY CASCADE`);
  }
}

export async function seedDemo(): Promise<void> {
  await wipe();

  // ── Staff ──────────────────────────────────────────────────────────────
  const staffHash = await bcrypt.hash(DEMO_STAFF_PASSWORD, 10);
  const pinHash = await bcrypt.hash(DEMO_INVENTORY_PIN, 10);
  const mk = (data: Omit<Prisma.UserCreateInput, "passwordHash" | "inventoryPinHash">) =>
    prisma.user.create({ data: { ...data, passwordHash: staffHash, inventoryPinHash: pinHash, joinedAt: dateOnly(-400) } });

  const admin = await mk({ name: "Dilan Dias", email: "admin@vss.demo", phone: "0711000001", role: "ADMIN", employeeCode: "VS-001", monthlySalary: 150000 });
  await mk({ name: "Nuwan Perera", email: "manager@vss.demo", phone: "0711000002", role: "MANAGER", employeeCode: "VS-002", monthlySalary: 95000 });
  await mk({ name: "Sachini Silva", email: "frontdesk@vss.demo", phone: "0711000003", role: "RECEPTIONIST", employeeCode: "VS-003", monthlySalary: 65000 });
  await mk({ name: "Kasun Bandara", email: "kasun@vss.demo", phone: "0711000004", role: "TECHNICIAN", employeeCode: "VS-004", hourlyRate: 450, monthlySalary: 70000 });
  await mk({ name: "Ruwan Jayasinghe", email: "ruwan@vss.demo", phone: "0711000005", role: "TECHNICIAN", employeeCode: "VS-005", hourlyRate: 400, payType: "DAILY", dailyRate: 3000 });

  // ── Customer login (no vehicles or history — visitors add their own) ───
  await prisma.customer.create({
    data: { name: "Chaminda Perera", phone: "0771122334", email: "chaminda@demo.lk", address: "42/3 Galle Road, Colombo 03",
      passwordHash: await bcrypt.hash(DEMO_CUSTOMER_PASSWORD, 10) },
  });

  // ── Catalogue ──────────────────────────────────────────────────────────
  const exterior = await prisma.serviceCategory.create({ data: { name: "EXTERIOR" } });
  const interior = await prisma.serviceCategory.create({ data: { name: "INTERIOR" } });
  const types = Object.keys(VEHICLE_FACTOR) as VehicleType[];

  const serviceDefs = [
    { key: "wash", name: "Express Exterior Wash", cat: exterior.id, minutes: 30, base: 1500, description: "Foam wash, rinse, hand dry and tyre shine." },
    { key: "wax", name: "Full Wash & Wax", cat: exterior.id, minutes: 60, base: 3500, description: "Two-bucket wash, clay bar and carnauba wax." },
    { key: "polish", name: "Machine Polish", cat: exterior.id, minutes: 150, base: 9500, description: "One-step machine polish to lift swirls and restore gloss." },
    { key: "correction", name: "Paint Correction", cat: exterior.id, minutes: 300, base: 22000, description: "Multi-stage compound and polish for heavy swirls and scratches." },
    { key: "ceramic", name: "Ceramic Coating (2 yr)", cat: exterior.id, minutes: 480, base: 45000, description: "Decontamination, polish and a 2-year ceramic coating." },
    { key: "headlight", name: "Headlight Restoration", cat: exterior.id, minutes: 45, base: 4000, description: "Sand, polish and UV-seal both headlights." },
    { key: "engine", name: "Engine Bay Detail", cat: exterior.id, minutes: 45, base: 3000, description: "Degrease, steam clean and dress the engine bay." },
    { key: "interior", name: "Interior Deep Clean", cat: interior.id, minutes: 120, base: 7500, description: "Vacuum, steam, dashboard and door-card detail." },
    { key: "shampoo", name: "Seat & Carpet Shampoo", cat: interior.id, minutes: 90, base: 6000, description: "Hot-water extraction of seats and carpets." },
    { key: "odour", name: "Odour Removal (Ozone)", cat: interior.id, minutes: 40, base: 3500, description: "Ozone treatment for smoke and damp smells." },
    { key: "fullservice", name: "Full Service (Oil & Filters)", cat: null, minutes: 90, base: 14500, description: "Engine oil, oil filter, air filter and a 20-point check.", full: true },
  ];
  const svc: Record<string, { id: string; name: string; base: number; minutes: number }> = {};
  for (const s of serviceDefs) {
    const created = await prisma.service.create({
      data: {
        name: s.name, description: s.description, durationMinutes: s.minutes, categoryId: s.cat,
        isFullService: !!s.full,
        pricing: { create: types.map((t) => ({ vehicleType: t, price: priceFor(s.base, t) })) },
      },
    });
    svc[s.key] = { id: created.id, name: s.name, base: s.base, minutes: s.minutes };
  }

  await prisma.servicePackage.create({
    data: {
      name: "Showroom Package", description: "Wash & wax, machine polish and an interior deep clean, in one visit.",
      discountedPrice: 17500, durationMinutes: 300,
      services: { create: [{ serviceId: svc.wax.id }, { serviceId: svc.polish.id }, { serviceId: svc.interior.id }] },
    },
  });
  await prisma.servicePackage.create({
    data: {
      name: "New Car Protection", description: "Paint correction plus a 2-year ceramic coating.",
      discountedPrice: 60000, durationMinutes: 720,
      services: { create: [{ serviceId: svc.correction.id }, { serviceId: svc.ceramic.id }] },
    },
  });

  await Promise.all(
    ["Bay 1 · Wash", "Bay 2 · Polish", "Bay 3 · Detailing", "Bay 4 · Coating"].map((name) => prisma.bay.create({ data: { name } })),
  );

  await Promise.all([
    { name: "Stone Chip", defaultPrice: 1500, repairMinutes: 15, category: "EXTERIOR" as const },
    { name: "Small Scratch", defaultPrice: 2500, repairMinutes: 30, category: "EXTERIOR" as const },
    { name: "Deep Scratch", defaultPrice: 6500, repairMinutes: 60, category: "EXTERIOR" as const },
    { name: "Small Dent (PDR)", defaultPrice: 5000, repairMinutes: 45, category: "EXTERIOR" as const },
    { name: "Seat Stain", defaultPrice: 2000, repairMinutes: 20, category: "INTERIOR" as const },
  ].map((d) => prisma.damageType.create({ data: d })));

  // ── Inventory ──────────────────────────────────────────────────────────
  const itemDefs = [
    { key: "shampoo", name: "Car Shampoo (pH neutral)", unit: "L", qty: 38, reorder: 10, cost: 1800, category: "Wash", supplierName: "Lanka Detail Supplies" },
    { key: "wax", name: "Carnauba Paste Wax", unit: "kg", qty: 2.5, reorder: 1, cost: 9500, category: "Protection", supplierName: "Lanka Detail Supplies" },
    { key: "compound", name: "Cutting Compound", unit: "L", qty: 1.2, reorder: 2, cost: 12000, category: "Polishing", supplierName: "AutoGlanz Imports" },
    { key: "polish", name: "Finishing Polish", unit: "L", qty: 3.5, reorder: 2, cost: 11000, category: "Polishing", supplierName: "AutoGlanz Imports" },
    { key: "ceramic", name: "Ceramic Coating Kit (50 ml)", unit: "kit", qty: 4, reorder: 3, cost: 18500, category: "Protection", supplierName: "AutoGlanz Imports" },
    { key: "apc", name: "Interior All-Purpose Cleaner", unit: "L", qty: 14, reorder: 5, cost: 2200, category: "Interior", supplierName: "Lanka Detail Supplies" },
    { key: "towels", name: "Microfibre Towels", unit: "pcs", qty: 120, reorder: 40, cost: 350, category: "Consumables", supplierName: "Colombo Wholesale" },
    { key: "tyre", name: "Tyre Shine Gel", unit: "L", qty: 0.8, reorder: 2, cost: 2600, category: "Wash", supplierName: "Lanka Detail Supplies" },
  ];
  const item: Record<string, { id: string; qty: number; cost: number }> = {};
  for (const d of itemDefs) {
    const created = await prisma.inventoryItem.create({
      data: { name: d.name, unit: d.unit, quantityInStock: d.qty, reorderLevel: d.reorder, costPerUnit: d.cost, category: d.category, supplierName: d.supplierName, supplierPhone: "0112345678" },
    });
    item[d.key] = { id: created.id, qty: d.qty, cost: d.cost };
    await prisma.stockMovement.create({
      data: { itemId: created.id, type: "RECEIVED", quantity: d.qty, balanceAfter: d.qty, unitCost: d.cost, note: "Opening stock", userId: admin.id, createdAt: at(-30, 9) },
    });
  }
  await prisma.serviceConsumable.createMany({
    data: [
      { serviceId: svc.wash.id, itemId: item.shampoo.id, quantity: 0.15 },
      { serviceId: svc.wash.id, itemId: item.tyre.id, quantity: 0.05 },
      { serviceId: svc.wax.id, itemId: item.shampoo.id, quantity: 0.2 },
      { serviceId: svc.wax.id, itemId: item.wax.id, quantity: 0.05 },
      { serviceId: svc.polish.id, itemId: item.polish.id, quantity: 0.15 },
      { serviceId: svc.correction.id, itemId: item.compound.id, quantity: 0.25 },
      { serviceId: svc.correction.id, itemId: item.polish.id, quantity: 0.2 },
      { serviceId: svc.ceramic.id, itemId: item.ceramic.id, quantity: 1 },
      { serviceId: svc.interior.id, itemId: item.apc.id, quantity: 0.3 },
      { serviceId: svc.interior.id, itemId: item.towels.id, quantity: 4 },
    ],
  });

  await prisma.bankAccount.create({
    data: { bankName: "Commercial Bank", accountName: `${BUSINESS.name} (Pvt) Ltd`, accountNumber: "1000 2345 6789", branch: "Colombo" },
  });

  console.log(`[demo] ${BUSINESS.name} setup loaded (no sample customers or jobs)`);
}
