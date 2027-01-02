import { csvObjects, decodeUtf16Le, parseUnquotedDelimited, requireHeaders } from "@/lib/publicRegisters/csv";
import { emptyToNull, normalizeRegisterOib, normalizeSearchText } from "@/lib/publicRegisters/normalize";
import type { ParsedRegisterDump, ParsedRegisterRecord } from "@/lib/publicRegisters/types";
import { extractZipFile } from "@/lib/publicRegisters/zip";

const REQUIRED = [
  "01. RNO broj",
  "03. Datum brisanja iz registra",
  "05. Naziv neprofitne organizacije",
  "06. Skraćeni naziv neprofitne organizacije",
  "07. OIB",
  "09. Pravno ustrojbeni oblik",
  "13. Adresa sjedišta",
  "14. Poštanski broj",
  "15. Mjesto",
];

const PERSONAL_HEADERS = ["19. Osoba za kontakt", "25. Ime i prezime", "26. Ime i prezime"];

export function extractRnoOrganizationFile(zipBuffer: Buffer): Buffer {
  const extracted = extractZipFile(zipBuffer, (name) => {
    const normalized = name.replace(/\\/g, "/").toLowerCase();
    return normalized.endsWith("organizacija.txt");
  });
  return extracted.data;
}

export function parseRnoOrganizationTxt(buffer: Buffer): ParsedRegisterDump {
  const table = parseUnquotedDelimited(decodeUtf16Le(buffer), "$");
  requireHeaders(table.headers, REQUIRED, "RNO");
  for (const header of PERSONAL_HEADERS) {
    if (!table.headers.includes(header)) {
      throw new Error(`RNO: očekivani osobni stupac ${header} nedostaje; datoteka nije prepoznata.`);
    }
  }

  const records: ParsedRegisterRecord[] = [];
  const seen = new Set<string>();
  let skippedPersonalRows = 0;
  let skippedInactiveRows = 0;
  let invalidOibCount = 0;

  for (const row of csvObjects(table)) {
    const deletedAt = emptyToNull(row["03. Datum brisanja iz registra"]);
    if (deletedAt) {
      skippedInactiveRows += 1;
      continue;
    }
    const legalForm = emptyToNull(row["09. Pravno ustrojbeni oblik"]);
    if (legalForm && normalizeSearchText(legalForm) === "fizicka osoba") {
      skippedPersonalRows += 1;
      continue;
    }

    const key = emptyToNull(row["01. RNO broj"]);
    const name = emptyToNull(row["05. Naziv neprofitne organizacije"]);
    if (!key || !name) {
      throw new Error("RNO redak nema RNO broj ili naziv.");
    }
    if (seen.has(key)) {
      throw new Error(`RNO ponavlja broj ${key}.`);
    }
    seen.add(key);

    const oib = normalizeRegisterOib(row["07. OIB"]);
    if (oib.invalid) invalidOibCount += 1;
    const shortName = emptyToNull(row["06. Skraćeni naziv neprofitne organizacije"]);
    records.push({
      source: "RNO",
      key,
      name,
      shortName,
      oib: oib.oib,
      address: emptyToNull(row["13. Adresa sjedišta"]),
      postalCode: emptyToNull(row["14. Poštanski broj"]),
      city: emptyToNull(row["15. Mjesto"]),
      legalForm,
      nameNormalized: normalizeSearchText(name),
      shortNameNormalized: shortName ? normalizeSearchText(shortName) : null,
    });
  }

  return {
    source: "RNO",
    records,
    publishedAt: null,
    skippedPersonalRows,
    skippedInactiveRows,
    invalidOibCount,
  };
}

export function parseRnoZip(buffer: Buffer): ParsedRegisterDump {
  return parseRnoOrganizationTxt(extractRnoOrganizationFile(buffer));
}
