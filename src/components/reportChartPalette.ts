export const REPORT_BRAND = "#b41238";
export const REPORT_INK = "#1d1d1f";
export const REPORT_MUTED = "#55565c";
export const REPORT_LINE = "#dadadd";
export const REPORT_DONE = "#047857";
export const REPORT_WARN = "#b45309";

/** Paleta bez duge: brand, tamna, siva i njihove nijanse. */
export const REPORT_SERIES = [
  REPORT_BRAND,
  REPORT_INK,
  REPORT_MUTED,
  "#8a8a8e",
  "#c21b43",
  "#3a3a3c",
  "#a3a3a8",
  "#7a1028",
] as const;

export function reportSeriesColor(index: number): string {
  return REPORT_SERIES[index % REPORT_SERIES.length];
}
