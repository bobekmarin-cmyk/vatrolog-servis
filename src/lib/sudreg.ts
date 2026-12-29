import { z } from "zod";
import { checkRateLimit } from "@/lib/rateLimit";
import { oibSchema } from "@/schemas/common";

// Sudreg v3: https://sudreg-data.gov.hr/api/javni/dokumentacija/open_api
// The public v3 path has no version segment. Never forward credentials on redirects.
const TOKEN_URL = "https://sudreg-data.gov.hr/api/oauth/token";
const DETAILS_URL = "https://sudreg-data.gov.hr/api/javni/detalji_subjekta";
const SUBJECTS_URL = "https://sudreg-data.gov.hr/api/javni/subjekti";
const MAX_MATCHES = 3;

export type SudregErrorCode =
  | "INVALID_OIB"
  | "SUBJECT_NOT_FOUND"
  | "SUDREG_NOT_CONFIGURED"
  | "SUDREG_UNAUTHORIZED"
  | "SUDREG_RATE_LIMITED"
  | "SUDREG_NETWORK_ERROR"
  | "SUDREG_SERVER_ERROR"
  | "SUDREG_BAD_REQUEST"
  | "SUDREG_PARSE_FAILED";

export class SudregError extends Error {
  constructor(readonly code: SudregErrorCode) {
    super(code);
  }
}

export type SudregCompanyData = {
  oib: string;
  name: string;
  shortName: string | null;
  street: string | null;
  postalCode: string | null;
  city: string | null;
  address: string;
  email: string | null;
};

let cachedToken: { value: string; expiresAt: number } | null = null;

async function requestJson(url: URL, init: RequestInit): Promise<unknown> {
  const isToken = url.href === TOKEN_URL;
  try {
    const response = await fetch(url, {
      ...init,
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    if (response.status === 401 || response.status === 403) {
      cachedToken = null;
      throw new SudregError("SUDREG_UNAUTHORIZED");
    }
    if (response.status === 429) throw new SudregError("SUDREG_RATE_LIMITED");
    if (response.status === 400) {
      const body: unknown = await response.json();
      if (isToken && z.object({ error: z.literal("invalid_client") }).safeParse(body).success) {
        throw new SudregError("SUDREG_UNAUTHORIZED");
      }
      // The v3 guide returns one object; the OpenAPI example wraps it in an array.
      const error = Array.isArray(body) && body.length === 1 ? body[0] : body;
      if (!isToken && z.object({ error_code: z.literal(505) }).safeParse(error).success) {
        throw new SudregError("SUBJECT_NOT_FOUND");
      }
      throw new SudregError("SUDREG_BAD_REQUEST");
    }
    if (!response.ok) throw new SudregError("SUDREG_SERVER_ERROR");
    return await response.json();
  } catch (error) {
    if (error instanceof SudregError) throw error;
    // Do not propagate the response body or request headers in errors/logs.
    throw new SudregError(error instanceof SyntaxError ? "SUDREG_PARSE_FAILED" : "SUDREG_NETWORK_ERROR");
  }
}

const tokenSchema = z.object({
  access_token: z.string().trim().min(1),
  expires_in: z.number().positive().optional(),
});

async function getAccessToken(): Promise<string> {
  const now = Date.now();
  if (cachedToken && cachedToken.expiresAt - 15_000 > now) return cachedToken.value;

  const clientId = process.env.SUDREG_CLIENT_ID?.trim();
  const clientSecret = process.env.SUDREG_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) throw new SudregError("SUDREG_NOT_CONFIGURED");

  const basic = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
  const raw = await requestJson(new URL(TOKEN_URL), {
    method: "POST",
    headers: {
      Authorization: `Basic ${basic}`,
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body: "grant_type=client_credentials",
  });
  const token = tokenSchema.safeParse(raw);
  if (!token.success) throw new SudregError("SUDREG_PARSE_FAILED");
  const { access_token: value, expires_in } = token.data;
  cachedToken = expires_in ? { value, expiresAt: now + expires_in * 1000 } : null;
  return value;
}

const text = z.string().trim().nullish();
const numberOrText = z.union([z.number(), z.string()]).transform(String).pipe(z.string().trim()).nullish();
const subjectSchema = z.object({
  potpuni_oib: z.string().regex(/^\d{11}$/).nullish(),
  oib: z.number().int().nonnegative().nullish(),
  tvrtka: z.object({ ime: z.string().trim().min(1) }),
  skracena_tvrtka: z.object({ ime: text }).nullish(),
  sjediste: z.object({
    ulica: text,
    kucni_broj: numberOrText,
    kucni_podbroj: text,
    postanski_broj: numberOrText,
    naziv_naselja: text,
    naselje_van_sifrarnika: text,
    naziv_opcine: text,
  }),
  email_adrese: z.array(z.object({ adresa: text })).nullish(),
});

function parseCompanyData(raw: unknown, oib: string): SudregCompanyData {
  const result = subjectSchema.safeParse(raw);
  if (!result.success) throw new SudregError("SUDREG_PARSE_FAILED");
  const subject = result.data;
  if (
    (subject.potpuni_oib == null && subject.oib == null) ||
    (subject.potpuni_oib != null && subject.potpuni_oib !== oib) ||
    (subject.oib != null && subject.oib !== Number(oib))
  ) {
    throw new SudregError("SUDREG_PARSE_FAILED");
  }

  const seat = subject.sjediste;
  const street = [seat.ulica, seat.kucni_broj, seat.kucni_podbroj].filter(Boolean).join(" ") || null;
  const city = seat.naziv_naselja || seat.naselje_van_sifrarnika || seat.naziv_opcine || null;
  const postalCode = seat.postanski_broj || null;
  const cityLine = [postalCode, city].filter(Boolean).join(" ");
  const address = [street, cityLine].filter(Boolean).join(", ");
  if (!address) throw new SudregError("SUDREG_PARSE_FAILED");

  return {
    oib,
    name: subject.tvrtka.ime,
    shortName: subject.skracena_tvrtka?.ime || null,
    street,
    postalCode,
    city,
    address,
    email: subject.email_adrese?.find((row) => row.adresa)?.adresa ?? null,
  };
}

function requestRegistry(url: URL, accessToken: string) {
  return requestJson(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: "application/json",
      "Content-Type": "application/json",
    },
  });
}

