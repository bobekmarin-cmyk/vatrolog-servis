#!/usr/bin/env node
import { deflateRawSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "fixtures/public-registers");
mkdirSync(root, { recursive: true });

function crc32(buffer) {
  let crc = ~0;
  for (const byte of buffer) {
    crc ^= byte;
    for (let i = 0; i < 8; i += 1) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return ~crc >>> 0;
}

function zipStore(files) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const file of files) {
    const name = Buffer.from(file.name, "utf8");
    const data = Buffer.isBuffer(file.data) ? file.data : Buffer.from(file.data);
    const compressed = deflateRawSync(data);
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    const localFull = Buffer.concat([local, name, compressed]);
    locals.push(localFull);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(Buffer.concat([central, name]));
    offset += localFull.length;
  }
  const centralDir = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, centralDir, eocd]);
}

function xmlEscape(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function colName(index) {
  let n = index + 1;
  let name = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    name = String.fromCharCode(65 + rem) + name;
    n = Math.floor((n - 1) / 26);
  }
  return name;
}

function buildXlsx(title, headers, rows) {
  const strings = [title, ...headers, ...rows.flat()];
  const shared = `<?xml version="1.0" encoding="UTF-8"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${strings.length}" uniqueCount="${strings.length}">${strings
    .map((value) => `<si><t>${xmlEscape(value)}</t></si>`)
    .join("")}</sst>`;

  const sheetRows = [];
  sheetRows.push(`<row r="1"><c r="A1" t="s"><v>0</v></c></row>`);
  sheetRows.push(
    `<row r="2">${headers
      .map((header, index) => `<c r="${colName(index)}2" t="s"><v>${1 + index}</v></c>`)
      .join("")}</row>`,
  );
  rows.forEach((row, rowIndex) => {
    const r = rowIndex + 3;
    const cells = row
      .map((value, index) => {
        const sharedIndex = 1 + headers.length + rowIndex * headers.length + index;
        return `<c r="${colName(index)}${r}" t="s"><v>${sharedIndex}</v></c>`;
      })
      .join("");
    sheetRows.push(`<row r="${r}">${cells}</row>`);
  });

  const sheet = `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${sheetRows.join("")}</sheetData></worksheet>`;
  const workbook = `<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="RKP registar" sheetId="1" r:id="rId1"/><sheet name="Parametri izvoza" sheetId="2" r:id="rId2"/></sheets></workbook>`;
  const rels = `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/></Relationships>`;
  const workbookRels = `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`;
  const contentTypes = `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/></Types>`;
  const params = `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>filter</t></is></c></row></sheetData></worksheet>`;

  return zipStore([
    { name: "[Content_Types].xml", data: contentTypes },
    { name: "_rels/.rels", data: workbookRels },
    { name: "xl/workbook.xml", data: workbook },
    { name: "xl/_rels/workbook.xml.rels", data: rels },
    { name: "xl/sharedStrings.xml", data: shared },
    { name: "xl/worksheets/sheet1.xml", data: sheet },
    { name: "xl/worksheets/sheet2.xml", data: params },
  ]);
}

const cts = `OIB,MAIL,NAZIV,STATUS,UDR_ID,CILJEVI,SJEDISTE,ZUPANIJA,DATUM_UPISA,WEB_STRANICA,DATUM_STATUSA,SKRACENI_NAZIV,CILJANE_SKUPINE,OPIS_DJELATNOSTI,REGISTARSKI_BROJ,OBLIK_UDRUZIVANJA,GOSPODARSKE_DJELATNOSTI,NAZIV_NA_DRUGIM_JEZICIMA,DATUM_OSNIVACKE_SKUPSTINE,SKR_NAZIV_NA_DRUGIM_JEZICIMA
12345678903,tajnik@example.test,"Udruga, Primjer",AKTIVAN,1001,Cilj,"Ilica 1, Zagreb",Grad Zagreb,1/1/2015,https://example.test,1/1/2015,UP,,Opis,21000001,UDRUGA,,,1/1/2015,
,mail2@example.test,Udruga bez OIB-a,AKTIVAN,1002,Cilj,Vukovarska 2,Grad Zagreb,1/1/2016,,1/1/2016,UBO,,Opis,21000002,UDRUGA,,,1/1/2016,
20000000009,x@example.test,Brisana udruga,BRISAN,1003,Cilj,Savska 3,Grad Zagreb,1/1/2010,,1/1/2020,BU,,Opis,21000003,UDRUGA,,,1/1/2010,
30000000008,quoted@example.test,"Udruga s
novim retkom",AKTIVAN,1004,"Cilj, s navodnikom","Ilica 3, Zagreb",Grad Zagreb,1/1/2017,,1/1/2017,URN,,"Opis ""navodnika""",21000004,UDRUGA,,,1/1/2017,
`;

const tjv = `\uFEFFRb.;Naziv tijela;OIB;Adresa;Br. pošte;Grad;Telefon;Fax;Www;E-mail;Ime i prezime službenika;Tel. službenika;E-mail. službenika;Osnivač;Pravni status;Djelatnost;Zadnja izmjena
1;Grad Zagreb;30000000008;Trg 1;10000;Zagreb;01;01;https://zagreb.example;info@zagreb.example;Ivo Ivic;01;ivo@example.test;RH;JLP(R)S;uprava;2027-01-01 11:24:51
2;Javna ustanova Primjer;40000000007;Ulica 5;21000;Split;021;021;https://ju.example;ju@example.test;Ana Anic;021;ana@example.test;Grad;Ustanove;kultura;2026-12-01 08:00:00
`;

