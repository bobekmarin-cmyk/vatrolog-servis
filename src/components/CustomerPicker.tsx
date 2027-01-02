"use client";

import { useEffect, useState } from "react";
import CustomerIdentityForm, { type CustomerIdentityFormValue } from "@/components/CustomerIdentityForm";
import type { BuildingDraft } from "@/components/BuildingEntryForm";
import { composeAddress, customerKindLabel, personDisplayName } from "@/lib/customerIdentity";
import type { CustomerDTO } from "@/lib/registryLookupClient";

type Props = {
  defaultCustomer?: CustomerDTO | null;
  onChange: (customer: CustomerDTO | null) => void;
  onBlockingChange?: (blocked: boolean) => void;
  inlineCreate: boolean;
  duplicatesEnabled?: boolean;
  onBuilding?: () => void;
  onBuildingSelected?: (selected: boolean) => void;
};

type CustomerSummary = Omit<CustomerDTO, "id" | "kind"> & { kind?: string };

export default function CustomerPicker({ defaultCustomer = null, onChange, onBlockingChange, inlineCreate, duplicatesEnabled = false, onBuildingSelected }: Props) {
  const [selected, setSelected] = useState(defaultCustomer);
  const [confirmed, setConfirmed] = useState<CustomerSummary | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [duplicateMatches, setDuplicateMatches] = useState<CustomerDTO[]>([]);
  const [pendingDraft, setPendingDraft] = useState<CustomerIdentityFormValue | null>(null);
  const [buildingDraft, setBuildingDraft] = useState<BuildingDraft | null>(null);
  const [openNewToken, setOpenNewToken] = useState(0);
  const [invoiceHint, setInvoiceHint] = useState<{
    suggestedInvoiceTo: "BUILDING" | "MANAGER" | null;
    suggestedInvoiceSource: "BUILDING" | "MANAGER" | null;
  } | null>(null);

  const blocked = inlineCreate ? !confirmed : !selected;
  useEffect(() => {
    onBlockingChange?.(blocked);
  }, [blocked, onBlockingChange]);

  useEffect(() => {
    const buildingId = selected?.buildingId;
    if (!buildingId) {
      setInvoiceHint(null);
      return;
    }
    let alive = true;
    fetch(`/api/buildings/${encodeURIComponent(buildingId)}`)
      .then(async (res) => {
        const json = await res.json().catch(() => null);
        if (!alive) return;
        if (!res.ok) {
          setInvoiceHint(null);
          return;
        }
        setInvoiceHint({
          suggestedInvoiceTo: json?.suggestedInvoiceTo === "BUILDING" || json?.suggestedInvoiceTo === "MANAGER"
            ? json.suggestedInvoiceTo
            : null,
          suggestedInvoiceSource: json?.suggestedInvoiceSource === "BUILDING" || json?.suggestedInvoiceSource === "MANAGER"
            ? json.suggestedInvoiceSource
            : null,
        });
      })
      .catch(() => {
        if (alive) setInvoiceHint(null);
      });
    return () => {
      alive = false;
    };
  }, [selected?.buildingId]);

  function select(customer: CustomerDTO | null) {
    setSelected(customer);
    setConfirmed(null);
    setBuildingDraft(null);
    setError(null);
    onChange(customer);
    onBuildingSelected?.(Boolean(customer?.buildingId || customer?.buildingName));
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
    setBuildingDraft(null);
    setConfirmed({
      name: value.type === "PERSON" ? personDisplayName(value.firstName, value.lastName) : value.name.trim(),
      kind: customerKindLabel(value.type),
      oib: value.oib,
      address: composeAddress(value.street, value.postalCode, value.city),
      contactPerson: value.contactPerson,
      phone: value.phone,
    });
  }

  function confirmBuilding(draft: BuildingDraft) {
    const managerAddress = composeAddress(draft.managerStreet, draft.managerPostalCode, draft.managerCity);
    const next: CustomerDTO = {
      id: draft.managerCustomerId,
      name: draft.managerName,
      oib: draft.managerOib || null,
      address: managerAddress,
      kind: "manager",
      category: draft.managerCategory || null,
      buildingName: draft.buildingName,
      buildingAddress: composeAddress(draft.buildingStreet, draft.buildingPostalCode, draft.buildingCity),
      buildingCity: draft.buildingCity,
      buildingOib: draft.buildingOib || null,
      invoiceTo: draft.invoiceTo === "BUILDING" || draft.invoiceTo === "MANAGER" ? draft.invoiceTo : null,
    };
    setBuildingDraft(draft);
    setSelected(next);
    setConfirmed({
      name: draft.managerName,
      kind: "Upravitelj",
      oib: draft.managerOib,
      address: managerAddress,
    });
    setError(null);
    onChange(next);
    onBuildingSelected?.(true);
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
      {!buildingDraft && <input type="hidden" name="customerId" value={selected?.id ?? ""} />}
      <input type="hidden" name="buildingId" value={selected?.buildingId ?? ""} />
      {!buildingDraft && <input type="hidden" name="invoiceTo" value={selected?.invoiceTo ?? ""} />}
      {summary && (
        <div className="space-y-2 rounded-md bg-white p-3 text-sm">
          {selected?.buildingId || selected?.buildingName ? (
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
                <div className="space-y-2">
                  {invoiceHint?.suggestedInvoiceTo ? (
                    <p className="help">
                      {invoiceHint.suggestedInvoiceSource === "BUILDING"
                        ? `Postavka zgrade: ${invoiceHint.suggestedInvoiceTo === "BUILDING" ? "zgrada" : "upravitelj"}. Potvrdite izbor.`
                        : `Prijedlog upravitelja: ${invoiceHint.suggestedInvoiceTo === "BUILDING" ? "zgrada" : "upravitelj"}. Potvrdite izbor.`}
                    </p>
                  ) : selected.buildingId ? (
                    <p className="help">Nema prijedloga. Izbor potvrdite prije spremanja naloga.</p>
                  ) : null}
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
          <button type="button" className="mt-2 text-sm underline" onClick={() => {
            if (confirmed) {
              setConfirmed(null);
              if (buildingDraft) setOpenNewToken((n) => n + 1);
              return;
            }
            select(null);
          }}>
            {confirmed ? "Uredi" : "Promijeni kupca"}
          </button>
        </div>
      )}
      {selected && inlineCreate && !confirmed && (
        <button type="button" className="btn btn-primary mt-3 w-full" onClick={confirmExisting}>
          Potvrdi kupca
        </button>
      )}
      {error && selected && <p role="alert" className="mt-2 text-sm text-rose-700">{error}</p>}
      {selected && inlineCreate && !confirmed && (
        <button
          type="button"
          className="btn btn-outline mt-2 w-full"
          onClick={() => {
            select(null);
            setOpenNewToken((n) => n + 1);
          }}
        >
          ＋ Novi kupac
        </button>
      )}
      {/* Keep confirmed controls mounted and enabled: FormData must include the entire draft. */}
      {(!selected || Boolean(buildingDraft)) && (
        <fieldset hidden={Boolean(confirmed) || Boolean(selected && !buildingDraft)} className="min-w-0" disabled={saving} onInput={() => setError(null)}>
          {inlineCreate && !buildingDraft && <input type="hidden" name="createCustomer" value="1" />}
          <CustomerIdentityForm
            namePrefix="newCustomer"
            duplicatesEnabled={duplicatesEnabled}
            persistBuilding={false}
            openNewToken={openNewToken}
            onBuildingConfirm={inlineCreate ? confirmBuilding : undefined}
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
