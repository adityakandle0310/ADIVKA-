import { createHmac, timingSafeEqual } from "node:crypto";

function secureHexEqual(expectedHex: string, receivedHex: string): boolean {
  if (!/^[a-f0-9]+$/i.test(receivedHex) || expectedHex.length !== receivedHex.length) return false;
  const expected = Buffer.from(expectedHex, "hex");
  const received = Buffer.from(receivedHex, "hex");
  return expected.length === received.length && timingSafeEqual(expected, received);
}

export function checkoutSignature(orderId: string, paymentId: string, keySecret: string): string {
  return createHmac("sha256", keySecret).update(`${orderId}|${paymentId}`).digest("hex");
}

export function verifyCheckoutSignature(
  orderId: string,
  paymentId: string,
  received: string,
  keySecret: string,
): boolean {
  return secureHexEqual(checkoutSignature(orderId, paymentId, keySecret), received);
}

export function verifyWebhookSignature(
  rawBody: Buffer,
  received: string,
  webhookSecret: string,
): boolean {
  const expected = createHmac("sha256", webhookSecret).update(rawBody).digest("hex");
  return secureHexEqual(expected, received);
}
