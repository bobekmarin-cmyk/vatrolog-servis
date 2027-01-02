import { isValidCroatianOib } from "@/lib/oib";

export type CustomerDTO = {
  id: string;
  name: string;
  shortName?: string | null;
  oib: string | null;
  address: string | null;
  contactPerson?: string | null;
  phone?: string | null;
  city?: string | null;
  category?: string | null;
  categoryReviewRequired?: boolean;
  kind?: "customer" | "manager";
  buildingId?: string | null;
  buildingName?: string | null;
  buildingAddress?: string | null;
  buildingCity?: string | null;
  buildingOib?: string | null;
  invoiceTo?: "BUILDING" | "MANAGER" | null;
};

export type RegistryLookupSuccess = {
  oib: string;
  name: string;
  shortName: string | null;
  street: string | null;
  postalCode: string | null;
  city: string | null;
  address: string;
  email: string | null;
};

export type RegistryLookupFailure = {
  code?: string;
  error?: string;
};

export type RegistryLookupResult =
  | { kind: "found"; data: RegistryLookupSuccess }
  | { kind: "not_found"; error: string }
  | { kind: "error"; code: string | null; error: string; retryable: boolean };

export type CustomerLookupResult =
  | RegistryLookupResult
  | {
    kind: "existing";
    customer: CustomerDTO;
    customers: CustomerDTO[];
    buildingGroups: import("@/lib/customerPickerContract").PickerBuildingGroup[];
  };

function asCustomerDto(item: {
  id?: string;
  name?: string;
  shortName?: string | null;
  oib?: string | null;
  address?: string | null;
  contactPerson?: string | null;
  phone?: string | null;
  city?: string | null;
  category?: string | null;
  categoryReviewRequired?: boolean;
  kind?: "customer" | "manager";
}): CustomerDTO | null {
  if (!item?.id || !item.name) return null;
  return {
    id: item.id,
    name: item.name,
    shortName: item.shortName ?? null,
    oib: item.oib ?? null,
    address: item.address ?? null,
    contactPerson: item.contactPerson ?? null,
    phone: item.phone ?? null,
    city: item.city ?? null,
    category: item.category ?? null,
    categoryReviewRequired: item.categoryReviewRequired,
    kind: item.kind,
  };
}

/** Samo potvrđeno slobodan OIB smije u vanjski registar. Fizička osoba ostaje lokalna. */
export async function lookupCustomer(
  oib: string,
  mode: "create" | "edit",
  signal: AbortSignal,
  options?: { person?: boolean },
): Promise<CustomerLookupResult> {
  if (!/^\d{11}$/.test(oib) || !isValidCroatianOib(oib)) {
    return { kind: "error", code: "INVALID_OIB", error: "Kontrolna znamenka OIB-a nije valjana.", retryable: false };
  }

  const fetchOptions = { signal, headers: { Accept: "application/json" } };
  if (mode === "create" || options?.person) {
    const res = await fetch(`/api/customers/oib-availability?oib=${oib}`, fetchOptions);
    const body = await res.json().catch(() => null);
    signal.throwIfAborted();
    const customers = (Array.isArray(body?.existingCustomers) ? body.existingCustomers : [])
      .map(asCustomerDto)
      .filter((item: CustomerDTO | null): item is CustomerDTO => Boolean(item));
    const fallback = asCustomerDto(body?.existingCustomer);
    if (fallback && fallback.oib === oib && !customers.some((item: CustomerDTO) => item.id === fallback.id)) {
      customers.unshift(fallback);
    }
    const buildingGroups = Array.isArray(body?.buildingGroups) ? body.buildingGroups : [];
    if (res.ok && body?.available === false && (customers.length > 0 || buildingGroups.length > 0)) {
      const customer = customers[0] ?? {
        id: buildingGroups[0].managerId,
        name: buildingGroups[0].managerName,
        oib: buildingGroups[0].managerOib,
        address: null,
      };
      return { kind: "existing", customer, customers, buildingGroups };
    }
    if (options?.person) {
      if (!res.ok) {
        return { kind: "error", code: null, error: body?.error || "Ne mogu provjeriti OIB.", retryable: true };
      }
      return { kind: "not_found", error: "Nema lokalnog kupca s tim OIB-om." };
    }
    if (!res.ok || body?.available !== true || customers.length > 0) {
      return { kind: "error", code: null, error: body?.error || "Ne mogu provjeriti OIB.", retryable: true };
    }
  }

  if (options?.person) {
    return { kind: "not_found", error: "Nema lokalnog kupca s tim OIB-om." };
  }

  const res = await fetch(`/api/customers/registry-lookup?oib=${oib}`, fetchOptions);
  const result = interpretRegistryLookup(res.status, await res.json().catch(() => null));
  if (result.kind === "found" && result.data.oib !== oib) {
    return { kind: "error", code: null, error: "Registar je vratio drugi OIB.", retryable: true };
  }
  return result;
}

export type RegistryDraftFields = {
  name: string;
  shortName: string;
  street: string;
  postalCode: string;
  city: string;
  email: string;
};

function filled(value: string | null | undefined): string | null {
  const text = String(value ?? "").trim();
  return text ? text : null;
}

/** Samo HTTP 404 uz code SUBJECT_NOT_FOUND je konačan negativan rezultat. */
export function interpretRegistryLookup(
  status: number,
  payload: unknown,
): RegistryLookupResult {
  const body = (payload ?? {}) as RegistryLookupFailure & Partial<RegistryLookupSuccess>;

  if (status === 200 && body.name && body.oib) {
    return {
      kind: "found",
      data: {
        oib: String(body.oib),
        name: String(body.name),
        shortName: filled(body.shortName),
        street: filled(body.street),
        postalCode: filled(body.postalCode),
        city: filled(body.city),
        address: String(body.address ?? ""),
        email: filled(body.email),
      },
    };
  }

  if (status === 404 && body.code === "SUBJECT_NOT_FOUND") {
    return {
      kind: "not_found",
      error: body.error ?? "Subjekt nije pronađen u Sudskom registru.",
    };
  }

  const code = typeof body.code === "string" ? body.code : null;
  const retryable =
    status === 401 ||
    status === 429 ||
    status >= 500 ||
    status === 200 ||
    code === "UNAUTHENTICATED" ||
    code === "SUDREG_RATE_LIMITED" ||
    code === "SUDREG_NETWORK_ERROR" ||
    code === "SUDREG_SERVER_ERROR" ||
    code === "SUDREG_PARSE_FAILED" ||
    code === "SUDREG_BAD_REQUEST" ||
    code === "SUDREG_UNAUTHORIZED" ||
    code === "SUDREG_NOT_CONFIGURED";

  return {
    kind: "error",
    code,
    error: body.error ?? "Dohvat iz Sudskog registra nije uspio.",
    retryable,
  };
}

/**
 * Upisuje samo polja koja je registar stvarno vratio.
 * Poštanski broj i ostala već upisana polja ostaju ako u odgovoru nedostaju.
 */
export function mergeRegistryLookupIntoDraft(
  current: RegistryDraftFields,
  data: RegistryLookupSuccess,
): RegistryDraftFields {
  return {
    name: filled(data.name) ?? current.name,
    shortName: filled(data.shortName) ?? current.shortName,
    street: filled(data.street) ?? current.street,
    postalCode: filled(data.postalCode) ?? current.postalCode,
    city: filled(data.city) ?? current.city,
    email: filled(data.email) ?? current.email,
  };
}
