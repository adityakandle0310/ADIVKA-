import { describe, expect, it, vi } from "vitest";
import type { Queue } from "bullmq";
import type { EmailDeliveryService } from "../auth/email-delivery.service.js";
import type { PrismaService } from "../prisma/prisma.service.js";
import {
  deliverNotification,
  dispatchPendingNotifications,
  markNotificationFailed,
} from "./notification-delivery.js";

const notificationId = "11111111-1111-4111-8111-111111111111";
const recoveryError = new Error("simulated worker crash before delivery state persisted");

type State = {
  id: string;
  type: string;
  payload: Record<string, string>;
  idempotencyKey: string | null;
  recipientEmail: string | null;
  deliveryStatus: string;
  attempts: number;
  processingAt: Date | null;
  processingToken: string | null;
  recoveryCount: number;
  lastRecoveredAt: Date | null;
  emailFirstAttemptAt: Date | null;
  deliveredAt: Date | null;
  failureCode: string | null;
};

type HarnessOptions = { crashAfterProviderAcceptance?: boolean };

function createHarness(initial: Partial<State> = {}, options: HarnessOptions = {}) {
  const state: State = {
    id: notificationId,
    type: "BOOKING_CONFIRMED",
    payload: {
      reference: "ADV-2026-TEST0001",
      propertyTitle: "Sample stay",
      checkIn: "2026-12-20",
      checkOut: "2026-12-21",
      totalMinor: "450000",
      currency: "INR",
      recipientRole: "GUEST",
    },
    idempotencyKey: "booking-001:BOOKING_CONFIRMED:guest-001",
    recipientEmail: "guest@example.com",
    deliveryStatus: "PENDING",
    attempts: 0,
    processingAt: null,
    processingToken: null,
    recoveryCount: 0,
    lastRecoveredAt: null,
    emailFirstAttemptAt: null,
    deliveredAt: null,
    failureCode: null,
    ...initial,
  };
  let failDeliveredWrite = options.crashAfterProviderAcceptance ?? false;
  let failRecoveryWrite = options.crashAfterProviderAcceptance ?? false;

  function matches(where: Record<string, unknown>): boolean {
    if (where.id !== undefined && where.id !== state.id) return false;
    if (where.deliveryStatus !== undefined && where.deliveryStatus !== state.deliveryStatus)
      return false;
    const recoveryCount = where.recoveryCount as number | { lt?: number; gte?: number } | undefined;
    if (typeof recoveryCount === "number" && recoveryCount !== state.recoveryCount) return false;
    if (recoveryCount && typeof recoveryCount === "object") {
      if (recoveryCount.lt !== undefined && state.recoveryCount >= recoveryCount.lt) return false;
      if (recoveryCount.gte !== undefined && state.recoveryCount < recoveryCount.gte) return false;
    }
    if (where.processingToken !== undefined && where.processingToken !== state.processingToken)
      return false;
    const attempts = where.attempts as { lt?: number; gte?: number } | undefined;
    if (attempts?.lt !== undefined && state.attempts >= attempts.lt) return false;
    if (attempts?.gte !== undefined && state.attempts < attempts.gte) return false;
    const processingAt = where.processingAt as { lt?: Date } | null | undefined;
    if (processingAt && "lt" in processingAt) {
      if (!state.processingAt || state.processingAt >= processingAt.lt!) return false;
    }
    if (where.processingAt === null && state.processingAt !== null) return false;
    if (where.emailFirstAttemptAt === null && state.emailFirstAttemptAt !== null) return false;
    const emailFirstAttemptAt = where.emailFirstAttemptAt as { lt?: Date; gte?: Date } | undefined;
    if (
      emailFirstAttemptAt?.lt &&
      (!state.emailFirstAttemptAt || state.emailFirstAttemptAt >= emailFirstAttemptAt.lt)
    )
      return false;
    if (
      emailFirstAttemptAt?.gte &&
      (!state.emailFirstAttemptAt || state.emailFirstAttemptAt < emailFirstAttemptAt.gte)
    )
      return false;
    const or = where.OR as Record<string, unknown>[] | undefined;
    if (or && !or.some((condition) => matches(condition))) return false;
    return true;
  }

  const updateMany = vi.fn(
    async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
      if (!matches(where)) return { count: 0 };
      if (data.deliveryStatus === "DELIVERED" && failDeliveredWrite) {
        failDeliveredWrite = false;
        throw recoveryError;
      }
      if (data.deliveryStatus === "PENDING" && failRecoveryWrite) {
        failRecoveryWrite = false;
        throw new Error("simulated process stopped before releasing its claim");
      }
      for (const [key, value] of Object.entries(data)) {
        if (value && typeof value === "object" && "increment" in value) {
          const increment = (value as { increment: number }).increment;
          (state as unknown as Record<string, number>)[key] += increment;
        } else {
          (state as unknown as Record<string, unknown>)[key] = value;
        }
      }
      return { count: 1 };
    },
  );

  const findMany = vi.fn(async ({ where }: { where: Record<string, unknown> }) =>
    matches(where)
      ? [{ id: state.id, attempts: state.attempts, recoveryCount: state.recoveryCount }]
      : [],
  );
  const findUnique = vi.fn(
    async ({ select }: { where: { id: string }; select?: Record<string, boolean> }) => {
      if (select) {
        return Object.fromEntries(
          Object.keys(select).map((key) => [
            key,
            (state as unknown as Record<string, unknown>)[key],
          ]),
        );
      }
      return {
        ...state,
        recipient: { email: state.recipientEmail },
      };
    },
  );
  const prisma = {
    notification: { updateMany, findMany, findUnique },
  } as unknown as Pick<PrismaService, "notification">;

  const logicalJobs = new Map<string, { data: unknown; options: Record<string, unknown> }>();
  const add = vi.fn(async (_name: string, data: unknown, options: Record<string, unknown>) => {
    const jobId = String(options.jobId);
    if (!logicalJobs.has(jobId)) logicalJobs.set(jobId, { data, options });
    return { id: jobId };
  });
  const queue = { add } as unknown as Pick<Queue, "add">;
  const emailDelivery = {
    isConfigured: true,
    send: vi.fn().mockResolvedValue(undefined),
  } as unknown as Pick<EmailDeliveryService, "isConfigured" | "send">;

  return {
    prisma,
    state,
    updateMany,
    findMany,
    findUnique,
    queue,
    add,
    logicalJobs,
    emailDelivery,
  };
}

