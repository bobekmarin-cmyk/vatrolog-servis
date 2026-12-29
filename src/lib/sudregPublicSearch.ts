/** Official public court-register search (Sudski registar). */
export const SUDREG_PUBLIC_SEARCH_URL =
  "https://sudreg.pravosudje.hr/ords/r/esudreg/public/pretraga-subjekata";

/**
 * Public search URL. When OIB has 11 digits, APEX prefills P1_OIB via `p1_oib`.
 * `clear=RP` resets leftover session items so a previous search does not stick.
 */
export function sudregPublicSearchUrl(oib?: string | null): string {
  const digits = String(oib ?? "").replace(/\D/g, "");
  const url = new URL(SUDREG_PUBLIC_SEARCH_URL);
  url.searchParams.set("clear", "RP");
  if (digits.length === 11) {
    url.searchParams.set("p1_oib", digits);
  }
  return url.toString();
}
