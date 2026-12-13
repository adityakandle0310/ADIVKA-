import { describe, expect, it } from "vitest";
import { propertyPolicyUpdateSchema, roomTypeCreateSchema } from "./property.schemas.js";

const validPolicy = {
  checkInFrom: "14:00",
  checkInUntil: "22:00",
  checkOutBy: "11:00",
  minimumGuestAge: null,
  childrenAllowed: null,
  petsAllowed: false,
  smokingAllowed: false,
  partiesAllowed: false,
  quietHoursStart: null,
  quietHoursEnd: null,
  requiresGovernmentId: true,
  cancellationRules: [
    { hoursBeforeCheckIn: 24, refundBasisPoints: 0 },
    { hoursBeforeCheckIn: 72, refundBasisPoints: 5_000 },
  ],
};

describe("structured property and room policy schemas", () => {
  it("accepts explicit times, house rules and ordered cancellation tiers", () => {
    expect(propertyPolicyUpdateSchema.safeParse(validPolicy).success).toBe(true);
  });

  it("rejects incomplete check-in time ranges and duplicate cancellation thresholds", () => {
    expect(
      propertyPolicyUpdateSchema.safeParse({ ...validPolicy, checkInUntil: null }).success,
    ).toBe(false);
    expect(
      propertyPolicyUpdateSchema.safeParse({
        ...validPolicy,
        cancellationRules: [
          { hoursBeforeCheckIn: 24, refundBasisPoints: 0 },
          { hoursBeforeCheckIn: 24, refundBasisPoints: 5_000 },
        ],
      }).success,
    ).toBe(false);
  });

  it("validates room bed configuration and amenity bounds", () => {
    const room = roomTypeCreateSchema.safeParse({
      name: "Queen room",
      maxGuests: 2,
      bedType: "QUEEN",
      bedCount: 1,
      basePriceMinor: "120000",
    });
    expect(room.success).toBe(true);
    expect(
      roomTypeCreateSchema.safeParse({
        name: "Invalid room",
        maxGuests: 2,
        bedType: "UNKNOWN",
        bedCount: 9,
        basePriceMinor: "120000",
      }).success,
    ).toBe(false);
  });
});
