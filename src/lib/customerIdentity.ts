import { EmailListError, normalizeEmailList } from "@/lib/emailAddresses";
import { isValidCroatianOib } from "@/lib/oib";

export type CustomerKind = "LEGAL" | "CRAFT" | "PERSON";

export type CustomerIdentityInput = {
  type: CustomerKind;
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
};

export type NormalizedCustomerIdentity = {
  type: CustomerKind;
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
};

export class CustomerIdentityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CustomerIdentityError";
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

export function normalizeCustomerIdentity(input: CustomerIdentityInput): NormalizedCustomerIdentity {
  const type = input.type;
  const oib = presentOib(input.oib);
  const street = String(input.street ?? "").trim() || null;
  const postalCode = String(input.postalCode ?? "").trim() || null;
  const city = String(input.city ?? "").trim() || null;
  const shortName = String(input.shortName ?? "").trim() || null;
  const contactPerson = String(input.contactPerson ?? "").trim() || null;
  const phone = String(input.phone ?? "").trim() || null;
  let email: string | null;
  try {
    email = normalizeEmailList(input.email);
  } catch (error) {
    if (error instanceof EmailListError) throw new CustomerIdentityError(error.message);
    throw error;
  }

  let name = String(input.name ?? "").trim();
  if (type === "PERSON") {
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

  if (type === "LEGAL" || type === "CRAFT") {
    if (!oib) {
      throw new CustomerIdentityError("OIB je obavezan.");
    }
    if (!isValidCroatianOib(oib)) {
      throw new CustomerIdentityError("OIB nije valjan.");
    }
    if (!street || !city) {
      throw new CustomerIdentityError("Ulica i broj te grad su obavezni.");
    }
    if (type === "CRAFT" && !postalCode) {
      throw new CustomerIdentityError("Poštanski broj obrta je obavezan.");
    }
  }

  if (type === "PERSON" && oib && !isValidCroatianOib(oib)) {
    throw new CustomerIdentityError("OIB nije valjan.");
  }

  const address = composeAddress(street, postalCode, city);
  if ((type === "LEGAL" || type === "CRAFT") && !address) {
    throw new CustomerIdentityError("Adresa je obavezna.");
  }

  return {
    type,
    name,
    shortName,
    oib,
    street,
    postalCode,
    city,
    address,
    contactPerson,
    phone,
    email,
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
