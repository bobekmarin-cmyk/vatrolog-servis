export type CsvTable = {
  headers: string[];
  rows: string[][];
};

function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

export function parseCsv(text: string, delimiter: string): CsvTable {
  const source = stripBom(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    if (inQuotes) {
      if (char === '"') {
        if (source[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
      continue;
    }

    if (char === '"') {
      inQuotes = true;
      continue;
    }
    if (char === delimiter) {
      row.push(field);
      field = "";
      continue;
    }
    if (char === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
      continue;
    }
    if (char === "\r") {
      continue;
    }
    field += char;
  }

  if (inQuotes) {
    throw new Error("CSV završava unutar navodnika.");
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  const nonEmpty = rows.filter((item) => item.some((cell) => cell.trim().length > 0));
  if (nonEmpty.length === 0) {
    throw new Error("CSV nema zaglavlje.");
  }
  const headers = nonEmpty[0].map((header) => header.trim());
  return { headers, rows: nonEmpty.slice(1) };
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
