import "dotenv/config";
import { Queue, Worker, type Job } from "bullmq";
import { Redis } from "ioredis";
import { Prisma } from "./generated/prisma/client.js";
import { env } from "./config/env.js";
import { PrismaService } from "./prisma/prisma.service.js";

const queueName = "adivka-marketplace-jobs";
const prisma = new PrismaService();
const queueConnection = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });
const workerConnection = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });
const queue = new Queue(queueName, { connection: queueConnection });

async function expireHolds(): Promise<{ expired: number }> {
  const candidates = await prisma.inventoryHold.findMany({
    where: { status: "ACTIVE", expiresAt: { lte: new Date() } },
    orderBy: { expiresAt: "asc" },
    take: 100,
    select: { id: true },
  });
  let expired = 0;

  for (const candidate of candidates) {
    const changed = await prisma.$transaction(
      async (tx) => {
        const hold = await tx.inventoryHold.findUnique({
          where: { id: candidate.id },
          include: { lines: true, booking: { include: { payment: true } } },
        });
        if (!hold || hold.status !== "ACTIVE" || hold.expiresAt > new Date()) return false;

        for (const line of hold.lines) {
          const inventory = await tx.inventoryDay.updateMany({
            where: { roomTypeId: line.roomTypeId, date: line.date, heldUnits: { gte: line.units } },
            data: { heldUnits: { decrement: line.units }, version: { increment: 1 } },
          });
          if (inventory.count !== 1) throw new Error("Inventory hold counters are inconsistent.");
        }

        await tx.inventoryHold.update({ where: { id: hold.id }, data: { status: "EXPIRED" } });
        if (
          hold.booking.status === "PAYMENT_PENDING" &&
          hold.booking.payment?.status !== "CAPTURED"
        ) {
          await tx.booking.update({ where: { id: hold.bookingId }, data: { status: "EXPIRED" } });
          await tx.bookingStatusHistory.create({
            data: {
              bookingId: hold.bookingId,
              fromStatus: hold.booking.status,
              toStatus: "EXPIRED",
              reason: "Inventory hold expired.",
            },
          });
        } else if (
          hold.booking.payment?.status === "CAPTURED" &&
          hold.booking.status !== "PAYMENT_REVIEW_REQUIRED"
        ) {
          await tx.booking.update({
            where: { id: hold.bookingId },
            data: { status: "PAYMENT_REVIEW_REQUIRED" },
          });
          await tx.bookingStatusHistory.create({
            data: {
              bookingId: hold.bookingId,
              fromStatus: hold.booking.status,
              toStatus: "PAYMENT_REVIEW_REQUIRED",
              reason: "Captured payment requires reconciliation after the hold expired.",
            },
          });
        }
        await tx.auditLog.create({
          data: {
            action: "inventory_hold.expired",
            resource: "inventory_hold",
            resourceId: hold.id,
          },
        });
        return true;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
    if (changed) expired += 1;
  }
  return { expired };
}

async function processJob(job: Job): Promise<unknown> {
  if (job.name === "expire-inventory-holds") return expireHolds();
  return { skipped: true, reason: "Unknown job name" };
}

async function start(): Promise<void> {
  await queue.upsertJobScheduler(
    "inventory-hold-expiration",
    { every: 60_000 },
    { name: "expire-inventory-holds", data: {} },
  );
  const worker = new Worker(queueName, processJob, {
    connection: workerConnection,
    concurrency: 2,
  });
  worker.on("completed", (job) =>
    console.info(JSON.stringify({ event: "job.completed", jobId: job.id, name: job.name })),
  );
  worker.on("failed", (job, error) =>
    console.error(
      JSON.stringify({
        event: "job.failed",
        jobId: job?.id,
        name: job?.name,
        error: error.message,
      }),
    ),
  );
  console.info(JSON.stringify({ event: "worker.ready", queue: queueName }));

  const shutdown = async () => {
    await worker.close();
    await queue.close();
    await Promise.all([queueConnection.quit(), workerConnection.quit()]);
    await prisma.$disconnect();
  };
  process.once("SIGINT", () => void shutdown().finally(() => process.exit(0)));
  process.once("SIGTERM", () => void shutdown().finally(() => process.exit(0)));
}

start().catch(async (error: unknown) => {
  console.error("Worker startup failed.", error instanceof Error ? error.message : "Unknown error");
  await queue.close().catch(() => undefined);
  await Promise.all([
    queueConnection.quit().catch(() => undefined),
    workerConnection.quit().catch(() => undefined),
  ]);
  await prisma.$disconnect().catch(() => undefined);
  process.exitCode = 1;
});
