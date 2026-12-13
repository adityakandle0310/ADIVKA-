import { z } from "zod";

const passwordSchema = z.string().min(12).max(128);

export const registerSchema = z.object({
  email: z.string().trim().email().max(254),
  password: passwordSchema,
  displayName: z.string().trim().min(1).max(100),
  phone: z
    .string()
    .trim()
    .regex(/^\+[1-9]\d{7,14}$/)
    .optional(),
});

export const loginSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(128),
});

export const tokenSchema = z.object({ token: z.string().min(20).max(200) });

export const recoveryCompleteSchema = z.object({
  token: z.string().min(20).max(200),
  password: passwordSchema,
});

export const phoneRequestSchema = z.object({
  phone: z
    .string()
    .trim()
    .regex(/^\+[1-9]\d{7,14}$/),
});

export const phoneConfirmSchema = z.object({
  challengeId: z.string().uuid(),
  code: z.string().regex(/^\d{6}$/),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
