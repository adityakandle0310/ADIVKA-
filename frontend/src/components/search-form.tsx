"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { buildSearchQuery } from "@/lib/api";
import { PROPERTY_CATEGORY_OPTIONS } from "@/lib/property-categories";

function dateString(offset: number) {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function SearchForm({
  compact = false,
  initialValues,
}: {
  compact?: boolean;
  initialValues?: {
    city?: string;
    checkIn?: string;
    checkOut?: string;
    guests?: number;
    rooms?: number;
    minPrice?: string;
    maxPrice?: string;
    amenities?: string;
    category?: string;
    sort?: string;
  };
}) {
  const router = useRouter();
  const [city, setCity] = useState(initialValues?.city ?? "");
  const [checkIn, setCheckIn] = useState(initialValues?.checkIn || dateString(7));
  const [checkOut, setCheckOut] = useState(initialValues?.checkOut || dateString(8));
  const [guests, setGuests] = useState(initialValues?.guests ?? 2);
  const [rooms, setRooms] = useState(initialValues?.rooms ?? 1);
  const [minPrice, setMinPrice] = useState(initialValues?.minPrice ?? "");
  const [maxPrice, setMaxPrice] = useState(initialValues?.maxPrice ?? "");
  const [amenities, setAmenities] = useState(initialValues?.amenities ?? "");
  const [category, setCategory] = useState(initialValues?.category ?? "");
  const [sort, setSort] = useState(initialValues?.sort ?? "recommended");
  const [error, setError] = useState("");

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (checkOut <= checkIn) {
      setError("Check-out must be after check-in.");
      return;
    }
    if (minPrice && maxPrice && Number(minPrice) > Number(maxPrice)) {
      setError("Maximum nightly price must be at least the minimum.");
      return;
    }
    setError("");
    router.push(
      `/search?${buildSearchQuery({ city, checkIn, checkOut, guests, rooms, minPrice, maxPrice, amenities, category, sort })}`,
    );
  }

  return (
    <form className={compact ? "search-form search-form-compact" : "search-form"} onSubmit={submit}>
      <label className="field">
        <span>Destination</span>
        <input
          value={city}
          onChange={(event) => setCity(event.target.value)}
          placeholder="City or neighbourhood"
          autoComplete="address-level2"
        />
      </label>
      <label className="field">
        <span>Check in</span>
        <input
          type="date"
          min={dateString(0)}
          value={checkIn}
          onChange={(event) => setCheckIn(event.target.value)}
          required
        />
      </label>
      <label className="field">
        <span>Check out</span>
        <input
          type="date"
          value={checkOut}
          min={checkIn}
          onChange={(event) => setCheckOut(event.target.value)}
          required
        />
      </label>
      <label className="field field-guests">
        <span>Guests</span>
        <select value={guests} onChange={(event) => setGuests(Number(event.target.value))}>
          {[1, 2, 3, 4, 5, 6, 7, 8].map((count) => (
            <option key={count} value={count}>
              {count} guest{count > 1 ? "s" : ""}
            </option>
          ))}
        </select>
      </label>
      <label className="field field-rooms">
        <span>Rooms</span>
        <select value={rooms} onChange={(event) => setRooms(Number(event.target.value))}>
          {[1, 2, 3, 4].map((count) => (
            <option key={count} value={count}>
              {count} room{count > 1 ? "s" : ""}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>Property type</span>
        <select value={category} onChange={(event) => setCategory(event.target.value)}>
          <option value="">All property types</option>
          {PROPERTY_CATEGORY_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
      {compact && (
        <>
          <label className="field">
            <span>Minimum nightly price (₹)</span>
            <input
              type="number"
              min="0"
              max="100000000"
              step="1"
              inputMode="numeric"
              value={minPrice}
              onChange={(event) => setMinPrice(event.target.value)}
              placeholder="No minimum"
            />
          </label>
          <label className="field">
            <span>Maximum nightly price (₹)</span>
            <input
              type="number"
              min="0"
              max="100000000"
              step="1"
              inputMode="numeric"
              value={maxPrice}
              onChange={(event) => setMaxPrice(event.target.value)}
              placeholder="No maximum"
            />
          </label>
          <label className="field">
            <span>Amenities (comma-separated)</span>
            <input
              value={amenities}
              onChange={(event) => setAmenities(event.target.value)}
              placeholder="Wi-Fi, Breakfast"
              autoComplete="off"
            />
          </label>
          <label className="field">
            <span>Sort by</span>
            <select value={sort} onChange={(event) => setSort(event.target.value)}>
              <option value="recommended">Recommended</option>
              <option value="price_low">Price: low to high</option>
              <option value="price_high">Price: high to low</option>
            </select>
          </label>
        </>
      )}
      <button className="button button-primary search-submit" type="submit">
        Find a stay <span aria-hidden="true">↗</span>
      </button>
      {error && (
        <span className="form-error search-error" role="alert">
          {error}
        </span>
      )}
    </form>
  );
}
