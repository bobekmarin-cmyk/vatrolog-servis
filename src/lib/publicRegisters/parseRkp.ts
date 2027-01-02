import { RKP_DOWNLOADS } from "@/lib/publicRegisters/catalog";
import { emptyToNull, normalizeRegisterOib, normalizeSearchText } from "@/lib/publicRegisters/normalize";
import type { ParsedRegisterDump, ParsedRegisterRecord } from "@/lib/publicRegisters/types";
import { requireXlsxSheet } from "@/lib/publicRegisters/xlsx";

const REQUIRED = ["RB", "RKP", "Naziv subjekta", "OIB", "Matični broj", "Adresa sjedišta", "Poštanski broj", "Mjesto"];

export type RkpWorkbook = {
  part: number;
  buffer: Buffer;
};

function headerIndex(headers: string[], name: string): number {
  const index = headers.findIndex((header) => header.trim() === name);
  if (index < 0) throw new Error(`RKP: nedostaje stupac ${name}.`);
  return index;
}

export function parseRkpWorkbooks(workbooks: RkpWorkbook[]): ParsedRegisterDump {
  if (workbooks.length !== 4) {
    throw new Error("RKP zahtijeva sve četiri XLSX datoteke.");
  }

  const records: ParsedRegisterRecord[] = [];
  const seen = new Set<string>();
  let invalidOibCount = 0;

  for (const expected of RKP_DOWNLOADS) {
    const workbook = workbooks.find((item) => item.part === expected.part);
    if (!workbook) {
      throw new Error(`RKP nedostaje tablica ${expected.part}.`);
    }
    const rows = requireXlsxSheet(workbook.buffer, "RKP registar");
    if (rows.length < 3) {
      throw new Error(`RKP tablica ${expected.part} nema podataka.`);
    }
    const headers = (rows[1] ?? []).map((header) => header.trim());
    for (const header of REQUIRED) headerIndex(headers, header);

    const idx = Object.fromEntries(REQUIRED.map((header) => [header, headerIndex(headers, header)])) as Record<
      (typeof REQUIRED)[number],
      number
    >;

    for (const row of rows.slice(2)) {
      if (row.every((cell) => !String(cell ?? "").trim())) continue;
      const key = emptyToNull(row[idx.RKP]);
      const name = emptyToNull(row[idx["Naziv subjekta"]]);
      if (!key || !name) {
        throw new Error(`RKP tablica ${expected.part} ima redak bez RKP-a ili naziva.`);
      }
      if (seen.has(key)) {
        throw new Error(`RKP ponavlja ključ ${key}.`);
      }
      seen.add(key);
      const oib = normalizeRegisterOib(row[idx.OIB]);
      if (oib.invalid) invalidOibCount += 1;
      records.push({
        source: "RKP",
        key,
        name,
        shortName: null,
        oib: oib.oib,
        address: emptyToNull(row[idx["Adresa sjedišta"]]),
        postalCode: emptyToNull(row[idx["Poštanski broj"]]),
        city: emptyToNull(row[idx.Mjesto]),
        legalForm: expected.legalForm,
        nameNormalized: normalizeSearchText(name),
        shortNameNormalized: null,
      });
    }
  }

  return {
    source: "RKP",
    records,
    publishedAt: null,
    skippedPersonalRows: 0,
    skippedInactiveRows: 0,
    invalidOibCount,
  };
}
