import { describe, expect, it } from "vitest";
import { notificationText } from "./notification-text";

describe("notification text", () => {
  it("explains a failed payment without presenting the booking as confirmed", () => {
    const text = notificationText({
      type: "PAYMENT_FAILED",
      payload: { propertyTitle: "Garden House", reference: "ADV-2030-ABC12345" },
    });

    expect(text).toContain("Payment was not completed");
    expect(text).toContain("still awaiting payment");
    expect(text).toContain("not confirmed");
    expect(text).toContain("Retry");
  });

  it("keeps a safe generic message for unknown event types", () => {
    expect(notificationText({ type: "UNKNOWN", payload: {} })).toBe(
      "There is an update to your ADIVKA account.",
    );
  });

  it("shows the verified refund status and amount", () => {
    const text = notificationText({
      type: "PAYMENT_REFUND_UPDATED",
      payload: {
        propertyTitle: "Garden House",
        reference: "ADV-2030-ABC12345",
        amountMinor: "50000",
        currency: "INR",
        status: "PROCESSED",
      },
    });
    expect(text).toContain("confirmed your refund");
    expect(text).toContain("₹500.00");
  });
});
