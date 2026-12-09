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
