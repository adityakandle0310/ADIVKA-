export const API_BASE = (process.env.NEXT_PUBLIC_API_URL ?? "http://127.0.0.1:4000/api/v1").replace(
  /\/$/,
  "",
);

let csrfTokenRequest: Promise<string> | null = null;

async function csrfToken(): Promise<string> {
  if (!csrfTokenRequest) {
    csrfTokenRequest = fetch(`${API_BASE}/auth/csrf`, {
      credentials: "include",
      cache: "no-store",
    })
      .then(async (response) => {
        if (!response.ok)
          throw new ApiError("Could not initialize secure request protection.", response.status);
        const value: unknown = await response.json();
        if (typeof value !== "string")
          throw new ApiError("Could not initialize secure request protection.", response.status);
        return value;
      })
      .catch((error: unknown) => {
        csrfTokenRequest = null;
        throw error;
      });
  }
  return csrfTokenRequest;
}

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
  const accountSessionSelected =
    typeof window !== "undefined" &&
    window.localStorage.getItem("adivka.accountSession") === "true";
  if (
    options.identity !== false &&
    process.env.NODE_ENV !== "production" &&
    !accountSessionSelected &&
    typeof window !== "undefined"
  ) {
    const identityId = window.localStorage.getItem("adivka.devIdentity");
    if (identityId) headers.set("x-dev-user-id", identityId);
  }
  const method = (init.method ?? (init.body ? "POST" : "GET")).toUpperCase();
  if (
    !["GET", "HEAD", "OPTIONS"].includes(method) &&
    typeof window !== "undefined" &&
    !headers.has("x-dev-user-id")
  ) {
    headers.set("x-csrf-token", await csrfToken());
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
  if (["/auth/login", "/auth/register"].includes(path) && typeof window !== "undefined") {
    window.localStorage.setItem("adivka.accountSession", "true");
  }
  if (path === "/auth/logout" && typeof window !== "undefined") {
    window.localStorage.removeItem("adivka.accountSession");
  }
  if (["/auth/login", "/auth/register", "/auth/logout"].includes(path)) csrfTokenRequest = null;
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
  category?: string;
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
  if (values.category) params.set("category", values.category);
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
  category: string | null;
  amenities: string[];
  bookingMode: "INSTANT" | "OWNER_APPROVAL";
  coverImage: string | null;
  startingPriceMinor: string | null;
  currency: string;
}

export interface LocalIdentity {
  id: string;
  name?: string;
  displayName?: string | null;
  role: "GUEST" | "OWNER" | "ADMIN" | "SUPPORT";
  email?: string | null;
  phone?: string | null;
  emailVerifiedAt?: string | null;
  phoneVerifiedAt?: string | null;
}
