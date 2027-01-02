/** Ugovor s javnom bazom registara. Fizičke osobe se ne šalju. */

export const PUBLIC_REGISTER_SOURCES = ["CTS", "RNO", "TJV", "RKP"] as const;
export type PublicRegisterSource = (typeof PUBLIC_REGISTER_SOURCES)[number];
export type PublicRegisterStatus = "ready" | "stale" | "unavailable" | "disabled";

export type PublicRegisterHit = {
  source: PublicRegisterSource;
  key: string;
  name: string;
  shortName: string | null;
  oib: string | null;
  address: string | null;
  postalCode: string | null;
  city: string | null;
  legalForm: string | null;
};

export type PublicRegisterSourceState = {
  source: PublicRegisterSource;
  status: PublicRegisterStatus;
  publishedAt: string | null;
  importedAt: string | null;
  url: string;
};

export type PublicRegisterSearchResponse = {
  results: PublicRegisterHit[];
  sources: PublicRegisterSourceState[];
};

export type PublicRegisterSearchQuery = {
  q?: string;
  source?: PublicRegisterSource;
  key?: string;
};

export const PUBLIC_REGISTER_SOURCE_URLS: Record<PublicRegisterSource, string> = {
  CTS: "https://data.gov.hr/ckan/hr/dataset/registar-udruga",
  RNO: "https://mfin.gov.hr/istaknute-teme/neprofitne-organizacije/registar-neprofitnih-organizacija/118",
  TJV: "https://tjv.pristupinfo.hr/",
  RKP: "https://data.gov.hr/ckan/hr/dataset/registar-proracunskih-i-izvanproracunskih-korisnika",
};

export function unavailablePublicRegisterResponse(): PublicRegisterSearchResponse {
  return {
    results: [],
    sources: PUBLIC_REGISTER_SOURCES.map((source) => ({
      source,
      status: source === "RNO" ? "disabled" : "unavailable",
      publishedAt: null,
      importedAt: null,
      url: PUBLIC_REGISTER_SOURCE_URLS[source],
    })),
  };
}

export function isPublicRegisterSource(value: string | null | undefined): value is PublicRegisterSource {
  return PUBLIC_REGISTER_SOURCES.includes(value as PublicRegisterSource);
}
