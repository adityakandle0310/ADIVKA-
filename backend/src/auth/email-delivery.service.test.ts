import { beforeEach, describe, expect, it, vi } from "vitest";
import { EmailDeliveryService } from "./email-delivery.service.js";

const resendMock = vi.hoisted(() => ({ send: vi.fn() }));

vi.mock("resend", () => ({
  Resend: class ResendMock {
    emails = { send: resendMock.send };
  },
}));

vi.mock("../config/env.js", () => ({
  env: { RESEND_API_KEY: "re_test_mock_only", EMAIL_FROM: "ADIVKA <no-reply@example.test>" },
}));

describe("transactional email adapter", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resendMock.send.mockResolvedValue({ data: { id: "email_test_123" }, error: null });
  });

  it("forwards the stable idempotency key and bounded request signal to Resend", async () => {
    const service = new EmailDeliveryService();
    const signal = AbortSignal.timeout(60_000);

    await service.send(
      "guest@example.com",
      "Booking confirmed",
      "Your booking was confirmed.",
      "notification-123",
      signal,
    );

    expect(resendMock.send).toHaveBeenCalledWith(
      {
        from: "ADIVKA <no-reply@example.test>",
        to: "guest@example.com",
        subject: "Booking confirmed",
        text: "Your booking was confirmed.",
      },
      { idempotencyKey: "notification-123", signal },
    );
  });

  it("does not expose provider error details, recipient, or content in the thrown error", async () => {
    resendMock.send.mockResolvedValueOnce({
      data: null,
      error: { message: "provider response containing private details" },
    });
    const service = new EmailDeliveryService();

    const error = await service
      .send("private-address@example.com", "private subject", "private content", "stable-key")
      .catch((reason: unknown) => reason);

    expect(error).toBeInstanceOf(Error);
    expect(error).toMatchObject({ message: "Transactional email delivery failed." });
    expect(String(error)).not.toContain("private-address@example.com");
    expect(String(error)).not.toContain("provider response containing private details");
  });

  it("requires a provider email ID before reporting a send as accepted", async () => {
    resendMock.send.mockResolvedValueOnce({ data: null, error: null });
    const service = new EmailDeliveryService();

    await expect(
      service.send("guest@example.com", "Booking confirmed", "Your booking was confirmed."),
    ).rejects.toThrow("Transactional email delivery failed.");
  });
});
