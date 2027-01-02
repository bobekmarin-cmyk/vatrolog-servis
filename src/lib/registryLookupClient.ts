import { isValidCroatianOib } from "@/lib/oib";

export type CustomerDTO = {
  id: string;
  name: string;
  shortName?: string | null;
  oib: string | null;
  address: string | null;
  contactPerson: string | null;
  phone: string | null;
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
  | { kind: "existing"; customer: CustomerDTO; matches: CustomerDTO[] };

/** Only a confirmed free OIB may proceed to the external registry. */
export async function lookupCustomer(
  oib: string,
  mode: "create" | "edit",
  signal: AbortSignal,
): Promise<CustomerLookupResult> {
  if (!/^\d{11}$/.test(oib) || !isValidCroatianOib(oib)) {
    return { kind: "error", code: "INVALID_OIB", error: "Kontrolna znamenka OIB-a nije valjana.", retryable: false };
  }

  const options = { signal, headers: { Accept: "application/json" } };
  if (mode === "create") {
    const res = await fetch(`/api/customers/oib-availability?oib=${oib}`, options);
    const body = await res.json().catch(() => null);
    signal.throwIfAborted();
    const matches = Array.isArray(body?.matches)
      ? (body.matches as CustomerDTO[]).filter((item) => item?.id && item.oib === oib)
      : [];
    const customer = matches[0] ?? body?.existingCustomer;
    if (res.ok && (matches.length > 0 || (body?.available === false && customer?.id && customer.oib === oib))) {
      const list = matches.length > 0 ? matches : [customer as CustomerDTO];
      return { kind: "existing", customer: list[0], matches: list };
    }
    if (!res.ok || body?.available !== true || customer) {
      return { kind: "error", code: null, error: body?.error || "Ne mogu provjeriti OIB.", retryable: true };
    }
  }

  const res = await fetch(`/api/customers/registry-lookup?oib=${oib}`, options);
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
