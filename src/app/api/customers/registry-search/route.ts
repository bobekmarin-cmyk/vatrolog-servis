import { NextResponse } from "next/server";
import { apiHandler } from "@/lib/apiHandler";
import { requireActiveSession } from "@/lib/auth";
import { checkRateLimit } from "@/lib/rateLimit";
import { searchCompaniesByNameFromSudreg, SudregError } from "@/lib/sudreg";

function rateLimited(seconds = 60) {
  return NextResponse.json(
    { code: "SUDREG_RATE_LIMITED", error: "Dosegnut je broj upita Sudskom registru. Pokušajte ponovno za minutu." },
    { status: 429, headers: { "Retry-After": String(seconds) } },
  );
}

export const GET = apiHandler(async (req: Request) => {
  const session = await requireActiveSession();
  const limit = await checkRateLimit("sudregSearch", session.companyId, { limit: 10, windowSec: 60 });
  if (limit.blocked) return rateLimited(limit.retryAfterSec);

  const name = new URL(req.url).searchParams.get("name") ?? "";
  try {
    const result = await searchCompaniesByNameFromSudreg(name);
    if ("code" in result) {
      const error = result.code === "SEARCH_TOO_BROAD"
        ? "Pronađeno je previše tvrtki. Unesite precizniji početak naziva ili OIB."
        : "Unesite početak naziva tvrtke (3 do 100 znakova), bez zamjenskih znakova.";
      return NextResponse.json({ code: result.code, error }, { status: 400 });
    }
    return NextResponse.json(result, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    const code = error instanceof SudregError ? error.code : "SUDREG_SERVER_ERROR";
    if (code === "SUDREG_RATE_LIMITED") return rateLimited();
    // A missing detail after an ID match is inconsistent, not an empty search.
    const status = code === "SUDREG_NETWORK_ERROR" || code === "SUDREG_NOT_CONFIGURED" ? 503 : 502;
    return NextResponse.json({
      code: code === "SUBJECT_NOT_FOUND" ? "SUDREG_PARSE_FAILED" : code,
      error: "Podaci iz Sudskog registra trenutačno nisu dostupni. Pokušajte ponovno.",
    }, { status });
  }
});
