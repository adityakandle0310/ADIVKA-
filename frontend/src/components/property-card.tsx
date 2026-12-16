import Link from "next/link";
import type { PropertySummary } from "@/lib/api";
import { formatINR } from "@/lib/api";
import { propertyCategoryLabel } from "@/lib/property-categories";

export function PropertyCard({
  property,
  query = "",
}: {
  property: PropertySummary;
  query?: string;
}) {
  return (
    <article className="property-card">
      <Link
        href={`/properties/${property.slug}${query ? `?${query}` : ""}`}
        className="property-image-link"
        aria-label={`View ${property.title}`}
      >
        {property.coverImage ? (
          <div
            className="property-photo"
            style={{ backgroundImage: `url("${property.coverImage.replaceAll('"', "%22")}")` }}
          />
        ) : (
          <div className="property-photo property-photo-empty">
            <span aria-hidden="true">⌂</span>
            <span>Photo gallery coming soon</span>
          </div>
        )}
        <span className="image-pill">
          {property.bookingMode === "INSTANT" ? "Instant confirmation" : "Owner approval"}
        </span>
      </Link>
      <div className="property-card-content">
        <div className="card-eyebrow">
          {propertyCategoryLabel(property.category)} · {property.city} · {property.state}
        </div>
        <h3>
          <Link href={`/properties/${property.slug}${query ? `?${query}` : ""}`}>
            {property.title}
          </Link>
        </h3>
        <p>{property.description}</p>
        <div className="property-card-bottom">
          <span className="price">
            <strong>{formatINR(property.startingPriceMinor)}</strong>
            <small> / room · night</small>
          </span>
          <Link
            className="text-link"
            href={`/properties/${property.slug}${query ? `?${query}` : ""}`}
          >
            View stay <span aria-hidden="true">→</span>
          </Link>
        </div>
      </div>
    </article>
  );
}
