import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { fetchCompanyByOibFromSudreg, SudregError, type SudregErrorCode } from "@/lib/sudreg";

const failures: Record<SudregErrorCode | "UNAUTHENTICATED", [number, string]> = {
  UNAUTHENTICATED: [401, "Niste prijavljeni."],
  INVALID_OIB: [400, "OIB nije valjan."],
  SUBJECT_NOT_FOUND: [404, "Subjekt nije pronađen u Sudskom registru."],
  SUDREG_NOT_CONFIGURED: [503, "Pristup Sudskom registru nije konfiguriran na poslužitelju."],
  SUDREG_UNAUTHORIZED: [502, "Sudski registar odbio je autorizaciju poslužitelja."],
  SUDREG_RATE_LIMITED: [429, "Dosegnut je broj upita Sudskom registru. Pokušajte ponovno za minutu."],
  SUDREG_NETWORK_ERROR: [503, "Ne mogu se povezati sa Sudskim registrom. Pokušajte ponovno."],
  SUDREG_SERVER_ERROR: [502, "Sudski registar trenutačno nije dostupan. Pokušajte ponovno."],
  SUDREG_BAD_REQUEST: [502, "Sudski registar odbio je zahtjev za dohvat podataka."],
  SUDREG_PARSE_FAILED: [502, "Podaci iz Sudskog registra nisu u očekivanom obliku."],
};

function failure(code: keyof typeof failures) {
  const [status, error] = failures[code];
  return NextResponse.json({ code, error }, { status });
}

export async function GET(req: Request) {
  const session = await getSession();
  if (!session) return failure("UNAUTHENTICATED");

  const oib = new URL(req.url).searchParams.get("oib") ?? "";
  try {
    const company = await fetchCompanyByOibFromSudreg(oib);
    return NextResponse.json(company);
  } catch (error) {
    return failure(error instanceof SudregError ? error.code : "SUDREG_SERVER_ERROR");
  }
}
