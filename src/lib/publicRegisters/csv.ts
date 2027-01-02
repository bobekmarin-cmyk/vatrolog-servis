export type CsvTable = {
  headers: string[];
  rows: string[][];
};

function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

export function* iterateCsvRows(text: string, delimiter: string): Generator<string[]> {
  const source = stripBom(text);
  const length = source.length;
  let index = 0;

  while (index < length) {
    const row: string[] = [];
    while (index <= length) {
      let value = "";
      if (source[index] === '"') {
        index += 1;
        const start = index;
        let escaped = false;
        while (index < length) {
          if (source[index] === '"') {
            if (source[index + 1] === '"') {
              escaped = true;
              index += 2;
              continue;
            }
            break;
          }
          index += 1;
        }
        if (index >= length && source[length - 1] !== '"') {
          throw new Error("CSV završava unutar navodnika.");
        }
        value = escaped ? source.slice(start, index).replace(/""/g, '"') : source.slice(start, index);
        if (source[index] === '"') index += 1;
      } else {
        const start = index;
        while (
          index < length &&
          source[index] !== delimiter &&
          source[index] !== "\n" &&
          source[index] !== "\r"
        ) {
          index += 1;
        }
        value = source.slice(start, index);
      }
      row.push(value);
      if (source[index] === delimiter) {
        index += 1;
        continue;
      }
      if (source[index] === "\r") index += 1;
      if (source[index] === "\n") index += 1;
      break;
    }
    if (row.some((cell) => cell.trim().length > 0)) yield row;
  }
}

export function parseCsv(text: string, delimiter: string): CsvTable {
  const rows = [...iterateCsvRows(text, delimiter)];
  if (rows.length === 0) {
    throw new Error("CSV nema zaglavlje.");
  }
  const headers = rows[0].map((header) => header.trim());
  return { headers, rows: rows.slice(1) };
}

/** Split on delimiter without CSV quoting. Needed for RNO `$` files where quotes are data. */
export function parseUnquotedDelimited(text: string, delimiter: string): CsvTable {
  const source = stripBom(text).replace(/^\uFEFF/, "");
  const lines = source.split(/\r?\n/).filter((line) => line.trim().length > 0);
  if (lines.length === 0) {
    throw new Error("Datoteka nema zaglavlje.");
  }
  const headers = lines[0].split(delimiter).map((header) => header.trim());
  const rows = lines.slice(1).map((line) => line.split(delimiter));
  return { headers, rows };
}

export function csvObjects(table: CsvTable): Record<string, string>[] {
  return table.rows.map((row, index) => {
    if (row.length !== table.headers.length) {
      throw new Error(`CSV redak ${index + 2} ima ${row.length} stupaca, očekivano ${table.headers.length}.`);
    }
    const record: Record<string, string> = {};
    table.headers.forEach((header, headerIndex) => {
      record[header] = row[headerIndex] ?? "";
    });
    return record;
  });
}

export function requireHeaders(headers: string[], required: string[], source: string): void {
  const missing = required.filter((header) => !headers.includes(header));
  if (missing.length > 0) {
    throw new Error(`${source}: nedostaju stupci ${missing.join(", ")}.`);
  }
}

export function decodeUtf8(buffer: Buffer): string {
  return buffer.toString("utf8");
}

export function decodeUtf16Le(buffer: Buffer): string {
  const start = buffer.length >= 2 && buffer[0] === 0xff && buffer[1] === 0xfe ? 2 : 0;
  return buffer.subarray(start).toString("utf16le");
}
