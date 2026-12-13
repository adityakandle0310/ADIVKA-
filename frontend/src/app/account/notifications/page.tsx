"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { apiErrorMessage, apiFetch } from "@/lib/api";
import { useIdentity } from "@/lib/identity";

interface Notification {
  id: string;
  type: string;
  payload: Record<string, unknown>;
  readAt: string | null;
  createdAt: string;
}

function notificationText(notification: Notification): string {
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
    default:
      return "There is an update to your ADIVKA account.";
  }
}

export default function NotificationsPage() {
  const { identity, loading: identityLoading } = useIdentity();
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const items = await apiFetch<Notification[]>("/notifications/mine");
      setNotifications(items);
      setError("");
    } catch (reason: unknown) {
      setError(apiErrorMessage(reason, "Notifications could not be loaded."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!identity) return;
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [identity, load]);

  const refresh = useCallback(() => {
    setLoading(true);
    void load();
  }, [load]);

  async function markRead(id: string): Promise<void> {
    try {
      await apiFetch(`/notifications/${id}/read`, { method: "PATCH" });
      setNotifications((current) =>
        current.map((notification) =>
          notification.id === id
            ? { ...notification, readAt: new Date().toISOString() }
            : notification,
        ),
      );
    } catch (reason: unknown) {
      setError(apiErrorMessage(reason, "Notification could not be updated."));
    }
  }

  if (identityLoading || (identity && loading))
    return <div className="loading-state">Loading notifications…</div>;
  if (!identity) {
    return (
      <section className="page-wrap page-narrow">
        <div className="empty-state">
          <h2>Sign in to view notifications</h2>
          <p>Booking and account updates are available to the account that received them.</p>
          <Link className="button button-primary" href="/login">
            Sign in
          </Link>
        </div>
      </section>
    );
  }

  return (
    <section className="page-wrap page-narrow">
      <div className="page-heading">
        <span className="eyebrow">Account updates</span>
        <h1>Notifications</h1>
        <p>Booking updates for this signed-in account.</p>
      </div>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {notifications.length ? (
        <div className="notification-list">
          {notifications.map((notification) => (
            <article
              className={`notification-card ${notification.readAt ? "read" : "unread"}`}
              key={notification.id}
            >
              <div>
                <span className="eyebrow">
                  {notification.type.replaceAll("_", " ").toLowerCase()}
                </span>
                <p>{notificationText(notification)}</p>
                <time className="muted small" dateTime={notification.createdAt}>
                  {new Date(notification.createdAt).toLocaleString("en-IN")}
                </time>
              </div>
              {!notification.readAt && (
                <button
                  className="button button-outline button-small"
                  type="button"
                  onClick={() => void markRead(notification.id)}
                >
                  Mark read
                </button>
              )}
            </article>
          ))}
        </div>
      ) : (
        <div className="empty-state">
          <h2>You’re all caught up</h2>
          <p>Booking and account updates will appear here.</p>
        </div>
      )}
    </section>
  );
}
