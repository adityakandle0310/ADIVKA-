export type BookingNotificationType =
  | "BOOKING_CREATED"
  | "BOOKING_CONFIRMED"
  | "BOOKING_CANCELLED"
  | "BOOKING_EXPIRED"
  | "PAYMENT_FAILED"
  | "OWNER_APPROVAL_REQUESTED"
  | "OWNER_APPROVAL_APPROVED"
  | "OWNER_APPROVAL_REJECTED"
  | "OWNER_APPROVAL_EXPIRED"
  | "PAYMENT_WINDOW_EXPIRED";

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
  approvalDeadline?: string;
  paymentDeadline?: string;
}) {
  const payload = {
    reference: input.reference,
    propertyTitle: input.propertyTitle,
    checkIn: input.checkIn,
    checkOut: input.checkOut,
    totalMinor: input.totalMinor,
    currency: input.currency,
    ...(input.approvalDeadline ? { approvalDeadline: input.approvalDeadline } : {}),
    ...(input.paymentDeadline ? { paymentDeadline: input.paymentDeadline } : {}),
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
