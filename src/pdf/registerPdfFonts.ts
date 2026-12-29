import fs from "fs";
import path from "path";
import { Font } from "@react-pdf/renderer";
import { PDF_FONT_HEADING, PDF_FONT_SANS } from "./pdfTheme";

let registered = false;

function firstExisting(candidates: string[]): string {
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error(`PDF font nije pronađen: ${candidates.join(" | ")}`);
}

function pdfFontPath(fileName: string): string {
  return firstExisting([
    path.join(process.cwd(), "src", "pdf", "fonts", fileName),
    path.join(process.cwd(), "pdf", "fonts", fileName),
  ]);
}

/**
 * Registers Unicode TTF fonts for @react-pdf so Croatian diacritics
 * (č, ć, š, đ, ž) render correctly.
 *
 * Document body uses IBM Plex Sans. Titles and highlighted numbers use Manrope.
 * Roboto stays registered for QR label sheets, which are outside this restyle.
 */
export function registerPdfFonts(): void {
  if (registered) return;
  registered = true;

  Font.register({
    family: PDF_FONT_SANS,
    fonts: [
      { src: pdfFontPath("IBMPlexSans-Regular.ttf"), fontWeight: 400 },
      { src: pdfFontPath("IBMPlexSans-SemiBold.ttf"), fontWeight: 600 },
      { src: pdfFontPath("IBMPlexSans-Bold.ttf"), fontWeight: 700 },
    ],
  });

  Font.register({
    family: PDF_FONT_HEADING,
    fonts: [
      { src: pdfFontPath("Manrope-SemiBold.ttf"), fontWeight: 600 },
      { src: pdfFontPath("Manrope-Bold.ttf"), fontWeight: 700 },
    ],
  });

  const robotoBase = path.join(process.cwd(), "node_modules", "@expo-google-fonts", "roboto");
  Font.register({
    family: "Roboto",
    fonts: [
      {
        src: path.join(robotoBase, "400Regular", "Roboto_400Regular.ttf"),
        fontWeight: 400,
      },
      {
        src: path.join(robotoBase, "700Bold", "Roboto_700Bold.ttf"),
        fontWeight: 700,
      },
    ],
  });

  Font.registerHyphenationCallback((word) => [word]);
}
