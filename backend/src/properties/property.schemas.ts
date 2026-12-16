import { z } from "zod";

export const PROPERTY_CATEGORIES = [
  "HOTEL",
  "RESORT",
  "HOMESTAY",
  "GUEST_HOUSE",
  "HOSTEL",
  "APARTMENT",
  "VILLA",
] as const;

export const propertyCategorySchema = z.enum(PROPERTY_CATEGORIES);

export const propertyCreateSchema = z.object({
  title: z.string().trim().min(3).max(120),
  description: z.string().trim().min(20).max(5_000),
  address: z.string().trim().min(5).max(300),
  city: z.string().trim().min(2).max(100),
  state: z.string().trim().min(2).max(100),
  category: propertyCategorySchema,
  postalCode: z.string().trim().max(20).optional(),
  timezone: z.string().trim().min(3).max(80).default("Asia/Kolkata"),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  amenities: z.array(z.string().trim().min(1).max(50)).max(40).default([]),
  bookingMode: z.enum(["INSTANT", "OWNER_APPROVAL"]).default("INSTANT"),
});

export const propertyUpdateSchema = propertyCreateSchema.partial();

export const roomTypeCreateSchema = z.object({
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().max(2_000).optional(),
  maxGuests: z.number().int().min(1).max(20),
  bedType: z.enum(["SINGLE", "DOUBLE", "QUEEN", "KING", "TWIN", "BUNK", "SOFA_BED", "OTHER"]),
  bedCount: z.number().int().min(1).max(8),
  amenities: z.array(z.string().trim().min(1).max(50)).max(30).default([]),
  maxRoomsPerBooking: z.number().int().min(1).max(10).default(1),
  basePriceMinor: z.coerce.bigint().positive().max(10_000_000_000n),
});

export const roomTypeUpdateSchema = roomTypeCreateSchema.partial();

const clockTimeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

export const propertyPolicyUpdateSchema = z
  .object({
    checkInFrom: clockTimeSchema.nullable(),
    checkInUntil: clockTimeSchema.nullable(),
    checkOutBy: clockTimeSchema.nullable(),
    minimumGuestAge: z.number().int().min(0).max(100).nullable(),
    childrenAllowed: z.boolean().nullable(),
    petsAllowed: z.boolean().nullable(),
    smokingAllowed: z.boolean().nullable(),
    partiesAllowed: z.boolean().nullable(),
    quietHoursStart: clockTimeSchema.nullable(),
    quietHoursEnd: clockTimeSchema.nullable(),
    requiresGovernmentId: z.boolean().nullable(),
    cancellationRules: z
      .array(
        z.object({
          hoursBeforeCheckIn: z.number().int().min(0).max(720),
          refundBasisPoints: z.number().int().min(0).max(10_000),
        }),
      )
      .max(10),
  })
  .refine((policy) => Boolean(policy.checkInFrom) === Boolean(policy.checkInUntil), {
    message: "Set both check-in times or leave both blank",
    path: ["checkInUntil"],
  })
  .refine((policy) => Boolean(policy.quietHoursStart) === Boolean(policy.quietHoursEnd), {
    message: "Set both quiet-hour times or leave both blank",
    path: ["quietHoursEnd"],
  })
  .refine(
    (policy) =>
      !policy.checkInFrom || !policy.checkInUntil || policy.checkInFrom < policy.checkInUntil,
    { message: "Check-in end must be after check-in start", path: ["checkInUntil"] },
  )
  .refine(
    (policy) =>
      new Set(policy.cancellationRules.map((rule) => rule.hoursBeforeCheckIn)).size ===
      policy.cancellationRules.length,
    { message: "Cancellation thresholds must be unique", path: ["cancellationRules"] },
  )
  .refine(
    (policy) => {
      const rules = [...policy.cancellationRules].sort(
        (left, right) => left.hoursBeforeCheckIn - right.hoursBeforeCheckIn,
      );
      return rules.every(
        (rule, index) =>
          index === 0 || rule.refundBasisPoints >= rules[index - 1]!.refundBasisPoints,
      );
    },
    {
      message: "Refund percentages must not decrease as the cancellation window gets longer",
      path: ["cancellationRules"],
    },
  );

export const inventoryRangeSchema = z
  .object({
    startDate: z.iso.date(),
    endDate: z.iso.date(),
    totalUnits: z.number().int().min(0).max(1_000),
  })
  .refine((value) => value.endDate > value.startDate, {
    message: "endDate must be after startDate",
    path: ["endDate"],
  });

export const propertySearchSchema = z
  .object({
    city: z.string().trim().min(1).max(100).optional(),
    checkIn: z.iso.date().optional(),
    checkOut: z.iso.date().optional(),
    guests: z.coerce.number().int().min(1).max(20).default(1),
    rooms: z.coerce.number().int().min(1).max(10).default(1),
    minPriceMinor: z.coerce.bigint().min(0n).max(10_000_000_000n).optional(),
    maxPriceMinor: z.coerce.bigint().min(0n).max(10_000_000_000n).optional(),
    amenities: z
      .preprocess(
        (value) =>
          Array.isArray(value)
            ? value
            : typeof value === "string" && value.trim()
              ? value.split(",")
              : [],
        z.array(z.string().trim().min(1).max(50)).max(20),
      )
      .default([]),
    category: propertyCategorySchema.optional(),
    sort: z.enum(["recommended", "price_low", "price_high"]).default("recommended"),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(40).default(12),
  })
  .refine((value) => Boolean(value.checkIn) === Boolean(value.checkOut), {
    message: "checkIn and checkOut must be provided together",
  })
  .refine(
    (value) =>
      value.minPriceMinor === undefined ||
      value.maxPriceMinor === undefined ||
      value.minPriceMinor <= value.maxPriceMinor,
    {
      message: "maxPriceMinor must be at least minPriceMinor",
      path: ["maxPriceMinor"],
    },
  )
  .refine((value) => !value.checkIn || (value.checkOut as string) > value.checkIn, {
    message: "checkOut must be after checkIn",
    path: ["checkOut"],
  })
  .refine(
    (value) =>
      !value.checkIn ||
      (new Date(`${value.checkOut}T00:00:00Z`).getTime() -
        new Date(`${value.checkIn}T00:00:00Z`).getTime()) /
        86_400_000 <=
        30,
    {
      message: "Search stays are limited to 30 nights",
      path: ["checkOut"],
    },
  );

export const propertyReviewSchema = z.object({
  note: z.string().trim().min(3).max(1_000),
});

export const propertyImageOrderSchema = z.object({
  imageIds: z.array(z.uuid()).min(1).max(20),
});

export type PropertyCreateInput = z.infer<typeof propertyCreateSchema>;
export type PropertyUpdateInput = z.infer<typeof propertyUpdateSchema>;
export type RoomTypeCreateInput = z.infer<typeof roomTypeCreateSchema>;
export type RoomTypeUpdateInput = z.infer<typeof roomTypeUpdateSchema>;
export type PropertyPolicyUpdateInput = z.infer<typeof propertyPolicyUpdateSchema>;
export type InventoryRangeInput = z.infer<typeof inventoryRangeSchema>;
export type PropertySearchInput = z.infer<typeof propertySearchSchema>;
