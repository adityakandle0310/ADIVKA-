"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { apiFetch, formatINR } from "@/lib/api";
import { useIdentity } from "@/lib/identity";

interface OwnerProfile {
  id: string;
  businessName: string | null;
  verificationStatus: string;
  verificationNote: string | null;
}
interface RoomType {
  id: string;
  name: string;
  maxGuests: number;
  basePriceMinor: string;
}
interface OwnerProperty {
  id: string;
  title: string;
  city: string;
  status: string;
  reviewNote: string | null;
  roomTypes: RoomType[];
  images: Array<{ id: string; secureUrl: string; altText: string | null }>;
}
interface OwnerBooking {
  id: string;
  reference: string;
  status: string;
  checkIn: string;
  checkOut: string;
  guestCount: number;
  roomCount: number;
  totalMinor: string;
  currency: string;
  property: { title: string };
  paymentStatus: string | null;
}

export default function OwnerPage() {
  const { identity } = useIdentity();
  const [profile, setProfile] = useState<OwnerProfile | null>(null);
  const [properties, setProperties] = useState<OwnerProperty[]>([]);
  const [bookings, setBookings] = useState<OwnerBooking[]>([]);
  const [businessName, setBusinessName] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  async function refresh() {
    if (identity?.role !== "OWNER") return;
    setLoading(true);
    setError("");
    try {
      const [owner, listings, reservations] = await Promise.all([
        apiFetch<OwnerProfile>("/owners/me"),
        apiFetch<OwnerProperty[]>("/owner/properties"),
        apiFetch<OwnerBooking[]>("/bookings/owner"),
      ]);
      setProfile(owner);
      setProperties(listings);
      setBookings(reservations);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Owner workspace could not be loaded.");
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    if (identity?.role !== "OWNER") return;
    let active = true;
    Promise.all([
      apiFetch<OwnerProfile>("/owners/me"),
      apiFetch<OwnerProperty[]>("/owner/properties"),
      apiFetch<OwnerBooking[]>("/bookings/owner"),
    ])
      .then(([owner, listings, reservations]) => {
        if (active) {
          setProfile(owner);
          setProperties(listings);
          setBookings(reservations);
          setError("");
          setLoading(false);
        }
      })
      .catch((reason: unknown) => {
        if (active) {
          setError(
            reason instanceof Error ? reason.message : "Owner workspace could not be loaded.",
          );
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [identity?.id, identity?.role]);

  async function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    try {
      await apiFetch("/owners/apply", { method: "POST", body: JSON.stringify({ businessName }) });
      setNotice(
        "Your owner application was submitted. Your local account will refresh with its new role.",
      );
      window.location.reload();
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Owner application could not be submitted.",
      );
    }
  }

  async function createProperty(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice("");
    setError("");
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const amenities = String(form.get("amenities") ?? "")
      .split(",")
      .map((entry) => entry.trim())
      .filter(Boolean);
    try {
      await apiFetch("/owner/properties", {
        method: "POST",
        body: JSON.stringify({
          title: form.get("title"),
          description: form.get("description"),
          address: form.get("address"),
          city: form.get("city"),
          state: form.get("state"),
          postalCode: form.get("postalCode") || undefined,
          amenities,
          bookingMode: "INSTANT",
        }),
      });
      formElement.reset();
      setNotice("Draft property created.");
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Property could not be created.");
    }
  }

  if (!identity)
    return (
      <section className="page-wrap">
        <div className="empty-state">
          <h2>Select an identity to continue</h2>
          <p>Use the development identity menu in the header.</p>
        </div>
      </section>
    );
  if (identity.role === "GUEST")
    return (
      <section className="page-wrap page-narrow">
        <div className="page-heading">
          <span className="eyebrow">For thoughtful hosts</span>
          <h1>Bring your stay to ADIVKA.</h1>
          <p>
            Apply to host your independent hotel or property. Owner verification is reviewed by the
            ADIVKA admin team.
          </p>
        </div>
        {error && <p className="form-error">{error}</p>}
        <form className="form-card" onSubmit={apply}>
          <div className="form-field">
            <label htmlFor="businessName">Business or property group name</label>
            <input
              id="businessName"
              minLength={2}
              maxLength={160}
              required
              value={businessName}
              onChange={(event) => setBusinessName(event.target.value)}
            />
          </div>
          <div className="form-actions">
            <button className="button button-primary">Submit owner application</button>
          </div>
        </form>
        <p className="muted small">
          Submitting changes this local demo account to the owner role. Production onboarding
          remains unavailable until identity, KYC, and compliance decisions are approved.
        </p>
      </section>
    );
  if (identity.role !== "OWNER")
    return (
      <section className="page-wrap">
        <div className="error-state">
          <h2>Owner workspace access required</h2>
          <p>
            This workspace is available to owner accounts only. The API checks role and property
            ownership on every request.
          </p>
        </div>
      </section>
    );

  return (
    <section className="page-wrap">
      <div className="page-heading">
        <span className="eyebrow">Owner studio</span>
        <h1>Your stays, thoughtfully managed.</h1>
        <p>
          Manage listings, room details, inventory, and reservations tied to your approved owner
          profile.
        </p>
      </div>
      <div className="feature-row">
        <article className="feature-card">
          <span className="eyebrow">Verification</span>
          <h3>{profile?.verificationStatus?.replaceAll("_", " ").toLowerCase() ?? "Loading"}</h3>
          <p>
            {profile?.verificationNote ??
              "Owner verification must be approved before a listing can be submitted for review."}
          </p>
        </article>
        <article className="feature-card">
          <span className="eyebrow">Your listings</span>
          <h3>
            {properties.length} property{properties.length === 1 ? "" : "ies"}
          </h3>
          <p>Drafts, review status, and active property records.</p>
        </article>
        <article className="feature-card">
          <span className="eyebrow">Reservations</span>
          <h3>
            {bookings.length} reservation{bookings.length === 1 ? "" : "s"}
          </h3>
          <p>Current booking records from the API.</p>
        </article>
      </div>
      {notice && (
        <p className="success-note" role="status" style={{ marginTop: 20 }}>
          {notice}
        </p>
      )}
      {error && (
        <div className="error-state" style={{ marginTop: 20 }}>
          <p>{error}</p>
          <button className="button button-outline" onClick={() => void refresh()}>
            Retry
          </button>
        </div>
      )}
      {loading && <p className="muted small">Refreshing owner workspace…</p>}
      <div className="section-heading">
        <div>
          <span className="eyebrow">Property management</span>
          <h2>Your properties</h2>
        </div>
      </div>
      <div className="list-stack">
        {properties.map((property) => (
          <article className="form-card" key={property.id}>
            <div className="list-row" style={{ padding: 0, border: 0 }}>
              <div>
                <span
                  className={`status-pill ${property.status === "PENDING_REVIEW" ? "pending" : ""}`}
                >
                  {property.status.toLowerCase().replaceAll("_", " ")}
                </span>
                <h3 style={{ marginTop: 7 }}>{property.title}</h3>
                <p>
                  {property.city}{" "}
                  {property.reviewNote ? `· Review note: ${property.reviewNote}` : ""}
                </p>
              </div>
              {property.status === "DRAFT" || property.status === "REJECTED" ? (
                <button
                  className="button button-outline button-small"
                  onClick={async () => {
                    try {
                      await apiFetch(`/owner/properties/${property.id}/submit`, { method: "POST" });
                      setNotice("Property submitted for review.");
                      await refresh();
                    } catch (reason) {
                      setError(
                        reason instanceof Error
                          ? reason.message
                          : "Property could not be submitted.",
                      );
                    }
                  }}
                >
                  Submit for review
                </button>
              ) : null}
            </div>
            <div className="badge-row">
              {property.roomTypes.map((room) => (
                <span className="amenity-chip" key={room.id}>
                  {room.name} · {formatINR(room.basePriceMinor)} · up to {room.maxGuests}
                </span>
              ))}
            </div>
            {property.images.length > 0 && (
              <div className="badge-row">
                {property.images.map((image) => (
                  <div
                    key={image.id}
                    title={image.altText ?? "Property image"}
                    className="property-photo"
                    style={{
                      width: 110,
                      height: 70,
                      borderRadius: 8,
                      backgroundImage: `url("${image.secureUrl.replaceAll('"', "%22")}")`,
                    }}
                  />
                ))}
              </div>
            )}
            {property.status !== "APPROVED" && (
              <>
                <ImageUploadForm propertyId={property.id} onSaved={refresh} onError={setError} />
                <RoomTypeForm propertyId={property.id} onSaved={refresh} onError={setError} />
              </>
            )}
            {property.status === "APPROVED" &&
              property.roomTypes.map((room) => (
                <InventoryForm room={room} key={room.id} onSaved={refresh} onError={setError} />
              ))}
          </article>
        ))}
        {properties.length === 0 && !loading && (
          <div className="empty-state">
            <h2>No property drafts yet</h2>
            <p>
              Add your first stay below. Listing submission requires approved owner verification.
            </p>
          </div>
        )}
      </div>
      <div className="section-heading">
        <div>
          <span className="eyebrow">Add a stay</span>
          <h2>Create a property draft</h2>
        </div>
      </div>
      <form className="form-card" onSubmit={createProperty}>
        <div className="form-grid">
          <div className="form-field">
            <label>Property name</label>
            <input name="title" minLength={3} maxLength={120} required />
          </div>
          <div className="form-field">
            <label>City</label>
            <input name="city" minLength={2} maxLength={100} required />
          </div>
          <div className="form-field">
            <label>State</label>
            <input name="state" minLength={2} maxLength={100} required />
          </div>
          <div className="form-field">
            <label>Postal code (optional)</label>
            <input name="postalCode" maxLength={20} />
          </div>
          <div className="form-field full">
            <label>Street address</label>
            <input name="address" minLength={5} maxLength={300} required />
          </div>
          <div className="form-field full">
            <label>Description</label>
            <textarea name="description" minLength={20} maxLength={5000} required />
          </div>
          <div className="form-field full">
            <label>Amenities (comma separated)</label>
            <input name="amenities" placeholder="Breakfast, garden, Wi-Fi" />
          </div>
        </div>
        <div className="form-actions">
          <button className="button button-primary">Save property draft</button>
        </div>
      </form>
      <div className="section-heading">
        <div>
          <span className="eyebrow">Reservation list</span>
          <h2>Recent bookings</h2>
        </div>
      </div>
      {bookings.length ? (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Reference</th>
                <th>Property</th>
                <th>Dates</th>
                <th>Status</th>
                <th>Payment</th>
                <th>Amount</th>
              </tr>
            </thead>
            <tbody>
              {bookings.map((booking) => (
                <tr key={booking.id}>
                  <td>{booking.reference}</td>
                  <td>{booking.property.title}</td>
                  <td>
                    {booking.checkIn} – {booking.checkOut}
                  </td>
                  <td>{booking.status.toLowerCase().replaceAll("_", " ")}</td>
                  <td>{booking.paymentStatus?.toLowerCase() ?? "—"}</td>
                  <td>{formatINR(booking.totalMinor)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="empty-state">
          <p>No bookings are associated with your properties yet.</p>
        </div>
      )}
      <p className="inline-note">
        Payout information, booking approval actions, and owner financial reporting are not enabled
        pending verified marketplace, cancellation, tax, and payout policies.
      </p>
    </section>
  );
}

function ImageUploadForm({
  propertyId,
  onSaved,
  onError,
}: {
  propertyId: string;
  onSaved: () => void;
  onError: (message: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  return (
    <form
      className="form-grid"
      style={{ marginTop: 15, paddingTop: 14, borderTop: "1px solid var(--line)" }}
      onSubmit={async (event) => {
        event.preventDefault();
        const formElement = event.currentTarget;
        const form = new FormData(formElement);
        const file = form.get("image");
        if (!(file instanceof File) || file.size === 0) {
          onError("Choose a JPEG, PNG, or WebP image.");
          return;
        }
        if (file.size > 8 * 1024 * 1024) {
          onError("Property images must be no larger than 8 MB.");
          return;
        }
        setBusy(true);
        setNotice("");
        try {
          await apiFetch(`/owner/properties/${propertyId}/images`, { method: "POST", body: form });
          formElement.reset();
          setNotice("Image uploaded and attached to this property.");
          onSaved();
        } catch (reason) {
          onError(
            reason instanceof Error ? reason.message : "Image upload could not be completed.",
          );
        } finally {
          setBusy(false);
        }
      }}
    >
      <div className="form-field">
        <label>Property photograph</label>
        <input type="file" name="image" accept="image/jpeg,image/png,image/webp" required />
      </div>
      <div className="form-field">
        <label>Accessible image description</label>
        <input
          name="altText"
          maxLength={200}
          placeholder="Bright bedroom opening onto the balcony"
        />
      </div>
      <div className="form-field full">
        <button className="button button-outline button-small" disabled={busy}>
          {busy ? "Uploading…" : "Upload photograph"}
        </button>
        <span className="muted small">
          JPEG, PNG, or WebP · max 8 MB. Requires optional Cloudinary server configuration.
        </span>
        {notice && (
          <span className="success-note" role="status">
            {notice}
          </span>
        )}
      </div>
    </form>
  );
}

function RoomTypeForm({
  propertyId,
  onSaved,
  onError,
}: {
  propertyId: string;
  onSaved: () => void;
  onError: (message: string) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div style={{ marginTop: 16 }}>
      <button
        className="button button-outline button-small"
        type="button"
        onClick={() => setOpen((value) => !value)}
      >
        {open ? "Close room form" : "Add room type"}
      </button>
      {open && (
        <form
          className="form-grid"
          style={{ marginTop: 12 }}
          onSubmit={async (event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            try {
              await apiFetch(`/owner/properties/${propertyId}/room-types`, {
                method: "POST",
                body: JSON.stringify({
                  name: form.get("name"),
                  description: form.get("description") || undefined,
                  maxGuests: Number(form.get("maxGuests")),
                  maxRoomsPerBooking: Number(form.get("maxRoomsPerBooking")),
                  basePriceMinor: String(Math.round(Number(form.get("price")) * 100)),
                }),
              });
              setOpen(false);
              onSaved();
            } catch (reason) {
              onError(reason instanceof Error ? reason.message : "Room type could not be saved.");
            }
          }}
        >
          <div className="form-field">
            <label>Room name</label>
            <input name="name" required minLength={2} maxLength={100} />
          </div>
          <div className="form-field">
            <label>Max guests</label>
            <input name="maxGuests" type="number" min={1} max={20} defaultValue={2} required />
          </div>
          <div className="form-field">
            <label>Max rooms per booking</label>
            <input
              name="maxRoomsPerBooking"
              type="number"
              min={1}
              max={10}
              defaultValue={2}
              required
            />
          </div>
          <div className="form-field">
            <label>Nightly price (₹)</label>
            <input name="price" type="number" min={1} step="1" required />
          </div>
          <div className="form-field full">
            <label>Description</label>
            <input name="description" maxLength={2000} />
          </div>
          <div className="form-field full">
            <button className="button button-primary">Save room type</button>
          </div>
        </form>
      )}
    </div>
  );
}

function InventoryForm({
  room,
  onSaved,
  onError,
}: {
  room: RoomType;
  onSaved: () => void;
  onError: (message: string) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div style={{ marginTop: 14, paddingTop: 13, borderTop: "1px solid var(--line)" }}>
      <strong className="small">{room.name} inventory</strong>{" "}
      <button
        className="button button-outline button-small"
        type="button"
        onClick={() => setOpen((value) => !value)}
      >
        Set availability
      </button>
      {open && (
        <form
          className="form-grid"
          style={{ marginTop: 12 }}
          onSubmit={async (event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            try {
              await apiFetch(`/owner/properties/room-types/${room.id}/inventory`, {
                method: "PUT",
                body: JSON.stringify({
                  startDate: form.get("startDate"),
                  endDate: form.get("endDate"),
                  totalUnits: Number(form.get("totalUnits")),
                }),
              });
              setOpen(false);
              onSaved();
            } catch (reason) {
              onError(reason instanceof Error ? reason.message : "Inventory could not be saved.");
            }
          }}
        >
          <div className="form-field">
            <label>First available date</label>
            <input type="date" name="startDate" required />
          </div>
          <div className="form-field">
            <label>Last date (exclusive)</label>
            <input type="date" name="endDate" required />
          </div>
          <div className="form-field">
            <label>Total rooms available each night</label>
            <input type="number" name="totalUnits" min={0} max={1000} defaultValue={1} required />
          </div>
          <div className="form-field">
            <button className="button button-primary">Save inventory range</button>
          </div>
        </form>
      )}
    </div>
  );
}
