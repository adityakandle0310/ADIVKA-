"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { apiFetch, formatINR } from "@/lib/api";
import { BookingCountdown } from "@/components/booking-countdown";
import { BookingPaymentAction } from "@/components/booking-payment-action";

interface BookingDetails {
  id: string;
  reference: string;
  status: string;
  mode: "INSTANT" | "OWNER_APPROVAL";
  approvalDeadline: string | null;
  paymentDeadline: string | null;
  holdExpiresAt: string | null;
  checkIn: string;
  checkOut: string;
  guestCount: number;
  roomCount: number;
  subtotalMinor: string;
  commissionMinor: string;
  totalMinor: string;
  currency: string;
  property: { title: string; city: string; address: string };
  lines: Array<{
    roomCount: number;
    nights: number;
    nightlyRateMinor: string;
    lineTotalMinor: string;
    roomType: { name: string };
  }>;
  payment: { status: string; providerOrderId: string | null; amountMinor: string } | null;
  statusHistory: Array<{ toStatus: string; reason: string | null; createdAt: string }>;
}
function formatBookingDate(value: string) {
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(value));
}

export default function BookingDetailsPage() {
  const { id } = useParams<{ id: string }>();
  const [booking, setBooking] = useState<BookingDetails | null>(null);
  const [error, setError] = useState("");
  const [paymentMessage, setPaymentMessage] = useState("");
  const refresh = useCallback(async () => {
    try {
      setBooking(await apiFetch<BookingDetails>(`/bookings/${id}`));
      setError("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Booking details could not be loaded.");
    }
  }, [id]);
  useEffect(() => {
    const timer = window.setTimeout(() => void refresh(), 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);
  useEffect(() => {
    if (!["PENDING_OWNER_APPROVAL", "PAYMENT_PENDING"].includes(booking?.status ?? "")) return;
    const timer = window.setInterval(() => void refresh(), 10_000);
    return () => window.clearInterval(timer);
  }, [booking?.status, refresh]);
  return (
    <section className="page-wrap page-narrow">
      <Link className="text-link" href="/account/bookings">
        ← My stays
      </Link>
      {error ? (
        <div className="error-state" style={{ marginTop: 22 }}>
          <h2>Booking unavailable</h2>
          <p>{error}</p>
        </div>
      ) : !booking ? (
        <div className="loading-state" style={{ marginTop: 22 }}>
          Loading verified booking…
        </div>
      ) : (
        <>
          <div className="page-heading" style={{ marginTop: 23 }}>
            <span className="eyebrow">Reference {booking.reference}</span>
            <h1>{booking.property.title}</h1>
            <p>
              {booking.property.address}, {booking.property.city}
            </p>
          </div>
          <div className="form-card stack">
            <div className="list-row">
              <div>
                <span className="muted small">Booking status</span>
                <h3>{booking.status.replaceAll("_", " ").toLowerCase()}</h3>
              </div>
              <span className="status-pill">
                {booking.payment?.status?.toLowerCase() ?? "unpaid"}
              </span>
            </div>
            <div>
              <span className="muted small">Dates</span>
              <p>
                {formatBookingDate(booking.checkIn)} to {formatBookingDate(booking.checkOut)}
              </p>
            </div>
            <div>
              <span className="muted small">Guests and rooms</span>
              <p>
                {booking.guestCount} guests · {booking.roomCount} room
                {booking.roomCount === 1 ? "" : "s"}
              </p>
            </div>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Room</th>
                    <th>Nights</th>
                    <th>Room total</th>
                  </tr>
                </thead>
                <tbody>
                  {booking.lines.map((line, index) => (
                    <tr key={index}>
                      <td>
                        {line.roomType.name} · {line.roomCount} room(s)
                      </td>
                      <td>{line.nights}</td>
                      <td>{formatINR(line.lineTotalMinor)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="list-row">
              <span>Payment amount</span>
              <strong>{formatINR(booking.totalMinor)}</strong>
            </div>
            {booking.status === "PENDING_OWNER_APPROVAL" && (
              <div className="owner-request-panel">
                <strong>Awaiting owner approval</strong>
                <p>
                  The room is reserved while the owner reviews your request. No payment is due yet.
                </p>
                <BookingCountdown deadline={booking.approvalDeadline} />
              </div>
            )}
            {booking.status === "PAYMENT_PENDING" && booking.mode === "OWNER_APPROVAL" && (
              <div className="owner-request-panel">
                <strong>Approved — payment is due</strong>
                <p>Complete payment within 15 minutes to confirm your booking.</p>
                <BookingCountdown deadline={booking.paymentDeadline} />
                <BookingPaymentAction
                  bookingId={booking.id}
                  propertyTitle={booking.property.title}
                  onStatus={setPaymentMessage}
                />
              </div>
            )}
            {booking.status === "REJECTED" && (
              <p className="inline-note">
                The owner declined the request. The inventory hold was released.
              </p>
            )}
            {booking.status === "EXPIRED" && (
              <p className="inline-note">
                The request or payment window expired. The inventory hold was released.
              </p>
            )}
            {paymentMessage && (
              <p className="muted small" role="status">
                {paymentMessage}
              </p>
            )}
          </div>
          <div className="section-heading">
            <div>
              <span className="eyebrow">Booking timeline</span>
              <h2>Status history</h2>
            </div>
          </div>
          <div className="list-stack">
            {booking.statusHistory.map((item, index) => (
              <div className="list-row" key={`${item.toStatus}-${index}`}>
                <div>
                  <strong>{item.toStatus.replaceAll("_", " ").toLowerCase()}</strong>
                  <p>{item.reason ?? "Status recorded"}</p>
                </div>
                <time className="muted small">{new Date(item.createdAt).toLocaleString()}</time>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