describe("notification delivery worker", () => {
  it("deduplicates two concurrent dispatcher runs within the same recovery generation", async () => {
    const h = createHarness();

    const results = await Promise.all([
      dispatchPendingNotifications(h.prisma, h.queue),
      dispatchPendingNotifications(h.prisma, h.queue),
    ]);

    expect(results).toEqual([{ queued: 1 }, { queued: 1 }]);
    expect(h.add).toHaveBeenCalledTimes(2);
    expect(h.add.mock.calls[0]?.[2]).toMatchObject({
      jobId: `notification-${notificationId}-recovery-0`,
      attempts: 5,
      backoff: { type: "exponential", delay: 1_000 },
      removeOnFail: { age: 60, count: 5_000 },
    });
    expect(h.add.mock.calls[1]?.[2].jobId).toBe(h.add.mock.calls[0]?.[2].jobId);
    expect(h.logicalJobs.size).toBe(1);
  });

  it("allows only one of two workers to claim and send the same notification", async () => {
    const h = createHarness();

    const results = await Promise.all([
      deliverNotification(h.prisma, h.emailDelivery, notificationId, 0),
      deliverNotification(h.prisma, h.emailDelivery, notificationId, 0),
    ]);

    expect(results.filter((result) => result.delivered)).toHaveLength(1);
    expect(h.emailDelivery.send).toHaveBeenCalledTimes(1);
    expect(h.state.deliveryStatus).toBe("DELIVERED");
    expect(h.state.attempts).toBe(1);
    expect(h.updateMany.mock.calls[0]?.[0]).toMatchObject({
      where: { id: notificationId, deliveryStatus: "PENDING", recoveryCount: 0 },
      data: { deliveryStatus: "PROCESSING", attempts: { increment: 1 } },
    });
  });

  it("does not update notification state when its claim fails", async () => {
    const h = createHarness({ attempts: 5 });

    await expect(
      deliverNotification(h.prisma, h.emailDelivery, notificationId, 0),
    ).resolves.toEqual({ delivered: false });

    expect(h.updateMany).toHaveBeenCalledTimes(1);
    expect(h.updateMany.mock.calls[0]?.[0]).toMatchObject({
      where: {
        id: notificationId,
        deliveryStatus: "PENDING",
        recoveryCount: 0,
        attempts: { lt: 5 },
      },
    });
    expect(h.state).toMatchObject({
      deliveryStatus: "PENDING",
      attempts: 5,
      processingToken: null,
      failureCode: null,
    });
    expect(h.emailDelivery.send).not.toHaveBeenCalled();
  });

  it("recovers genuinely stale processing, records recovery evidence, and advances the job generation", async () => {
    const h = createHarness({
      deliveryStatus: "PROCESSING",
      attempts: 1,
      processingAt: new Date(Date.now() - 16 * 60_000),
      processingToken: "22222222-2222-4222-8222-222222222222",
    });

    await expect(dispatchPendingNotifications(h.prisma, h.queue)).resolves.toEqual({ queued: 1 });

    expect(h.state).toMatchObject({
      deliveryStatus: "PENDING",
      processingAt: null,
      processingToken: null,
      recoveryCount: 1,
      failureCode: "stale_processing_recovered",
    });
    expect(h.state.lastRecoveredAt).toBeInstanceOf(Date);
    expect(h.add.mock.calls[0]?.[1]).toEqual({ notificationId, recoveryCount: 1 });
    expect(h.add.mock.calls[0]?.[2]).toMatchObject({
      jobId: `notification-${notificationId}-recovery-1`,
      attempts: 4,
    });
  });

  it("leaves an actively processing notification alone", async () => {
    const processingAt = new Date(Date.now() - 60_000);
    const processingToken = "22222222-2222-4222-8222-222222222222";
    const h = createHarness({
      deliveryStatus: "PROCESSING",
      processingAt,
      processingToken,
      attempts: 1,
    });

    await expect(dispatchPendingNotifications(h.prisma, h.queue)).resolves.toEqual({ queued: 0 });

    expect(h.state).toMatchObject({
      deliveryStatus: "PROCESSING",
      processingAt,
      processingToken,
      recoveryCount: 0,
    });
    expect(h.add).not.toHaveBeenCalled();
  });

  it("stops automatic recovery after the configured stale-recovery limit", async () => {
    const h = createHarness({
      deliveryStatus: "PROCESSING",
      attempts: 3,
      recoveryCount: 3,
      processingAt: new Date(Date.now() - 16 * 60_000),
      processingToken: "22222222-2222-4222-8222-222222222222",
    });

    await expect(dispatchPendingNotifications(h.prisma, h.queue)).resolves.toEqual({ queued: 0 });

    expect(h.state).toMatchObject({
      deliveryStatus: "FAILED",
      recoveryCount: 4,
      processingAt: null,
      processingToken: null,
      failureCode: "worker_recovery_limit_exhausted",
    });
    expect(h.state.lastRecoveredAt).toBeInstanceOf(Date);
    expect(h.add).not.toHaveBeenCalled();
  });

  it("reuses the same provider idempotency key after a failed send", async () => {
    const h = createHarness();
    vi.mocked(h.emailDelivery.send)
      .mockRejectedValueOnce(new Error("provider unavailable"))
      .mockResolvedValueOnce(undefined);

    await expect(deliverNotification(h.prisma, h.emailDelivery, notificationId)).rejects.toThrow(
      "provider unavailable",
    );
    await expect(deliverNotification(h.prisma, h.emailDelivery, notificationId)).resolves.toEqual({
      delivered: true,
    });

    expect(vi.mocked(h.emailDelivery.send).mock.calls.map((call) => call[3])).toEqual([
      h.state.idempotencyKey,
      h.state.idempotencyKey,
    ]);
    expect(h.state.attempts).toBe(2);
    expect(h.state.deliveryStatus).toBe("DELIVERED");
  });

  it("recovers provider acceptance before a simulated crash and retries with the same key", async () => {
    const h = createHarness({}, { crashAfterProviderAcceptance: true });
    const acceptedKeys = new Set<string>();
    const providerKeys: string[] = [];
    vi.mocked(h.emailDelivery.send).mockImplementation(async (_to, _subject, _text, key) => {
      providerKeys.push(key!);
      acceptedKeys.add(key!);
    });

    await expect(deliverNotification(h.prisma, h.emailDelivery, notificationId)).rejects.toBe(
      recoveryError,
    );
    expect(h.state.deliveryStatus).toBe("PROCESSING");
    expect(h.state.emailFirstAttemptAt).toBeInstanceOf(Date);

    h.state.processingAt = new Date(Date.now() - 16 * 60_000);
    await dispatchPendingNotifications(h.prisma, h.queue);
    await expect(
      deliverNotification(h.prisma, h.emailDelivery, notificationId, 1),
    ).resolves.toEqual({ delivered: true });

    expect(providerKeys).toEqual([h.state.idempotencyKey, h.state.idempotencyKey]);
    expect(acceptedKeys.size).toBe(1);
    expect(h.state).toMatchObject({ deliveryStatus: "DELIVERED", attempts: 2, recoveryCount: 1 });
  });

  it("does not retry an ambiguous delivery beyond Resend's safe idempotency window", async () => {
    const h = createHarness({
      emailFirstAttemptAt: new Date(Date.now() - 23 * 60 * 60_000 - 1),
      attempts: 1,
    });

    await expect(dispatchPendingNotifications(h.prisma, h.queue)).resolves.toEqual({ queued: 0 });

    expect(h.state).toMatchObject({
      deliveryStatus: "FAILED",
      failureCode: "provider_outcome_unknown_idempotency_window_expired",
    });
    expect(h.add).not.toHaveBeenCalled();
    expect(h.state.id).toBe(notificationId);
  });

  it("fences an old queued job from sending after the provider idempotency window", async () => {
    const h = createHarness({
      attempts: 1,
      emailFirstAttemptAt: new Date(Date.now() - 23 * 60 * 60_000 - 1),
    });

    await expect(deliverNotification(h.prisma, h.emailDelivery, notificationId)).resolves.toEqual({
      delivered: false,
    });

    expect(h.state.deliveryStatus).toBe("FAILED");
    expect(h.state.failureCode).toBe("provider_outcome_unknown_idempotency_window_expired");
    expect(h.emailDelivery.send).not.toHaveBeenCalled();
  });

  it("marks retry exhaustion FAILED without exceeding the persisted attempt limit", async () => {
    const h = createHarness();
    const providerError = new Error("provider unavailable");
    vi.mocked(h.emailDelivery.send).mockRejectedValue(providerError);

    for (let attempt = 0; attempt < 5; attempt += 1) {
      await expect(deliverNotification(h.prisma, h.emailDelivery, notificationId)).rejects.toBe(
        providerError,
      );
    }
    expect(h.state).toMatchObject({ deliveryStatus: "PENDING", attempts: 5 });

    await expect(markNotificationFailed(h.prisma, notificationId, 0)).resolves.toEqual({
      count: 1,
    });
    await expect(
      deliverNotification(h.prisma, h.emailDelivery, notificationId, 0),
    ).resolves.toEqual({
      delivered: false,
    });

    expect(h.state).toMatchObject({
      deliveryStatus: "FAILED",
      attempts: 5,
      processingAt: null,
      processingToken: null,
      failureCode: "provider_delivery_unconfirmed",
    });
    expect(h.emailDelivery.send).toHaveBeenCalledTimes(5);
  });

  it("prevents a stale job from overwriting a newer delivery generation", async () => {
    const h = createHarness();
    let startOldSend!: () => void;
    let finishOldSend!: () => void;
    const oldSendStarted = new Promise<void>((resolve) => (startOldSend = resolve));
    const oldSend = new Promise<void>((resolve) => (finishOldSend = resolve));
    vi.mocked(h.emailDelivery.send).mockImplementationOnce(async () => {
      startOldSend();
      await oldSend;
    });

    const oldWorker = deliverNotification(h.prisma, h.emailDelivery, notificationId, 0);
    await oldSendStarted;
    h.state.processingAt = new Date(Date.now() - 16 * 60_000);
    await dispatchPendingNotifications(h.prisma, h.queue);
    await expect(
      deliverNotification(h.prisma, h.emailDelivery, notificationId, 1),
    ).resolves.toEqual({ delivered: true });
    const newerDeliveredAt = h.state.deliveredAt;

    finishOldSend();
    await expect(oldWorker).resolves.toEqual({ delivered: false });

    expect(h.state.deliveryStatus).toBe("DELIVERED");
    expect(h.state.deliveredAt).toBe(newerDeliveredAt);
    expect(h.state.recoveryCount).toBe(1);
  });

  it("does not let an old exhausted job fail a newer processing generation", async () => {
    const h = createHarness({
      deliveryStatus: "PROCESSING",
      attempts: 5,
      recoveryCount: 1,
      processingAt: new Date(),
      processingToken: "33333333-3333-4333-8333-333333333333",
    });

    await expect(markNotificationFailed(h.prisma, notificationId, 0)).resolves.toEqual({
      count: 0,
    });

    expect(h.state.deliveryStatus).toBe("PROCESSING");
    expect(h.state.recoveryCount).toBe(1);
  });

  it("does not mark a same-generation notification FAILED while another worker owns its claim", async () => {
    const h = createHarness({
      deliveryStatus: "PROCESSING",
      attempts: 5,
      processingAt: new Date(),
      processingToken: "33333333-3333-4333-8333-333333333333",
    });

    await expect(markNotificationFailed(h.prisma, notificationId, 0)).resolves.toEqual({
      count: 0,
    });

    expect(h.state.deliveryStatus).toBe("PROCESSING");
    expect(h.state.processingToken).toBe("33333333-3333-4333-8333-333333333333");
  });

  it.each([
    { email: null, configured: true, failureCode: "recipient_email_missing" },
    { email: "guest@example.com", configured: false, failureCode: "email_provider_not_configured" },
  ])("preserves the guest notification when email delivery is skipped", async (input) => {
    const h = createHarness({ recipientEmail: input.email });
    Object.defineProperty(h.emailDelivery, "isConfigured", { value: input.configured });

    await expect(deliverNotification(h.prisma, h.emailDelivery, notificationId)).resolves.toEqual({
      delivered: false,
    });

    expect(h.state.id).toBe(notificationId);
    expect(h.state.deliveryStatus).toBe("SKIPPED");
    expect(h.state.failureCode).toBe(input.failureCode);
    expect(h.emailDelivery.send).not.toHaveBeenCalled();
  });
});
