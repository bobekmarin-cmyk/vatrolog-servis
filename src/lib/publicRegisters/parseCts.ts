import { decodeUtf8, iterateCsvRows, requireHeaders } from "@/lib/publicRegisters/csv";
import { emptyToNull, normalizeRegisterOib, normalizeSearchText } from "@/lib/publicRegisters/normalize";
import type { ParsedRegisterDump, ParsedRegisterRecord } from "@/lib/publicRegisters/types";

const REQUIRED = ["OIB", "NAZIV", "STATUS", "UDR_ID", "SJEDISTE", "SKRACENI_NAZIV", "OBLIK_UDRUZIVANJA"];
const FORBIDDEN = ["IME", "PREZIME", "FUNKCIJA", "VRSTA_OSOBE"];

function headerIndex(headers: string[], name: string): number {
  const index = headers.indexOf(name);
  if (index < 0) throw new Error(`CTS: nedostaje stupac ${name}.`);
  return index;
}

export function parseCtsCsv(buffer: Buffer): ParsedRegisterDump {
  const rows = iterateCsvRows(decodeUtf8(buffer), ",");
  const headerRow = rows.next();
  if (headerRow.done) {
    throw new Error("CTS CSV nema zaglavlje.");
  }
  const headers = headerRow.value.map((header) => header.trim());
  requireHeaders(headers, REQUIRED, "CTS");
  if (FORBIDDEN.some((header) => headers.includes(header))) {
    throw new Error("CTS datoteka sadrži osobne stupce i ne smije se uvesti.");
  }

  const idx = {
    oib: headerIndex(headers, "OIB"),
    name: headerIndex(headers, "NAZIV"),
    status: headerIndex(headers, "STATUS"),
    key: headerIndex(headers, "UDR_ID"),
    address: headerIndex(headers, "SJEDISTE"),
    shortName: headerIndex(headers, "SKRACENI_NAZIV"),
    legalForm: headerIndex(headers, "OBLIK_UDRUZIVANJA"),
  };

  const records: ParsedRegisterRecord[] = [];
  const seen = new Set<string>();
  let skippedInactiveRows = 0;
  let invalidOibCount = 0;
  let rowNumber = 1;

  for (const row of rows) {
    rowNumber += 1;
    if (row.length !== headers.length) {
      throw new Error(`CTS redak ${rowNumber} ima ${row.length} stupaca, očekivano ${headers.length}.`);
    }
    const status = (row[idx.status] ?? "").trim().toUpperCase();
    if (status !== "AKTIVAN") {
      skippedInactiveRows += 1;
      continue;
    }
    const key = emptyToNull(row[idx.key]);
    const name = emptyToNull(row[idx.name]);
    if (!key || !name) {
      throw new Error("CTS aktivni redak nema UDR_ID ili NAZIV.");
    }
    if (seen.has(key)) {
      throw new Error(`CTS ponavlja UDR_ID ${key}.`);
    }
    seen.add(key);

    const oib = normalizeRegisterOib(row[idx.oib]);
    if (oib.invalid) invalidOibCount += 1;
    const shortName = emptyToNull(row[idx.shortName]);
    records.push({
      source: "CTS",
      key,
      name,
      shortName,
      oib: oib.oib,
      address: emptyToNull(row[idx.address]),
      postalCode: null,
      city: null,
      legalForm: emptyToNull(row[idx.legalForm]),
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
