export type BookingNotificationType =
  "BOOKING_CREATED" | "BOOKING_CONFIRMED" | "BOOKING_CANCELLED" | "BOOKING_EXPIRED";

export function bookingNotificationRecipients(input: {
  bookingId: string;
  type: BookingNotificationType;
  guestId: string;
  ownerUserId: string | null;
  reference: string;
  propertyTitle: string;
  checkIn: string;
  checkOut: string;
  totalMinor: string;
  currency: string;
}) {
  const payload = {
    reference: input.reference,
    propertyTitle: input.propertyTitle,
    checkIn: input.checkIn,
    checkOut: input.checkOut,
    totalMinor: input.totalMinor,
    currency: input.currency,
  };
  return [
    {
      recipientId: input.guestId,
      type: input.type,
      idempotencyKey: `${input.bookingId}:${input.type}:${input.guestId}`,
      payload: { ...payload, recipientRole: "GUEST" },
    },
    ...(input.ownerUserId
      ? [
          {
            recipientId: input.ownerUserId,
            type: input.type,
            idempotencyKey: `${input.bookingId}:${input.type}:${input.ownerUserId}`,
            payload: { ...payload, recipientRole: "OWNER" },
          },
        ]
      : []),
  ];
}
