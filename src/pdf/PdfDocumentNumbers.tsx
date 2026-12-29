import React from "react";
import { StyleSheet, Text, View } from "@react-pdf/renderer";
import { PDF_COLORS, PDF_FONT_HEADING, PDF_FONT_SANS } from "./pdfTheme";

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    gap: 18,
    marginTop: 8,
    marginBottom: 8,
  },
  block: {
    flexDirection: "column",
    minWidth: 92,
  },
  label: {
    fontFamily: PDF_FONT_SANS,
    fontSize: 6.8,
    color: PDF_COLORS.muted,
    letterSpacing: 0.6,
    textTransform: "uppercase" as const,
    fontWeight: 600,
    marginBottom: 2,
  },
  value: {
    fontFamily: PDF_FONT_HEADING,
    fontSize: 13,
    fontWeight: 700,
    color: PDF_COLORS.text,
    letterSpacing: -0.2,
  },
});

export function PdfDocumentNumbers({
  orderNumber,
  documentLabel,
  documentNumber,
}: {
  orderNumber: string;
  documentLabel?: string;
  documentNumber?: string | null;
}) {
  return (
    <View style={styles.row}>
      <View style={styles.block}>
        <Text style={styles.label}>Radni nalog</Text>
        <Text style={styles.value}>{orderNumber}</Text>
      </View>
      {documentNumber ? (
        <View style={styles.block}>
          <Text style={styles.label}>{documentLabel ?? "Dokument"}</Text>
          <Text style={styles.value}>{documentNumber}</Text>
        </View>
      ) : null}
    </View>
  );
}
