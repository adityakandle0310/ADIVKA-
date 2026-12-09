"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useIdentity } from "@/lib/identity";
import { apiFetch, formatINR } from "@/lib/api";

interface RoomType { id: string; name: string; description: string | null; maxGuests: number; maxRoomsPerBooking: number; basePriceMinor: string; currency: string; availableUnits: number | null }
interface PropertyDetailData { id: string; title: string; description: string; address: string; city: string; state: string; amenities: string[]; bookingMode: "INSTANT" | "OWNER_APPROVAL"; images: Array<{ id: string; secureUrl: string; altText: string | null }>; roomTypes: RoomType[] }
interface TestOrder { orderId: string; amount: number; currency: string; keyId: string; testMode: true }
interface CheckoutResult { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }

declare global { interface Window { Razorpay?: new (options: Record<string, unknown>) => { open: () => void; on: (event: string, callback: (payload: { error?: { description?: string } }) => void) => void } } }

function tomorrowAndNext() {
  const first = new Date(); first.setDate(first.getDate() + 1);
  const second = new Date(first); second.setDate(second.getDate() + 1);
  const asDate = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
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

export function PropertyDetail({ slug, checkIn: initialIn, checkOut: initialOut }: { slug: string; checkIn: string; checkOut: string }) {
  const [property, setProperty] = useState<PropertyDetailData | null>(null);
  const [error, setError] = useState("");
  const [checkIn, setCheckIn] = useState(initialIn || tomorrowAndNext()[0]);
  const [checkOut, setCheckOut] = useState(initialOut || tomorrowAndNext()[1]);
  const [guests, setGuests] = useState(2);
  const [rooms, setRooms] = useState(1);
  const [roomTypeId, setRoomTypeId] = useState("");
  const [state, setState] = useState("");
  const { identity } = useIdentity();
  const router = useRouter();

  useEffect(() => {
    let active = true;
    const query = new URLSearchParams({ checkIn, checkOut });
    apiFetch<PropertyDetailData>(`/properties/${encodeURIComponent(slug)}?${query}`).then((data) => {
      if (!active) return;
      setProperty(data);
      setRoomTypeId((selected) => data.roomTypes.some((room) => room.id === selected) ? selected : data.roomTypes[0]?.id ?? "");
    }).catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : "This stay could not be found."); });
    return () => { active = false; };
  }, [slug, checkIn, checkOut]);

  const selectedRoom = useMemo(() => property?.roomTypes.find((room) => room.id === roomTypeId) ?? null, [property, roomTypeId]);
  const nights = Math.max(1, Math.round((new Date(`${checkOut}T00:00:00Z`).getTime() - new Date(`${checkIn}T00:00:00Z`).getTime()) / 86_400_000));
  const estimated = selectedRoom ? (BigInt(selectedRoom.basePriceMinor) * BigInt(nights) * BigInt(rooms)).toString() : null;

  async function startBooking() {
    if (!property || !selectedRoom) return;
    if (checkOut <= checkIn) { setState("Check-out must be after check-in."); return; }
    if (!identity || identity.role !== "GUEST") { setState("Choose a local guest identity in the header to continue."); return; }
    if (property.bookingMode !== "INSTANT") { setState("This stay requires owner approval. Checkout is disabled until the safe payment authorization and refund policy is approved."); return; }
    setState("Creating a secure inventory hold…");
    try {
      const booking = await apiFetch<{ id: string; reference: string; status: string }>("/bookings", {
        method: "POST",
        headers: { "Idempotency-Key": crypto.randomUUID() },
        body: JSON.stringify({ propertyId: property.id, roomTypeId: selectedRoom.id, checkIn, checkOut, guestCount: guests, roomCount: rooms }),
      });
      setState("Preparing Razorpay test checkout…");
      const order = await apiFetch<TestOrder>(`/payments/bookings/${booking.id}/order`, { method: "POST", body: JSON.stringify({}) });
      await loadCheckout();
      if (!window.Razorpay) throw new Error("The test checkout is unavailable.");
      const checkout = new window.Razorpay({
        key: order.keyId, amount: order.amount, currency: order.currency, order_id: order.orderId,
        name: "ADIVKA", description: `${property.title} · ${booking.reference}`,
        theme: { color: "#204b3e" },
        handler: async (response: CheckoutResult) => {
          setState("Payment received by Razorpay. Verifying the signature and capture with ADIVKA…");
          try {
            const result = await apiFetch<{ verified: boolean; paymentStatus: string; bookingStatus: string }>("/payments/verify", {
              method: "POST", body: JSON.stringify({ bookingId: booking.id, ...response }),
            });
            if (result.bookingStatus === "CONFIRMED") router.push("/account/bookings");
            else setState(`Payment status: ${result.paymentStatus}. Booking status: ${result.bookingStatus}. Check My stays for updates.`);
          } catch (reason) {
            setState(reason instanceof Error ? `${reason.message} A verified webhook may still reconcile this payment; check My stays before trying again.` : "Payment verification is pending. Check My stays.");
          }
        },
        modal: { ondismiss: () => setState("Checkout closed. The inventory hold will expire automatically if you do not retry.") },
      });
      checkout.on("payment.failed", (payload) => setState(payload.error?.description ?? "Payment did not complete. Your booking remains unconfirmed."));
      checkout.open();
      setState("Razorpay test checkout is open. The booking is not confirmed until ADIVKA verifies the captured payment.");
    } catch (reason) {
      setState(reason instanceof Error ? reason.message : "Checkout could not be started.");
    }
  }

  async function toggleFavourite() {
    if (!property || identity?.role !== "GUEST") { setState("Select a local guest identity to save this stay."); return; }
    try { await apiFetch(`/favourites/${property.id}`, { method: "POST" }); setState("Saved to your favourites."); }
    catch (reason) { setState(reason instanceof Error ? reason.message : "Could not save this stay."); }
  }

  if (error) return <section className="page-wrap"><div className="error-state"><h2>Stay unavailable</h2><p>{error}</p><Link className="button button-outline" href="/search">Back to search</Link></div></section>;
  if (!property) return <section className="page-wrap"><div className="loading-state">Loading stay details…</div></section>;

  return <section className="page-wrap">
    <div className="detail-hero"><div className="detail-hero-image" style={property.images[0] ? { backgroundImage: `url("${property.images[0].secureUrl.replaceAll('"', "%22")}")` } : undefined} /><div className="detail-hero-shade" /><div className="detail-hero-copy"><span className="eyebrow">{property.city} · {property.state}</span><h1>{property.title}</h1><p>{property.address}</p></div></div>
    <div className="detail-layout"><div>
      <section className="detail-section"><h2>A stay with character</h2><p className="muted">{property.description}</p></section>
      <section className="detail-section"><h2>Thoughtful details</h2><div className="amenity-list">{property.amenities.length ? property.amenities.map((amenity) => <span className="amenity-chip" key={amenity}>{amenity}</span>) : <span className="muted small">The host has not added amenities yet.</span>}</div></section>
      <section className="detail-section"><h2>Rooms for your stay</h2>{property.roomTypes.length ? property.roomTypes.map((room) => <label className="room-card" key={room.id}><div><h3>{room.name}</h3><p>{room.description || `Up to ${room.maxGuests} guests · ${room.maxRoomsPerBooking} room${room.maxRoomsPerBooking > 1 ? "s" : ""} per booking`}</p>{room.availableUnits !== null && <p>{room.availableUnits} room{room.availableUnits === 1 ? "" : "s"} currently available per night</p>}</div><div className="room-price"><strong>{formatINR(room.basePriceMinor)}</strong><span className="muted small">per room · night</span><br /><input type="radio" name="roomType" value={room.id} checked={roomTypeId === room.id} onChange={() => setRoomTypeId(room.id)} aria-label={`Select ${room.name}`} /></div></label>) : <div className="empty-state"><p>No active rooms have been published for this stay.</p></div>}</section>
      <section className="detail-section"><button className="button button-outline" onClick={toggleFavourite}>♡ Save this stay</button>{state && <p className="muted small" role="status">{state}</p>}</section>
    </div>
    <aside className="booking-panel"><h2>Plan your stay</h2><p>Dates and prices are rechecked by ADIVKA when you book.</p>
      <label className="field"><span>Check in</span><input type="date" min={tomorrowAndNext()[0]} value={checkIn} onChange={(event) => setCheckIn(event.target.value)} /></label>
      <label className="field"><span>Check out</span><input type="date" min={checkIn} value={checkOut} onChange={(event) => setCheckOut(event.target.value)} /></label>
      <label className="field"><span>Guests</span><select value={guests} onChange={(event) => setGuests(Number(event.target.value))}>{Array.from({ length: 8 }, (_, index) => index + 1).map((count) => <option key={count} value={count}>{count} guest{count === 1 ? "" : "s"}</option>)}</select></label>
      <label className="field"><span>Rooms</span><select value={rooms} onChange={(event) => setRooms(Number(event.target.value))}>{Array.from({ length: Math.min(4, selectedRoom?.maxRoomsPerBooking ?? 1) }, (_, index) => index + 1).map((count) => <option key={count} value={count}>{count} room{count === 1 ? "" : "s"}</option>)}</select></label>
      <div className="booking-total"><span>Estimated room total · {nights} night{nights === 1 ? "" : "s"}</span><strong>{formatINR(estimated)}</strong></div>
      <button className="button button-primary" disabled={!selectedRoom} onClick={startBooking}>Continue to checkout <span aria-hidden="true">→</span></button>
      <div className="inline-note">{property.bookingMode === "INSTANT" ? "Razorpay checkout uses configured test credentials only. Confirmation follows server-side verification." : "Owner-approval checkout is not enabled yet."}</div>
      {state && <p className="muted small" role="status">{state}</p>}
    </aside></div>
  </section>;
}
