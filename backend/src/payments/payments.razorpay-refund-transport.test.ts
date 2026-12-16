import { createServer, type Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type Razorpay from "razorpay";
import type { PaymentsService as PaymentsServiceType } from "./payments.service.js";

const refundId = "55555555-5555-4555-8555-555555555555";
const paymentId = "pay_test_12345678";
const providerRefundId = "rfnd_test_12345678";

let PaymentsService: typeof PaymentsServiceType;

beforeAll(async () => {
  vi.stubEnv("RAZORPAY_KEY_ID", "rzp_test_unit_only");
  vi.stubEnv("RAZORPAY_KEY_SECRET", "razorpay-test-secret-only");
  const module = await import("./payments.service.js");
  PaymentsService = module.PaymentsService;
});

afterAll(() => {
  vi.unstubAllEnvs();
});

function listen(server: Server): Promise<number> {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      server.off("error", reject);
      const address = server.address();
      if (!address || typeof address === "string") {
        reject(new Error("Test HTTP server did not bind to a TCP port."));
        return;
      }
      resolve(address.port);
    });
  });
}

describe("Razorpay refund idempotency transport", () => {
  it("sends the stable service key on actual SDK refund HTTP requests", async () => {
    const requests: Array<{
      method: string | undefined;
      url: string | undefined;
      idempotencyKey: string | undefined;
      body: string;
    }> = [];
    const server = createServer((request, response) => {
      const chunks: Buffer[] = [];
      request.on("data", (chunk: Buffer) => chunks.push(chunk));
      request.on("end", () => {
        requests.push({
          method: request.method,
          url: request.url,
          idempotencyKey: Array.isArray(request.headers['x-refund-idempotency']) ? request.headers['x-refund-idempotency'][0] : request.headers['x-refund-idempotency'],
          body: Buffer.concat(chunks).toString("utf8"),
        });
        response.writeHead(200, { "content-type": "application/json" });
        response.end(
          JSON.stringify({
            id: providerRefundId,
            payment_id: paymentId,
            amount: 5000,
            currency: "INR",
            receipt: refundId,
            status: "pending",
          }),
        );
      });
    });
    const port = await listen(server);

    try {
      const service = new PaymentsService({} as never, {} as never);
      const internals = service as unknown as {
        providerRefundIdempotencyKey(id: string): string;
        razorpayClient(key?: string): Razorpay;
      };
      const stableKey = internals.providerRefundIdempotencyKey(refundId);
      expect(stableKey).toBe(refundId.replaceAll("-", ""));
      expect(internals.providerRefundIdempotencyKey(refundId)).toBe(stableKey);

      for (let attempt = 0; attempt < 2; attempt += 1) {
        const client = internals.razorpayClient(stableKey);
        const transport = (
          client as unknown as { api: { rq: { defaults: { baseURL: string } } } }
        ).api.rq;
        transport.defaults.baseURL = `http://127.0.0.1:${port}`;

        await client.payments.refund(paymentId, {
          amount: 5000,
          speed: "normal",
          receipt: refundId,
          notes: { refundId },
        });
      }

      expect(requests).toHaveLength(2);
      expect(requests).toEqual(
        Array.from({ length: 2 }, () => ({
          method: "POST",
          url: `/v1/payments/${paymentId}/refund`,
          idempotencyKey: stableKey,
          body: JSON.stringify({
            amount: 5000,
            speed: "normal",
            receipt: refundId,
            notes: { refundId },
          }),
        })),
      );
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
    }
  });
});
