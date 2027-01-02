"use client";

import { useEffect, useState } from "react";
import CustomerIdentityForm, { type CustomerIdentityFormValue } from "@/components/CustomerIdentityForm";
import { composeAddress, customerKindLabel, personDisplayName } from "@/lib/customerIdentity";
import type { CustomerDTO } from "@/lib/registryLookupClient";

type Props = {
  defaultCustomer?: CustomerDTO | null;
  onChange: (customer: CustomerDTO | null) => void;
  onBlockingChange?: (blocked: boolean) => void;
  inlineCreate: boolean;
  duplicatesEnabled?: boolean;
  onBuilding?: () => void;
};

type CustomerSummary = Omit<CustomerDTO, "id" | "kind"> & { kind?: string };

export default function CustomerPicker({ defaultCustomer = null, onChange, onBlockingChange, inlineCreate, duplicatesEnabled = false, onBuilding }: Props) {
  const [selected, setSelected] = useState(defaultCustomer);
  const [confirmed, setConfirmed] = useState<CustomerSummary | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [duplicateMatches, setDuplicateMatches] = useState<CustomerDTO[]>([]);
  const [pendingDraft, setPendingDraft] = useState<CustomerIdentityFormValue | null>(null);

  const blocked = inlineCreate ? !confirmed : !selected;
  useEffect(() => {
    onBlockingChange?.(blocked);
  }, [blocked, onBlockingChange]);

  function select(customer: CustomerDTO | null) {
    setSelected(customer);
    setConfirmed(null);
    setError(null);
    onChange(customer);
  }

  function confirmExisting() {
    if (!selected) return;
    if (selected.buildingId && selected.invoiceTo !== "BUILDING" && selected.invoiceTo !== "MANAGER") {
      setError("Odaberi na koga glasi račun.");
      return;
    }
    setConfirmed(selected);
  }

  function confirmDraft(value: CustomerIdentityFormValue) {
    setConfirmed({
      name: value.type === "PERSON" ? personDisplayName(value.firstName, value.lastName) : value.name.trim(),
      kind: customerKindLabel(value.type),
      oib: value.oib,
      address: composeAddress(value.street, value.postalCode, value.city),
      contactPerson: value.contactPerson,
      phone: value.phone,
    });
  }

  async function quickCreate(value: CustomerIdentityFormValue, duplicate?: { allowDuplicateOib: string; confirmedMatchIds: string }) {
    setError(null);
    setSaving(true);
    try {
      const res = await fetch("/api/customers/quick-create", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          ...value,
          ...duplicate,
          requestKey: typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
        }),
      });
      const json = (await res.json()) as { error?: string; customer?: CustomerDTO; matches?: CustomerDTO[] };
      if (res.status === 409 && json.matches?.length) {
        setPendingDraft(value);
        setDuplicateMatches(json.matches);
        setError(json.error ?? "Kupac s tim OIB-om već postoji");
        return;
      }
      if (!res.ok || !json.customer) {
        setError(json.error ?? "Ne mogu kreirati kupca.");
        return;
      }
      select(json.customer);
    } catch {
      setError("Ne mogu kreirati kupca.");
    } finally {
      setSaving(false);
    }
  }

  const summary = confirmed ?? selected;
  return (
    <div>
      {inlineCreate && (
        <div className="mb-2 flex items-center gap-2 text-sm font-medium">
          {confirmed ? "Kupac" : "Odabir kupca"}
          {confirmed ? (
            <span className="badge badge-tight badge-success" role="status">Potvrđeno</span>
          ) : (
            <span className="badge badge-tight badge-info">Obavezno</span>
          )}
        </div>
      )}
      <input type="hidden" name="customerId" value={selected?.id ?? ""} />
      <input type="hidden" name="buildingId" value={selected?.buildingId ?? ""} />
      <input type="hidden" name="invoiceTo" value={selected?.invoiceTo ?? ""} />
      {summary && (
        <div className="space-y-2 rounded-md bg-white p-3 text-sm">
          {selected?.buildingId ? (
            <>
              <div>
                <p className="text-xs font-semibold text-(--muted)">Zgrada</p>
                <div className="font-medium">{selected.buildingName}</div>
                <div className="break-words text-(--muted)">
                  {[selected.buildingOib ? `OIB ${selected.buildingOib}` : null, selected.buildingCity, selected.buildingAddress]
                    .filter(Boolean).join(" · ")}
                </div>
              </div>
              <div>
                <p className="text-xs font-semibold text-(--muted)">Upravitelj</p>
                <div className="font-medium">{summary.name}</div>
                <div className="break-words text-(--muted)">
                  {[summary.oib && `OIB ${summary.oib}`, summary.address].filter(Boolean).join(" · ")}
                </div>
              </div>
              {inlineCreate && !confirmed && (
                <div className="flex flex-wrap gap-2">
                  {(["BUILDING", "MANAGER"] as const).map((choice) => (
                    <button
                      key={choice}
                      type="button"
                      aria-pressed={selected.invoiceTo === choice}
                      className={`btn ${selected.invoiceTo === choice ? "btn-primary" : "btn-outline"}`}
                      onClick={() => select({ ...selected, invoiceTo: choice })}
                    >
                      {choice === "BUILDING" ? "Račun glasi na zgradu" : "Račun glasi na upravitelja"}
                    </button>
                  ))}
                </div>
              )}
            </>
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 break-words font-medium">
                  {summary.name}
                </div>
                {!confirmed && <span className="badge badge-tight badge-success whitespace-nowrap">Odabrano</span>}
              </div>
              <div className="break-words text-(--muted)">
                {[confirmed?.kind ?? summary.shortName, summary.oib && `OIB ${summary.oib}`, summary.address,
                  summary.contactPerson, summary.phone].filter(Boolean).join(" · ")}
              </div>
            </>
          )}
          <button type="button" className="mt-2 text-sm underline" onClick={() => confirmed ? setConfirmed(null) : select(null)}>
            {confirmed ? "Uredi" : "Promijeni kupca"}
          </button>
        </div>
      )}
      {selected && inlineCreate && !confirmed && (
        <button type="button" className="btn btn-primary mt-3 w-full" onClick={confirmExisting}>
          Potvrdi kupca
        </button>
      )}
      {/* Keep confirmed controls mounted and enabled: FormData must include the entire draft. */}
      {!selected && (
        <fieldset hidden={Boolean(confirmed)} className="min-w-0" disabled={saving} onInput={() => setError(null)}>
          {inlineCreate && <input type="hidden" name="createCustomer" value="1" />}
          <CustomerIdentityForm
            namePrefix="newCustomer"
            duplicatesEnabled={duplicatesEnabled}
            onBuilding={onBuilding}
            onExisting={select}
            onConfirm={inlineCreate ? confirmDraft : undefined}
            onQuickCreate={inlineCreate ? undefined : quickCreate}
          />
          {saving && <p role="status" className="help">Spremam kupca…</p>}
          {error && <p role="alert" className="mt-2 text-sm text-rose-700">{error}</p>}
          {duplicateMatches.length > 0 && (
            <div className="mt-2 space-y-1 text-sm">
              {duplicateMatches.map((match) => (
                <button key={match.id} type="button" className="block underline" onClick={() => select(match)}>
                  Odaberi postojećeg: {match.name}
                </button>
              ))}
              {duplicatesEnabled && pendingDraft ? (
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => void quickCreate(pendingDraft, {
                    allowDuplicateOib: "1",
                    confirmedMatchIds: duplicateMatches.map((item) => item.id).join(","),
                  })}
                >
                  Ipak dodaj drugog kupca
                </button>
              ) : null}
            </div>
          )}
        </fieldset>
      )}
    </div>
  );
}
