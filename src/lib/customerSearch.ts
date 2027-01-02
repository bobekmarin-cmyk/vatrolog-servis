import type { CustomerDTO } from "@/lib/registryLookupClient";
import { isValidCroatianOib } from "@/lib/oib";
import {
  isPickerSearchResponse,
  type PickerSearchResponse,
} from "@/lib/customerPickerContract";
import type { PublicRegisterSearchResponse } from "@/lib/publicRegisterContract";

export type RegistryCandidate = {
  oib: string;
  name: string;
  shortName: string | null;
  address: string;
  city: string | null;
};

export class CustomerSearchError extends Error {}

export function exactCustomerName(customer: { name: string; shortName?: string | null }, term: string) {
  return [customer.name, customer.shortName].some(
    (name) => name?.trim().toLocaleLowerCase("hr") === term.trim().toLocaleLowerCase("hr"),
  );
}

/** Birač šalje samo poslovni naziv. Telefon, e-mail i kontakt ostaju lokalni. */
export function canSearchRegistry(term: string, local: Array<{ name: string; shortName?: string | null }> = []) {
  return term.length >= 3 && term.length <= 100 && /\p{L}/u.test(term)
    && !/[@:/%_*]|\d(?:[\s().+-]*\d){5}/u.test(term)
    && !local.some((item) => exactCustomerName(item, term));
}

async function readJson(url: string, signal: AbortSignal) {
  const response = await fetch(url, { signal, headers: { Accept: "application/json" } });
  const body = await response.json().catch(() => null);
  signal.throwIfAborted();
  return { response, body };
}

async function search(url: string, signal: AbortSignal) {
  const { response, body } = await readJson(url, signal);
  if (response.status === 400 && body?.code === "SEARCH_TOO_BROAD") {
    throw new CustomerSearchError("Previše rezultata. Upiši precizniji naziv ili OIB.");
  }
  if (response.status === 400 && body?.code === "INVALID_NAME") {
    throw new CustomerSearchError("Unesi početak punog naziva tvrtke (3–100 znakova) ili OIB.");
  }
  if (response.status === 429) {
    throw new CustomerSearchError("Dosegnuto je ograničenje Sudskog registra. Pokušaj ponovno za minutu.");
  }
  if (!response.ok || !Array.isArray(body?.items)) throw new Error("Pretraga nije uspjela.");
  return body.items;
}

/** Široka pretraga popisa Kupci. Birač je ne koristi. */
export async function searchCustomers(term: string, signal: AbortSignal): Promise<CustomerDTO[]> {
  const items: CustomerDTO[] = await search(`/api/customers/search?q=${encodeURIComponent(term)}`, signal);
  if (!items.every((item) => item?.id && item.name)) throw new Error("Neispravan popis kupaca.");
  return items;
}

export async function searchPicker(
  query: { q?: string; oib?: string; buildingPage?: number; buildingPageSize?: number },
  signal: AbortSignal,
): Promise<PickerSearchResponse> {
  const params = new URLSearchParams();
  if (query.q) params.set("q", query.q);
  if (query.oib) params.set("oib", query.oib);
  if (query.buildingPage) params.set("buildingPage", String(query.buildingPage));
  if (query.buildingPageSize) params.set("buildingPageSize", String(query.buildingPageSize));
  const { response, body } = await readJson(`/api/customers/picker-search?${params}`, signal);
  if (!response.ok || !isPickerSearchResponse(body)) throw new Error("Ne mogu pretražiti kupce.");
  if (!body.items.every((item) => item?.id && item.name && (item.kind === "customer" || item.kind === "manager"))) {
    throw new Error("Neispravan popis kupaca.");
  }
  return body;
}

export async function searchRegistry(term: string, signal: AbortSignal): Promise<RegistryCandidate[]> {
  const items: RegistryCandidate[] = await search(`/api/customers/registry-search?name=${encodeURIComponent(term)}`, signal);
  if (!items.every((item) => typeof item?.name === "string" && item.name.trim()
    && typeof item.oib === "string" && /^\d{11}$/.test(item.oib) && isValidCroatianOib(item.oib))) {
    throw new Error("Neispravan popis iz Sudskog registra.");
  }
  return items;
}

export async function searchOtherRegisters(term: string, signal: AbortSignal): Promise<PublicRegisterSearchResponse> {
  const { response, body } = await readJson(`/api/customers/public-registers?q=${encodeURIComponent(term)}`, signal);
  if (!response.ok || !Array.isArray(body?.results) || !Array.isArray(body?.sources)) {
    throw new CustomerSearchError(body?.error || "Ostali registri trenutačno nisu dostupni.");
  }
  return body as PublicRegisterSearchResponse;
}
