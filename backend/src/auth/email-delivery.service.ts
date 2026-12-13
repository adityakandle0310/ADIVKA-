import { Injectable, ServiceUnavailableException } from "@nestjs/common";
import { Resend } from "resend";
import { env } from "../config/env.js";

@Injectable()
export class EmailDeliveryService {
  private readonly client = env.RESEND_API_KEY ? new Resend(env.RESEND_API_KEY) : null;

  get isConfigured(): boolean {
    return Boolean(this.client && env.EMAIL_FROM);
  }

  async send(to: string, subject: string, text: string, idempotencyKey?: string): Promise<void> {
    if (!this.client || !env.EMAIL_FROM) {
      throw new ServiceUnavailableException("Transactional email delivery is not configured.");
    }

    const { error } = await this.client.emails.send(
      {
        from: env.EMAIL_FROM,
        to,
        subject,
        text,
      },
      idempotencyKey ? { idempotencyKey } : undefined,
    );
    if (error) throw new ServiceUnavailableException("Transactional email delivery failed.");
  }
}
