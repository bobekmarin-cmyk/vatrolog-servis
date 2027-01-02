import { csvObjects, decodeUtf8, parseCsv, requireHeaders } from "@/lib/publicRegisters/csv";
import {
  emptyToNull,
  fingerprintKey,
  normalizeRegisterOib,
  normalizeSearchText,
  parseIsoDate,
} from "@/lib/publicRegisters/normalize";
import type { ParsedRegisterDump, ParsedRegisterRecord } from "@/lib/publicRegisters/types";

const REQUIRED = [
  "Rb.",
  "Naziv tijela",
  "OIB",
  "Adresa",
  "Br. pošte",
  "Grad",
  "Pravni status",
  "Zadnja izmjena",
];

const PERSONAL_HEADERS = ["Ime i prezime službenika", "Tel. službenika", "E-mail. službenika"];

export function parseTjvCsv(buffer: Buffer): ParsedRegisterDump {
  const table = parseCsv(decodeUtf8(buffer), ";");
  requireHeaders(table.headers, REQUIRED, "TJV");
  for (const header of PERSONAL_HEADERS) {
    if (!table.headers.includes(header)) {
      throw new Error(`TJV: očekivani stupac službenika ${header} nedostaje; datoteka nije prepoznata.`);
    }
  }

  const records: ParsedRegisterRecord[] = [];
  const seen = new Set<string>();
  let invalidOibCount = 0;
  let latestChange: Date | null = null;

  for (const row of csvObjects(table)) {
    const name = emptyToNull(row["Naziv tijela"]);
    if (!name) {
      throw new Error("TJV redak nema naziv tijela.");
    }
    const oib = normalizeRegisterOib(row.OIB);
    if (oib.invalid) invalidOibCount += 1;
    const address = emptyToNull(row.Adresa);
    const postalCode = emptyToNull(row["Br. pošte"]);
    const city = emptyToNull(row.Grad);
    const key = fingerprintKey([oib.oib, name, address, postalCode, city]);
    if (seen.has(key)) {
      throw new Error("TJV ima dva retka s istim otiskom identiteta.");
    }
    seen.add(key);

    const changed = parseIsoDate((row["Zadnja izmjena"] ?? "").replace(" ", "T"));
    if (changed && (!latestChange || changed > latestChange)) latestChange = changed;

    records.push({
      source: "TJV",
      key,
      name,
      shortName: null,
      oib: oib.oib,
      address,
      postalCode,
      city,
      legalForm: emptyToNull(row["Pravni status"]),
      nameNormalized: normalizeSearchText(name),
      shortNameNormalized: null,
    });
  }

  return {
    source: "TJV",
    records,
    publishedAt: latestChange,
    skippedPersonalRows: 0,
    skippedInactiveRows: 0,
    invalidOibCount,
  };
}
