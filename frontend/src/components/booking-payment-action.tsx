"use client";

import { useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import { reconcileCheckoutFailure } from "@/lib/payment-reconciliation";

interface TestOrder {
  orderId: string;
  amount: number;
  currency: string;
  keyId: string;
  testMode: true;
}

interface CheckoutResult {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

interface CheckoutFailure {
  error?: { description?: string; metadata?: { payment_id?: string } };
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => {
      open: () => void;
      on: (event: string, callback: (payload: CheckoutFailure) => void) => void;
    };
  }
}

async function loadCheckout(): Promise<void> {
  if (!window.Razorpay) {
    await new Promise<void>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://checkout.razorpay.com/v1/checkout.js";
      script.onload = () => resolve();
      script.onerror = () => reject(new Error("The payment checkout could not be loaded."));
      document.body.appendChild(script);
    });
  }
  if (!window.Razorpay) throw new Error("The payment checkout is unavailable.");
}

export function BookingPaymentAction({
  bookingId,
  propertyTitle,
  disabled = false,
  onStatus,
}: {
  bookingId: string;
  propertyTitle: string;
  disabled?: boolean;
  onStatus: (message: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  async function startPayment() {
    if (busyRef.current || disabled) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const order = await apiFetch<TestOrder>(`/payments/bookings/${bookingId}/order`, {
        method: "POST",
        body: JSON.stringify({}),
      });
      await loadCheckout();
      if (!window.Razorpay) throw new Error("The payment checkout is unavailable.");
      const checkout = new window.Razorpay({
        key: order.keyId,
        amount: order.amount,
        currency: order.currency,
        order_id: order.orderId,
        name: "ADIVKA",
        description: propertyTitle,
        theme: { color: "#204b3e" },
        handler: async (response: CheckoutResult) => {
          onStatus("Payment received by Razorpay. ADIVKA is verifying it with the provider…");
          try {
            const result = await apiFetch<{
              paymentStatus: string;
              bookingStatus: string;
            }>("/payments/verify", {
              method: "POST",
              body: JSON.stringify({ bookingId, ...response }),
            });
            onStatus(
              result.bookingStatus === "CONFIRMED"
                ? "Payment verified. Your booking is confirmed."
                : `Payment status: ${result.paymentStatus}. Booking status: ${result.bookingStatus}.`,
            );
          } catch (reason) {
            onStatus(
              reason instanceof Error
                ? `${reason.message} Check My stays before retrying.`
                : "Payment verification is pending. Check My stays before retrying.",
            );
          } finally {
            busyRef.current = false;
            setBusy(false);
          }
        },
        modal: {
          ondismiss: () => {
            busyRef.current = false;
            setBusy(false);
            onStatus(
              "Checkout closed. The server will keep the booking pending until its deadline.",
            );
          },
        },
      });
      checkout.on("payment.failed", (payload) => {
        const paymentId = payload.error?.metadata?.payment_id;
        if (!paymentId) {
          onStatus("Payment did not complete. The booking remains unconfirmed.");
          busyRef.current = false;
          setBusy(false);
          return;
        }
        void reconcileCheckoutFailure(bookingId, paymentId)
          .then((result) => {
            onStatus(
              `Provider payment status: ${result.paymentStatus}. Booking status: ${result.bookingStatus}.`,
            );
          })
          .catch((reason: unknown) => {
            onStatus(
              reason instanceof Error
                ? `${reason.message} The server remains authoritative; check My stays.`
                : "Payment status could not be verified. Check My stays.",
            );
          })
          .finally(() => {
            busyRef.current = false;
            setBusy(false);
          });
      });
      checkout.open();
      onStatus(
        "Complete payment before the server deadline. A redirect alone does not confirm the booking.",
      );
    } catch (reason) {
      onStatus(reason instanceof Error ? reason.message : "Payment could not be started.");
      busyRef.current = false;
      setBusy(false);
    }
  }

  return (
    <button
      className="button button-primary"
      type="button"
      disabled={disabled || busy}
      onClick={() => void startPayment()}
    >
      {busy ? "Opening secure checkout…" : "Pay now"}
    </button>
  );
}
