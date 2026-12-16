import { randomUUID } from "node:crypto";
import type { Queue } from "bullmq";
import type { EmailDeliveryService } from "../auth/email-delivery.service.js";
import type { PrismaService } from "../prisma/prisma.service.js";
import { notificationEmail } from "./notification-email.js";

type NotificationClient = Pick<PrismaService, "notification">;
type NotificationQueue = Pick<Queue, "add">;
type EmailDelivery = Pick<EmailDeliveryService, "isConfigured" | "send">;

const staleProcessingMs = 15 * 60_000;
const maxEmailAttempts = 5;
const maxStaleRecoveries = 3;
const resendIdempotencyWindowMs = 24 * 60 * 60_000;
const resendIdempotencySafetyMarginMs = 60 * 60_000;
const notificationEmailTimeoutMs = 60_000;

function safeResendRetryBefore(now: Date): Date {
  return new Date(now.getTime() - resendIdempotencyWindowMs + resendIdempotencySafetyMarginMs);
}

export async function dispatchPendingNotifications(
  prisma: NotificationClient,
  queue: NotificationQueue,
): Promise<{ queued: number }> {
  const now = new Date();
  const staleBefore = new Date(now.getTime() - staleProcessingMs);
  const safeRetryBefore = safeResendRetryBefore(now);

  // Once a first Resend request may have happened, do not automatically retry after
  // Resend's 24-hour idempotency retention window. The local record remains available,
  // but its email outcome is ambiguous and must not be sent again automatically.
  await prisma.notification.updateMany({
    where: {
      deliveryStatus: "PROCESSING",
      processingAt: { lt: staleBefore },
      emailFirstAttemptAt: { lt: safeRetryBefore },
    },
    data: {
      deliveryStatus: "FAILED",
      processingAt: null,
      processingToken: null,
      failureCode: "provider_outcome_unknown_idempotency_window_expired",
      lastRecoveredAt: now,
      recoveryCount: { increment: 1 },
    },
  });

  await prisma.notification.updateMany({
    where: {
      deliveryStatus: "PROCESSING",
      processingAt: { lt: staleBefore },
      attempts: { gte: maxEmailAttempts },
    },
    data: {
      deliveryStatus: "FAILED",
      processingAt: null,
      processingToken: null,
      failureCode: "delivery_attempts_exhausted",
      lastRecoveredAt: now,
      recoveryCount: { increment: 1 },
    },
  });

  await prisma.notification.updateMany({
    where: {
      deliveryStatus: "PROCESSING",
      processingAt: { lt: staleBefore },
      recoveryCount: { gte: maxStaleRecoveries },
    },
    data: {
      deliveryStatus: "FAILED",
      processingAt: null,
      processingToken: null,
      failureCode: "worker_recovery_limit_exhausted",
      lastRecoveredAt: now,
      recoveryCount: { increment: 1 },
    },
  });

  await prisma.notification.updateMany({
    where: {
      deliveryStatus: "PROCESSING",
      processingAt: { lt: staleBefore },
      recoveryCount: { lt: maxStaleRecoveries },
    },
    data: {
      deliveryStatus: "PENDING",
      processingAt: null,
      processingToken: null,
      failureCode: "stale_processing_recovered",
      lastRecoveredAt: now,
      recoveryCount: { increment: 1 },
    },
  });

  // A failed event handler can be interrupted during shutdown. Enforce the persisted
  // attempt limit here too, and stop enqueuing notifications after the safe retry window.
  await prisma.notification.updateMany({
    where: {
      deliveryStatus: "PENDING",
      attempts: { gte: maxEmailAttempts },
    },
    data: {
      deliveryStatus: "FAILED",
      processingAt: null,
      processingToken: null,
      failureCode: "delivery_attempts_exhausted",
    },
  });
  await prisma.notification.updateMany({
    where: {
      deliveryStatus: "PENDING",
      emailFirstAttemptAt: { lt: safeRetryBefore },
    },
    data: {
      deliveryStatus: "FAILED",
      processingAt: null,
      processingToken: null,
      failureCode: "provider_outcome_unknown_idempotency_window_expired",
    },
  });

  const notifications = await prisma.notification.findMany({
    where: {
      deliveryStatus: "PENDING",
      attempts: { lt: maxEmailAttempts },
      OR: [{ emailFirstAttemptAt: null }, { emailFirstAttemptAt: { gte: safeRetryBefore } }],
    },
    orderBy: { createdAt: "asc" },
    take: 50,
    select: { id: true, attempts: true, recoveryCount: true },
  });
  for (const notification of notifications) {
    const remainingAttempts = maxEmailAttempts - notification.attempts;
    await queue.add(
      "deliver-notification",
      { notificationId: notification.id, recoveryCount: notification.recoveryCount },
      {
        // Concurrent dispatchers and BullMQ retries within a recovery generation share
        // one job ID. Only an actual stale recovery advances the generation.
        jobId: `notification-${notification.id}-recovery-${notification.recoveryCount}`,
        attempts: remainingAttempts,
        backoff: { type: "exponential", delay: 1_000 },
        removeOnComplete: 1_000,
        removeOnFail: { age: 60, count: 5_000 },
      },
    );
  }
  return { queued: notifications.length };
}

