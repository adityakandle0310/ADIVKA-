import { describe, expect, it } from "vitest";
import { apiErrorMessage, buildSearchQuery, formatINR } from "./api";

describe("API helpers", () => {
  it("builds a URL-safe discovery query and omits blank destinations", () => {
    expect(buildSearchQuery({ city: "  Pune & hills ", checkIn: "2027-01-05", checkOut: "2027-01-08", guests: 2, rooms: 1 }))
      .toBe("city=Pune+%26+hills&checkIn=2027-01-05&checkOut=2027-01-08&guests=2&rooms=1");
    expect(buildSearchQuery({ city: "  ", guests: 1, rooms: 1 })).toBe("guests=1&rooms=1");
  });

  it("formats paise as Indian rupees", () => {
    expect(formatINR("129900")).toBe("₹1,299");
    expect(formatINR(null)).toBe("Price on request");
  });

  it("normalizes API string and validation-array errors", () => {
    expect(apiErrorMessage({ message: "Not found" })).toBe("Not found");
    expect(apiErrorMessage({ message: ["Invalid date", "Choose a room"] })).toBe("Invalid date Choose a room");
    expect(apiErrorMessage({ error: "Unavailable" }, "Fallback")).toBe("Fallback");
  });
});
