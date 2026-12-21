import "dotenv/config";
import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const STAFF_PASSWORD = "StaffPass123!";

/** Initial admin account only — add real staff from the Staff Portal. */
async function seedStaff() {
  const staff = [
    { name: "Admin User", email: "admin@autobody.test", phone: "0710000001", role: "ADMIN" as const },
  ];

  const passwordHash = await bcrypt.hash(STAFF_PASSWORD, 10);

  for (const s of staff) {
    await prisma.user.upsert({
      where: { email: s.email },
      update: {},
      create: { ...s, passwordHash },
    });
  }
  console.log(`Seeded ${staff.length} staff accounts (password: ${STAFF_PASSWORD})`);
}

/** Default landing-page gallery, replaceable later from the Admin Portal. */
async function seedSiteImages() {
  const slots = 7;
  for (let slot = 1; slot <= slots; slot++) {
    await prisma.siteImage.upsert({
      where: { slot },
      update: {},
      create: { slot, url: `/gallery-${slot}.jpg` },
    });
  }
  console.log(`Seeded ${slots} site gallery images`);
}

/** Default landing-page text/image content, editable later from the Admin Portal. */
async function seedSiteContent() {
  const landingContent = {
    contact: {
      location: "431/D, Ihala Kosgama, Kosgama",
      email: "hello@autobody.test",
      hours: "Mon - Sat: 8:00 AM - 6:00 PM",
      phone: "+94 71 969 7014 / +94 72 310 2373",
    },
    hero: {
      slides: [
        {
          eyebrow: "Keep your car shining",
          headlineA: "We Provide Car",
          headlineB: "Detailing",
          headlineC: "Services",
          body: "From a full wash and polish to paint correction, our certified specialists treat every panel with care so your car looks showroom-ready every visit.",
        },
        {
          eyebrow: "Protect your paintwork",
          headlineA: "We Provide Ceramic",
          headlineB: "Coating",
          headlineC: "Services",
          body: "A durable ceramic layer that guards your paint against UV, dust and minor scratches, while keeping that just-detailed shine for months.",
        },
      ],
    },
    features: [
      { title: "Quality Service", body: "Every wash, polish and coating job is inspected before handover.", dark: false },
      { title: "Online Booking", body: "Pick a service, a bay slot, and book in a couple of minutes.", dark: true },
      { title: "Certified Technicians", body: "Trained staff using proper equipment and detailing products.", dark: false },
      { title: "Fair Pricing", body: "Transparent pricing per vehicle type, shown before you book.", dark: true },
    ],
    about: {
      image: "https://plus.unsplash.com/premium_photo-1661443450192-f589ab785b62?fm=jpg&q=60&w=800&auto=format&fit=crop",
      paragraph:
        "D & D Auto Spa is a dedicated exterior & interior detailing station — wash, wax, polish, paint correction, ceramic coating and dent/scratch removal. No mechanical repairs, just a car that looks its absolute best.",
      bullets: [
        "We care about your car as much as you do.",
        "Certified & trained staff using proper equipment.",
        "Transparent pricing, booked online in minutes.",
      ],
    },
    services: [
      {
        title: "Auto Detailing",
        body: "A deep clean of your car's interior and exterior for a showroom-like finish.",
        image: "https://plus.unsplash.com/premium_photo-1682096769615-9c1729638821?fm=jpg&q=60&w=600&auto=format&fit=crop",
      },
      {
        title: "Express Exterior",
        body: "A quick, effective wash to remove dirt and grime and bring back the shine.",
        image: "https://images.unsplash.com/photo-1678383408281-b350a3a9b7e1?fm=jpg&q=60&w=600&auto=format&fit=crop",
      },
      {
        title: "Full Tire Wash",
        body: "We clean, shine and protect your tires and rims to keep them looking their best.",
        image: "https://images.unsplash.com/photo-1763596554080-0ead6713db60?fm=jpg&q=60&w=600&auto=format&fit=crop",
      },
      {
        title: "Protective Coating",
        body: "Premium ceramic coating to protect your paint from UV, dust and minor scratches.",
        image: "https://plus.unsplash.com/premium_photo-1663045588286-b9257e377a2e?fm=jpg&q=60&w=600&auto=format&fit=crop",
      },
    ],
  };

  await prisma.siteContent.upsert({
    where: { key: "landing" },
    update: {},
    create: { key: "landing", data: landingContent },
  });
  console.log("Seeded landing page content");
}

async function main() {
  await seedStaff();
  await seedSiteImages();
  await seedSiteContent();
  console.log("\nSeed complete.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
