import { afterEach, describe, expect, it, vi } from "vitest";
import { reconcileCheckoutFailure } from "./payment-reconciliation";

afterEach(() => vi.unstubAllGlobals());

describe("checkout failure reconciliation", () => {
  it("asks the backend to reconcile the provider payment for the existing booking", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        verified: true,
        paymentStatus: "failed",
        bookingStatus: "PAYMENT_PENDING",
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await reconcileCheckoutFailure("booking/123", "pay_12345678");

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("/payments/bookings/booking%2F123/reconcile"),
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ paymentId: "pay_12345678" }),
        credentials: "include",
        cache: "no-store",
      }),
    );
    expect(result).toEqual({
      verified: true,
      paymentStatus: "failed",
      bookingStatus: "PAYMENT_PENDING",
    });
  });

  it("surfaces network/API failures rather than treating them as a verified payment result", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 401,
        json: async () => ({ message: "Payment could not be verified." }),
      }),
    );

    await expect(reconcileCheckoutFailure("booking-123", "pay_12345678")).rejects.toThrow(
      "Payment could not be verified.",
    );
  });
});
