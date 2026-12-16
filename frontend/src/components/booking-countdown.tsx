"use client";

import { useEffect, useState } from "react";

export function BookingCountdown({ deadline }: { deadline: string | null }) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, []);

  const deadlineTime = deadline ? Date.parse(deadline) : Number.NaN;
  if (!Number.isFinite(deadlineTime)) return <span>Deadline unavailable</span>;
  const remaining = deadlineTime - now;
  if (remaining <= 0) return <span>Deadline reached; checking the server status…</span>;

  const totalSeconds = Math.ceil(remaining / 1_000);
  const hours = Math.floor(totalSeconds / 3_600);
  const minutes = Math.floor((totalSeconds % 3_600) / 60);
  const seconds = totalSeconds % 60;
  const display = hours
    ? `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`
    : `${minutes}:${String(seconds).padStart(2, "0")}`;

  return <time dateTime={deadline ?? undefined}>Time remaining: {display}</time>;
}
