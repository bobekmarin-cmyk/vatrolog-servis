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
    status === 502 ||
    status === 503 ||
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
