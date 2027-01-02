import type { ExtinguisherFormManufacturer, ExtinguisherFormType } from "./extinguisherFormCatalog";

const columns = [
  { code: "STORED_PRESSURE", label: "Stalni tlak" },
  { code: "CARTRIDGE", label: "Bočica" },
  { code: "CO2", label: "CO₂" },
];

type TypeGroup = {
  code: string;
  label: string;
  types: ExtinguisherFormType[];
  favorites: ExtinguisherFormType[];
};

/** Veze stižu po redoslijedu proizvođača; dodatne izvedbe slijede iza standardnih. */
export function groupManufacturerTypes(
  types: ExtinguisherFormType[],
  links: ExtinguisherFormManufacturer["supportedTypes"],
) {
  const byId = new Map(types.map((type) => [type.id, type]));
  const groups = new Map<string, TypeGroup>(
    columns.map((column) => [column.code, { ...column, types: [], favorites: [] }]),
  );
  for (const link of links) {
    const type = byId.get(link.extinguisherTypeId);
    if (!type) continue;
    const code = type.construction?.code ?? "";
    let group = groups.get(code);
    if (!group) {
      group = { code, label: type.construction?.label ?? "Bez izvedbe", types: [], favorites: [] };
      groups.set(code, group);
    }
    group.types.push(type);
    if (link.favorite) group.favorites.push(type);
  }
  const all = Array.from(groups.values());
  return {
    buttons: all.filter((group, index) => index < columns.length || group.favorites.length),
    options: all.filter((group) => group.types.length),
  };
}
