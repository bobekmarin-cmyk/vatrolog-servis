import React from "react";
import { StyleSheet, Text, View } from "@react-pdf/renderer";
import { type CompanyHeaderInfo } from "./PdfCompanyHeader";
import { PDF_COLORS, PDF_FONT_HEADING, PDF_FONT_SANS } from "./pdfTheme";

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 10,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: PDF_COLORS.line,
  },
  companyBlock: { flexDirection: "column", flex: 1, paddingRight: 12 },
  companyName: {
    fontFamily: PDF_FONT_HEADING,
    fontSize: 12,
    fontWeight: 700,
    color: PDF_COLORS.text,
  },
  companyLine: { fontFamily: PDF_FONT_SANS, fontSize: 8, color: PDF_COLORS.muted, marginTop: 1 },
  docBlock: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  docText: { flexDirection: "column", alignItems: "flex-end", minWidth: 150 },
  logoRow: { flexDirection: "row", alignItems: "baseline" },
  logoVatro: {
    fontFamily: PDF_FONT_HEADING,
    fontSize: 18,
    fontWeight: 700,
    color: PDF_COLORS.text,
    letterSpacing: -0.4,
  },
  logoLog: {
    fontFamily: PDF_FONT_HEADING,
    fontSize: 18,
    fontWeight: 700,
    color: PDF_COLORS.brand,
    letterSpacing: -0.4,
  },
  docTitle: {
    marginTop: 4,
    fontFamily: PDF_FONT_SANS,
    fontSize: 8,
    fontWeight: 700,
    color: PDF_COLORS.muted,
    letterSpacing: 0.8,
    textTransform: "uppercase" as const,
  },
  docMeta: {
    marginTop: 2,
    fontFamily: PDF_FONT_SANS,
    fontSize: 7.2,
    color: PDF_COLORS.muted,
    textAlign: "right" as const,
  },

  footer: {
    position: "absolute",
    bottom: 16,
    left: 26,
    right: 26,
    borderTopWidth: 1,
    borderTopColor: PDF_COLORS.line,
    paddingTop: 6,
    flexDirection: "column",
  },
  footerCompactText: {
    fontFamily: PDF_FONT_SANS,
    fontSize: 6.5,
    color: PDF_COLORS.faint,
    lineHeight: 1.15,
  },
  footerBoldLabel: {
    fontFamily: PDF_FONT_SANS,
    fontSize: 8,
    fontWeight: 700,
    color: PDF_COLORS.text,
    marginBottom: 2,
  },
  footerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 3,
  },
  footerLeft: { fontFamily: PDF_FONT_SANS, fontSize: 7, color: PDF_COLORS.faint, flex: 1 },
  footerCenter: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "center",
    flex: 1,
  },
  footerVatro: {
    fontFamily: PDF_FONT_HEADING,
    fontSize: 8,
    fontWeight: 700,
    color: PDF_COLORS.text,
  },
  footerLog: {
    fontFamily: PDF_FONT_HEADING,
    fontSize: 8,
    fontWeight: 700,
    color: PDF_COLORS.brand,
  },
  footerCopyright: {
    fontFamily: PDF_FONT_SANS,
    fontSize: 7,
    color: PDF_COLORS.faint,
    marginLeft: 4,
  },
  footerPage: {
    fontFamily: PDF_FONT_SANS,
    fontSize: 7,
    color: PDF_COLORS.faint,
    flex: 1,
    textAlign: "right" as const,
  },

  watermark: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: "center",
    alignItems: "center",
  },
  watermarkText: {
    fontFamily: PDF_FONT_HEADING,
    fontSize: 130,
    fontWeight: 700,
    letterSpacing: 6,
    opacity: 0.12,
    transform: "rotate(-22deg)",
  },
});

export function PdfDocumentHeader({
  company,
  documentTitle,
  meta,
}: {
  company: CompanyHeaderInfo;
  qrDataUrl: string | null;
  documentTitle: string;
  meta?: string;
}) {
  const contacts = [
    company.contactName ? `Kontakt: ${company.contactName}` : null,
    company.phone ? `Tel: ${company.phone}` : null,
    company.email ? `Mail: ${company.email}` : null,
  ].filter((v): v is string => !!v);

  return (
    <View style={styles.headerRow}>
      <View style={styles.companyBlock}>
        <Text style={styles.companyName}>{company.name}</Text>
        <Text style={styles.companyLine}>
          {company.street}, {company.postalCode} {company.city}
        </Text>
        <Text style={styles.companyLine}>OIB: {company.oib}  ·  IBAN: {company.iban}</Text>
        {contacts.length > 0 ? (
          <Text style={styles.companyLine}>{contacts.join("  ·  ")}</Text>
        ) : null}
      </View>
      <View style={styles.docBlock}>
        <View style={styles.docText}>
          <View style={styles.logoRow}>
            <Text style={styles.logoVatro}>Vatro</Text>
            <Text style={styles.logoLog}>Log</Text>
          </View>
          {documentTitle ? <Text style={styles.docTitle}>{documentTitle}</Text> : null}
          {meta ? <Text style={styles.docMeta}>{meta}</Text> : null}
        </View>
      </View>
    </View>
  );
}

export function PdfDocumentFooter({
  docId,
  generatedAtLabel,
  appVersion,
  metaLine,
  note,
  boldNote,
  boldLabel,
}: {
  docId: string;
  generatedAtLabel: string;
  appVersion: string;
  metaLine?: string | null;
  note: string;
  boldNote?: string;
  /** Zaseban podebljani red u podnožju; `boldNote` ostaje u običnom compact retku. */
  boldLabel?: string | null;
}) {
  const noteParts = [metaLine, note, boldNote].filter((v): v is string => !!v);
  const year = new Date().getFullYear();

  return (
    <View style={styles.footer} fixed>
      {boldLabel ? <Text style={styles.footerBoldLabel}>{boldLabel}</Text> : null}
      <Text style={styles.footerCompactText}>{noteParts.join("  ·  ")}</Text>
      <View style={styles.footerRow}>
        <Text style={styles.footerLeft}>
          {docId}  ·  Generirano: {generatedAtLabel}
          {appVersion ? `  ·  v${appVersion}` : ""}
        </Text>
        <View style={styles.footerCenter}>
          <Text style={styles.footerVatro}>Vatro</Text>
          <Text style={styles.footerLog}>Log</Text>
          <Text style={styles.footerCopyright}>© {year}</Text>
        </View>
        <Text
          style={styles.footerPage}
          render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`}
        />
      </View>
    </View>
  );
}

export function PdfWatermark({
  label,
  color,
}: {
  label: string;
  color: string;
}) {
  return (
    <View style={styles.watermark} fixed>
      <Text style={[styles.watermarkText, { color }]}>{label}</Text>
    </View>
  );
}
