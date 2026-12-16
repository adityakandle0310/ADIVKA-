import { SearchResults } from "@/components/search-results";

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const raw = await searchParams;
  const get = (key: string) => (typeof raw[key] === "string" ? (raw[key] as string) : "");
  const page = Math.max(1, Number(get("page") || 1) || 1);
  const filters = {
    city: get("city"),
    checkIn: get("checkIn"),
    checkOut: get("checkOut"),
    guests: get("guests"),
    rooms: get("rooms"),
    minPrice: get("minPrice"),
    maxPrice: get("maxPrice"),
    amenities: get("amenities"),
    category: get("category"),
    sort: get("sort") || "recommended",
    page,
  };
  return <SearchResults key={JSON.stringify(filters)} filters={filters} />;
}
