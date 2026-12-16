"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { apiFetch, formatINR } from "@/lib/api";
import { useIdentity } from "@/lib/identity";
import { PROPERTY_CATEGORY_OPTIONS, type PropertyCategory } from "@/lib/property-categories";
import { BookingCountdown } from "@/components/booking-countdown";

interface OwnerProfile {
  id: string;
  businessName: string | null;
  verificationStatus: string;
  verificationNote: string | null;
  verificationRecords?: Array<{
    id: string;
    status: string;
    reviewNote: string | null;
    createdAt: string;
    reviewedAt: string | null;
  }>;
}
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
  isActive: boolean;
}
interface PropertyPolicy {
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
}
interface OwnerProperty {
  id: string;
  title: string;
  description: string;
  address: string;
  city: string;
  state: string;
  category: PropertyCategory | null;
  postalCode: string | null;
  amenities: string[];
  bookingMode: "INSTANT" | "OWNER_APPROVAL";
  status: string;
  reviewNote: string | null;
  policies: PropertyPolicy | null;
  roomTypes: RoomType[];
  images: Array<{ id: string; secureUrl: string; altText: string | null }>;
}
interface OwnerBooking {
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
  const [bookingActionId, setBookingActionId] = useState<string | null>(null);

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
    const timer = window.setInterval(() => {
      void apiFetch<OwnerBooking[]>("/bookings/owner")
        .then((reservations) => {
          if (active) setBookings(reservations);
        })
        .catch(() => undefined);
    }, 15_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [identity?.id, identity?.role]);

