"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { PropertyCard } from "@/components/property-card";
import { apiFetch, type PropertySummary } from "@/lib/api";
import { useIdentity } from "@/lib/identity";

interface Favourite {
  property: {
    id: string;
    slug: string;
    title: string;
    description: string;
    city: string;
    state: string;
    category: string | null;
    amenities: string[];
    bookingMode: "INSTANT" | "OWNER_APPROVAL";
    images: Array<{ secureUrl: string }>;
    roomTypes: Array<{ basePriceMinor: string; currency: string }>;
  };
}

export default function FavouritesPage() {
  const [rows, setRows] = useState<PropertySummary[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const { identity } = useIdentity();

  useEffect(() => {
    let active = true;
    apiFetch<Favourite[]>("/favourites")
      .then((items) => {
        if (!active) return;
        setRows(
          items.map(({ property }) => ({
            id: property.id,
            slug: property.slug,
            title: property.title,
            description: property.description,
            city: property.city,
            state: property.state,
            category: property.category,
            amenities: property.amenities,
            bookingMode: property.bookingMode,
            coverImage: property.images[0]?.secureUrl ?? null,
            startingPriceMinor: property.roomTypes[0]?.basePriceMinor ?? null,
            currency: property.roomTypes[0]?.currency ?? "INR",
          })),
        );
      })
      .catch((reason: unknown) => {
        if (active)
          setError(reason instanceof Error ? reason.message : "Favourites could not be loaded.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [identity?.id]);

  async function remove(id: string) {
    try {
      await apiFetch(`/favourites/${id}`, { method: "DELETE" });
      setRows((current) => current.filter((row) => row.id !== id));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not remove this stay.");
    }
  }

  return (
    <section className="page-wrap">
      <div className="page-heading">
        <span className="eyebrow">Places you have kept close</span>
        <h1>Saved stays</h1>
        <p>Your favourites are private to your account.</p>
      </div>
      {error && (
        <div className="error-state">
          <p>{error}</p>
          <Link href="/login" className="button button-outline">
            Choose a guest identity
          </Link>
        </div>
      )}
      {loading ? (
        <div className="loading-state">Loading your saved stays…</div>
      ) : rows.length ? (
        <div className="property-grid">
          {rows.map((property) => (
            <div key={property.id}>
              <PropertyCard property={property} />
              <button
                className="button button-outline button-small"
                style={{ marginTop: 8 }}
                onClick={() => void remove(property.id)}
              >
                Remove saved stay
              </button>
            </div>
          ))}
        </div>
      ) : (
        !error && (
          <div className="empty-state">
            <h2>No saved stays yet</h2>
            <p>Save a listing from its details page and it will appear here.</p>
            <Link href="/search" className="button button-primary">
              Explore stays
            </Link>
          </div>
        )
      )}
    </section>
  );
}
