import { isValidCroatianOib } from "@/lib/oib";
import { presentOib } from "@/lib/customerIdentity";
import type { CustomerCategoryValue } from "@/lib/customerCategory";

export type CompletenessParty = {
  category?: CustomerCategoryValue | string | null;
  categoryReviewRequired?: boolean | null;
  name?: string | null;
  oib?: string | null;
  street?: string | null;
  postalCode?: string | null;
  city?: string | null;
};

export type CompletenessBuilding = {
  name?: string | null;
  street?: string | null;
  postalCode?: string | null;
  city?: string | null;
  oib?: string | null;
};

export type CompletenessInput = {
  customer: CompletenessParty;
  building?: CompletenessBuilding | null;
  manager?: CompletenessParty | null;
  invoiceTo?: "BUILDING" | "MANAGER" | null;
  forLock?: boolean;
};

export type CompletenessResult = {
  complete: boolean;
  incompleteAllowed: boolean;
  missing: string[];
  invalidOib: boolean;
};

function hasFullAddress(party: { street?: string | null; postalCode?: string | null; city?: string | null }): boolean {
  return Boolean(party.street?.trim() && party.postalCode?.trim() && party.city?.trim());
}

function pushMissing(missing: string[], condition: boolean, label: string) {
  if (!condition) missing.push(label);
}

/** Jedna funkcija za sučelje i poslužitelj. Oznaka se računa iz aktualnih podataka. */
export function assessCustomerCompleteness(input: CompletenessInput): CompletenessResult {
  const missing: string[] = [];
  const customer = input.customer;
  const category = (customer.category ?? null) as CustomerCategoryValue | null;
  const oib = presentOib(customer.oib);
  const invalidOib = Boolean(oib && !isValidCroatianOib(oib));
  if (invalidOib) missing.push("OIB nije valjan");

  if (customer.categoryReviewRequired || !category) {
    missing.push("Potvrđena kategorija");
  }

  if (input.building) {
    pushMissing(missing, Boolean(input.building.name?.trim()), "Naziv zgrade");
    pushMissing(missing, hasFullAddress(input.building), "Puna adresa zgrade");
    const buildingOib = presentOib(input.building.oib);
    if (buildingOib && !isValidCroatianOib(buildingOib)) missing.push("OIB zgrade nije valjan");
    if (!input.manager) missing.push("Upravitelj");
    else {
      pushMissing(missing, Boolean(input.manager.name?.trim()), "Naziv upravitelja");
      pushMissing(missing, hasFullAddress(input.manager), "Puna adresa upravitelja");
      const managerOib = presentOib(input.manager.oib);
      if (!managerOib || !isValidCroatianOib(managerOib)) missing.push("Valjan OIB upravitelja");
    }
    if (input.forLock !== false) {
      pushMissing(missing, input.invoiceTo === "BUILDING" || input.invoiceTo === "MANAGER", "Na koga glasi račun");
    }
  } else if (category === "PERSON") {
    const parts = String(customer.name ?? "").trim().split(/\s+/).filter(Boolean);
    pushMissing(missing, parts.length >= 2, "Ime i prezime");
  } else if (category === "OTHER") {
    pushMissing(missing, Boolean(customer.name?.trim()), "Naziv");
    pushMissing(missing, hasFullAddress(customer), "Puna adresa");
  } else if (category === "COMPANY" || category === "CRAFT" || category === "PUBLIC" || category === "ASSOCIATION" || category === "MANAGER") {
    pushMissing(missing, Boolean(customer.name?.trim()), "Naziv");
    if (!oib) missing.push("OIB");
    else if (!isValidCroatianOib(oib) && !missing.includes("OIB nije valjan")) missing.push("OIB nije valjan");
    pushMissing(missing, hasFullAddress(customer), "Puna adresa");
  } else {
    pushMissing(missing, Boolean(customer.name?.trim()), "Naziv");
  }

  const identifiable = Boolean(customer.name?.trim()) && Boolean(category || input.building);
  return {
    complete: missing.length === 0,
    incompleteAllowed: identifiable && !invalidOib,
    missing,
    invalidOib,
  };
}

export function invoiceBuyerOib(input: {
  invoiceTo: "BUILDING" | "MANAGER" | null | undefined;
  buildingOib?: string | null;
  managerOib?: string | null;
}): string | null {
  if (input.invoiceTo === "BUILDING") return presentOib(input.buildingOib);
  if (input.invoiceTo === "MANAGER") return presentOib(input.managerOib);
  return null;
}

/** Izrada računa na zgradu bez OIB-a ostaje blokirana. Nikad ne posuditi OIB upravitelja. */
export function invoiceIssueBlockedReason(input: {
  invoiceTo: "BUILDING" | "MANAGER" | null | undefined;
  buildingOib?: string | null;
  managerOib?: string | null;
}): string | null {
  if (!input.invoiceTo) return "Potvrdite na koga glasi račun.";
  const oib = invoiceBuyerOib(input);
  if (!oib) {
    if (input.invoiceTo === "BUILDING") {
      return "Zgrada nema OIB. Izrada računa na zgradu ostaje blokirana dok pružatelj nije potvrđen.";
    }
    return "Kupac nema OIB — račun se ne može izdati.";
  }
  return null;
}
