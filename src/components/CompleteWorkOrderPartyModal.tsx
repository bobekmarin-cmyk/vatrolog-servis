"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import CustomerDialog from "@/components/ui/CustomerDialog";
import {
  customerCategoryLabel,
  type CustomerCategoryValue,
} from "@/lib/customerCategory";
import { splitPersonName } from "@/lib/customerIdentity";
import { completeMissingFields, missingFieldClass } from "@/lib/workOrderCompleteFields";

const CUSTOMER_CATEGORIES: CustomerCategoryValue[] = [
  "COMPANY",
  "CRAFT",
  "PUBLIC",
  "ASSOCIATION",
  "PERSON",
  "OTHER",
];
const MANAGER_CATEGORIES: CustomerCategoryValue[] = [
  "COMPANY",
  "CRAFT",
  "PUBLIC",
  "ASSOCIATION",
  "MANAGER",
  "OTHER",
];

export type CompletePartyCustomer = {
  name: string;
  category: string | null;
  categoryReviewRequired: boolean;
  oib: string | null;
  street: string | null;
  postalCode: string | null;
  city: string | null;
  address: string | null;
};

export type CompletePartyBuilding = {
  name: string;
  street: string | null;
  postalCode: string | null;
  city: string | null;
  oib: string | null;
};

type Props = {
  orderId: string;
  missing: string[];
  customer: CompletePartyCustomer;
  building?: CompletePartyBuilding | null;
  invoiceTo?: "BUILDING" | "MANAGER" | null;
};

