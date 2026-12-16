import "dotenv/config";
import { Queue, Worker, type Job } from "bullmq";
import { Redis } from "ioredis";
import { env } from "./config/env.js";
import { PrismaService } from "./prisma/prisma.service.js";
import { EmailDeliveryService } from "./auth/email-delivery.service.js";
import { expireDueBookingHolds } from "./bookings/booking-expiry.js";
import {
  deliverNotification,
  dispatchPendingNotifications,
  markNotificationFailed,
} from "./notifications/notification-delivery.js";

const queueName = "adivka-marketplace-jobs";
const prisma = new PrismaService();
const queueConnection = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });
const workerConnection = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });
const queue = new Queue(queueName, { connection: queueConnection });
const emailDelivery = new EmailDeliveryService();
const pendingNotificationFailureWrites = new Set<Promise<void>>();

async function processJob(job: Job): Promise<unknown> {
  if (job.name === "expire-inventory-holds") return expireDueBookingHolds(prisma);
  if (job.name === "dispatch-notifications") return dispatchPendingNotifications(prisma, queue);
  if (job.name === "deliver-notification") {
    const payload = job.data as { notificationId: string; recoveryCount?: number };
    return deliverNotification(
      prisma,
      emailDelivery,
      payload.notificationId,
      payload.recoveryCount ?? 0,
    );
  }
  return { skipped: true, reason: "Unknown job name" };
}

async function start(): Promise<void> {
  await queue.upsertJobScheduler(
    "inventory-hold-expiration",
    { every: 5_000 },
    {
      name: "expire-inventory-holds",
      data: {},
      opts: {
        attempts: 5,
        backoff: { type: "exponential", delay: 500 },
        removeOnComplete: 100,
        removeOnFail: 500,
      },
    },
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
        errorName: error.name,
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
    const payload = job.data as { notificationId: string; recoveryCount?: number };
    const notificationId = payload.notificationId;
    const recoveryCount = payload.recoveryCount ?? 0;
    const failureWrite = markNotificationFailed(prisma, notificationId, recoveryCount)
      .then(() => undefined)
      .catch(() => {
        console.error(JSON.stringify({ event: "notification.failure_status_write_failed" }));
      });
    pendingNotificationFailureWrites.add(failureWrite);
    void failureWrite.then(() => pendingNotificationFailureWrites.delete(failureWrite));
  });
  console.info(JSON.stringify({ event: "worker.ready", queue: queueName }));

  let shutdownPromise: Promise<void> | undefined;
  const shutdown = () => {
    shutdownPromise ??= (async () => {
      const failures: unknown[] = [];
      const settle = async (close: () => Promise<unknown>) => {
        try {
          await close();
        } catch (error) {
          failures.push(error);
        }
      };

      await settle(() => worker.close());
      await Promise.all([...pendingNotificationFailureWrites]);
      await settle(() => queue.close());
      await settle(() => queueConnection.quit());
      await settle(() => workerConnection.quit());
      await settle(() => prisma.$disconnect());
      if (failures.length) throw failures[0];
    })();
    return shutdownPromise;
  };
  const handleShutdown = () => {
    void shutdown().catch((error: unknown) => {
      console.error(
        JSON.stringify({
          event: "worker.shutdown_failed",
          errorName: error instanceof Error ? error.name : "UnknownError",
        }),
      );
      process.exitCode = 1;
    });
  };
  process.once("SIGINT", handleShutdown);
  process.once("SIGTERM", handleShutdown);
}

start().catch(async (error: unknown) => {
  console.error(
    JSON.stringify({
      event: "worker.start_failed",
      errorName: error instanceof Error ? error.name : "UnknownError",
    }),
  );
  await queue.close().catch(() => undefined);
  await Promise.all([
    queueConnection.quit().catch(() => undefined),
    workerConnection.quit().catch(() => undefined),
  ]);
  await prisma.$disconnect().catch(() => undefined);
  process.exitCode = 1;
});
