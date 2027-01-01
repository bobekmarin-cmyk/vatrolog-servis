import { decodePDFRawStream, PDFDocument, PDFName, PDFPage, PDFRawStream } from "pdf-lib";
import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import { deliverySignature as layout } from "@/pdf/deliverySignatureLayout";

const oldCaption = "Potpis i pečat";
const inkHeight = 20;

// Old react-pdf files use one TJ per text run, with subset-encoded glyphs.
// Match the decoded operator, not hardcoded glyph IDs. Remove just that run
// from the signed copy, so even text extraction won't retain the old wording.
async function removeCaption(page: PDFPage, sheet: PDFPageProxy, showText: number) {
  const stream = page.node.Contents();
  if (!(stream instanceof PDFRawStream)) return false;
  const content = Buffer.from(decodePDFRawStream(stream).decode()).toString("latin1");
  const runs = [...content.matchAll(/^\[[^\n]*\] TJ$/gm)];
  const { fnArray, argsArray } = await sheet.getOperatorList();
  const texts = argsArray.filter((_, i) => fnArray[i] === showText);
  if (texts.length !== runs.length) return false;
  const matches = texts.flatMap(([glyphs], i) => {
    const text = glyphs.map((glyph: { unicode: string } | number) => typeof glyph === "number" ? "" : glyph.unicode).join("");
    return text === oldCaption ? [runs[i]] : [];
  });
  if (matches.length !== 1) return false;
  const [run] = matches;
  const updated = content.slice(0, run.index) + content.slice(run.index + run[0].length);
  const { context } = page.doc;
  page.node.set(PDFName.of("Contents"), context.register(context.flateStream(Buffer.from(updated, "latin1"))));
  return true;
}

// Render only a narrow strip around the candidate. Text alone cannot prove
// there is a real line or rule out overlapping table borders, photos or ink.
async function checkLine(doc: PDFDocumentProxy, sheet: PDFPageProxy, x: number, estimate: number) {
  const scale = 3;
  const viewport = sheet.getViewport({ scale });
  const width = Math.ceil(viewport.width);
  const height = 36 * scale;
  const top = estimate + 32;
  const factory = doc.canvasFactory as {
    create(w: number, h: number): { canvas: HTMLCanvasElement; context: CanvasRenderingContext2D };
    destroy(bitmap: object): void;
  };
  const bitmap = factory.create(width, height);
  try {
    await sheet.render({
      canvas: bitmap.canvas, viewport, transform: [1, 0, 0, 1, 0, top * scale - viewport.height],
    }).promise;
    const { data } = bitmap.context.getImageData(0, 0, width, height);
    const dark = (row: number, col: number, threshold: number) => {
      const i = (row * width + col) * 4;
      return Math.min(data[i], data[i + 1], data[i + 2]) < threshold;
    };
    const start = Math.ceil(x * scale);
    const end = Math.floor((x + layout.width) * scale);
    for (let row = 30 * scale; row < 34 * scale; row++) {
      if (!dark(row, start, 200)) continue;
      for (let col = start; col < end; col++) if (!dark(row, col, 200)) return null;
      for (let col = layout.margin * scale; col < end; col++) {
        const first = col < start - 8 * scale ? 0 : row - inkHeight * scale;
        for (let r = first; r < row - 1; r++) if (dark(r, col, 250)) return null;
      }
      return top - row / scale;
    }
    return null;
  } finally {
    factory.destroy(bitmap);
  }
}

export async function locateLegacySignature(pdf: PDFDocument, original: Buffer) {
  const { getDocument, OPS } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  // PDF.js may transfer the underlying buffer; never hand it the archive.
  const task = getDocument({ data: Uint8Array.from(original), stopAtErrors: true });
  try {
    const doc = await task.promise;
    for (let index = 0; index < doc.numPages; index++) {
      const sheet = await doc.getPage(index + 1);
      try {
        const { items } = await sheet.getTextContent();
        const page = pdf.getPage(index);
        const x = page.getWidth() - layout.margin - layout.width;
        const texts = items.filter((item) => "str" in item);
        const caption = texts.find((t) => t.str === oldCaption && t.height === 7 &&
          Math.abs(t.transform[4] + t.width / 2 - x - layout.width / 2) < 1);
        if (!caption) continue;
        const baseline = caption.transform[5];
        const heading = texts.some((t) => t.str === "PREUZEO KUPAC" && t.height === 7 &&
          Math.abs(t.transform[4] - x) < 1 && Math.abs(t.transform[5] - baseline - 35) < 2);
        if (!heading || baseline < 60 || baseline + 44 > page.getHeight()) continue;
        const y = await checkLine(doc, sheet, x, baseline + 11);
        if (y && await removeCaption(page, sheet, OPS.showText)) return { page, y, inkHeight };
      } finally {
        sheet.cleanup();
      }
    }
    return null;
  } finally {
    await task.destroy();
  }
}
