import { readFile } from "node:fs/promises";
import path from "node:path";
import fontkit from "@pdf-lib/fontkit";
import { BlendMode, PDFArray, PDFDict, PDFDocument, PDFName, PDFNumber, PDFRawStream, PDFString, rgb } from "pdf-lib";
import sharp from "sharp";
import { z } from "zod";
import { formatDateTimeHr } from "@/lib/dateFormat";
import { hashDocumentContent } from "@/lib/documentContentHash";
import { pdfDigest } from "@/lib/deliveryNoteFiles";
import { deliverySignature as layout } from "@/pdf/deliverySignatureLayout";
import { locateLegacySignature } from "./legacyDeliverySignature";

const pngPrefix = "data:image/png;base64,";
const maxBytes = 512 * 1024;
const inputSchema = z.object({
  signatureDataUrl: z.string().max(pngPrefix.length + 4 * Math.ceil(maxBytes / 3)).startsWith(pngPrefix),
  signerName: z.string().trim().max(100).regex(/^[^\p{Cc}\p{Cf}]*$/u).optional(),
  version: z.string().regex(/^[a-f0-9]{64}$/),
  accepted: z.literal(true),
}).strict();

export async function validateDeliverySignature(input: unknown, actorId: string) {
  const result = inputSchema.safeParse(input);
  if (!result.success) throw new Error("INVALID_SIGNATURE");
  const { signatureDataUrl, version, signerName } = result.data;
  const base64 = signatureDataUrl.slice(pngPrefix.length);
  const bytes = Buffer.from(base64, "base64");
  if (bytes.length > maxBytes || bytes.toString("base64") !== base64 ||
      !bytes.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"))) {
    throw new Error("INVALID_SIGNATURE");
  }
  try {
    const image = sharp(bytes, { limitInputPixels: 2400 * 1200, failOn: "warning" });
    const { format, width, height, pages } = await image.metadata();
    if (format !== "png" || width > 2400 || height > 1200 || (pages ?? 1) !== 1) {
      throw new Error();
    }
    // Fully decode and flatten before embedding: no hidden transparent pixels,
    // metadata or extra chunks; a blank canvas is not an acceptance.
    const pixels = await image.flatten({ background: "white" }).greyscale().raw().toBuffer();
    let ink = 0, left = width, right = 0, top = height, bottom = 0;
    for (let i = 0; i < pixels.length; i++) {
      if (pixels[i] >= 200) continue;
      ink++;
      const x = i % width, y = Math.floor(i / width);
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
    if (ink < 24 || ink > pixels.length * 0.8) throw new Error();
    const png = await sharp(pixels, { raw: { width, height, channels: 1 } })
      .extract({ left, top, width: right - left + 1, height: bottom - top + 1 }).png().toBuffer();
    const requestHash = hashDocumentContent({ actorId, version, signerName, ink: pdfDigest(bytes) });
    return { png, signerName: signerName || null, version, requestHash };
  } catch {
    throw new Error("INVALID_SIGNATURE");
  }
}

async function openUnsignedDelivery(original: Buffer) {
  try {
    const pdf = await PDFDocument.load(original, { updateMetadata: false });
    // Only our unmodified portrait A4 exports have one raw content stream per
    // page. Both stamped editions and the former appended receipts use arrays.
    if (pdf.getCreator() !== "react-pdf" || !pdf.getPageCount()) throw new Error();
    for (const page of pdf.getPages()) {
      const { x, y, width, height } = page.getCropBox();
      if (x !== 0 || y !== 0 || Math.abs(width - 595.28) > 0.1 || Math.abs(height - 841.89) > 0.1 ||
          (page.node.lookupMaybe(PDFName.of("UserUnit"), PDFNumber)?.asNumber() ?? 1) !== 1 ||
          page.getRotation().angle !== 0 || !(page.node.Contents() instanceof PDFRawStream)) throw new Error();
    }
    const names = pdf.catalog.lookupMaybe(PDFName.of("Names"), PDFDict)
      ?.lookupMaybe(PDFName.of("Dests"), PDFDict)?.lookupMaybe(PDFName.of("Names"), PDFArray);
    if (names?.size()) {
      const dest = names.lookup(1, PDFArray);
      const page = pdf.getPage(0);
      if (names.size() !== 2 || names.lookup(0, PDFString).decodeText() !== layout.anchor ||
          dest.get(0) !== page.ref || dest.get(1) !== PDFName.of("XYZ") ||
          Math.abs(dest.lookup(3, PDFNumber).asNumber() - layout.lineTop) > 0.1) throw new Error();
      return { pdf, page, y: layout.lineTop, inkHeight: layout.inkHeight, legacy: false };
    }
    const position = await locateLegacySignature(pdf, original);
    if (!position) throw new Error();
    return { pdf, ...position, legacy: true };
  } catch (cause) {
    throw new Error("PDF_SIGNATURE_POSITION", { cause });
  }
}

/** Stamp a separate copy of the archive. Its number and issue date are already on the page. */
export async function signDeliveryPdf(
  original: Buffer,
  _number: string,
  signedAt: Date,
  signature: Awaited<ReturnType<typeof validateDeliverySignature>>,
) {
  const { pdf, page, y, inkHeight, legacy } = await openUnsignedDelivery(original);
  pdf.registerFontkit(fontkit);
  const fontBytes = await readFile(path.join(process.cwd(), "src/pdf/fonts/IBMPlexSans-Regular.ttf"));
  const font = await pdf.embedFont(fontBytes, { subset: true });
  const x = page.getWidth() - layout.margin - layout.width;
  const color = rgb(0.1, 0.16, 0.22);
  if (legacy) {
    const label = "Potpis kupca";
    page.drawText(label, {
      font, size: 7, color, x: x + (layout.width - font.widthOfTextAtSize(label, 7)) / 2, y: y - 11,
    });
  }
  const name = signature.signerName;
  const maxWidth = x - layout.margin - 16;
  const rows = name ? [name] : [];
  if (name && font.widthOfTextAtSize(name, 7) > maxWidth) {
    const chars = Array.from(name);
    const middle = Math.ceil(chars.length / 2);
    rows.splice(0, 1, chars.slice(0, middle).join(""), chars.slice(middle).join(""));
  }
  const size = Math.min(8.5, ...rows.map((row) => maxWidth / font.widthOfTextAtSize(row, 1)));
  const lines = [`Datum potpisa: ${formatDateTimeHr(signedAt)}`, ...rows];
  for (const [index, text] of lines.entries()) {
    page.drawText(text, { font, color, x: layout.margin, y: y + 2 + 10 * (lines.length - index - 1), size });
  }
  const image = await pdf.embedPng(signature.png);
  const scaled = image.scaleToFit(layout.width - 8, inkHeight);
  page.drawImage(image, {
    x: x + (layout.width - scaled.width) / 2, y, ...scaled, blendMode: BlendMode.Multiply,
  });
  return Buffer.from(await pdf.save());
}
