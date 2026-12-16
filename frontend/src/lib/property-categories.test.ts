import { describe, expect, it } from "vitest";
import { PROPERTY_CATEGORY_OPTIONS, propertyCategoryLabel } from "./property-categories";

describe("property category labels", () => {
  it("exposes the seven approved values and readable labels", () => {
    expect(PROPERTY_CATEGORY_OPTIONS).toEqual([
      { value: "HOTEL", label: "Hotel" },
      { value: "RESORT", label: "Resort" },
      { value: "HOMESTAY", label: "Homestay" },
      { value: "GUEST_HOUSE", label: "Guest House" },
      { value: "HOSTEL", label: "Hostel" },
      { value: "APARTMENT", label: "Apartment" },
      { value: "VILLA", label: "Villa" },
    ]);
    expect(propertyCategoryLabel("GUEST_HOUSE")).toBe("Guest House");
    expect(propertyCategoryLabel(null)).toBe("Stay");
  });
});
