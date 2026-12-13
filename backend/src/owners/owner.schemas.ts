import { z } from "zod";

export const ownerApplicationSchema = z.object({
  businessName: z.string().trim().min(2).max(150),
});

export const ownerReviewSchema = z.object({
  decision: z.enum(["APPROVED", "REJECTED", "NEEDS_INFORMATION"]),
  note: z.string().trim().min(3).max(1_000),
});

export const ownerProfileUpdateSchema = z.object({
  businessName: z.string().trim().min(2).max(150),
});