async function requestCompany(oib: string): Promise<SudregCompanyData> {
  const accessToken = await getAccessToken();
  // Sudreg v3 developer guide, p. 20: six public detail requests per minute
  // across the credentials, including direct OIB lookups and name searches.
  const quota = await checkRateLimit("sudregDetails", "public", { limit: 6, windowSec: 60 });
  if (quota.blocked) throw new SudregError("SUDREG_RATE_LIMITED");
  const url = new URL(DETAILS_URL);
  url.searchParams.set("tip_identifikatora", "oib");
  url.searchParams.set("identifikator", oib);
  url.searchParams.set("no_data_error", "1");
  const raw = await requestRegistry(url, accessToken);
  return parseCompanyData(raw, oib);
}

// Only validated public Sudreg data, never tenant/customer records. Reuse
// the selected candidate on the subsequent OIB call without spending quota.
const recent = new Map<string, { data: SudregCompanyData; expiresAt: number }>();
const pending = new Map<string, Promise<SudregCompanyData>>();

export async function fetchCompanyByOibFromSudreg(inputOib: string): Promise<SudregCompanyData> {
  const parsed = oibSchema.safeParse(inputOib);
  if (!parsed.success) throw new SudregError("INVALID_OIB");
  const oib = parsed.data;
  const now = Date.now();
  for (const [key, entry] of recent) {
    if (entry.expiresAt <= now) recent.delete(key);
  }
  const hit = recent.get(oib);
  if (hit) return { ...hit.data };

  let request = pending.get(oib);
  if (!request) {
    request = requestCompany(oib).then((data) => {
      recent.set(oib, { data, expiresAt: Date.now() + 60_000 });
      return data;
    }).finally(() => pending.delete(oib));
    pending.set(oib, request);
  }
  return { ...(await request) };
}

const searchName = z.string().trim().min(3).max(100)
  .regex(/^[\p{L}\p{M}\p{N} .,'’"&()+/-]+$/u)
  .regex(/[\p{L}\p{N}]/u);
const matches = z.array(z.object({
  status: z.literal(1),
  oib: z.number().int().positive().transform((value) => String(value).padStart(11, "0")).pipe(oibSchema),
}));

type SearchItem = Pick<SudregCompanyData, "oib" | "name" | "shortName" | "address" | "city">;

export async function searchCompaniesByNameFromSudreg(input: string): Promise<
  { items: SearchItem[] } | { code: "INVALID_NAME" | "SEARCH_TOO_BROAD" }
> {
  const name = searchName.safeParse(input);
  if (!name.success) return { code: "INVALID_NAME" };

  // v3.0.4 /subjekti matches the full registered name. Only the server
  // supplies the trailing wildcard; fetch one extra ID to detect broad queries.
  const url = new URL(SUBJECTS_URL);
  url.searchParams.set("tvrtka_naziv", `${name.data}%`);
  url.searchParams.set("only_active", "1");
  url.searchParams.set("limit", String(MAX_MATCHES + 1));
  url.searchParams.set("no_data_error", "1");
  const token = await getAccessToken();
  let raw: unknown;
  try {
    raw = await requestRegistry(url, token);
  } catch (error) {
    if (error instanceof SudregError && error.code === "SUBJECT_NOT_FOUND") return { items: [] };
    throw error;
  }
  if (Array.isArray(raw) && raw.length > MAX_MATCHES) return { code: "SEARCH_TOO_BROAD" };
  const result = matches.safeParse(raw);
  if (!result.success) throw new SudregError("SUDREG_PARSE_FAILED");

  // /subjekti has no company names. Resolve only this small shortlist,
  // stopping on the first failure instead of returning misleading partial data.
  const items: SearchItem[] = [];
  for (const oib of new Set(result.data.map((row) => row.oib))) {
    const company = await fetchCompanyByOibFromSudreg(oib);
    items.push({
      oib,
      name: company.name,
      shortName: company.shortName,
      address: company.address,
      city: company.city,
    });
  }
  return { items };
}
