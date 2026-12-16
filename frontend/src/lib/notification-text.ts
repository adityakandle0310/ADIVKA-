export interface NotificationMessage {
  type: string;
  payload: Record<string, unknown>;
}

export function notificationText(notification: NotificationMessage): string {
  const reference =
    typeof notification.payload.reference === "string" ? notification.payload.reference : "";
  const property =
    typeof notification.payload.propertyTitle === "string"
      ? notification.payload.propertyTitle
      : "your stay";

  switch (notification.type) {
    case "BOOKING_CREATED":
      return `Checkout started for ${property}. The booking is waiting for payment (${reference}).`;
    case "BOOKING_CONFIRMED":
      return `Your booking at ${property} is confirmed (${reference}).`;
    case "BOOKING_CANCELLED":
      return `The unpaid booking at ${property} was cancelled (${reference}).`;
    case "BOOKING_EXPIRED":
      return `The temporary hold for ${property} expired before payment was confirmed (${reference}).`;
    case "PAYMENT_FAILED":
      return `Payment was not completed for ${property}. The booking is still awaiting payment and is not confirmed (${reference}). Retry while the temporary inventory hold is active.`;
    case "PAYMENT_REFUND_UPDATED": {
      const amountMinor = notification.payload.amountMinor;
      const amount =
        typeof amountMinor === "string" && /^\d+$/.test(amountMinor)
          ? new Intl.NumberFormat("en-IN", {
              style: "currency",
              currency:
                typeof notification.payload.currency === "string"
                  ? notification.payload.currency
                  : "INR",
              maximumFractionDigits: 2,
            }).format(Number(BigInt(amountMinor)) / 100)
          : "the requested amount";
      if (notification.payload.status === "PROCESSED")
        return `Razorpay confirmed your refund of ${amount} for ${property} (${reference}).`;
      if (notification.payload.status === "FAILED")
        return `Razorpay could not process your refund of ${amount} for ${property} (${reference}). Support is reviewing the payment status.`;
      return `A refund of ${amount} for ${property} (${reference}) was submitted. We will update you when Razorpay confirms its status.`;
    }
    case "OWNER_APPROVAL_REQUESTED":
      return notification.payload.recipientRole === "OWNER"
        ? `A guest requested ${property} (${reference}). Respond within two hours; the room is temporarily reserved and no payment has been collected.`
        : `Your request for ${property} (${reference}) is waiting for the host. The room is reserved for up to two hours. You will pay only if the host approves.`;
    case "OWNER_APPROVAL_APPROVED":
      return `The host approved ${property} (${reference}). Complete payment within 15 minutes to confirm the booking.`;
    case "OWNER_APPROVAL_REJECTED":
      return `The host declined your request for ${property} (${reference}). The inventory hold was released; no payment was collected.`;
    case "OWNER_APPROVAL_EXPIRED":
      return `The host did not respond within two hours for ${property} (${reference}). The request expired and its inventory hold was released.`;
    case "PAYMENT_WINDOW_EXPIRED":
      return `The 15-minute payment window ended for ${property} (${reference}). The hold was released and the booking was not confirmed. Check My stays for the current payment status.`;
    default:
      return "There is an update to your ADIVKA account.";
  }
}