export async function deliverNotification(
  prisma: NotificationClient,
  emailDelivery: EmailDelivery,
  notificationId: string,
  recoveryCount = 0,
): Promise<{ delivered: boolean }> {
  const processingToken = randomUUID();
  const claimed = await prisma.notification.updateMany({
    where: {
      id: notificationId,
      deliveryStatus: "PENDING",
      recoveryCount,
      attempts: { lt: maxEmailAttempts },
    },
    data: {
      deliveryStatus: "PROCESSING",
      processingAt: new Date(),
      processingToken,
      attempts: { increment: 1 },
    },
  });
  if (claimed.count !== 1) return { delivered: false };

  const claim = {
    id: notificationId,
    deliveryStatus: "PROCESSING" as const,
    recoveryCount,
    processingToken,
  };

  try {
    const notification = await prisma.notification.findUnique({
      where: { id: notificationId },
      include: { recipient: { select: { email: true } } },
    });
    if (!notification || notification.processingToken !== processingToken)
      return { delivered: false };

    if (!emailDelivery.isConfigured || !notification.recipient.email) {
      await prisma.notification.updateMany({
        where: claim,
        data: {
          deliveryStatus: "SKIPPED",
          processingAt: null,
          processingToken: null,
          failureCode: notification.recipient.email
            ? "email_provider_not_configured"
            : "recipient_email_missing",
        },
      });
      return { delivered: false };
    }

    const message = notificationEmail(notification.type, notification.payload);
    if (!message) {
      await prisma.notification.updateMany({
        where: claim,
        data: {
          deliveryStatus: "SKIPPED",
          processingAt: null,
          processingToken: null,
          failureCode: "unsupported_notification_type",
        },
      });
      return { delivered: false };
    }

    let firstAttemptAt = notification.emailFirstAttemptAt;
    if (!firstAttemptAt) {
      const attemptStartedAt = new Date();
      const firstAttempt = await prisma.notification.updateMany({
        where: { ...claim, emailFirstAttemptAt: null },
        data: { emailFirstAttemptAt: attemptStartedAt },
      });
      if (firstAttempt.count === 1) {
        firstAttemptAt = attemptStartedAt;
      } else {
        const current = await prisma.notification.findUnique({
          where: { id: notificationId },
          select: {
            deliveryStatus: true,
            recoveryCount: true,
            processingToken: true,
            emailFirstAttemptAt: true,
          },
        });
        if (
          !current ||
          current.deliveryStatus !== "PROCESSING" ||
          current.recoveryCount !== recoveryCount ||
          current.processingToken !== processingToken
        )
          return { delivered: false };
        firstAttemptAt = current.emailFirstAttemptAt;
      }
    }

    const safeRetryBefore = safeResendRetryBefore(new Date());
    if (!firstAttemptAt || firstAttemptAt < safeRetryBefore) {
      await prisma.notification.updateMany({
        where: claim,
        data: {
          deliveryStatus: "FAILED",
          processingAt: null,
          processingToken: null,
          failureCode: "provider_outcome_unknown_idempotency_window_expired",
        },
      });
      return { delivered: false };
    }

    // Refresh the lease immediately before the bounded provider call. A dispatcher only
    // reclaims rows whose processingAt is older than 15 minutes; the request is aborted
    // after 60 seconds, leaving a wide margin for normal Resend latency and DB writes.
    const requestStartedAt = new Date();
    const lease = await prisma.notification.updateMany({
      where: claim,
      data: { processingAt: requestStartedAt },
    });
    if (lease.count !== 1) return { delivered: false };

    await emailDelivery.send(
      notification.recipient.email,
      message.subject,
      message.text,
      notification.idempotencyKey ?? notification.id,
      AbortSignal.timeout(notificationEmailTimeoutMs),
    );
    const delivered = await prisma.notification.updateMany({
      where: claim,
      data: {
        deliveryStatus: "DELIVERED",
        deliveredAt: new Date(),
        processingAt: null,
        processingToken: null,
        failureCode: null,
      },
    });
    return { delivered: delivered.count === 1 };
  } catch (error) {
    // This also handles the ambiguous window where Resend accepted the email but the
    // DELIVERED write failed. Retrying with the same stable key is safe inside Resend's
    // retention window; after that window dispatcher recovery will stop automatically.
    try {
      await prisma.notification.updateMany({
        where: claim,
        data: {
          deliveryStatus: "PENDING",
          processingAt: null,
          processingToken: null,
          failureCode: "provider_delivery_unconfirmed",
        },
      });
    } catch {
      // Preserve the original failure. Stale-claim recovery handles a worker that
      // cannot persist its release before process shutdown/crash.
    }
    throw error;
  }
}

export function markNotificationFailed(
  prisma: NotificationClient,
  notificationId: string,
  recoveryCount: number,
) {
  return prisma.notification.updateMany({
    where: {
      id: notificationId,
      deliveryStatus: "PENDING",
      recoveryCount,
      attempts: { gte: maxEmailAttempts },
    },
    data: {
      deliveryStatus: "FAILED",
      failureCode: "provider_delivery_unconfirmed",
      processingAt: null,
      processingToken: null,
    },
  });
}
