"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { apiFetch, formatINR } from "@/lib/api";
import { useIdentity } from "@/lib/identity";
import { BookingCountdown } from "@/components/booking-countdown";

interface BookingRow {
  id: string;
  reference: string;
  status: string;
  mode: "INSTANT" | "OWNER_APPROVAL";
  approvalDeadline: string | null;
  paymentDeadline: string | null;
  checkIn: string;
  checkOut: string;
  guestCount: number;
  roomCount: number;
  totalMinor: string;
  currency: string;
  paymentStatus: string | null;
  property: { id: string; slug: string; title: string; city: string; coverImage: string | null };
}
function formatBookingDate(value: string) {
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(value));
}
export function BookingList() {
  const { identity } = useIdentity();
  const [rows, setRows] = useState<BookingRow[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);
  async function refresh() {
    setLoading(true);
    setError("");
    try {
      setRows(await apiFetch<BookingRow[]>("/bookings/mine"));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Bookings could not be loaded.");
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    let active = true;
    const loadRows = () =>
      apiFetch<BookingRow[]>("/bookings/mine")
        .then((data) => {
          if (active) {
            setRows(data);
            setError("");
            setLoading(false);
          }
        })
        .catch((reason: unknown) => {
          if (active) {
            setError(reason instanceof Error ? reason.message : "Bookings could not be loaded.");
            setLoading(false);
          }
        });
    void loadRows();
    const timer = window.setInterval(() => void loadRows(), 10_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [identity?.id]);
  async function cancel(id: string) {
    setNotice("");
    try {
      await apiFetch(`/bookings/${id}/cancel`, {
        method: "POST",
        body: JSON.stringify({ reason: "Guest cancelled before payment." }),
      });
      setNotice("The unpaid booking was cancelled and its hold was released.");
      await refresh();
    } catch (reason) {
      setNotice(reason instanceof Error ? reason.message : "This booking could not be cancelled.");
    }
  }
  return (
    <section className="page-wrap">
      <div className="page-heading">
        <span className="eyebrow">Your travel, all together</span>
        <h1>My stays</h1>
        <p>Booking status comes from ADIVKA’s server and payment records.</p>
      </div>
      {notice && (
        <p className="success-note" role="status">
          {notice}
        </p>
      )}
      {error ? (
        <div className="error-state">
          <h2>Couldn’t load your stays</h2>
          <p>{error}</p>
          <button className="button button-outline" onClick={() => void refresh()}>
            Try again
          </button>
        </div>
      ) : loading ? (
        <div className="loading-state">Loading your bookings…</div>
      ) : rows.length === 0 ? (
        <div className="empty-state">
          <h2>Your next stay starts here</h2>
          <p>Once you reserve a room, the verified booking details will appear here.</p>
          <Link className="button button-primary" href="/search">
            Explore stays
          </Link>
        </div>
      ) : (
        <div className="list-stack">
          {rows.map((row) => (
            <article className="list-row" key={row.id}>
              <div>
                <span
                  className={`status-pill ${row.status.includes("REVIEW") ? "review" : row.status.includes("PENDING") ? "pending" : ""}`}
                >
                  {row.status.replaceAll("_", " ").toLowerCase()}
                </span>
                <h3 style={{ marginTop: 7 }}>
                  <Link href={`/account/bookings/${row.id}`}>{row.property.title}</Link>
                </h3>
                <p>
                  {row.property.city} · {formatBookingDate(row.checkIn)} to{" "}
                  {formatBookingDate(row.checkOut)} · {row.guestCount} guests · {row.roomCount} room
                  {row.roomCount === 1 ? "" : "s"}
                </p>
                <p>
                  Reference {row.reference} · Payment{" "}
                  {row.paymentStatus?.toLowerCase().replaceAll("_", " ") ?? "not started"}
                </p>
                {row.status === "PENDING_OWNER_APPROVAL" && (
                  <p className="owner-deadline-line">
                    Awaiting owner response · <BookingCountdown deadline={row.approvalDeadline} />
                  </p>
                )}
                {row.status === "PAYMENT_PENDING" && row.mode === "OWNER_APPROVAL" && (
                  <p className="owner-deadline-line">
                    Approved · payment due <BookingCountdown deadline={row.paymentDeadline} />
                  </p>
                )}
                {row.status === "REJECTED" && (
                  <p>The owner declined this request; its hold was released.</p>
                )}
                {row.status === "EXPIRED" && (
                  <p>The request expired and its inventory hold was released.</p>
                )}
              </div>
              <div style={{ textAlign: "right", minWidth: 125 }}>
                <strong>{formatINR(row.totalMinor)}</strong>
                {row.status === "PAYMENT_PENDING" && (
                  <div style={{ marginTop: 10 }}>
                    {row.mode === "OWNER_APPROVAL" && (
                      <Link
                        className="button button-primary button-small"
                        href={`/account/bookings/${row.id}`}
                      >
                        Review and pay
                      </Link>
                    )}
                    <button
                      className="button button-outline button-small"
                      onClick={() => void cancel(row.id)}
                    >
                      Cancel hold
                    </button>
                  </div>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
