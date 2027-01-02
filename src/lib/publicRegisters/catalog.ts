import type { PublicRegisterSource } from "@/lib/publicRegisters/types";

export type PublicRegisterCatalogEntry = {
  source: PublicRegisterSource;
  catalogUrl: string;
  downloadUrl: string;
  extraDownloadUrls?: string[];
  license: string | null;
  enabledByDefault: boolean;
  maxBytes: number;
  minRows: number;
};

export const RKP_DOWNLOADS = [
  {
    part: 1,
    fileName: "1.-popis-proraunskih-korisnika-dravnog-prorauna.xlsx",
    url: "https://data.gov.hr/ckan/dataset/1ad9ae4b-267c-4035-b671-1c153801d49f/resource/79c3136d-8094-4155-abac-7c963d9c61e3/download/1.-popis-proraunskih-korisnika-dravnog-prorauna.xlsx",
    legalForm: "Proračunski korisnik državnog proračuna",
  },
  {
    part: 2,
    fileName: "2.-popis-proraunskih-korisnika-jlprs.xlsx",
    url: "https://data.gov.hr/ckan/dataset/1ad9ae4b-267c-4035-b671-1c153801d49f/resource/5b6d7582-80b0-42ef-95e9-691a2e9cb117/download/2.-popis-proraunskih-korisnika-jlprs.xlsx",
    legalForm: "Proračunski korisnik JLP(R)S",
  },
  {
    part: 3,
    fileName: "3.-popis-izvanproraunskih-korisnika-dravnog-prorauna.xlsx",
    url: "https://data.gov.hr/ckan/dataset/1ad9ae4b-267c-4035-b671-1c153801d49f/resource/1b310074-65f6-4c99-be9a-4283b3810b2e/download/3.-popis-izvanproraunskih-korisnika-dravnog-prorauna.xlsx",
    legalForm: "Izvanproračunski korisnik državnog proračuna",
  },
  {
    part: 4,
    fileName: "4.-popis-izvanproraunskih-korisnika-jlprs.xlsx",
    url: "https://data.gov.hr/ckan/dataset/1ad9ae4b-267c-4035-b671-1c153801d49f/resource/27243c15-a7eb-4bc3-9968-11bcc44400c3/download/4.-popis-izvanproraunskih-korisnika-jlprs.xlsx",
    legalForm: "Izvanproračunski korisnik JLP(R)S",
  },
] as const;

export const PUBLIC_REGISTER_CATALOG: Record<PublicRegisterSource, PublicRegisterCatalogEntry> = {
  CTS: {
    source: "CTS",
    catalogUrl: "https://data.gov.hr/ckan/hr/dataset/registar-udruga",
    downloadUrl:
      "https://data.gov.hr/ckan/dataset/b04f3da4-d2b6-4789-9e5f-dc4cc18ae6fe/resource/535a5b96-9f28-409a-ae99-e245964c16c9/download/data.csv",
    license: "Otvorena dozvola (OD)",
    enabledByDefault: true,
    maxBytes: 160 * 1024 * 1024,
    minRows: 1000,
  },
  RNO: {
    source: "RNO",
    catalogUrl:
      "https://mfin.gov.hr/istaknute-teme/neprofitne-organizacije/registar-neprofitnih-organizacija/118",
    downloadUrl: "https://mfin.gov.hr/UserDocsImages/dokumenti/neprofitne-organizacije/CSV.zip",
    license: null,
    enabledByDefault: false,
    maxBytes: 220 * 1024 * 1024,
    minRows: 1000,
  },
  TJV: {
    source: "TJV",
    catalogUrl: "https://tjv.pristupinfo.hr/",
    downloadUrl: "https://tjv.pristupinfo.hr/?download=&page=1&sort=1",
    license: "Otvorena dozvola (OD)",
    enabledByDefault: true,
    maxBytes: 20 * 1024 * 1024,
    minRows: 100,
  },
  RKP: {
    source: "RKP",
    catalogUrl: "https://data.gov.hr/ckan/hr/dataset/registar-proracunskih-i-izvanproracunskih-korisnika",
    downloadUrl: "https://data.gov.hr/ckan/hr/dataset/registar-proracunskih-i-izvanproracunskih-korisnika",
    extraDownloadUrls: RKP_DOWNLOADS.map((item) => item.url),
    license: "Otvorena dozvola (OD)",
    enabledByDefault: true,
    maxBytes: 8 * 1024 * 1024,
    minRows: 100,
  },
};

export const PUBLIC_REGISTER_STALE_AFTER_MS = 14 * 24 * 60 * 60 * 1000;

export function isRnoSearchEnabled(): boolean {
  return process.env.PUBLIC_REGISTERS_ENABLE_RNO === "1";
}
