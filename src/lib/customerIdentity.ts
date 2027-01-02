import { EmailListError, normalizeEmailList } from "@/lib/emailAddresses";
import { isValidCroatianOib } from "@/lib/oib";
import {
  categoryFromLegacyType,
  customerTypeFromCategory,
  parseCustomerCategory,
  type CustomerCategoryValue,
} from "@/lib/customerCategory";
import { assessCustomerCompleteness } from "@/lib/customerCompleteness";

export type CustomerKind = "LEGAL" | "CRAFT" | "PERSON";

export type CustomerIdentityInput = {
  type?: CustomerKind | string | null;
  category?: CustomerCategoryValue | string | null;
  name?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  shortName?: string | null;
  oib?: string | null;
  street?: string | null;
  postalCode?: string | null;
  city?: string | null;
  contactPerson?: string | null;
  phone?: string | null;
  email?: string | null;
  allowIncomplete?: boolean | string | null;
};

export type NormalizedCustomerIdentity = {
  type: CustomerKind;
  category: CustomerCategoryValue | null;
  name: string;
  shortName: string | null;
  oib: string | null;
  street: string | null;
  postalCode: string | null;
  city: string | null;
  address: string | null;
  contactPerson: string | null;
  phone: string | null;
  email: string | null;
  incomplete: boolean;
  missing: string[];
};

export class CustomerIdentityError extends Error {
  missing: string[];
  constructor(message: string, missing: string[] = []) {
    super(message);
    this.name = "CustomerIdentityError";
    this.missing = missing;
  }
}

/** Vrati OIB samo ako postoji neprazan unos. Prazan OIB nikad nije ključ za povezivanje. */
export function presentOib(value: string | null | undefined): string | null {
  const digits = String(value ?? "").replace(/\D/g, "");
  return digits.length > 0 ? digits : null;
}

export function composeAddress(
  street?: string | null,
  postalCode?: string | null,
  city?: string | null,
): string | null {
  const line = [street?.trim(), [postalCode?.trim(), city?.trim()].filter(Boolean).join(" ")]
    .filter(Boolean)
    .join(", ")
    .trim();
  return line || null;
}

export function personDisplayName(firstName: string, lastName: string): string {
  return `${firstName.trim()} ${lastName.trim()}`.trim();
}

export function splitPersonName(name: string): { firstName: string; lastName: string } {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { firstName: "", lastName: "" };
  if (parts.length === 1) return { firstName: parts[0], lastName: "" };
  return { firstName: parts[0], lastName: parts.slice(1).join(" ") };
}

export function hasFirstAndLastName(name: string): boolean {
  return name.trim().split(/\s+/).filter(Boolean).length >= 2;
}

export function parseCustomerKind(value: string | null | undefined): CustomerKind | null {
  const raw = String(value ?? "").trim().toUpperCase();
  if (raw === "LEGAL" || raw === "CRAFT" || raw === "PERSON") return raw;
  return null;
}

export function isAllowIncomplete(value: unknown): boolean {
  if (value === true) return true;
  const raw = String(value ?? "").trim().toLowerCase();
  return raw === "1" || raw === "true" || raw === "on" || raw === "yes";
}

/** Nova kartica: kategorija ima prednost. Stari LEGAL bez kategorije ostaje COMPANY samo za novi unos. */
export function resolveWriteCategory(input: {
  category?: string | null;
  type?: string | null;
}): CustomerCategoryValue | null {
  if (input.category === null) {
    const type = parseCustomerKind(input.type);
    if (type === "PERSON" || type === "CRAFT") return type;
    return null;
  }
  const category = parseCustomerCategory(input.category);
  if (category) return category;
  const type = parseCustomerKind(input.type);
  if (type === "PERSON" || type === "CRAFT") return type;
  if (type === "LEGAL") return "COMPANY";
  return categoryFromLegacyType(input.type);
}

export function normalizeCustomerIdentity(input: CustomerIdentityInput): NormalizedCustomerIdentity {
  const category = resolveWriteCategory(input);
  const legacyType = parseCustomerKind(input.type);
  if (!category && !legacyType) {
    throw new CustomerIdentityError("Odaberi kategoriju kupca.");
  }
  const type = category ? customerTypeFromCategory(category) : (legacyType as CustomerKind);
  const oib = presentOib(input.oib);
  const street = String(input.street ?? "").trim() || null;
  const postalCode = String(input.postalCode ?? "").trim() || null;
  const city = String(input.city ?? "").trim() || null;
  const shortName = String(input.shortName ?? "").trim() || null;
  const contactPerson = String(input.contactPerson ?? "").trim() || null;
  const phone = String(input.phone ?? "").trim() || null;
  const allowIncomplete = isAllowIncomplete(input.allowIncomplete);
  let email: string | null;
  try {
    email = normalizeEmailList(input.email);
  } catch (error) {
    if (error instanceof EmailListError) throw new CustomerIdentityError(error.message);
    throw error;
  }

  let name = String(input.name ?? "").trim();
  if ((category ?? type) === "PERSON") {
    const firstName = String(input.firstName ?? "").trim();
    const lastName = String(input.lastName ?? "").trim();
    if (firstName || lastName) {
      if (!firstName || !lastName) {
        throw new CustomerIdentityError("Za fizičku osobu obavezni su ime i prezime.");
      }
      name = personDisplayName(firstName, lastName);
    } else if (!hasFirstAndLastName(name)) {
      throw new CustomerIdentityError("Za fizičku osobu obavezni su ime i prezime.");
    }
  } else if (!name) {
    throw new CustomerIdentityError("Naziv je obavezan.");
  }

  if (oib && !isValidCroatianOib(oib)) {
    throw new CustomerIdentityError("OIB nije valjan. Ispravite ga ili uklonite.");
  }

  const completeness = assessCustomerCompleteness({
    customer: {
      category,
      categoryReviewRequired: !category,
      name,
      oib,
      street,
      postalCode,
      city,
    },
  });

  if (!completeness.complete) {
    if (!allowIncomplete) {
      throw new CustomerIdentityError(
        completeness.missing[0] ? `${completeness.missing[0]} je obavezno.` : "Podaci kupca nisu potpuni.",
        completeness.missing,
      );
    }
    const identifiable = Boolean(name) && Boolean(category || input.category === null);
    if (completeness.invalidOib || !identifiable) {
      throw new CustomerIdentityError(
        completeness.invalidOib
          ? "OIB nije valjan. Ispravite ga ili uklonite."
          : "Za nepotpuni unos trebaju kategorija i naziv, odnosno ime i prezime.",
        completeness.missing,
      );
    }
  }

  return {
    type,
    category,
    name,
    shortName,
    oib,
    street,
    postalCode,
    city,
    address: composeAddress(street, postalCode, city),
    contactPerson,
    phone,
    email,
    incomplete: !completeness.complete,
    missing: completeness.missing,
  };
}

export function customerKindLabel(type: string | null | undefined): string {
  if (type === "CRAFT") return "Obrt";
  if (type === "PERSON") return "Fizička osoba";
  return "Tvrtka";
}

export function customerOibLabel(oib: string | null | undefined): string {
  return presentOib(oib) ?? "—";
}

export function customerAddressLabel(address: string | null | undefined): string {
  const value = String(address ?? "").trim();
  return value || "—";
}
