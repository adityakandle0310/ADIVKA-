import { describe, expect, it } from "vitest";
import {
  propertyCategorySchema,
  propertyCreateSchema,
  propertySearchSchema,
} from "./property.schemas.js";

const categories = [
  "HOTEL",
  "RESORT",
  "HOMESTAY",
  "GUEST_HOUSE",
  "HOSTEL",
  "APARTMENT",
  "VILLA",
] as const;

describe("approved property categories", () => {
  it("accepts only the seven approved categories for new property records", () => {
    for (const category of categories) {
      expect(
        propertyCreateSchema.parse({
          title: "Sample property",
          description: "A sufficiently detailed sample property description.",
          address: "10 Sample Road",
          city: "Mumbai",
          state: "Maharashtra",
          category,
        }).category,
      ).toBe(category);
    }
    expect(propertyCategorySchema.safeParse("MOTEL").success).toBe(false);
    expect(
      propertyCreateSchema.safeParse({
        title: "Sample property",
        description: "A sufficiently detailed sample property description.",
        address: "10 Sample Road",
        city: "Mumbai",
        state: "Maharashtra",
        category: "MOTEL",
      }).success,
    ).toBe(false);
  });

  it("accepts approved categories as search filters and rejects unsupported values", () => {
    for (const category of categories)
      expect(propertySearchSchema.parse({ category }).category).toBe(category);
    expect(propertySearchSchema.safeParse({ category: "MOTEL" }).success).toBe(false);
  });
});
