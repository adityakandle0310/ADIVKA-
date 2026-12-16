import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";

if (process.env.NODE_ENV === "production") {
  throw new Error("The development seed is disabled in production.");
}

const connectionString =
  process.env.DATABASE_URL ?? "postgresql://adivka:adivka_dev@127.0.0.1:5432/adivka?schema=public";
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });

const demoUsers = {
  guest: {
    id: "11111111-1111-4111-8111-111111111111",
    email: "guest@adivka.local",
    displayName: "Aarav Guest",
    role: "GUEST" as const,
  },
  owner: {
    id: "22222222-2222-4222-8222-222222222222",
    email: "owner@adivka.local",
    displayName: "Mira Owner",
    role: "OWNER" as const,
  },
  admin: {
    id: "33333333-3333-4333-8333-333333333333",
    email: "admin@adivka.local",
    displayName: "Dev Admin",
    role: "ADMIN" as const,
  },
};

async function main(): Promise<void> {
  for (const user of Object.values(demoUsers)) {
    await prisma.user.upsert({
      where: { id: user.id },
      create: user,
      update: { email: user.email, displayName: user.displayName, role: user.role, isActive: true },
    });
  }

  const ownerProfile = await prisma.ownerProfile.upsert({
    where: { userId: demoUsers.owner.id },
    create: {
      userId: demoUsers.owner.id,
      businessName: "ADIVKA Development Owner",
      verificationStatus: "APPROVED",
      verifiedAt: new Date(),
    },
    update: { businessName: "ADIVKA Development Owner", verificationStatus: "APPROVED" },
  });

  const property = await prisma.property.upsert({
    where: { slug: "adivka-development-stay-mumbai" },
    create: {
      ownerProfileId: ownerProfile.id,
      createdById: demoUsers.owner.id,
      title: "ADIVKA Development Stay",
      category: "HOTEL",
      slug: "adivka-development-stay-mumbai",
      description:
        "A clearly labelled local development listing used to exercise search, availability, and booking flows. It is not a real marketplace offer.",
      address: "10 Sample Road, Fort",
      city: "Mumbai",
      state: "Maharashtra",
      country: "India",
      timezone: "Asia/Kolkata",
      amenities: ["Wi-Fi", "Air conditioning", "Breakfast"],
      status: "APPROVED",
      bookingMode: "INSTANT",
    },
    update: {
      ownerProfileId: ownerProfile.id,
      category: "HOTEL",
      status: "APPROVED",
      bookingMode: "INSTANT",
    },
  });

  const roomType = await prisma.roomType.upsert({
    where: { id: "44444444-4444-4444-8444-444444444444" },
    create: {
      id: "44444444-4444-4444-8444-444444444444",
      propertyId: property.id,
      name: "Development Queen Room",
      description: "Development-only room type with clearly labelled sample pricing.",
      maxGuests: 2,
      maxRoomsPerBooking: 4,
      basePriceMinor: 450_000n,
      currency: "INR",
    },
    update: { propertyId: property.id, isActive: true },
  });

  const effectiveFrom = new Date(Date.now() - 365 * 86_400_000);
  await prisma.commissionRule.upsert({
    where: { name_version: { name: "LOCAL_DEMO_ZERO_COMMISSION", version: 1 } },
    create: {
      name: "LOCAL_DEMO_ZERO_COMMISSION",
      version: 1,
      rateBasisPoints: 0,
      basis: "ROOM_SUBTOTAL",
      effectiveFrom,
      isActive: true,
    },
    update: { isActive: true, effectiveFrom, effectiveTo: null, rateBasisPoints: 0 },
  });

  const start = new Date();
  start.setUTCHours(0, 0, 0, 0);
  for (let offset = 0; offset < 180; offset += 1) {
    const date = new Date(start.getTime() + offset * 86_400_000);
    await prisma.inventoryDay.upsert({
      where: { roomTypeId_date: { roomTypeId: roomType.id, date } },
      create: { roomTypeId: roomType.id, date, totalUnits: 3 },
      update: { totalUnits: 3 },
    });
  }

  console.info("Seeded local-only ADIVKA development identities and one labelled sample stay.");
}

main()
  .catch((error: unknown) => {
    console.error(
      "Development seed failed.",
      error instanceof Error ? error.message : "Unknown error",
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
