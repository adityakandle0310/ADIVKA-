"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { buildSearchQuery } from "@/lib/api";

function dateString(offset: number) {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function SearchForm({ compact = false, initialValues }: { compact?: boolean; initialValues?: { city?: string; checkIn?: string; checkOut?: string; guests?: number; rooms?: number } }) {
  const router = useRouter();
  const [city, setCity] = useState(initialValues?.city ?? "");
  const [checkIn, setCheckIn] = useState(initialValues?.checkIn || dateString(7));
  const [checkOut, setCheckOut] = useState(initialValues?.checkOut || dateString(8));
  const [guests, setGuests] = useState(initialValues?.guests ?? 2);
  const [rooms, setRooms] = useState(initialValues?.rooms ?? 1);
  const [error, setError] = useState("");

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (checkOut <= checkIn) { setError("Check-out must be after check-in."); return; }
    setError("");
    router.push(`/search?${buildSearchQuery({ city, checkIn, checkOut, guests, rooms })}`);
  }

  return <form className={compact ? "search-form search-form-compact" : "search-form"} onSubmit={submit}>
    <label className="field"><span>Destination</span><input value={city} onChange={(event) => setCity(event.target.value)} placeholder="City or neighbourhood" autoComplete="address-level2" /></label>
    <label className="field"><span>Check in</span><input type="date" min={dateString(0)} value={checkIn} onChange={(event) => setCheckIn(event.target.value)} required /></label>
    <label className="field"><span>Check out</span><input type="date" value={checkOut} min={checkIn} onChange={(event) => setCheckOut(event.target.value)} required /></label>
    <label className="field field-guests"><span>Guests</span><select value={guests} onChange={(event) => setGuests(Number(event.target.value))}>{[1,2,3,4,5,6,7,8].map((count) => <option key={count} value={count}>{count} guest{count > 1 ? "s" : ""}</option>)}</select></label>
    <label className="field field-rooms"><span>Rooms</span><select value={rooms} onChange={(event) => setRooms(Number(event.target.value))}>{[1,2,3,4].map((count) => <option key={count} value={count}>{count} room{count > 1 ? "s" : ""}</option>)}</select></label>
    <button className="button button-primary search-submit" type="submit">Find a stay <span aria-hidden="true">↗</span></button>
    {error && <span className="form-error search-error" role="alert">{error}</span>}
  </form>;
}
