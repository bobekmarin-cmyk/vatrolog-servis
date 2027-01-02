import type { CustomerCategoryValue } from "@/lib/customerCategory";

/** Kategorije za novog upravitelja. Upravitelj je uloga, ne zamjena za kategoriju. */
export const MANAGER_CREATE_CATEGORIES: CustomerCategoryValue[] = [
  "CRAFT",
  "COMPANY",
  "PUBLIC",
  "ASSOCIATION",
  "OTHER",
];

/**
 * Postojeći kupac smije biti odabran kao upravitelj.
 * Javni sektor, udruge i ostalo ulaze i bez profila upravitelja.
 * Fizička osoba samo ako već ima ulogu upravitelja (stari zapisi).
 */
export function isManagerSearchCandidate(item: {
  kind?: string | null;
  category?: string | null;
}): boolean {
  if (item.kind === "manager") return true;
  if (item.category === "MANAGER") return true;
  if (item.category === "PERSON") return false;
  return true;
}
