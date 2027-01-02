/** Klijentski ugovor birača. Široka /api/customers/search ostaje za popis Kupci. */

export type PickerItemKind = "customer" | "manager";

export type PickerSearchItem = {
  id: string;
  name: string;
  shortName: string | null;
  oib: string | null;
  city: string | null;
  address: string | null;
  category: string | null;
  categoryReviewRequired: boolean;
  kind: PickerItemKind;
};

export type PickerBuilding = {
  id: string;
  name: string;
  address: string | null;
  city: string | null;
  oib: string | null;
};

export type PickerBuildingGroup = {
  managerId: string;
  managerName: string;
  managerOib: string | null;
  total: number;
  page: number;
  pageSize: number;
  buildings: PickerBuilding[];
};

export type PickerSearchResponse = {
  items: PickerSearchItem[];
  buildingGroups: PickerBuildingGroup[];
};

export const PICKER_ITEM_LIMIT = 20;
export const PICKER_BUILDING_PAGE_SIZE = 20;
export const LOCAL_SEARCH_DELAY_MS = 200;
export const REGISTRY_SEARCH_DELAY_MS = 800;
/** Modal novog kupca otvara se samo gumbom, nikad istekom vremena. */
export const NAME_MODAL_DELAY_MS = 800;
export const CUSTOMER_NOT_FOUND_MESSAGE = "Kupac nije pronađen";

export const NO_REGISTRY_RESULT_MESSAGE =
  "Kupac nije pronađen u Sudskom registru. Ako je riječ o obrtu, odaberite ručni unos. Za udruge, javne ustanove i druge organizacije možete pretražiti ostale registre.";

export const REGISTRY_UNAVAILABLE_MESSAGE = "Provjera trenutačno nije moguća";

export function emptyPickerSearch(): PickerSearchResponse {
  return { items: [], buildingGroups: [] };
}

export function pickerHasLocalHits(result: PickerSearchResponse | null | undefined): boolean {
  return Boolean(result && (result.items.length > 0 || result.buildingGroups.length > 0));
}

export function pickerQueryKey(oib: string, name: string): string {
  return `${oib.trim()}|${name.trim()}`;
}

function exactLabel(value: string | null | undefined, term: string) {
  return Boolean(value && value.trim().toLocaleLowerCase("hr") === term.trim().toLocaleLowerCase("hr"));
}

/** Jasan pogodak upravitelja: točan OIB ili točan naziv, bez drugih kupaca. */
export function clearManagerHit(
  result: PickerSearchResponse | null | undefined,
  query: { oib?: string; name?: string },
): PickerSearchItem | null {
  if (!result) return null;
  const managers = result.items.filter((item) => item.kind === "manager");
  if (managers.length !== 1) return null;
  const manager = managers[0];
  const oib = String(query.oib ?? "").trim();
  if (/^\d{11}$/.test(oib) && manager.oib === oib && result.items.length === 1) return manager;
  const name = String(query.name ?? "").trim();
  if (!oib && name && result.items.length === 1 && (exactLabel(manager.name, name) || exactLabel(manager.shortName, name))) {
    return manager;
  }
  return null;
}

export function isPickerSearchResponse(value: unknown): value is PickerSearchResponse {
  if (!value || typeof value !== "object") return false;
  const body = value as PickerSearchResponse;
  return Array.isArray(body.items) && Array.isArray(body.buildingGroups);
}
