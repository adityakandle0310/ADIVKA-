import { z } from "zod";

export const verifyPaymentSchema = z.object({
  bookingId: z.uuid(),
  razorpay_order_id: z.string().trim().min(8).max(80),
  razorpay_payment_id: z.string().trim().min(8).max(80),
  razorpay_signature: z.string().regex(/^[a-f0-9]{64}$/i),
});

export const reconcilePaymentSchema = z.object({
  paymentId: z.string().trim().min(8).max(80),
});

export const adminPaymentReviewQueueSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  status: z
    .enum([
      "CREATED",
      "AUTHORIZED",
      "CAPTURED",
      "FAILED",
      "EXPIRED",
      "REFUND_PENDING",
      "PARTIALLY_REFUNDED",
      "REFUNDED",
      "REVIEW_REQUIRED",
    ])
    .optional(),
  search: z.string().trim().max(120).optional(),
});

export const adminPaymentReviewSchema = z.object({
  reason: z.string().trim().min(5).max(1000),
});

export const adminPaymentIdSchema = z.uuid();
export const adminRefundIdSchema = z.uuid();

export const adminRefundSchema = z.object({
  amountMinor: z.number().int().positive().max(Number.MAX_SAFE_INTEGER).optional(),
  reason: z.string().trim().min(5).max(1000),
});
