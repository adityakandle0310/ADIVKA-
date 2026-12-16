"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useIdentity } from "@/lib/identity";
import { apiFetch, formatINR } from "@/lib/api";
import { reconcileCheckoutFailure } from "@/lib/payment-reconciliation";
import { propertyCategoryLabel } from "@/lib/property-categories";
import { BookingCountdown } from "@/components/booking-countdown";
import { BookingPaymentAction } from "@/components/booking-payment-action";

interface RoomType {
  id: string;
  name: string;
  description: string | null;
  maxGuests: number;
  bedType: string | null;
  bedCount: number | null;
  amenities: string[];
  maxRoomsPerBooking: number;
  basePriceMinor: string;
  currency: string;
  availableUnits: number | null;
}
interface PropertyDetailData {
  id: string;
  title: string;
  description: string;
  address: string;
  city: string;
  state: string;
  category: string | null;
  amenities: string[];
  bookingMode: "INSTANT" | "OWNER_APPROVAL";
  policies: {
    checkInFrom: string | null;
    checkInUntil: string | null;
    checkOutBy: string | null;
    minimumGuestAge: number | null;
    childrenAllowed: boolean | null;
    petsAllowed: boolean | null;
    smokingAllowed: boolean | null;
    partiesAllowed: boolean | null;
    quietHoursStart: string | null;
    quietHoursEnd: string | null;
    requiresGovernmentId: boolean | null;
    cancellationRules: Array<{ hoursBeforeCheckIn: number; refundBasisPoints: number }>;
  } | null;
  images: Array<{ id: string; secureUrl: string; altText: string | null }>;
  roomTypes: RoomType[];
}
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

interface OwnerApprovalBooking {
  id: string;
  reference: string;
  status: string;
  approvalDeadline: string | null;
  paymentDeadline: string | null;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => {
      open: () => void;
      on: (event: string, callback: (payload: CheckoutFailure) => void) => void;
    };
  }
}

