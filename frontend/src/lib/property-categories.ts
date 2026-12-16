export const PROPERTY_CATEGORY_OPTIONS = [
  { value: "HOTEL", label: "Hotel" },
  { value: "RESORT", label: "Resort" },
  { value: "HOMESTAY", label: "Homestay" },
  { value: "GUEST_HOUSE", label: "Guest House" },
  { value: "HOSTEL", label: "Hostel" },
  { value: "APARTMENT", label: "Apartment" },
  { value: "VILLA", label: "Villa" },
] as const;

export type PropertyCategory = (typeof PROPERTY_CATEGORY_OPTIONS)[number]["value"];

export function propertyCategoryLabel(category: string | null | undefined): string {
  return PROPERTY_CATEGORY_OPTIONS.find((option) => option.value === category)?.label ?? "Stay";
}
