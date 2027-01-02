import { composeAddress } from "@/lib/customerIdentity";
import { isPublicRegisterSource, type PublicRegisterSource } from "@/lib/publicRegisterContract";
import { getPublicRegisterRecord } from "@/lib/publicRegisters";
import { fetchCompanyByOibFromSudreg, SudregError } from "@/lib/sudreg";

export const REFRESHABLE_FIELDS = ["name", "shortName", "street", "postalCode", "city"] as const;
export type RefreshableField = (typeof REFRESHABLE_FIELDS)[number];

export type RefreshFieldDiff = {
  field: RefreshableField;
  label: string;
  current: string;
  next: string;
};

const FIELD_LABELS: Record<RefreshableField, string> = {
  name: "Naziv",
  shortName: "Skraćeni naziv",
  street: "Ulica i broj",
  postalCode: "Poštanski broj",
  city: "Grad",
};

export function knownRefreshSource(source: string | null | undefined): source is "COURT" | PublicRegisterSource {
  return source === "COURT" || isPublicRegisterSource(source);
}

function filled(value: string | null | undefined): string | null {
  const text = String(value ?? "").trim();
  return text ? text : null;
}

export function diffRefreshFields(
  current: Record<RefreshableField, string | null | undefined>,
  incoming: Partial<Record<RefreshableField, string | null | undefined>>,
): RefreshFieldDiff[] {
  const diffs: RefreshFieldDiff[] = [];
  for (const field of REFRESHABLE_FIELDS) {
    const next = filled(incoming[field]);
    if (!next) continue;
    const now = filled(current[field]) ?? "";
    if (now === next) continue;
    diffs.push({ field, label: FIELD_LABELS[field], current: now || "—", next });
  }
  return diffs;
}

export async function loadRegistryRefreshProposal(customer: {
  dataSource: string | null;
  sourceRecordKey: string | null;
  oib: string | null;
  type: string;
  name: string;
  shortName: string | null;
  street: string | null;
  postalCode: string | null;
  city: string | null;
}): Promise<
  | { kind: "unavailable"; error: string }
  | { kind: "none" }
  | { kind: "ready"; diffs: RefreshFieldDiff[]; proposed: Partial<Record<RefreshableField, string>> }
> {
  if (customer.type === "PERSON") return { kind: "none" };
  if (!knownRefreshSource(customer.dataSource)) return { kind: "none" };

  let incoming: Partial<Record<RefreshableField, string | null>> = {};
  if (customer.dataSource === "COURT") {
    if (!customer.oib) return { kind: "unavailable", error: "Kartica nema OIB za Sudski registar." };
    try {
      const data = await fetchCompanyByOibFromSudreg(customer.oib);
      incoming = {
        name: data.name,
        shortName: data.shortName,
        street: data.street,
        postalCode: data.postalCode,
        city: data.city,
      };
    } catch (error) {
      const code = error instanceof SudregError ? error.code : "SUDREG_SERVER_ERROR";
      return { kind: "unavailable", error: code === "SUDREG_RATE_LIMITED"
        ? "Dosegnuto je ograničenje Sudskog registra. Pokušaj ponovno za minutu."
        : "Provjera trenutačno nije moguća" };
    }
  } else {
    if (!customer.sourceRecordKey) {
      return { kind: "unavailable", error: "Kartica nema ključ zapisa u javnom registru." };
    }
    const record = await getPublicRegisterRecord(customer.dataSource, customer.sourceRecordKey);
    if (!record) return { kind: "unavailable", error: "Javni registar trenutačno nije dostupan." };
    incoming = {
      name: record.name,
      shortName: record.shortName,
      street: record.address,
      postalCode: record.postalCode,
      city: record.city,
    };
  }

  const diffs = diffRefreshFields(customer, incoming);
  const proposed: Partial<Record<RefreshableField, string>> = {};
  for (const diff of diffs) proposed[diff.field] = diff.next;
  return { kind: "ready", diffs, proposed };
}

export function applyRefreshProposal(
  current: {
    name: string;
    shortName: string | null;
    street: string | null;
    postalCode: string | null;
    city: string | null;
  },
  proposed: Partial<Record<RefreshableField, string>>,
) {
  const next = {
    name: filled(proposed.name) ?? current.name,
    shortName: filled(proposed.shortName) ?? current.shortName,
    street: filled(proposed.street) ?? current.street,
    postalCode: filled(proposed.postalCode) ?? current.postalCode,
    city: filled(proposed.city) ?? current.city,
  };
  return { ...next, address: composeAddress(next.street, next.postalCode, next.city) };
}
