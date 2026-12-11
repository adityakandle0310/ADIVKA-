import { z } from "zod";

export const supportTicketSchema = z.object({
  subject: z.string().trim().min(4).max(120),
  message: z.string().trim().min(10).max(5_000),
});

export const supportMessageSchema = z.object({
  message: z.string().trim().min(2).max(5_000),
});

export const supportUpdateSchema = z.object({
  status: z.enum(["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"]),
});

export type SupportTicketInput = z.infer<typeof supportTicketSchema>;
export type SupportMessageInput = z.infer<typeof supportMessageSchema>;
export type SupportUpdateInput = z.infer<typeof supportUpdateSchema>;
