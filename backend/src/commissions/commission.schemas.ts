import { z } from "zod";

export const createCommissionRuleSchema = z
  .object({
    name: z.string().trim().min(3).max(100),
    rateBasisPoints: z.number().int().min(0).max(10_000),
    basis: z.enum(["ROOM_SUBTOTAL"]),
    effectiveFrom: z.iso.datetime({ offset: true }),
    effectiveTo: z.iso.datetime({ offset: true }).nullable().optional(),
    reason: z.string().trim().min(5).max(500),
  })
  .refine((rule) => !rule.effectiveTo || rule.effectiveTo > rule.effectiveFrom, {
    message: "effectiveTo must be after effectiveFrom.",
    path: ["effectiveTo"],
  });

export const deactivateCommissionRuleSchema = z.object({
  reason: z.string().trim().min(5).max(500),
});

export type CreateCommissionRuleInput = z.infer<typeof createCommissionRuleSchema>;
