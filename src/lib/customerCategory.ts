import type { CustomerCategory, CustomerDataSource, CustomerType } from "@prisma/client";

export const CUSTOMER_CATEGORIES = [
  "COMPANY",
  "CRAFT",
  "PUBLIC",
  "ASSOCIATION",
  "PERSON",
  "OTHER",
  "MANAGER",
] as const satisfies readonly CustomerCategory[];

export type CustomerCategoryValue = (typeof CUSTOMER_CATEGORIES)[number];

/** UI izbor na nalogu: sedam stavki, Stambena zgrada otvara unos lokacije. */
export const PICKER_CATEGORY_CHOICES = [
  "COMPANY",
  "CRAFT",
  "PUBLIC",
  "ASSOCIATION",
  "BUILDING",
  "PERSON",
  "OTHER",
] as const;

export type PickerCategoryChoice = (typeof PICKER_CATEGORY_CHOICES)[number];

export const CUSTOMER_DATA_SOURCES = [
  "UNKNOWN",
  "MANUAL",
  "COURT",
  "CTS",
  "RNO",
  "TJV",
  "RKP",
] as const satisfies readonly CustomerDataSource[];

export function parseCustomerCategory(value: string | null | undefined): CustomerCategoryValue | null {
  const raw = String(value ?? "").trim().toUpperCase();
  return (CUSTOMER_CATEGORIES as readonly string[]).includes(raw) ? (raw as CustomerCategoryValue) : null;
}

export function parseCustomerDataSource(value: string | null | undefined): CustomerDataSource | null {
  const raw = String(value ?? "").trim().toUpperCase();
  return (CUSTOMER_DATA_SOURCES as readonly string[]).includes(raw) ? (raw as CustomerDataSource) : null;
}

/** Stari `type` ostaje za prijelaz. MANAGER i pravne kategorije mapiraju se na LEGAL. */
export function customerTypeFromCategory(category: CustomerCategoryValue): CustomerType {
  if (category === "PERSON") return "PERSON";
  if (category === "CRAFT") return "CRAFT";
  return "LEGAL";
}

export function categoryFromLegacyType(type: CustomerType | string | null | undefined): CustomerCategoryValue | null {
  if (type === "PERSON") return "PERSON";
  if (type === "CRAFT") return "CRAFT";
  return null;
}

export function customerCategoryLabel(category: string | null | undefined, reviewRequired?: boolean): string {
  if (reviewRequired && !category) return "Nerazvrstano";
  switch (category) {
    case "COMPANY":
      return "Tvrtka";
    case "CRAFT":
      return "Obrt";
    case "PUBLIC":
      return "Javni sektor";
    case "ASSOCIATION":
      return "Udruga";
    case "PERSON":
      return "Fizička osoba";
    case "OTHER":
      return "Ostalo";
    case "MANAGER":
      return "Upravitelj";
    default:
      return "Nerazvrstano";
  }
}

export function customerCategoryBadgeClass(category: string | null | undefined): string {
  switch (category) {
    case "COMPANY":
      return "badge badge-tight badge-info";
    case "CRAFT":
      return "badge badge-tight badge-warning";
    case "PUBLIC":
      return "badge badge-tight badge-neutral";
    case "ASSOCIATION":
      return "badge badge-tight badge-success";
    case "PERSON":
      return "badge badge-tight badge-neutral";
    case "OTHER":
      return "badge badge-tight badge-neutral";
    case "MANAGER":
      return "badge badge-tight badge-info";
    default:
      return "badge badge-tight badge-warning";
  }
}

export function customerDataSourceLabel(source: string | null | undefined): string {
  switch (source) {
    case "MANUAL":
      return "Ručno";
    case "COURT":
      return "Sudski registar";
    case "CTS":
      return "CTS";
    case "RNO":
      return "RNO";
    case "TJV":
      return "TJV";
    case "RKP":
      return "RKP";
    default:
      return "Nepoznato";
  }
}

/** Predloži kategoriju samo iz pouzdanog pravnog oblika. Ustanova nije automatski tvrtka. */
export function suggestCategoryFromLegalForm(legalForm: string | null | undefined): CustomerCategoryValue | null {
  const value = String(legalForm ?? "").trim().toLowerCase();
  if (!value) return null;
  if (/(obrt)/u.test(value)) return "CRAFT";
  if (/(udrug|udruga)/u.test(value)) return "ASSOCIATION";
  if (/(ustanov|tijelo javne|jedinica lokalne|grad |općin|opcina|proračun|proracun)/u.test(value)) return "PUBLIC";
  if (/(d\.o\.o|j\.d\.o\.o|d\.d\.|jdoo|doo|k\.d\.|jtd|obrtnič)/u.test(value)) return "COMPANY";
  return null;
}