const rnoHeader = [
  "01. RNO broj",
  "02. Datum upisa u registar",
  "03. Datum brisanja iz registra",
  "04. Datum zadnje izmjene",
  "Napomena",
  "05. Naziv neprofitne organizacije",
  "06. Skraćeni naziv neprofitne organizacije",
  "07. OIB",
  "08. Matični broj",
  "09. Pravno ustrojbeni oblik",
  "10. Broj organizacijskih dijelova",
  "11. Naziv matičnog registra",
  "12. Broj iz matičnog registra",
  "13. Adresa sjedišta",
  "14. Poštanski broj",
  "15. Mjesto",
  "16. Šifra djelatnosti",
  "17. Račun",
  "18. Statistička oznaka grada/općine",
  "19. Osoba za kontakt",
  "20. Županija",
  "21. Telefon",
  "22. Faks",
  "23. Email",
  "24. Web stranica",
  "25. Ime i prezime",
  "26. Ime i prezime",
  "27. Obveza vođenja dvojnog knjigovodstva",
  "28. Obveza vođenja jednostavnog knjigovodstva",
  "29. Samostalna odluka za dvojno knjigovodstvo",
].join("$");

function rnoRow(values) {
  return values.join("$");
}

const rnoLines = [
  rnoHeader,
  rnoRow(["00001", "01.01.2015.", "", "01.04.2026.", "", 'Udruga "Navodnici"', "UN", "50000000006", "1", "UDRUGA", "0", "CTS", "1", "Ilica 10", "10000", "Zagreb", "", "", "", "Osoba Kontakt", "Grad Zagreb", "01", "", "a@example.test", "", "Ime Prezime", "Drugo Ime", "", "", ""]),
  rnoRow(["00002", "01.01.2015.", "01.01.2020.", "01.04.2026.", "", "Brisana org", "BO", "60000000005", "1", "UDRUGA", "0", "CTS", "1", "Ilica 11", "10000", "Zagreb", "", "", "", "Netko", "Grad Zagreb", "", "", "", "", "Ime", "", "", "", ""]),
  rnoRow(["00003", "01.01.2015.", "", "01.04.2026.", "", "Fizicka osoba zapis", "FO", "70000000004", "1", "FIZIČKA OSOBA", "0", "", "", "Ilica 12", "10000", "Zagreb", "", "", "", "Osoba", "Grad Zagreb", "", "", "", "", "Ime Prezime", "", "", "", ""]),
];
const rnoTxt = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(rnoLines.join("\r\n"), "utf16le")]);

const rkpHeaders = ["RB", "RKP", "Naziv subjekta", "OIB", "Matični broj", "Adresa sjedišta", "Poštanski broj", "Mjesto"];
const rkp1 = buildXlsx("Proracunski korisnici drzavnog proracuna", rkpHeaders, [
  ["1", "20157", "Ministarstvo financija", "18683136487", "1", "Katančićeva 5", "10000", "Zagreb"],
  ["2", "20165", "Carinska uprava", "18683136487", "1", " Alexandera 1", "10000", "Zagreb"],
  ["3", "20181", "Porezna uprava", "18683136487", "1", "Boškovićeva 5", "10000", "Zagreb"],
]);
const rkp2 = buildXlsx("Proracunski korisnici JLPRS", rkpHeaders, [
  ["1", "30001", "Grad Primjer", "80000000003", "2", "Obala 1", "21000", "Split"],
]);
const rkp3 = buildXlsx("Izvanproracunski drzava", rkpHeaders, [
  ["1", "40001", "Fond Primjer", "90000000002", "3", "Savska 1", "10000", "Zagreb"],
]);
const rkp4 = buildXlsx("Izvanproracunski JLPRS", rkpHeaders, [
  ["1", "50001", "Zavod Primjer", "01010050002", "4", "Korzo 1", "51000", "Rijeka"],
]);

writeFileSync(path.join(root, "cts.csv"), cts);
writeFileSync(path.join(root, "tjv.csv"), tjv);
writeFileSync(path.join(root, "rno-organizacija.txt"), rnoTxt);
writeFileSync(
  path.join(root, "rno.zip"),
  zipStore([
    { name: "CSV/Organizacija.txt", data: rnoTxt },
    { name: "CSV/Bilanca.txt", data: "should-not-be-imported" },
  ]),
);
writeFileSync(path.join(root, "rkp-1.xlsx"), rkp1);
writeFileSync(path.join(root, "rkp-2.xlsx"), rkp2);
writeFileSync(path.join(root, "rkp-3.xlsx"), rkp3);
writeFileSync(path.join(root, "rkp-4.xlsx"), rkp4);
writeFileSync(path.join(root, "cts-corrupt.csv"), "OIB,NAZIV\n1,2\n");
writeFileSync(path.join(root, "cts-osobe.csv"), "IME,PREZIME,OIB,UDR_ID,FUNKCIJA,SVOJSTVO,VRSTA_OSOBE\nAna,Anic,123,1,tajnik,osoba,fizicka\n");

console.log(`Wrote fixtures to ${root}`);
