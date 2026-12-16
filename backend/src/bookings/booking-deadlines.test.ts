import { describe, expect, it } from "vitest";
import {
  isDeadlineOpen,
  OWNER_APPROVAL_WINDOW_MS,
  OWNER_PAYMENT_WINDOW_MS,
  ownerApprovalDeadline,
  ownerPaymentDeadline,
} from "./booking-deadlines.js";

describe("booking deadline rules", () => {
  const now = new Date("2026-12-16T10:00:00.000Z");

  it("sets the owner response deadline exactly two hours after the request", () => {
    expect(ownerApprovalDeadline(now).getTime() - now.getTime()).toBe(2 * 60 * 60 * 1_000);
    expect(OWNER_APPROVAL_WINDOW_MS).toBe(7_200_000);
  });

  it("sets the payment deadline exactly fifteen minutes after approval", () => {
    expect(ownerPaymentDeadline(now).getTime() - now.getTime()).toBe(15 * 60 * 1_000);
    expect(OWNER_PAYMENT_WINDOW_MS).toBe(900_000);
  });

  it("treats the exact deadline as closed", () => {
    const deadline = ownerPaymentDeadline(now);
    expect(isDeadlineOpen(deadline, new Date(deadline.getTime() - 1))).toBe(true);
    expect(isDeadlineOpen(deadline, deadline)).toBe(false);
    expect(isDeadlineOpen(null, now)).toBe(false);
  });
});