  async function decideBooking(id: string, decision: "approve" | "reject") {
    if (bookingActionId) return;
    setBookingActionId(id);
    setError("");
    setNotice("");
    try {
      await apiFetch(`/bookings/${encodeURIComponent(id)}/${decision}`, {
        method: "POST",
        body: JSON.stringify({}),
      });
      setNotice(
        decision === "approve"
          ? "Request approved. The guest now has 15 minutes to complete payment."
          : "Request rejected. Its inventory reservation was released.",
      );
      await refresh();
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "The booking decision could not be saved.",
      );
    } finally {
      setBookingActionId(null);
    }
  }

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
          category: form.get("category"),
          postalCode: form.get("postalCode") || undefined,
          amenities,
          bookingMode: form.get("bookingMode"),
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
      {profile && (
        <OwnerProfileForm
          profile={profile}
          onSaved={(updated, resubmitted) => {
            setProfile(updated);
            setNotice(
              resubmitted
                ? "Your revised application was submitted for admin review."
                : "Owner profile updated.",
            );
          }}
          onError={setError}
        />
      )}
      {profile?.verificationRecords && profile.verificationRecords.length > 0 && (
        <section className="form-card" aria-labelledby="owner-verification-history">
          <span className="eyebrow">Application history</span>
          <h2 id="owner-verification-history">Verification decisions</h2>
          <div className="list-stack">
            {profile.verificationRecords.map((record) => (
              <article className="list-row" key={record.id}>
                <div>
                  <strong>{record.status.replaceAll("_", " ").toLowerCase()}</strong>
                  <p className="muted small">
                    {new Date(record.reviewedAt ?? record.createdAt).toLocaleDateString("en-IN")}
                  </p>
                  {record.reviewNote && <p>{record.reviewNote}</p>}
                </div>
              </article>
            ))}
          </div>
        </section>
      )}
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
              ) : property.status === "APPROVED" || property.status === "PENDING_REVIEW" ? (
                <button
                  className="button button-outline button-small"
                  onClick={async () => {
                    try {
                      await apiFetch(`/owner/properties/${property.id}/withdraw`, {
                        method: "PATCH",
                      });
                      setNotice(
                        "Listing withdrawn to draft. Existing bookings and history remain intact.",
                      );
                      await refresh();
                    } catch (reason) {
                      setError(
                        reason instanceof Error
                          ? reason.message
                          : "Property could not be withdrawn.",
                      );
                    }
                  }}
                >
                  Withdraw listing
                </button>
              ) : null}
            </div>
            {property.images.length > 0 && (
              <div className="owner-image-list">
                {property.images.map((image, index) => (
                  <div className="owner-image-item" key={image.id}>
                    <div
                      title={image.altText ?? "Property image"}
                      className="property-photo"
                      style={{
                        width: 110,
                        height: 70,
                        borderRadius: 8,
                        backgroundImage: `url("${image.secureUrl.replaceAll('"', "%22")}")`,
                      }}
                    />
                    {(property.status === "DRAFT" || property.status === "REJECTED") && (
                      <div className="owner-image-actions">
                        <button
                          className="button button-outline button-small"
                          type="button"
                          disabled={index === 0}
                          aria-label={`Move image ${index + 1} earlier`}
                          onClick={async () => {
                            const imageIds = property.images.map((item) => item.id);
                            [imageIds[index - 1], imageIds[index]] = [
                              imageIds[index]!,
                              imageIds[index - 1]!,
                            ];
                            try {
                              await apiFetch(`/owner/properties/${property.id}/images/order`, {
                                method: "PUT",
                                body: JSON.stringify({ imageIds }),
                              });
                              await refresh();
                            } catch (reason) {
                              setError(
                                reason instanceof Error
                                  ? reason.message
                                  : "Image order could not be saved.",
                              );
                            }
                          }}
                        >
                          ↑
                        </button>
                        <button
                          className="button button-outline button-small"
                          type="button"
                          disabled={index === property.images.length - 1}
                          aria-label={`Move image ${index + 1} later`}
                          onClick={async () => {
                            const imageIds = property.images.map((item) => item.id);
                            [imageIds[index], imageIds[index + 1]] = [
                              imageIds[index + 1]!,
                              imageIds[index]!,
                            ];
                            try {
                              await apiFetch(`/owner/properties/${property.id}/images/order`, {
                                method: "PUT",
                                body: JSON.stringify({ imageIds }),
                              });
                              await refresh();
                            } catch (reason) {
                              setError(
                                reason instanceof Error
                                  ? reason.message
                                  : "Image order could not be saved.",
                              );
                            }
                          }}
                        >
                          ↓
                        </button>
                        <button
                          className="button button-outline button-small"
                          type="button"
                          aria-label={`Remove image ${index + 1}`}
                          onClick={async () => {
                            try {
                              await apiFetch(
                                `/owner/properties/${property.id}/images/${image.id}`,
                                { method: "DELETE" },
                              );
                              setNotice("Image removed from the property.");
                              await refresh();
                            } catch (reason) {
                              setError(
                                reason instanceof Error
                                  ? reason.message
                                  : "Image could not be removed.",
                              );
                            }
                          }}
                        >
                          Remove
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
            {(property.status === "DRAFT" || property.status === "REJECTED") && (
              <>
                <PropertyEditForm property={property} onSaved={refresh} onError={setError} />
                <PolicyForm property={property} onSaved={refresh} onError={setError} />
                <ImageUploadForm propertyId={property.id} onSaved={refresh} onError={setError} />
                <RoomTypeForm propertyId={property.id} onSaved={refresh} onError={setError} />
                {property.roomTypes.map((room) => (
                  <RoomTypeEditor room={room} onSaved={refresh} onError={setError} key={room.id} />
                ))}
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
            <label htmlFor="new-property-category">Property type</label>
            <select id="new-property-category" name="category" defaultValue="" required>
              <option value="" disabled>
                Choose a type
              </option>
              {PROPERTY_CATEGORY_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          <div className="form-field">
            <label htmlFor="new-property-booking-mode">Booking confirmation</label>
            <select
              id="new-property-booking-mode"
              name="bookingMode"
              defaultValue="INSTANT"
              required
            >
              <option value="INSTANT">Instant confirmation</option>
              <option value="OWNER_APPROVAL">Owner approval first</option>
            </select>
          </div>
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
                <th>Owner decision</th>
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
                  <td>
                    {booking.mode === "OWNER_APPROVAL" &&
                    booking.status === "PENDING_OWNER_APPROVAL" ? (
                      <div className="owner-booking-actions">
                        <BookingCountdown deadline={booking.approvalDeadline} />
                        <div className="button-row">
                          <button
                            className="button button-primary button-small"
                            type="button"
                            disabled={bookingActionId !== null}
                            onClick={() => void decideBooking(booking.id, "approve")}
                          >
                            {bookingActionId === booking.id ? "Saving…" : "Approve"}
                          </button>
                          <button
                            className="button button-outline button-small"
                            type="button"
                            disabled={bookingActionId !== null}
                            onClick={() => void decideBooking(booking.id, "reject")}
                          >
                            Reject
                          </button>
                        </div>
                      </div>
                    ) : booking.mode === "OWNER_APPROVAL" &&
                      booking.status === "PAYMENT_PENDING" ? (
                      <div>
                        Guest payment due <BookingCountdown deadline={booking.paymentDeadline} />
                      </div>
                    ) : booking.mode === "OWNER_APPROVAL" && booking.status === "REJECTED" ? (
                      "Request rejected"
                    ) : booking.mode === "OWNER_APPROVAL" && booking.status === "EXPIRED" ? (
                      "Request expired; inventory released"
                    ) : (
                      "—"
                    )}
                  </td>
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
        Payout and owner financial reporting remain unavailable pending verified marketplace,
        cancellation, tax, and payout policies.
      </p>
    </section>
  );
}

function OwnerProfileForm({
  profile,
  onSaved,
  onError,
}: {
  profile: OwnerProfile;
  onSaved: (profile: OwnerProfile, resubmitted: boolean) => void;
  onError: (message: string) => void;
}) {
  const finalized = profile.verificationStatus === "APPROVED";
  const canResubmit =
    profile.verificationStatus === "REJECTED" || profile.verificationStatus === "NEEDS_INFORMATION";
  const [submitting, setSubmitting] = useState(false);
  return (
    <form
      className="form-card owner-profile-form"
      onSubmit={async (event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const resubmitted = canResubmit;
        setSubmitting(true);
        try {
          const updated = await apiFetch<OwnerProfile>(
            resubmitted ? "/owners/me/resubmit" : "/owners/me",
            {
              method: resubmitted ? "POST" : "PATCH",
              body: JSON.stringify({ businessName: form.get("businessName") }),
            },
          );
          onSaved(updated, resubmitted);
        } catch (reason) {
          onError(
            reason instanceof Error
              ? reason.message
              : resubmitted
                ? "Owner application could not be resubmitted."
                : "Owner profile could not be updated.",
          );
        } finally {
          setSubmitting(false);
        }
      }}
    >
      <div className="form-field">
        <label htmlFor="owner-business-name">Business or property group name</label>
        <input
          id="owner-business-name"
          name="businessName"
          minLength={2}
          maxLength={150}
          key={`${profile.id}:${profile.verificationStatus}:${profile.businessName ?? ""}`}
          defaultValue={profile.businessName ?? ""}
          disabled={finalized}
          required
        />
      </div>
      {finalized ? (
        <p className="muted small">Approved owner details are finalized and locked.</p>
      ) : (
        <>
          {canResubmit && (
            <p className="muted small">
              Resubmitting returns this application to the admin review queue. Previous review notes
              remain in its verification history.
            </p>
          )}
          <button
            className="button button-outline button-small"
            disabled={submitting}
            type="submit"
          >
            {submitting
              ? canResubmit
                ? "Submitting application…"
                : "Saving profile…"
              : canResubmit
                ? "Resubmit for verification"
                : "Save owner profile"}
          </button>
        </>
      )}
    </form>
  );
}

function PropertyEditForm({
  property,
  onSaved,
  onError,
}: {
  property: OwnerProperty;
  onSaved: () => void | Promise<void>;
  onError: (message: string) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="owner-editor">
      <button
        className="button button-outline button-small"
        type="button"
        onClick={() => setOpen((value) => !value)}
      >
        {open ? "Close property editor" : "Edit property details"}
      </button>
      {open && (
        <form
          className="form-grid owner-edit-form"
          onSubmit={async (event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            try {
              await apiFetch(`/owner/properties/${property.id}`, {
                method: "PATCH",
                body: JSON.stringify({
                  title: form.get("title"),
                  description: form.get("description"),
                  address: form.get("address"),
                  city: form.get("city"),
                  state: form.get("state"),
                  category: form.get("category"),
                  postalCode: form.get("postalCode") || undefined,
                  amenities: String(form.get("amenities") ?? "")
                    .split(",")
                    .map((value) => value.trim())
                    .filter(Boolean),
                  bookingMode: form.get("bookingMode"),
                }),
              });
              setOpen(false);
              await onSaved();
            } catch (reason) {
              onError(
                reason instanceof Error ? reason.message : "Property details could not be updated.",
              );
            }
          }}
        >
          <div className="form-field">
            <label>Property name</label>
            <input
              name="title"
              defaultValue={property.title}
              minLength={3}
              maxLength={120}
              required
            />
          </div>
          <div className="form-field">
            <label>City</label>
            <input
              name="city"
              defaultValue={property.city}
              minLength={2}
              maxLength={100}
              required
            />
          </div>
          <div className="form-field">
            <label>State</label>
            <input
              name="state"
              defaultValue={property.state}
              minLength={2}
              maxLength={100}
              required
            />
          </div>
          <div className="form-field">
            <label>Property type</label>
            <select name="category" defaultValue={property.category ?? ""} required>
              <option value="" disabled>
                Choose a type
              </option>
              {PROPERTY_CATEGORY_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          <div className="form-field">
            <label>Postal code</label>
            <input name="postalCode" defaultValue={property.postalCode ?? ""} maxLength={20} />
          </div>
          <div className="form-field full">
            <label>Street address</label>
            <input
              name="address"
              defaultValue={property.address}
              minLength={5}
              maxLength={300}
              required
            />
          </div>
          <div className="form-field full">
            <label>Description</label>
            <textarea
              name="description"
              defaultValue={property.description}
              minLength={20}
              maxLength={5000}
              required
            />
          </div>
          <div className="form-field">
            <label>Amenities (comma separated)</label>
            <input name="amenities" defaultValue={property.amenities.join(", ")} />
          </div>
          <div className="form-field">
            <label>Booking mode</label>
            <select name="bookingMode" defaultValue={property.bookingMode}>
              <option value="INSTANT">Instant booking</option>
              <option value="OWNER_APPROVAL">Owner approval first</option>
            </select>
            <small>
              Owner requests reserve rooms for two hours; approved guests have 15 minutes to pay.
            </small>
          </div>
          <div className="form-field full">
            <button className="button button-primary" type="submit">
              Save property details
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

function PolicyForm({
  property,
  onSaved,
  onError,
}: {
  property: OwnerProperty;
  onSaved: () => void | Promise<void>;
  onError: (message: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [rules, setRules] = useState<
    Array<{ hoursBeforeCheckIn: number | null; refundPercent: number | null }>
  >(
    property.policies?.cancellationRules.map((rule) => ({
      hoursBeforeCheckIn: rule.hoursBeforeCheckIn,
      refundPercent: rule.refundBasisPoints / 100,
    })) ?? [],
  );
  const existing = property.policies;

  function optionalBoolean(value: FormDataEntryValue | null): boolean | null {
    if (value === "yes") return true;
    if (value === "no") return false;
    return null;
  }

  function booleanValue(value: boolean | null | undefined): string {
    return value === true ? "yes" : value === false ? "no" : "unspecified";
  }

  return (
    <div className="owner-editor">
      <button
        className="button button-outline button-small"
        type="button"
        onClick={() => setOpen((value) => !value)}
      >
        {open ? "Close policy editor" : "Edit guest policies"}
      </button>
      {open && (
        <form
          className="form-grid owner-edit-form"
          onSubmit={async (event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            if (
              rules.some((rule) => rule.hoursBeforeCheckIn === null || rule.refundPercent === null)
            ) {
              onError("Complete or remove each cancellation rule before saving.");
              return;
            }
            try {
              await apiFetch(`/owner/properties/${property.id}/policies`, {
                method: "PUT",
                body: JSON.stringify({
                  checkInFrom: form.get("checkInFrom") || null,
                  checkInUntil: form.get("checkInUntil") || null,
                  checkOutBy: form.get("checkOutBy") || null,
                  minimumGuestAge: form.get("minimumGuestAge")
                    ? Number(form.get("minimumGuestAge"))
                    : null,
                  childrenAllowed: optionalBoolean(form.get("childrenAllowed")),
                  petsAllowed: optionalBoolean(form.get("petsAllowed")),
                  smokingAllowed: optionalBoolean(form.get("smokingAllowed")),
                  partiesAllowed: optionalBoolean(form.get("partiesAllowed")),
                  quietHoursStart: form.get("quietHoursStart") || null,
                  quietHoursEnd: form.get("quietHoursEnd") || null,
                  requiresGovernmentId: optionalBoolean(form.get("requiresGovernmentId")),
                  cancellationRules: rules.map((rule) => ({
                    hoursBeforeCheckIn: rule.hoursBeforeCheckIn,
                    refundBasisPoints: Math.round(rule.refundPercent! * 100),
                  })),
                }),
              });
              setOpen(false);
              await onSaved();
            } catch (reason) {
              onError(
                reason instanceof Error ? reason.message : "Property policies could not be saved.",
              );
            }
          }}
        >
          <div className="form-field">
            <label>Check-in from</label>
            <input type="time" name="checkInFrom" defaultValue={existing?.checkInFrom ?? ""} />
          </div>
          <div className="form-field">
            <label>Check-in until</label>
            <input type="time" name="checkInUntil" defaultValue={existing?.checkInUntil ?? ""} />
          </div>
          <div className="form-field">
            <label>Check-out by</label>
            <input type="time" name="checkOutBy" defaultValue={existing?.checkOutBy ?? ""} />
          </div>
          <div className="form-field">
            <label>Minimum guest age (optional)</label>
            <input
              type="number"
              name="minimumGuestAge"
              min={0}
              max={100}
              defaultValue={existing?.minimumGuestAge ?? ""}
            />
          </div>
          <div className="form-field">
            <label>Children allowed</label>
            <select name="childrenAllowed" defaultValue={booleanValue(existing?.childrenAllowed)}>
              <option value="unspecified">Unspecified</option>
              <option value="yes">Yes</option>
              <option value="no">No</option>
            </select>
          </div>
          <div className="form-field">
            <label>Pets allowed</label>
            <select name="petsAllowed" defaultValue={booleanValue(existing?.petsAllowed)}>
              <option value="unspecified">Unspecified</option>
              <option value="yes">Yes</option>
              <option value="no">No</option>
            </select>
          </div>
          <div className="form-field">
            <label>Smoking allowed</label>
            <select name="smokingAllowed" defaultValue={booleanValue(existing?.smokingAllowed)}>
              <option value="unspecified">Unspecified</option>
              <option value="yes">Yes</option>
              <option value="no">No</option>
            </select>
          </div>
          <div className="form-field">
            <label>Parties allowed</label>
            <select name="partiesAllowed" defaultValue={booleanValue(existing?.partiesAllowed)}>
              <option value="unspecified">Unspecified</option>
              <option value="yes">Yes</option>
              <option value="no">No</option>
            </select>
          </div>
          <div className="form-field">
            <label>Quiet hours start</label>
            <input
              type="time"
              name="quietHoursStart"
              defaultValue={existing?.quietHoursStart ?? ""}
            />
          </div>
          <div className="form-field">
            <label>Quiet hours end</label>
            <input type="time" name="quietHoursEnd" defaultValue={existing?.quietHoursEnd ?? ""} />
          </div>
          <div className="form-field">
            <label>Government ID required</label>
            <select
              name="requiresGovernmentId"
              defaultValue={booleanValue(existing?.requiresGovernmentId)}
            >
              <option value="unspecified">Unspecified</option>
              <option value="yes">Yes</option>
              <option value="no">No</option>
            </select>
          </div>
          <div className="form-field full">
            <strong>Cancellation rules</strong>
            <p className="muted small">
              Set a refund percentage for each number of hours before check-in. The owner must
              publish the applicable terms.
            </p>
          </div>
          {rules.map((rule, index) => (
            <div className="form-field cancellation-rule-row" key={index}>
              <label>At least hours before check-in</label>
              <input
                type="number"
                min={0}
                max={720}
                value={rule.hoursBeforeCheckIn ?? ""}
                onChange={(event) =>
                  setRules((current) =>
                    current.map((item, row) =>
                      row === index
                        ? {
                            ...item,
                            hoursBeforeCheckIn: event.target.value
                              ? Number(event.target.value)
                              : null,
                          }
                        : item,
                    ),
                  )
                }
              />
              <label>Refund percent</label>
              <input
                type="number"
                min={0}
                max={100}
                step={1}
                value={rule.refundPercent ?? ""}
                onChange={(event) =>
                  setRules((current) =>
                    current.map((item, row) =>
                      row === index
                        ? {
                            ...item,
                            refundPercent: event.target.value ? Number(event.target.value) : null,
                          }
                        : item,
                    ),
                  )
                }
              />
              <button
                className="button button-outline button-small"
                type="button"
                onClick={() => setRules((current) => current.filter((_, row) => row !== index))}
              >
                Remove rule
              </button>
            </div>
          ))}
          <div className="form-field full">
            <button
              className="button button-outline button-small"
              type="button"
              onClick={() =>
                setRules((current) => [
                  ...current,
                  { hoursBeforeCheckIn: null, refundPercent: null },
                ])
              }
            >
              Add cancellation rule
            </button>
          </div>
          <div className="form-field full">
            <button className="button button-primary" type="submit">
              Save guest policies
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

function RoomTypeEditor({
  room,
  onSaved,
  onError,
}: {
  room: RoomType;
  onSaved: () => void | Promise<void>;
  onError: (message: string) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="room-editor">
      <div className="room-editor-heading">
        <div>
          <strong>{room.name}</strong>
          <p>
            {formatINR(room.basePriceMinor)} · up to {room.maxGuests} guests ·{" "}
            {room.bedCount ?? "Bed details pending"}{" "}
            {room.bedType?.toLowerCase().replaceAll("_", " ") ?? ""}
          </p>
          {!room.isActive && <span className="status-pill inactive">Deactivated</span>}
        </div>
        <button
          className="button button-outline button-small"
          type="button"
          onClick={() => setOpen((value) => !value)}
        >
          {open ? "Close" : "Edit room"}
        </button>
      </div>
      {open && (
        <form
          className="form-grid"
          onSubmit={async (event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            try {
              await apiFetch(`/owner/properties/room-types/${room.id}`, {
                method: "PATCH",
                body: JSON.stringify({
                  name: form.get("name"),
                  description: form.get("description") || undefined,
                  maxGuests: Number(form.get("maxGuests")),
                  bedType: form.get("bedType"),
                  bedCount: Number(form.get("bedCount")),
                  amenities: String(form.get("amenities") ?? "")
                    .split(",")
                    .map((value) => value.trim())
                    .filter(Boolean),
                  maxRoomsPerBooking: Number(form.get("maxRoomsPerBooking")),
                  basePriceMinor: String(Math.round(Number(form.get("price")) * 100)),
                }),
              });
              setOpen(false);
              await onSaved();
            } catch (reason) {
              onError(reason instanceof Error ? reason.message : "Room type could not be updated.");
            }
          }}
        >
          <div className="form-field">
            <label>Room name</label>
            <input name="name" defaultValue={room.name} minLength={2} maxLength={100} required />
          </div>
          <div className="form-field">
            <label>Max guests</label>
            <input
              name="maxGuests"
              type="number"
              min={1}
              max={20}
              defaultValue={room.maxGuests}
              required
            />
          </div>
          <div className="form-field">
            <label>Bed type</label>
            <select name="bedType" defaultValue={room.bedType ?? ""} required>
              <option value="" disabled>
                Select a bed type
              </option>
              <option value="SINGLE">Single</option>
              <option value="DOUBLE">Double</option>
              <option value="QUEEN">Queen</option>
              <option value="KING">King</option>
              <option value="TWIN">Twin</option>
              <option value="BUNK">Bunk</option>
              <option value="SOFA_BED">Sofa bed</option>
              <option value="OTHER">Other</option>
            </select>
          </div>
          <div className="form-field">
            <label>Number of beds</label>
            <input
              name="bedCount"
              type="number"
              min={1}
              max={8}
              defaultValue={room.bedCount ?? ""}
              required
            />
          </div>
          <div className="form-field">
            <label>Max rooms per booking</label>
            <input
              name="maxRoomsPerBooking"
              type="number"
              min={1}
              max={10}
              defaultValue={room.maxRoomsPerBooking}
              required
            />
          </div>
          <div className="form-field">
            <label>Nightly price (₹)</label>
            <input
              name="price"
              type="number"
              min={1}
              step="1"
              defaultValue={Number(room.basePriceMinor) / 100}
              required
            />
          </div>
          <div className="form-field full">
            <label>Description</label>
            <textarea name="description" defaultValue={room.description ?? ""} maxLength={2000} />
          </div>
          <div className="form-field full">
            <label>Room amenities (comma separated)</label>
            <input name="amenities" defaultValue={room.amenities.join(", ")} />
          </div>
          <div className="form-field full">
            <button className="button button-primary" type="submit">
              Save room details
            </button>
          </div>
        </form>
      )}
      <button
        className="button button-outline button-small"
        type="button"
        onClick={async () => {
          try {
            await apiFetch(
              `/owner/properties/room-types/${room.id}/${room.isActive ? "deactivate" : "activate"}`,
              { method: "POST" },
            );
            await onSaved();
          } catch (reason) {
            onError(
              reason instanceof Error ? reason.message : "Room availability could not be changed.",
            );
          }
        }}
      >
        {room.isActive ? "Deactivate room" : "Reactivate room"}
      </button>
    </div>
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
                  bedType: form.get("bedType"),
                  bedCount: Number(form.get("bedCount")),
                  amenities: String(form.get("amenities") ?? "")
                    .split(",")
                    .map((value) => value.trim())
                    .filter(Boolean),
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
            <label>Bed type</label>
            <select name="bedType" defaultValue="QUEEN" required>
              <option value="SINGLE">Single</option>
              <option value="DOUBLE">Double</option>
              <option value="QUEEN">Queen</option>
              <option value="KING">King</option>
              <option value="TWIN">Twin</option>
              <option value="BUNK">Bunk</option>
              <option value="SOFA_BED">Sofa bed</option>
              <option value="OTHER">Other</option>
            </select>
          </div>
          <div className="form-field">
            <label>Number of beds</label>
            <input name="bedCount" type="number" min={1} max={8} defaultValue={1} required />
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
            <label>Room amenities (comma separated)</label>
            <input name="amenities" placeholder="Air conditioning, balcony, desk" />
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
