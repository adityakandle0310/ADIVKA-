import { describe, expect, it } from "vitest";
import { propertySearchSchema } from "./property.schemas.js";

describe("property search filters", () => {
  it("parses nightly price bounds, amenities, and supported sort orders", () => {
    expect(
      propertySearchSchema.parse({
        minPriceMinor: "120000",
        maxPriceMinor: "350000",
        amenities: "Wi-Fi, Breakfast",
        sort: "price_low",
      }),
    ).toMatchObject({
      minPriceMinor: 120000n,
      maxPriceMinor: 350000n,
      amenities: ["Wi-Fi", "Breakfast"],
      sort: "price_low",
      guests: 1,
      rooms: 1,
    });
  });

  it("rejects inverted price bounds, unsupported sorting, and more than 20 amenities", () => {
    expect(
      propertySearchSchema.safeParse({ minPriceMinor: "300000", maxPriceMinor: "200000" }).success,
    ).toBe(false);
    expect(propertySearchSchema.safeParse({ sort: "newest" }).success).toBe(false);
    expect(
      propertySearchSchema.safeParse({
        amenities: Array.from({ length: 21 }, (_, index) => `amenity-${index}`),
      }).success,
    ).toBe(false);
  });

  it("keeps pricing within the supported nightly amount range", () => {
    expect(propertySearchSchema.safeParse({ minPriceMinor: "10000000001" }).success).toBe(false);
    expect(propertySearchSchema.safeParse({ minPriceMinor: "-1" }).success).toBe(false);
  });
});
