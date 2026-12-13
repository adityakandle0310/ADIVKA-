import "dotenv/config";
import { Queue, Worker, type Job } from "bullmq";
import { Redis } from "ioredis";
import { Prisma } from "./generated/prisma/client.js";
import { env } from "./config/env.js";
import { PrismaService } from "./prisma/prisma.service.js";
import { EmailDeliveryService } from "./auth/email-delivery.service.js";
import { bookingNotificationRecipients } from "./notifications/booking-notification.js";
import { notificationEmail } from "./notifications/notification-email.js";

const queueName = "adivka-marketplace-jobs";
const prisma = new PrismaService();
const queueConnection = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });
const workerConnection = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });
const queue = new Queue(queueName, { connection: queueConnection });
const emailDelivery = new EmailDeliveryService();

async function dispatchPendingNotifications(): Promise<{ queued: number }> {
  await prisma.notification.updateMany({
    where: {
      deliveryStatus: "PROCESSING",
      processingAt: { lt: new Date(Date.now() - 15 * 60_000) },
    },
    data: {
      deliveryStatus: "PENDING",
      processingAt: null,
      failureCode: "delivery_worker_restarted",
    },
  });
  const notifications = await prisma.notification.findMany({
    where: { deliveryStatus: "PENDING" },
    orderBy: { createdAt: "asc" },
    take: 50,
    select: { id: true },
  });
  for (const notification of notifications) {
    await queue.add(
      "deliver-notification",
      { notificationId: notification.id },
      {
        jobId: `notification-${notification.id}`,
        attempts: 5,
        backoff: { type: "exponential", delay: 1_000 },
        removeOnComplete: 1_000,
        removeOnFail: 5_000,
      },
    );
  }
  return { queued: notifications.length };
}

async function deliverNotification(notificationId: string): Promise<{ delivered: boolean }> {
  const claimed = await prisma.notification.updateMany({
    where: { id: notificationId, deliveryStatus: "PENDING" },
    data: { deliveryStatus: "PROCESSING", processingAt: new Date(), attempts: { increment: 1 } },
  });
  if (claimed.count !== 1) return { delivered: false };

  const notification = await prisma.notification.findUnique({
    where: { id: notificationId },
    include: { recipient: { select: { email: true } } },
  });
  if (!notification) return { delivered: false };

  if (!emailDelivery.isConfigured || !notification.recipient.email) {
    await prisma.notification.update({
      where: { id: notificationId },
      data: {
        deliveryStatus: "SKIPPED",
        processingAt: null,
        failureCode: notification.recipient.email
          ? "email_provider_not_configured"
          : "recipient_email_missing",
      },
    });
    return { delivered: false };
  }

  const message = notificationEmail(notification.type, notification.payload);
  if (!message) {
    await prisma.notification.update({
      where: { id: notificationId },
      data: {
        deliveryStatus: "SKIPPED",
        processingAt: null,
        failureCode: "unsupported_notification_type",
      },
    });
    return { delivered: false };
  }

  try {
    await emailDelivery.send(
      notification.recipient.email,
      message.subject,
      message.text,
      notification.idempotencyKey ?? notification.id,
    );
    await prisma.notification.update({
      where: { id: notificationId },
      data: {
        deliveryStatus: "DELIVERED",
        deliveredAt: new Date(),
        processingAt: null,
        failureCode: null,
      },
    });
    return { delivered: true };
  } catch (error) {
    await prisma.notification.updateMany({
      where: { id: notificationId, deliveryStatus: "PROCESSING" },
      data: {
        deliveryStatus: "PENDING",
        processingAt: null,
        failureCode: "provider_delivery_failed",
      },
    });
    throw error;
  }
}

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
          include: {
            lines: true,
            booking: {
              include: {
                payment: true,
                property: { include: { ownerProfile: { select: { userId: true } } } },
              },
            },
          },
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
          await tx.notification.createMany({
            data: bookingNotificationRecipients({
              bookingId: hold.bookingId,
              type: "BOOKING_EXPIRED",
              guestId: hold.booking.guestId,
              ownerUserId: hold.booking.property.ownerProfile.userId,
              reference: hold.booking.reference,
              propertyTitle: hold.booking.property.title,
              checkIn: hold.booking.checkIn.toISOString().slice(0, 10),
              checkOut: hold.booking.checkOut.toISOString().slice(0, 10),
              totalMinor: hold.booking.totalMinor.toString(),
              currency: hold.booking.currency,
            }),
            skipDuplicates: true,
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
  if (job.name === "dispatch-notifications") return dispatchPendingNotifications();
  if (job.name === "deliver-notification") {
    return deliverNotification((job.data as { notificationId: string }).notificationId);
  }
  return { skipped: true, reason: "Unknown job name" };
}

async function start(): Promise<void> {
  await queue.upsertJobScheduler(
    "inventory-hold-expiration",
    { every: 60_000 },
    { name: "expire-inventory-holds", data: {} },
  );
  await queue.upsertJobScheduler(
    "notification-delivery-dispatch",
    { every: 15_000 },
    { name: "dispatch-notifications", data: {} },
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
  worker.on("failed", (job) => {
    if (
      !job ||
      job.name !== "deliver-notification" ||
      job.attemptsMade < Number(job.opts.attempts ?? 1)
    )
      return;
    const notificationId = (job.data as { notificationId: string }).notificationId;
    void prisma.notification.updateMany({
      where: { id: notificationId, deliveryStatus: "PENDING" },
      data: {
        deliveryStatus: "FAILED",
        failureCode: "provider_delivery_failed",
        processingAt: null,
      },
    });
  });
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
