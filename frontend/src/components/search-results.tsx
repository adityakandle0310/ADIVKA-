"use client";

import { useEffect, useState } from "react";
import { SearchForm } from "@/components/search-form";
import { PropertyCard } from "@/components/property-card";
import { apiFetch, buildSearchQuery, type PropertySummary } from "@/lib/api";

interface SearchResult {
  items: PropertySummary[];
  page: number;
  pageSize: number;
  total: number;
}

export function SearchResults({
  filters,
}: {
  filters: {
    city: string;
    checkIn: string;
    checkOut: string;
    guests: string;
    rooms: string;
    minPrice: string;
    maxPrice: string;
    amenities: string;
    category: string;
    sort: string;
    page: number;
  };
}) {
  const [result, setResult] = useState<SearchResult | null>(null);
  const [error, setError] = useState("");
  const [page, setPage] = useState(filters.page);
  const query = buildSearchQuery({
    city: filters.city,
    checkIn: filters.checkIn,
    checkOut: filters.checkOut,
    guests: Number(filters.guests || 1),
    rooms: Number(filters.rooms || 1),
    minPrice: filters.minPrice,
    maxPrice: filters.maxPrice,
    amenities: filters.amenities,
    category: filters.category,
    sort: filters.sort,
  });
  useEffect(() => {
    let active = true;
    const apiQuery = new URLSearchParams(query);
    apiQuery.set("page", String(page));
    apiQuery.set("pageSize", "12");
    apiFetch<SearchResult>(`/properties?${apiQuery}`)
      .then((data) => {
        if (active) setResult(data);
      })
      .catch((reason: unknown) => {
        if (active)
          setError(reason instanceof Error ? reason.message : "Search could not be completed.");
      });
    return () => {
      active = false;
    };
  }, [query, page]);

  return (
    <section className="page-wrap">
      <div className="page-heading">
        <span className="eyebrow">Find your next stay</span>
        <h1>{filters.city ? `Stays in ${filters.city}` : "Explore considered stays"}</h1>
        <p>Search results come from live, approved ADIVKA listings.</p>
      </div>
      <SearchForm
        key={query}
        compact
        initialValues={{
          city: filters.city,
          checkIn: filters.checkIn,
          checkOut: filters.checkOut,
          guests: Number(filters.guests || 1),
          rooms: Number(filters.rooms || 1),
          minPrice: filters.minPrice,
          maxPrice: filters.maxPrice,
          amenities: filters.amenities,
          category: filters.category,
          sort: filters.sort,
        }}
      />
      <div className="search-results-top">
        <p>
          {filters.checkIn && filters.checkOut
            ? `${filters.checkIn} to ${filters.checkOut} · ${filters.guests || 1} guests · ${filters.rooms || 1} room${filters.rooms === "1" ? "" : "s"}`
            : "Choose dates to check availability"}
        </p>
        <span className="result-count">
          {result
            ? filters.checkIn
              ? `${result.items.length} shown · ${result.total} available`
              : `${result.total} approved listing${result.total === 1 ? "" : "s"}`
            : "Loading listings…"}
        </span>
      </div>
      {error ? (
        <div className="error-state" style={{ marginTop: 18 }}>
          <h2>We couldn’t load stays</h2>
          <p>{error}</p>
          <button className="button button-outline" onClick={() => location.reload()}>
            Try again
          </button>
        </div>
      ) : !result ? (
        <div className="loading-state" style={{ marginTop: 18 }}>
          Checking the live catalogue…
        </div>
      ) : result.items.length === 0 ? (
        <div className="empty-state" style={{ marginTop: 18 }}>
          <h2>No stays match those dates yet</h2>
          <p>
            Try another destination or adjust your dates. New properties appear after owner and
            listing review.
          </p>
        </div>
      ) : (
        <>
          <div className="property-grid" style={{ marginTop: 20 }}>
            {result.items.map((property) => (
              <PropertyCard key={property.id} property={property} query={query} />
            ))}
          </div>
          {result.page * result.pageSize < result.total && (
            <div style={{ display: "flex", justifyContent: "center", marginTop: 28 }}>
              <button
                className="button button-outline"
                onClick={() => setPage((current) => current + 1)}
              >
                Show more stays
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