export default function CompleteWorkOrderPartyModal({
  orderId,
  missing,
  customer,
  building,
  invoiceTo,
}: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const missingFields = useMemo(() => completeMissingFields(missing), [missing]);
  const isBuilding = Boolean(building);
  const categoryChoices = isBuilding ? MANAGER_CATEGORIES : CUSTOMER_CATEGORIES;
  const needsCategory = customer.categoryReviewRequired || !customer.category;
  const initialCategory = (needsCategory ? "" : customer.category) as CustomerCategoryValue | "";
  const person = splitPersonName(customer.name);

  const [category, setCategory] = useState<CustomerCategoryValue | "">(initialCategory);
  const [name, setName] = useState(customer.name);
  const [firstName, setFirstName] = useState(person.firstName);
  const [lastName, setLastName] = useState(person.lastName);
  const [oib, setOib] = useState(customer.oib ?? "");
  const [street, setStreet] = useState(customer.street ?? "");
  const [postalCode, setPostalCode] = useState(customer.postalCode ?? "");
  const [city, setCity] = useState(customer.city ?? "");
  const [buildingName, setBuildingName] = useState(building?.name ?? "");
  const [buildingStreet, setBuildingStreet] = useState(building?.street ?? "");
  const [buildingPostalCode, setBuildingPostalCode] = useState(building?.postalCode ?? "");
  const [buildingCity, setBuildingCity] = useState(building?.city ?? "");
  const [buildingOib, setBuildingOib] = useState(building?.oib ?? "");
  const [invoiceChoice, setInvoiceChoice] = useState<"BUILDING" | "MANAGER" | "">(invoiceTo ?? "");

  const oibLocked = Boolean(customer.oib);
  const isPerson = category === "PERSON";
  const showLegacyAddress = Boolean(customer.address) && !street.trim() && !postalCode.trim() && !city.trim();

  function resetFromProps() {
    const nextPerson = splitPersonName(customer.name);
    setCategory(initialCategory);
    setName(customer.name);
    setFirstName(nextPerson.firstName);
    setLastName(nextPerson.lastName);
    setOib(customer.oib ?? "");
    setStreet(customer.street ?? "");
    setPostalCode(customer.postalCode ?? "");
    setCity(customer.city ?? "");
    setBuildingName(building?.name ?? "");
    setBuildingStreet(building?.street ?? "");
    setBuildingPostalCode(building?.postalCode ?? "");
    setBuildingCity(building?.city ?? "");
    setBuildingOib(building?.oib ?? "");
    setInvoiceChoice(invoiceTo ?? "");
    setError(null);
  }

  function openModal() {
    resetFromProps();
    setOpen(true);
  }

  function closeWithoutSave() {
    if (saving) return;
    setOpen(false);
    setError(null);
  }

  async function save() {
    if (saving) return;
    setSaving(true);
    setError(null);
    const scrollY = window.scrollY;
    const form = new FormData();
    form.set("requestKey", crypto.randomUUID());
    form.set("allowIncomplete", "1");
    if (category) form.set("category", category);
    if (isPerson) {
      form.set("firstName", firstName);
      form.set("lastName", lastName);
      form.set("name", `${firstName} ${lastName}`.trim());
    } else {
      form.set("name", name);
    }
    form.set("oib", oibLocked ? (customer.oib ?? "") : oib);
    form.set("street", street);
    form.set("postalCode", postalCode);
    form.set("city", city);
    if (building) {
      form.set("buildingName", buildingName);
      form.set("buildingStreet", buildingStreet);
      form.set("buildingPostalCode", buildingPostalCode);
      form.set("buildingCity", buildingCity);
      form.set("buildingOib", buildingOib);
      if (invoiceChoice) form.set("invoiceTo", invoiceChoice);
    }

    try {
      const res = await fetch(`/api/work-orders/${orderId}/complete`, {
        method: "POST",
        headers: { Accept: "application/json" },
        body: form,
      });
      const body = (await res.json().catch(() => null)) as null | { error?: string; missing?: string[] };
      if (!res.ok) {
        const extra = body?.missing?.length ? ` Nedostaje: ${body.missing.join(", ")}.` : "";
        setError(`${body?.error ?? "Dopuna nije spremljena."}${extra}`);
        setSaving(false);
        return;
      }
      setOpen(false);
      router.refresh();
      window.scrollTo(0, scrollY);
    } catch {
      setError("Dopuna nije spremljena.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <button
        type="button"
        className="btn btn-outline shrink-0 px-2.5 py-1 text-xs"
        onClick={openModal}
      >
        Dopuni podatke
      </button>
      <CustomerDialog
        open={open}
        title="Dopuni podatke"
        onClose={closeWithoutSave}
        size={isBuilding ? "xl" : "lg"}
        footer={
          <>
            <button type="button" className="btn btn-outline px-4" onClick={closeWithoutSave} disabled={saving}>
              Odustani
            </button>
            <button type="button" className="btn btn-primary px-4" onClick={() => void save()} disabled={saving}>
              {saving ? "Spremam…" : "Spremi"}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          {missing.length ? (
            <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              Nedostaje: {missing.join(", ")}
            </p>
          ) : null}

          {building ? (
            <fieldset className="space-y-3">
              <legend className="text-sm font-semibold">Zgrada</legend>
              <Field
                label="Naziv zgrade"
                value={buildingName}
                onChange={setBuildingName}
                missing={missingFields.has("buildingName")}
              />
              <Field
                label="Ulica i broj"
                value={buildingStreet}
                onChange={setBuildingStreet}
                missing={missingFields.has("buildingStreet")}
              />
              <div className="grid gap-3 sm:grid-cols-2">
                <Field
                  label="Poštanski broj"
                  value={buildingPostalCode}
                  onChange={setBuildingPostalCode}
                  missing={missingFields.has("buildingPostalCode")}
                />
                <Field
                  label="Grad"
                  value={buildingCity}
                  onChange={setBuildingCity}
                  missing={missingFields.has("buildingCity")}
                />
              </div>
              <Field
                label="OIB zgrade"
                value={buildingOib}
                onChange={setBuildingOib}
                missing={missingFields.has("buildingOib")}
                help="OIB upravitelja se ne prenosi na zgradu."
              />
              <fieldset className={`space-y-1 rounded-md p-2 ${missingFields.has("invoiceTo") ? "border border-amber-500 bg-amber-50" : ""}`}>
                <legend className="label">Na koga glasi račun</legend>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="radio"
                    name="complete-invoice-to"
                    checked={invoiceChoice === "BUILDING"}
                    onChange={() => setInvoiceChoice("BUILDING")}
                  />
                  Stambena zgrada
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="radio"
                    name="complete-invoice-to"
                    checked={invoiceChoice === "MANAGER"}
                    onChange={() => setInvoiceChoice("MANAGER")}
                  />
                  Upravitelj
                </label>
              </fieldset>
            </fieldset>
          ) : null}

          <fieldset className="space-y-3">
            <legend className="text-sm font-semibold">{building ? "Upravitelj" : "Kupac"}</legend>
            <div className={`space-y-2 rounded-md p-2 ${missingFields.has("category") ? "border border-amber-500 bg-amber-50" : ""}`}>
              <div className="label">Kategorija</div>
              <div className="flex flex-wrap gap-2">
                {categoryChoices.map((choice) => (
                  <button
                    key={choice}
                    type="button"
                    aria-pressed={category === choice}
                    className={`btn ${category === choice ? "btn-primary" : "btn-outline"} px-2.5 py-1 text-xs`}
                    onClick={() => setCategory(choice)}
                  >
                    {customerCategoryLabel(choice)}
                  </button>
                ))}
              </div>
              {needsCategory && !category ? (
                <p className="help">Odaberite kategoriju, npr. Tvrtka, zatim spremite.</p>
              ) : null}
            </div>

            {isPerson ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <Field
                  label="Ime"
                  value={firstName}
                  onChange={setFirstName}
                  missing={missingFields.has("firstName")}
                />
                <Field
                  label="Prezime"
                  value={lastName}
                  onChange={setLastName}
                  missing={missingFields.has("lastName")}
                />
              </div>
            ) : (
              <Field label="Naziv" value={name} onChange={setName} missing={missingFields.has("name")} />
            )}

            <Field
              label="OIB"
              value={oib}
              onChange={setOib}
              missing={missingFields.has("oib")}
              readOnly={oibLocked}
              help={oibLocked ? "OIB je zaključan i ne može se mijenjati." : undefined}
            />
            {showLegacyAddress ? (
              <p className="help">
                Spremljena adresa: {customer.address}. Ulica, poštanski broj i grad nisu razdvojeni; unesite ih ručno, bez nagađanja.
              </p>
            ) : null}
            <Field label="Ulica i broj" value={street} onChange={setStreet} missing={missingFields.has("street")} />
            <div className="grid gap-3 sm:grid-cols-2">
              <Field
                label="Poštanski broj"
                value={postalCode}
                onChange={setPostalCode}
                missing={missingFields.has("postalCode")}
              />
              <Field label="Grad" value={city} onChange={setCity} missing={missingFields.has("city")} />
            </div>
          </fieldset>

          {error ? (
            <p className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700" role="alert">
              {error}
            </p>
          ) : null}
        </div>
      </CustomerDialog>
    </>
  );
}

function Field({
  label,
  value,
  onChange,
  missing,
  readOnly,
  help,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  missing?: boolean;
  readOnly?: boolean;
  help?: string;
}) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      <input
        className={`input ${missingFieldClass(Boolean(missing))}`}
        value={value}
        readOnly={readOnly}
        onChange={(event) => onChange(event.target.value)}
      />
      {help ? <span className="help">{help}</span> : null}
    </label>
  );
}
