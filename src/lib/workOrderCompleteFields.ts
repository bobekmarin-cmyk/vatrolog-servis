export type CompleteMissingField =
  | "category"
  | "name"
  | "firstName"
  | "lastName"
  | "oib"
  | "street"
  | "postalCode"
  | "city"
  | "buildingName"
  | "buildingStreet"
  | "buildingPostalCode"
  | "buildingCity"
  | "buildingOib"
  | "invoiceTo";

const ADDRESS_LABELS = new Set(["Puna adresa", "Puna adresa zgrade", "Puna adresa upravitelja"]);

/** Koja polja u modalu označiti prema popisu nedostataka s naloga. */
export function completeMissingFields(missing: string[]): Set<CompleteMissingField> {
  const fields = new Set<CompleteMissingField>();
  for (const label of missing) {
    if (label === "Potvrđena kategorija") fields.add("category");
    if (label === "Naziv" || label === "Naziv upravitelja") fields.add("name");
    if (label === "Ime i prezime") {
      fields.add("firstName");
      fields.add("lastName");
    }
    if (label === "OIB" || label === "OIB nije valjan" || label === "Valjan OIB upravitelja") fields.add("oib");
    if (label === "Naziv zgrade") fields.add("buildingName");
    if (label === "OIB zgrade nije valjan") fields.add("buildingOib");
    if (label === "Na koga glasi račun") fields.add("invoiceTo");
    if (ADDRESS_LABELS.has(label) || label === "Puna adresa") {
      if (label === "Puna adresa zgrade") {
        fields.add("buildingStreet");
        fields.add("buildingPostalCode");
        fields.add("buildingCity");
      } else {
        fields.add("street");
        fields.add("postalCode");
        fields.add("city");
      }
    }
  }
  return fields;
}

export function missingFieldClass(active: boolean): string {
  return active ? "border-amber-500 bg-amber-50" : "";
}
