import { describe, expect, it } from "vitest";
import { createHmac } from "node:crypto";
import {
  checkoutSignature,
  verifyCheckoutSignature,
  verifyWebhookSignature,
} from "./payment-signatures.js";

describe("Razorpay signature verification", () => {
  const secret = "test_secret_for_unit_tests_only";

  it("creates the expected SHA-256 checkout signature over order_id|payment_id", () => {
    expect(checkoutSignature("order_123", "pay_456", secret)).toBe(
      "0ad11054c02b289e3485110d55ca28430d1a8777c440cb0f19f38a0dbd14f4cc",
    );
  });

  it("accepts only the matching checkout signature", () => {
    const signature = checkoutSignature("order_123", "pay_456", secret);
    expect(verifyCheckoutSignature("order_123", "pay_456", signature, secret)).toBe(true);
    expect(verifyCheckoutSignature("order_other", "pay_456", signature, secret)).toBe(false);
    expect(verifyCheckoutSignature("order_123", "pay_456", "not-hex", secret)).toBe(false);
  });

  it("verifies webhooks against the exact raw body bytes", () => {
    const payload = Buffer.from('{"event":"payment.captured","payload":{}}');
    const webhookSignature = createHmac("sha256", secret).update(payload).digest("hex");
    expect(verifyWebhookSignature(payload, webhookSignature, secret)).toBe(true);
    expect(
      verifyWebhookSignature(Buffer.from(`${payload.toString()} `), webhookSignature, secret),
    ).toBe(false);
  });
});