function tomorrowAndNext() {
  const first = new Date();
  first.setDate(first.getDate() + 1);
  const second = new Date(first);
  second.setDate(second.getDate() + 1);
  const asDate = (date: Date) =>
    `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  return [asDate(first), asDate(second)] as const;
}

async function loadCheckout() {
  if (window.Razorpay) return;
  await new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("The test checkout could not be loaded."));
    document.body.appendChild(script);
  });
  if (!window.Razorpay) throw new Error("The payment checkout is unavailable.");
}

export function PropertyDetail({
  slug,
  checkIn: initialIn,
  checkOut: initialOut,
}: {
  slug: string;
  checkIn: string;
  checkOut: string;
}) {
  const [property, setProperty] = useState<PropertyDetailData | null>(null);
  const [error, setError] = useState("");
  const [checkIn, setCheckIn] = useState(initialIn || tomorrowAndNext()[0]);
  const [checkOut, setCheckOut] = useState(initialOut || tomorrowAndNext()[1]);
  const [guests, setGuests] = useState(2);
  const [rooms, setRooms] = useState(1);
  const [roomTypeId, setRoomTypeId] = useState("");
  const [state, setState] = useState("");
  const [pendingBookingId, setPendingBookingId] = useState<string | null>(null);
  const [ownerApprovalBooking, setOwnerApprovalBooking] = useState<OwnerApprovalBooking | null>(
    null,
  );
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const checkoutBusyRef = useRef(false);
  const { identity } = useIdentity();
  const router = useRouter();

  useEffect(() => {
    let active = true;
    const query = new URLSearchParams({ checkIn, checkOut });
    apiFetch<PropertyDetailData>(`/properties/${encodeURIComponent(slug)}?${query}`)
      .then((data) => {
        if (!active) return;
        setProperty(data);
        setRoomTypeId((selected) =>
          data.roomTypes.some((room) => room.id === selected)
            ? selected
            : (data.roomTypes[0]?.id ?? ""),
        );
      })
      .catch((reason: unknown) => {
        if (active)
          setError(reason instanceof Error ? reason.message : "This stay could not be found.");
      });
    return () => {
      active = false;
    };
  }, [slug, checkIn, checkOut]);

  useEffect(() => {
    if (
      !ownerApprovalBooking ||
      identity?.role !== "GUEST" ||
      !["PENDING_OWNER_APPROVAL", "PAYMENT_PENDING"].includes(ownerApprovalBooking.status)
    )
      return;
    let active = true;
    const refreshStatus = () => {
      void apiFetch<OwnerApprovalBooking>(
        `/bookings/${encodeURIComponent(ownerApprovalBooking.id)}`,
      )
        .then((booking) => {
          if (active) setOwnerApprovalBooking(booking);
        })
        .catch(() => undefined);
    };
    const timer = window.setInterval(refreshStatus, 10_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [identity?.id, identity?.role, ownerApprovalBooking]);

  const selectedRoom = useMemo(
    () => property?.roomTypes.find((room) => room.id === roomTypeId) ?? null,
    [property, roomTypeId],
  );
  const hasInsufficientAvailability =
    selectedRoom !== null &&
    selectedRoom.availableUnits !== null &&
    selectedRoom.availableUnits < rooms;
  const nights = Math.max(
    1,
    Math.round(
      (new Date(`${checkOut}T00:00:00Z`).getTime() - new Date(`${checkIn}T00:00:00Z`).getTime()) /
        86_400_000,
    ),
  );
  const estimated = selectedRoom
    ? (BigInt(selectedRoom.basePriceMinor) * BigInt(nights) * BigInt(rooms)).toString()
    : null;
  const guestRules = property?.policies
    ? [
        property.policies.minimumGuestAge !== null
          ? `Minimum guest age: ${property.policies.minimumGuestAge}`
          : null,
        property.policies.childrenAllowed !== null
          ? `Children ${property.policies.childrenAllowed ? "allowed" : "not allowed"}`
          : null,
        property.policies.petsAllowed !== null
          ? `Pets ${property.policies.petsAllowed ? "allowed" : "not allowed"}`
          : null,
        property.policies.smokingAllowed !== null
          ? `Smoking ${property.policies.smokingAllowed ? "allowed" : "not allowed"}`
          : null,
        property.policies.partiesAllowed !== null
          ? `Parties ${property.policies.partiesAllowed ? "allowed" : "not allowed"}`
          : null,
        property.policies.quietHoursStart && property.policies.quietHoursEnd
          ? `Quiet hours: ${property.policies.quietHoursStart}–${property.policies.quietHoursEnd}`
          : null,
        property.policies.requiresGovernmentId !== null
          ? `Government ID ${property.policies.requiresGovernmentId ? "required" : "not required"}`
          : null,
      ].filter((rule): rule is string => Boolean(rule))
    : [];

  async function startBooking() {
    if (!property || !selectedRoom) return;
    if (hasInsufficientAvailability) {
      setState(
        `Only ${selectedRoom.availableUnits} room(s) available per night. Reduce the room count or choose different dates.`,
      );
      return;
    }
    if (checkoutBusyRef.current) return;
    checkoutBusyRef.current = true;
    setCheckoutBusy(true);
    if (checkOut <= checkIn) {
      setState("Check-out must be after check-in.");
      checkoutBusyRef.current = false;
      setCheckoutBusy(false);
      return;
    }
    if (!identity || identity.role !== "GUEST") {
      setState("Choose a local guest identity in the header to continue.");
      checkoutBusyRef.current = false;
      setCheckoutBusy(false);
      return;
    }
    setState(
      property.bookingMode === "OWNER_APPROVAL"
        ? "Sending your request and reserving the selected rooms…"
        : "Creating a secure inventory hold…",
    );
    try {
      let bookingId = pendingBookingId;
      let reference = "";
      if (!bookingId) {
        const booking = await apiFetch<OwnerApprovalBooking & { mode: string }>("/bookings", {
          method: "POST",
          headers: { "Idempotency-Key": crypto.randomUUID() },
          body: JSON.stringify({
            propertyId: property.id,
            roomTypeId: selectedRoom.id,
            checkIn,
            checkOut,
            guestCount: guests,
            roomCount: rooms,
          }),
        });
        bookingId = booking.id;
        reference = booking.reference;
        setPendingBookingId(booking.id);
        if (booking.mode === "OWNER_APPROVAL") {
          setOwnerApprovalBooking(booking);
          setState(
            "Request sent. The room is reserved while the owner responds; no payment is due yet.",
          );
          checkoutBusyRef.current = false;
          setCheckoutBusy(false);
          return;
        }
      }
      setState("Preparing Razorpay test checkout…");
      const order = await apiFetch<TestOrder>(`/payments/bookings/${bookingId}/order`, {
        method: "POST",
        body: JSON.stringify({}),
      });
      await loadCheckout();
      if (!window.Razorpay) throw new Error("The test checkout is unavailable.");
      const checkout = new window.Razorpay({
        key: order.keyId,
        amount: order.amount,
        currency: order.currency,
        order_id: order.orderId,
        name: "ADIVKA",
        description: `${property.title}${reference ? ` · ${reference}` : ""}`,
        theme: { color: "#204b3e" },
        handler: async (response: CheckoutResult) => {
          setState(
            "Payment received by Razorpay. Verifying the signature and capture with ADIVKA…",
          );
          try {
            const result = await apiFetch<{
              verified: boolean;
              paymentStatus: string;
              bookingStatus: string;
            }>("/payments/verify", {
              method: "POST",
              body: JSON.stringify({ bookingId, ...response }),
            });
            if (result.bookingStatus === "CONFIRMED") {
              setPendingBookingId(null);
              router.push("/account/bookings");
            } else
              setState(
                `Payment status: ${result.paymentStatus}. Booking status: ${result.bookingStatus}. Check My stays for updates.`,
              );
          } catch (reason) {
            setState(
              reason instanceof Error
                ? `${reason.message} A verified webhook may still reconcile this payment; check My stays before trying again.`
                : "Payment verification is pending. Check My stays.",
            );
          } finally {
            checkoutBusyRef.current = false;
            setCheckoutBusy(false);
          }
        },
        modal: {
          ondismiss: () => {
            checkoutBusyRef.current = false;
            setCheckoutBusy(false);
            setState(
              "Checkout closed. No failure was recorded. The inventory hold will expire automatically if you do not retry.",
            );
          },
        },
      });
      checkout.on("payment.failed", (payload) => {
        const paymentId = payload.error?.metadata?.payment_id;
        const description = payload.error?.description;
        if (!paymentId) {
          setState(
            `${description ? `${description} ` : ""}Payment did not complete. ADIVKA could not retrieve a provider payment ID, so the booking remains unconfirmed. Check My stays.`,
          );
          checkoutBusyRef.current = false;
          setCheckoutBusy(false);
          return;
        }
        setState(
          `${description ? `${description} ` : ""}Checking the payment directly with Razorpay…`,
        );
        void reconcileCheckoutFailure(bookingId!, paymentId)
          .then((result) => {
            if (result.bookingStatus === "CONFIRMED") {
              setPendingBookingId(null);
              router.push("/account/bookings");
            } else
              setState(
                `Provider payment status: ${result.paymentStatus}. Booking status: ${result.bookingStatus}. You can retry checkout against this booking while its hold is active.`,
              );
          })
          .catch((reason: unknown) => {
            setState(
              reason instanceof Error
                ? `${reason.message} The booking remains unconfirmed; check My stays before retrying.`
                : "Payment status could not be verified. The booking remains unconfirmed; check My stays before retrying.",
            );
          })
          .finally(() => {
            checkoutBusyRef.current = false;
            setCheckoutBusy(false);
          });
      });
      checkout.open();
      setState(
        "Razorpay test checkout is open. The booking is not confirmed until ADIVKA verifies the captured payment.",
      );
    } catch (reason) {
      setState(reason instanceof Error ? reason.message : "Checkout could not be started.");
      checkoutBusyRef.current = false;
      setCheckoutBusy(false);
    }
  }

  async function toggleFavourite() {
    if (!property || identity?.role !== "GUEST") {
      setState("Select a local guest identity to save this stay.");
      return;
    }
    try {
      await apiFetch(`/favourites/${property.id}`, { method: "POST" });
      setState("Saved to your favourites.");
    } catch (reason) {
      setState(reason instanceof Error ? reason.message : "Could not save this stay.");
    }
  }

  if (error)
    return (
      <section className="page-wrap">
        <div className="error-state">
          <h2>Stay unavailable</h2>
          <p>{error}</p>
          <Link className="button button-outline" href="/search">
            Back to search
          </Link>
        </div>
      </section>
    );
  if (!property)
    return (
      <section className="page-wrap">
        <div className="loading-state">Loading stay details…</div>
      </section>
    );

  return (
    <section className="page-wrap">
      <div className="detail-hero">
        <div
          className="detail-hero-image"
          style={
            property.images[0]
              ? { backgroundImage: `url("${property.images[0].secureUrl.replaceAll('"', "%22")}")` }
              : undefined
          }
        />
        <div className="detail-hero-shade" />
        <div className="detail-hero-copy">
          <span className="eyebrow">
            {propertyCategoryLabel(property.category)} · {property.city} · {property.state}
          </span>
          <h1>{property.title}</h1>
          <p>{property.address}</p>
        </div>
      </div>
      <div className="detail-layout">
        <div>
          <section className="detail-section">
            <h2>A stay with character</h2>
            <p className="muted">{property.description}</p>
          </section>
          <section className="detail-section">
            <h2>Thoughtful details</h2>
            <div className="amenity-list">
              {property.amenities.length ? (
                property.amenities.map((amenity) => (
                  <span className="amenity-chip" key={amenity}>
                    {amenity}
                  </span>
                ))
              ) : (
                <span className="muted small">The host has not added amenities yet.</span>
              )}
            </div>
          </section>
          <section className="detail-section">
            <h2>Rooms for your stay</h2>
            {property.roomTypes.length ? (
              property.roomTypes.map((room) => (
                <label className="room-card" key={room.id}>
                  <div>
                    <h3>{room.name}</h3>
                    <p>
                      {room.description ||
                        `Up to ${room.maxGuests} guests · ${room.maxRoomsPerBooking} room${room.maxRoomsPerBooking > 1 ? "s" : ""} per booking`}
                    </p>
                    <p>
                      {room.bedType && room.bedCount
                        ? `${room.bedCount} ${room.bedType.toLowerCase().replaceAll("_", " ")} bed${room.bedCount > 1 ? "s" : ""}`
                        : "Bed configuration not provided"}
                    </p>
                    {room.amenities.length > 0 && (
                      <div className="amenity-list room-amenities">
                        {room.amenities.map((amenity) => (
                          <span className="amenity-chip" key={amenity}>
                            {amenity}
                          </span>
                        ))}
                      </div>
                    )}
                    {room.availableUnits !== null && (
                      <p>
                        {room.availableUnits} room{room.availableUnits === 1 ? "" : "s"} currently
                        available per night
                      </p>
                    )}
                  </div>
                  <div className="room-price">
                    <strong>{formatINR(room.basePriceMinor)}</strong>
                    <span className="muted small">per room · night</span>
                    <br />
                    <input
                      type="radio"
                      name="roomType"
                      value={room.id}
                      checked={roomTypeId === room.id}
                      disabled={checkoutBusy || Boolean(pendingBookingId)}
                      onChange={() => setRoomTypeId(room.id)}
                      aria-label={`Select ${room.name}`}
                    />
                  </div>
                </label>
              ))
            ) : (
              <div className="empty-state">
                <p>No active rooms have been published for this stay.</p>
              </div>
            )}
          </section>
          <section className="detail-section">
            <h2>Check-in and house rules</h2>
            {property.policies ? (
              <>
                <p className="muted">
                  Check-in: {property.policies.checkInFrom ?? "Not specified"}
                  {property.policies.checkInUntil ? `–${property.policies.checkInUntil}` : ""}
                  {" · "}Check-out by: {property.policies.checkOutBy ?? "Not specified"}
                </p>
                <div className="amenity-list">
                  {guestRules.length ? (
                    guestRules.map((rule) => (
                      <span className="amenity-chip" key={rule}>
                        {rule}
                      </span>
                    ))
                  ) : (
                    <span className="muted small">
                      No additional guest restrictions were specified.
                    </span>
                  )}
                </div>
                <h3 className="policy-subheading">Cancellation schedule</h3>
                {property.policies.cancellationRules.length ? (
                  <ul className="policy-list">
                    {property.policies.cancellationRules.map((rule) => (
                      <li key={rule.hoursBeforeCheckIn}>
                        {rule.hoursBeforeCheckIn === 0
                          ? "Before check-in"
                          : `At least ${rule.hoursBeforeCheckIn} hours before check-in`}
                        : {rule.refundBasisPoints / 100}% of room subtotal
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="muted small">Cancellation terms were not specified.</p>
                )}
                <p className="inline-note">
                  Cancellation and refund processing is not enabled until the marketplace policy is
                  approved.
                </p>
              </>
            ) : (
              <p className="muted">
                This property has not provided structured check-in or house rules.
              </p>
            )}
          </section>
          <section className="detail-section">
            <button className="button button-outline" onClick={toggleFavourite}>
              ♡ Save this stay
            </button>
            {state && (
              <p className="muted small" role="status">
                {state}
              </p>
            )}
          </section>
        </div>
        <aside className="booking-panel">
          <h2>Plan your stay</h2>
          <p>Dates and prices are rechecked by ADIVKA when you book.</p>
          <label className="field">
            <span>Check in</span>
            <input
              type="date"
              min={tomorrowAndNext()[0]}
              value={checkIn}
              disabled={checkoutBusy || Boolean(pendingBookingId)}
              onChange={(event) => setCheckIn(event.target.value)}
            />
          </label>
          <label className="field">
            <span>Check out</span>
            <input
              type="date"
              min={checkIn}
              value={checkOut}
              disabled={checkoutBusy || Boolean(pendingBookingId)}
              onChange={(event) => setCheckOut(event.target.value)}
            />
          </label>
          <label className="field">
            <span>Guests</span>
            <select
              value={guests}
              disabled={checkoutBusy || Boolean(pendingBookingId)}
              onChange={(event) => setGuests(Number(event.target.value))}
            >
              {Array.from({ length: 8 }, (_, index) => index + 1).map((count) => (
                <option key={count} value={count}>
                  {count} guest{count === 1 ? "" : "s"}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Rooms</span>
            <select
              value={rooms}
              disabled={checkoutBusy || Boolean(pendingBookingId)}
              onChange={(event) => setRooms(Number(event.target.value))}
            >
              {Array.from(
                { length: Math.min(4, selectedRoom?.maxRoomsPerBooking ?? 1) },
                (_, index) => index + 1,
              ).map((count) => (
                <option key={count} value={count}>
                  {count} room{count === 1 ? "" : "s"}
                </option>
              ))}
            </select>
          </label>
          <div className="booking-total">
            <span>
              Room subtotal · {nights} night{nights === 1 ? "" : "s"}
            </span>
            <strong>{formatINR(estimated)}</strong>
          </div>
          <p className="muted small">
            Taxes and other fees are not included in this estimate because no approved tax/fee rules
            are configured.
          </p>
          {ownerApprovalBooking ? (
            <div className="owner-request-panel" aria-live="polite">
              {ownerApprovalBooking.status === "PENDING_OWNER_APPROVAL" ? (
                <>
                  <strong>Awaiting owner approval</strong>
                  <p>
                    Your rooms are reserved for up to two hours. You will pay only after the owner
                    approves this request.
                  </p>
                  <BookingCountdown deadline={ownerApprovalBooking.approvalDeadline} />
                </>
              ) : ownerApprovalBooking.status === "PAYMENT_PENDING" ? (
                <>
                  <strong>Approved — payment is due</strong>
                  <p>Complete payment within 15 minutes to confirm this booking.</p>
                  <BookingCountdown deadline={ownerApprovalBooking.paymentDeadline} />
                  <BookingPaymentAction
                    bookingId={ownerApprovalBooking.id}
                    propertyTitle={property.title}
                    onStatus={setState}
                  />
                </>
              ) : ownerApprovalBooking.status === "CONFIRMED" ? (
                <strong>Your booking is confirmed.</strong>
              ) : ownerApprovalBooking.status === "REJECTED" ? (
                <strong>The owner declined the request. The inventory hold was released.</strong>
              ) : ownerApprovalBooking.status === "EXPIRED" ? (
                <strong>The request expired. The inventory hold was released.</strong>
              ) : (
                <strong>Booking status: {ownerApprovalBooking.status.replaceAll("_", " ")}.</strong>
              )}
              <Link className="text-link" href="/account/bookings">
                View My stays
              </Link>
            </div>
          ) : (
            <button
              className="button button-primary"
              disabled={!selectedRoom || checkoutBusy || hasInsufficientAvailability}
              onClick={startBooking}
            >
              {checkoutBusy
                ? "Checkout in progress…"
                : pendingBookingId
                  ? "Retry checkout"
                  : property.bookingMode === "OWNER_APPROVAL"
                    ? "Request this stay"
                    : "Continue to checkout"}{" "}
              <span aria-hidden="true">→</span>
            </button>
          )}
          <div className="inline-note">
            {property.bookingMode === "INSTANT"
              ? "Razorpay checkout uses configured test credentials only. Confirmation follows server-side verification."
              : "The owner has two hours to respond. If approved, you have 15 minutes to pay."}
          </div>
          {state && (
            <p className="muted small" role="status">
              {state}
            </p>
          )}
        </aside>
      </div>
    </section>
  );
}
