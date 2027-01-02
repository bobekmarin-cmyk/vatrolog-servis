import { csvObjects, decodeUtf8, parseCsv, requireHeaders } from "@/lib/publicRegisters/csv";
import { emptyToNull, normalizeRegisterOib, normalizeSearchText } from "@/lib/publicRegisters/normalize";
import type { ParsedRegisterDump, ParsedRegisterRecord } from "@/lib/publicRegisters/types";

const REQUIRED = ["OIB", "NAZIV", "STATUS", "UDR_ID", "SJEDISTE", "SKRACENI_NAZIV", "OBLIK_UDRUZIVANJA"];
const FORBIDDEN = ["IME", "PREZIME", "FUNKCIJA", "VRSTA_OSOBE"];

export function parseCtsCsv(buffer: Buffer): ParsedRegisterDump {
  const table = parseCsv(decodeUtf8(buffer), ",");
  requireHeaders(table.headers, REQUIRED, "CTS");
  if (FORBIDDEN.some((header) => table.headers.includes(header))) {
    throw new Error("CTS datoteka sadrži osobne stupce i ne smije se uvesti.");
  }

  const records: ParsedRegisterRecord[] = [];
  const seen = new Set<string>();
  let skippedInactiveRows = 0;
  let invalidOibCount = 0;

  for (const row of csvObjects(table)) {
    const status = (row.STATUS ?? "").trim().toUpperCase();
    if (status !== "AKTIVAN") {
      skippedInactiveRows += 1;
      continue;
    }
    const key = emptyToNull(row.UDR_ID);
    const name = emptyToNull(row.NAZIV);
    if (!key || !name) {
      throw new Error("CTS aktivni redak nema UDR_ID ili NAZIV.");
    }
    if (seen.has(key)) {
      throw new Error(`CTS ponavlja UDR_ID ${key}.`);
    }
    seen.add(key);

    const oib = normalizeRegisterOib(row.OIB);
    if (oib.invalid) invalidOibCount += 1;
    const shortName = emptyToNull(row.SKRACENI_NAZIV);
    records.push({
      source: "CTS",
      key,
      name,
      shortName,
      oib: oib.oib,
      address: emptyToNull(row.SJEDISTE),
      postalCode: null,
      city: null,
      legalForm: emptyToNull(row.OBLIK_UDRUZIVANJA),
      nameNormalized: normalizeSearchText(name),
      shortNameNormalized: shortName ? normalizeSearchText(shortName) : null,
    });
  }

  return {
    source: "CTS",
    records,
    publishedAt: null,
    skippedPersonalRows: 0,
    skippedInactiveRows,
    invalidOibCount,
  };
}
