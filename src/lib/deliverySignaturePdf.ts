import { readFile } from "node:fs/promises";
import path from "node:path";
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, PageSizes, rgb } from "pdf-lib";
import sharp from "sharp";
import { z } from "zod";
import { formatDateTimeHr } from "@/lib/dateFormat";
import { DELIVERY_ACCEPTANCE_TEXT } from "@/lib/deliverySignatureContract";
import { hashDocumentContent } from "@/lib/documentContentHash";
import { pdfDigest } from "@/lib/deliveryNoteFiles";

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
    let ink = 0;
    for (const pixel of pixels) if (pixel < 200) ink++;
    if (ink < 24 || ink > pixels.length * 0.8) throw new Error();
    const png = await sharp(pixels, { raw: { width, height, channels: 1 } }).png().toBuffer();
    const requestHash = hashDocumentContent({ actorId, version, signerName, ink: pdfDigest(bytes) });
    return { png, signerName: signerName || null, version, requestHash };
  } catch {
    throw new Error("INVALID_SIGNATURE");
  }
}

/** Append a receipt to the archived pages, regardless of the original page count/layout. */
export async function signDeliveryPdf(
  original: Buffer,
  number: string,
  signedAt: Date,
  signature: Awaited<ReturnType<typeof validateDeliverySignature>>,
) {
  const pdf = await PDFDocument.load(original, { updateMetadata: false });
  pdf.registerFontkit(fontkit);
  const fontBytes = await readFile(path.join(process.cwd(), "src/pdf/fonts/IBMPlexSans-Regular.ttf"));
  const font = await pdf.embedFont(fontBytes, { subset: true });
  const page = pdf.addPage(PageSizes.A4);
  const color = rgb(0.1, 0.16, 0.22);
  function line(text: string, y: number, size = 12) {
    page.drawText(text, { x: 48, y, size: Math.min(size, 498 / font.widthOfTextAtSize(text, 1)), font, color });
  }
  line("Potvrda preuzimanja", 750, 24);
  line(`Otpremnica ${number}`, 710, 16);
  line(DELIVERY_ACCEPTANCE_TEXT, 650, 14);
  line(`Vrijeme potvrde: ${formatDateTimeHr(signedAt)} (Europe/Zagreb)`, 620);
  line(`Preuzeo kupac${signature.signerName ? `: ${signature.signerName}` : ""}`, 565, 14);
  const image = await pdf.embedPng(signature.png);
  const scaled = image.scaleToFit(370, 140);
  page.drawImage(image, { x: 48, y: 400, ...scaled });
  page.drawLine({ start: { x: 48, y: 397 }, end: { x: 430, y: 397 }, color, thickness: 0.7 });
  line("Potpis kupca", 378, 10);
  line(`SHA-256 izvorne otpremnice: ${pdfDigest(original)}`, 52, 9);
  return Buffer.from(await pdf.save());
}
