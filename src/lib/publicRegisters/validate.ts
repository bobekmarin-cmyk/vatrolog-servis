import type { ParsedRegisterDump } from "@/lib/publicRegisters/types";

export type ValidateDumpOptions = {
  minRows: number;
  previousRowCount: number | null;
  maxDropRatio?: number;
};

export function validateParsedDump(dump: ParsedRegisterDump, options: ValidateDumpOptions): void {
  if (dump.records.length < options.minRows) {
    throw new Error(
      `${dump.source}: premalo redaka (${dump.records.length}), očekivano najmanje ${options.minRows}.`,
    );
  }

  const keys = new Set<string>();
  for (const record of dump.records) {
    if (!record.key || !record.name) {
      throw new Error(`${dump.source}: redak bez ključa ili naziva.`);
    }
    if (keys.has(record.key)) {
      throw new Error(`${dump.source}: ponovljeni ključ ${record.key}.`);
    }
    keys.add(record.key);
  }

  if (options.previousRowCount && options.previousRowCount > 0) {
    const maxDropRatio = options.maxDropRatio ?? 0.5;
    if (dump.records.length < options.previousRowCount * maxDropRatio) {
      throw new Error(
        `${dump.source}: nagli pad broja redaka s ${options.previousRowCount} na ${dump.records.length}.`,
      );
    }
  }
}
