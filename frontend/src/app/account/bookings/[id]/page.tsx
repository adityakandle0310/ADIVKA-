"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { apiFetch, formatINR } from "@/lib/api";

interface BookingDetails {
  id: string;
  reference: string;
  status: string;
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
  useEffect(() => {
    apiFetch<BookingDetails>(`/bookings/${id}`)
      .then(setBooking)
      .catch((reason: unknown) =>
        setError(reason instanceof Error ? reason.message : "Booking details could not be loaded."),
      );
  }, [id]);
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
