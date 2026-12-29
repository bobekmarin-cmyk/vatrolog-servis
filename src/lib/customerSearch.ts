import type { CustomerDTO } from "@/lib/registryLookupClient";
import { isValidCroatianOib } from "@/lib/oib";

export type RegistryCandidate = {
  oib: string;
  name: string;
  shortName: string | null;
  address: string;
  city: string | null;
};

export class CustomerSearchError extends Error {}

export function exactCustomerName(customer: CustomerDTO, term: string) {
  return [customer.name, customer.shortName].some(
    (name) => name?.trim().toLocaleLowerCase("hr") === term.trim().toLocaleLowerCase("hr"),
  );
}

/** The local field also accepts phone numbers and contacts. Only send business names on request. */
export function canSearchRegistry(term: string, local: CustomerDTO[]) {
  return term.length >= 3 && term.length <= 100 && /\p{L}/u.test(term)
    && !/[@:/%_*]|\d(?:[\s().+-]*\d){5}/u.test(term)
    && !local.some((item) => exactCustomerName(item, term)
      || item.contactPerson?.toLocaleLowerCase("hr").includes(term.toLocaleLowerCase("hr")));
}

async function search(url: string, signal: AbortSignal) {
  const response = await fetch(url, { signal, headers: { Accept: "application/json" } });
  const body = await response.json().catch(() => null);
  signal.throwIfAborted();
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

export async function searchCustomers(term: string, signal: AbortSignal): Promise<CustomerDTO[]> {
  const items: CustomerDTO[] = await search(`/api/customers/search?q=${encodeURIComponent(term)}`, signal);
  if (!items.every((item) => item?.id && item.name)) throw new Error("Neispravan popis kupaca.");
  return items;
}

export async function searchRegistry(term: string, signal: AbortSignal): Promise<RegistryCandidate[]> {
  const items: RegistryCandidate[] = await search(`/api/customers/registry-search?name=${encodeURIComponent(term)}`, signal);
  if (!items.every((item) => typeof item?.name === "string" && item.name.trim()
    && typeof item.oib === "string" && /^\d{11}$/.test(item.oib) && isValidCroatianOib(item.oib))) {
    throw new Error("Neispravan popis iz Sudskog registra.");
  }
  return items;
}
