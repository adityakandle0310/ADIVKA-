export interface BookingNotificationPayload {
  reference: string;
  propertyTitle: string;
  checkIn: string;
  checkOut: string;
  totalMinor: string;
  currency: string;
  recipientRole: "GUEST" | "OWNER";
}

function value(payload: Record<string, unknown>, key: string): string {
  const item = payload[key];
  return typeof item === "string" ? item : "";
}

function formatMoney(minor: string, currency: string): string {
  if (!/^\d+$/.test(minor)) return "the listed room subtotal";
  const amount = Number(BigInt(minor)) / 100;
  if (!Number.isFinite(amount)) return "the listed room subtotal";
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: /^[A-Z]{3}$/.test(currency) ? currency : "INR",
    maximumFractionDigits: 2,
  }).format(amount);
}

export function notificationEmail(
  type: string,
  rawPayload: unknown,
): { subject: string; text: string } | null {
  if (typeof rawPayload !== "object" || rawPayload === null || Array.isArray(rawPayload))
    return null;
  const payload = rawPayload as Record<string, unknown>;
  const role = value(payload, "recipientRole");
  const reference = value(payload, "reference");
  const title = value(payload, "propertyTitle") || "your ADIVKA stay";
  const checkIn = value(payload, "checkIn");
  const checkOut = value(payload, "checkOut");
  const total = formatMoney(value(payload, "totalMinor"), value(payload, "currency"));
  const bookingLine = `Booking ${reference} · ${title} · ${checkIn} to ${checkOut}`;

  switch (type) {
    case "BOOKING_CREATED":
      return role === "OWNER"
        ? {
            subject: `Guest checkout started · ${reference}`,
            text: `${bookingLine}\nA guest has started checkout for ${total}. Payment is still pending, so this is not a confirmed reservation.`,
          }
        : {
            subject: `Complete checkout · ${reference}`,
            text: `${bookingLine}\nThe room subtotal is ${total}. Complete payment before the temporary inventory hold expires. This booking is not confirmed yet.`,
          };
    case "BOOKING_CONFIRMED":
      return {
        subject: `Booking confirmed · ${reference}`,
        text: `${bookingLine}\nThe captured payment was verified and the booking is confirmed. Room subtotal: ${total}.`,
      };
    case "BOOKING_CANCELLED":
      return {
        subject: `Booking cancelled · ${reference}`,
        text: `${bookingLine}\nThe unpaid booking was cancelled and its temporary inventory hold was released.`,
      };
    case "BOOKING_EXPIRED":
      return {
        subject: `Checkout expired · ${reference}`,
        text: `${bookingLine}\nThe temporary inventory hold expired before payment was confirmed. Check the current availability before starting a new booking.`,
      };
    default:
      return null;
  }
}
