/** Klijentski timeout za prijavu: overlay ne smije ostati ako fetch nikad ne stigne. */
export const LOGIN_FETCH_TIMEOUT_MS = 15_000;

export const LOGIN_TIMEOUT_ERROR =
  "Prijava predugo traje. Provjerite vezu i pokušajte ponovno.";
export const LOGIN_NETWORK_ERROR = "Greška u komunikaciji. Pokušajte ponovno.";

export function loginFetchSignal(): AbortSignal {
  return AbortSignal.timeout(LOGIN_FETCH_TIMEOUT_MS);
}

export function loginRequestErrorMessage(err: unknown): string {
  if (err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError")) {
    return LOGIN_TIMEOUT_ERROR;
  }
  return LOGIN_NETWORK_ERROR;
}
