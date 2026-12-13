import { PropertyDetail } from "@/components/property-detail";

export default async function PropertyPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ slug }, raw] = await Promise.all([params, searchParams]);
  return (
    <PropertyDetail
      slug={slug}
      checkIn={typeof raw.checkIn === "string" ? raw.checkIn : ""}
      checkOut={typeof raw.checkOut === "string" ? raw.checkOut : ""}
    />
  );
}
