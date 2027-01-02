import { extractZipFile, listZipEntries, readZipEntry } from "@/lib/publicRegisters/zip";

export type XlsxSheet = {
  name: string;
  rows: string[][];
};

function decodeXml(value: string): string {
  return value
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function collectXmlTexts(xml: string, tag: string): string[] {
  const values: string[] = [];
  const re = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, "g");
  let match: RegExpExecArray | null;
  while ((match = re.exec(xml))) {
    values.push(decodeXml(match[1] ?? ""));
  }
  return values;
}

function parseSharedStrings(xml: string): string[] {
  const items: string[] = [];
  const siRe = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
  let match: RegExpExecArray | null;
  while ((match = siRe.exec(xml))) {
    const texts = collectXmlTexts(match[1] ?? "", "t");
    items.push(texts.join(""));
  }
  return items;
}

function columnIndex(cellRef: string): number {
  const letters = cellRef.replace(/[0-9]/g, "");
  let index = 0;
  for (const char of letters) {
    index = index * 26 + (char.charCodeAt(0) - 64);
  }
  return index - 1;
}

function parseSheetRows(xml: string, shared: string[]): string[][] {
  const rows: string[][] = [];
  const rowRe = /<row\b[^>]*>([\s\S]*?)<\/row>/g;
  let rowMatch: RegExpExecArray | null;
  while ((rowMatch = rowRe.exec(xml))) {
    const cells: string[] = [];
    const cellRe = /<c\b([^>]*)>([\s\S]*?)<\/c>|<c\b([^>]*)\/>/g;
    let cellMatch: RegExpExecArray | null;
    while ((cellMatch = cellRe.exec(rowMatch[1] ?? ""))) {
      const attrs = cellMatch[1] ?? cellMatch[3] ?? "";
      const body = cellMatch[2] ?? "";
      const ref = /r="([A-Z]+[0-9]+)"/.exec(attrs)?.[1];
      const type = /t="([^"]+)"/.exec(attrs)?.[1] ?? "";
      const index = ref ? columnIndex(ref) : cells.length;
      let value = "";
      if (type === "s") {
        const sharedIndex = Number(/<v>([\s\S]*?)<\/v>/.exec(body)?.[1] ?? "");
        value = shared[sharedIndex] ?? "";
      } else if (type === "inlineStr") {
        value = collectXmlTexts(body, "t").join("");
      } else {
        value = decodeXml(/<v>([\s\S]*?)<\/v>/.exec(body)?.[1] ?? "");
      }
      while (cells.length < index) cells.push("");
      cells[index] = value;
    }
    rows.push(cells);
  }
  return rows;
}

function zipText(buffer: Buffer, name: string): string | null {
  const entries = listZipEntries(buffer);
  const entry = entries.find((item) => item.name.replace(/\\/g, "/") === name);
  if (!entry) return null;
  return readZipEntry(buffer, entry).toString("utf8");
}

export function readXlsxSheets(buffer: Buffer): XlsxSheet[] {
  if (buffer.length < 4 || buffer[0] !== 0x50 || buffer[1] !== 0x4b) {
    throw new Error("Datoteka nije XLSX.");
  }
  const workbook = zipText(buffer, "xl/workbook.xml");
  const rels = zipText(buffer, "xl/_rels/workbook.xml.rels");
  if (!workbook || !rels) {
    throw new Error("XLSX nema workbook.");
  }

  const sharedXml = zipText(buffer, "xl/sharedStrings.xml");
  const shared = sharedXml ? parseSharedStrings(sharedXml) : [];

  const relMap = new Map<string, string>();
  const relRe = /<Relationship\b([^>]*)\/>/g;
  let relMatch: RegExpExecArray | null;
  while ((relMatch = relRe.exec(rels))) {
    const attrs = relMatch[1] ?? "";
    const id = /Id="([^"]+)"/.exec(attrs)?.[1];
    const target = /Target="([^"]+)"/.exec(attrs)?.[1];
    if (id && target) {
      const normalized = target.replace(/^\//, "").replace(/^xl\//, "");
      relMap.set(id, `xl/${normalized}`);
    }
  }

  const sheets: XlsxSheet[] = [];
  const sheetRe = /<sheet\b([^>]*)\/>/g;
  let sheetMatch: RegExpExecArray | null;
  while ((sheetMatch = sheetRe.exec(workbook))) {
    const attrs = sheetMatch[1] ?? "";
    const name = decodeXml(/name="([^"]+)"/.exec(attrs)?.[1] ?? "");
    const rid = /r:id="([^"]+)"/.exec(attrs)?.[1];
    const path = rid ? relMap.get(rid) : null;
    if (!name || !path) continue;
    const xml = zipText(buffer, path);
    if (!xml) throw new Error(`XLSX list ${name} nedostaje.`);
    sheets.push({ name, rows: parseSheetRows(xml, shared) });
  }
  if (sheets.length === 0) {
    throw new Error("XLSX nema listova.");
  }
  return sheets;
}

export function requireXlsxSheet(buffer: Buffer, sheetName: string): string[][] {
  const sheet = readXlsxSheets(buffer).find((item) => item.name === sheetName);
  if (!sheet) {
    throw new Error(`XLSX nema list ${sheetName}.`);
  }
  return sheet.rows;
}

export function assertZipMagic(buffer: Buffer, label: string): void {
  if (buffer.length < 4 || buffer[0] !== 0x50 || buffer[1] !== 0x4b) {
    throw new Error(`${label} nije ZIP/XLSX.`);
  }
}

export function peekZipEntry(buffer: Buffer, name: string): Buffer {
  return extractZipFile(buffer, (entry) => entry === name).data;
}
