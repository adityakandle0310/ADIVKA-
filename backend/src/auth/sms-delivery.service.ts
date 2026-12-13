import { Injectable, ServiceUnavailableException } from "@nestjs/common";
import { env } from "../config/env.js";

@Injectable()
export class SmsDeliveryService {
  get isConfigured(): boolean {
    return Boolean(
      env.SMS_PROVIDER === "twilio" &&
      env.TWILIO_ACCOUNT_SID &&
      env.TWILIO_AUTH_TOKEN &&
      env.TWILIO_FROM_NUMBER,
    );
  }

  async send(to: string, message: string): Promise<void> {
    if (!this.isConfigured) {
      throw new ServiceUnavailableException("No SMS provider is configured.");
    }

    const accountSid = env.TWILIO_ACCOUNT_SID!;
    const authorization = Buffer.from(`${accountSid}:${env.TWILIO_AUTH_TOKEN}`).toString("base64");
    const body = new URLSearchParams({
      To: to,
      From: env.TWILIO_FROM_NUMBER!,
      Body: message,
    });

    const response = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(accountSid)}/Messages.json`,
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${authorization}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body,
        signal: AbortSignal.timeout(10_000),
      },
    ).catch(() => null);

    if (!response?.ok) throw new ServiceUnavailableException("SMS delivery failed.");
  }
}
