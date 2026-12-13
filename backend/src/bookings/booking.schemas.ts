import { z } from "zod";

export const createBookingSchema = z
  .object({
    propertyId: z.uuid(),
    roomTypeId: z.uuid(),
    checkIn: z.iso.date(),
    checkOut: z.iso.date(),
    guestCount: z.number().int().min(1).max(20),
    roomCount: z.number().int().min(1).max(10),
  })
  .refine((value) => value.checkOut > value.checkIn, {
    message: "checkOut must be after checkIn",
    path: ["checkOut"],
  });

export const cancellationSchema = z.object({
  reason: z.string().trim().min(3).max(500),
});

export type CreateBookingInput = z.infer<typeof createBookingSchema>;
