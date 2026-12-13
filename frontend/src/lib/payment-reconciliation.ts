import { apiFetch } from "./api";

export interface PaymentReconciliationResult {
  verified: boolean;
  paymentStatus: string;
  bookingStatus: string;
}

export function reconcileCheckoutFailure(
  bookingId: string,
  paymentId: string,
): Promise<PaymentReconciliationResult> {
  return apiFetch<PaymentReconciliationResult>(
    `/payments/bookings/${encodeURIComponent(bookingId)}/reconcile`,
    {
      method: "POST",
      body: JSON.stringify({ paymentId }),
    },
  );
}
