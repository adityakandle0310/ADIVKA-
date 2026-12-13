export const API_BASE = (process.env.NEXT_PUBLIC_API_URL ?? "http://127.0.0.1:4000/api/v1").replace(
  /\/$/,
  "",
);

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export function apiErrorMessage(
  payload: unknown,
  fallback = "Something went wrong. Please try again.",
): string {
  if (typeof payload === "object" && payload !== null && "message" in payload) {
    const message = (payload as { message?: unknown }).message;
    if (typeof message === "string") return message;
    if (Array.isArray(message))
      return message.filter((part): part is string => typeof part === "string").join(" ");
  }
  return fallback;
}

export async function apiFetch<T>(
  path: string,
  init: RequestInit = {},
  options: { identity?: boolean } = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  const isFormData = typeof FormData !== "undefined" && init.body instanceof FormData;
  if (init.body && !isFormData && !headers.has("Content-Type"))
    headers.set("Content-Type", "application/json");
  if (options.identity !== false && typeof window !== "undefined") {
    const identityId = window.localStorage.getItem("adivka.devIdentity");
    if (identityId) headers.set("x-dev-user-id", identityId);
  }
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers,
    credentials: "include",
    cache: "no-store",
  });
  const payload: unknown =
    response.status === 204 ? undefined : await response.json().catch(() => undefined);
  if (!response.ok) throw new ApiError(apiErrorMessage(payload), response.status);
  return payload as T;
}

export function formatINR(minor: string | number | bigint | null | undefined): string {
  if (minor === null || minor === undefined) return "Price on request";
  const amount = Number(minor) / 100;
  if (!Number.isFinite(amount)) return "Price unavailable";
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amount);
}

export function buildSearchQuery(values: {
  city?: string;
  checkIn?: string;
  checkOut?: string;
  guests?: number;
  rooms?: number;
  minPrice?: string;
  maxPrice?: string;
  amenities?: string;
  sort?: string;
}): string {
  const params = new URLSearchParams();
  if (values.city?.trim()) params.set("city", values.city.trim());
  if (values.checkIn) params.set("checkIn", values.checkIn);
  if (values.checkOut) params.set("checkOut", values.checkOut);
  if (values.guests) params.set("guests", String(values.guests));
  if (values.rooms) params.set("rooms", String(values.rooms));
  const priceInMinor = (value?: string) =>
    value && /^\d+$/.test(value.trim()) ? (BigInt(value.trim()) * 100n).toString() : undefined;
  const minPriceMinor = priceInMinor(values.minPrice);
  const maxPriceMinor = priceInMinor(values.maxPrice);
  if (minPriceMinor !== undefined) params.set("minPriceMinor", minPriceMinor);
  if (maxPriceMinor !== undefined) params.set("maxPriceMinor", maxPriceMinor);
  const amenities = values.amenities
    ?.split(",")
    .map((amenity) => amenity.trim())
    .filter(Boolean);
  if (amenities?.length) params.set("amenities", amenities.join(","));
  if (values.sort && values.sort !== "recommended") params.set("sort", values.sort);
  return params.toString();
}

export interface PropertySummary {
  id: string;
  slug: string;
  title: string;
  description: string;
  city: string;
  state: string;
  amenities: string[];
  bookingMode: "INSTANT" | "OWNER_APPROVAL";
  coverImage: string | null;
  startingPriceMinor: string | null;
  currency: string;
}

export interface LocalIdentity {
  id: string;
  name: string;
  role: "GUEST" | "OWNER" | "ADMIN" | "SUPPORT";
}
