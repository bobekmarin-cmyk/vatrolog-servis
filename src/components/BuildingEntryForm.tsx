"use client";

import { useEffect, useState } from "react";
import { lookupCustomer } from "@/lib/registryLookupClient";
import { searchPicker } from "@/lib/customerSearch";
import type { PickerSearchItem } from "@/lib/customerPickerContract";

export type BuildingDraft = {
  buildingName: string;
  buildingStreet: string;
  buildingPostalCode: string;
  buildingCity: string;
  buildingOib: string;
  invoiceTo: "BUILDING" | "MANAGER" | "";
  managerCustomerId: string;
  managerName: string;
  managerOib: string;
  managerStreet: string;
  managerPostalCode: string;
  managerCity: string;
  createManager: boolean;
};

const emptyDraft = (): BuildingDraft => ({
  buildingName: "",
  buildingStreet: "",
  buildingPostalCode: "",
  buildingCity: "",
  buildingOib: "",
  invoiceTo: "",
  managerCustomerId: "",
  managerName: "",
  managerOib: "",
  managerStreet: "",
  managerPostalCode: "",
  managerCity: "",
  createManager: false,
});

export default function BuildingEntryForm({
  persist = false,
  onCancel,
  onBlockingChange,
}: {
  persist?: boolean;
  onCancel?: () => void;
  onBlockingChange?: (blocked: boolean) => void;
}) {
  const [draft, setDraft] = useState<BuildingDraft>(emptyDraft);
  const [hits, setHits] = useState<PickerSearchItem[]>([]);
  const [lookupNote, setLookupNote] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const managerReady = draft.managerCustomerId
    ? true
    : Boolean(draft.createManager && draft.managerName.trim() && draft.managerOib.trim() && draft.managerStreet.trim() && draft.managerCity.trim());
  const buildingReady = Boolean(draft.buildingName.trim() && draft.buildingStreet.trim() && draft.buildingPostalCode.trim() && draft.buildingCity.trim());
  const blocked = !(managerReady && buildingReady && (draft.invoiceTo === "BUILDING" || draft.invoiceTo === "MANAGER"));

  useEffect(() => {
    onBlockingChange?.(blocked);
  }, [blocked, onBlockingChange]);

  function patch(next: Partial<BuildingDraft>) {
    setDraft((prev) => ({ ...prev, ...next }));
  }

  async function searchManagers(term: string) {
    patch({ managerName: term, managerCustomerId: "", createManager: false });
    if (term.trim().length < 2) {
      setHits([]);
      return;
    }
    const result = await searchPicker({ q: term }, new AbortController().signal);
    setHits(result.items.filter((item) => item.kind === "manager" || item.category === "MANAGER" || item.category === "COMPANY" || item.category === "CRAFT"));
  }

  async function lookupManagerOib(oib: string) {
    patch({ managerOib: oib, createManager: true, managerCustomerId: "" });
    if (!/^\d{11}$/.test(oib)) return;
    setLookupNote("Provjeravam OIB upravitelja…");
    try {
      const result = await lookupCustomer(oib, "create", new AbortController().signal);
      if (result.kind === "existing") {
        patch({
          managerCustomerId: result.customer.id,
          managerName: result.customer.name,
          managerOib: result.customer.oib ?? oib,
          createManager: false,
        });
        setLookupNote("Pronađen je postojeći upravitelj. Povezat ćemo taj zapis.");
        return;
      }
      if (result.kind === "found") {
        patch({
          managerName: result.data.name || draft.managerName,
          managerStreet: result.data.street || draft.managerStreet,
          managerPostalCode: result.data.postalCode || draft.managerPostalCode,
          managerCity: result.data.city || draft.managerCity,
          createManager: true,
        });
        setLookupNote("Podaci iz Sudskog registra.");
        return;
      }
      setLookupNote(result.kind === "not_found" ? "Nije pronađeno u Sudskom registru. Unesite upravitelja ručno." : result.error);
    } catch {
      setLookupNote("Provjera trenutačno nije moguća");
    }
  }

  async function saveNow() {
    if (blocked || saving) return;
    setSaving(true);
    setError(null);
    const form = new FormData();
    form.set("buildingName", draft.buildingName);
    form.set("buildingStreet", draft.buildingStreet);
    form.set("buildingPostalCode", draft.buildingPostalCode);
    form.set("buildingCity", draft.buildingCity);
    form.set("buildingOib", draft.buildingOib);
    if (draft.managerCustomerId) form.set("managerCustomerId", draft.managerCustomerId);
    form.set("managerName", draft.managerName);
    form.set("managerOib", draft.managerOib);
    form.set("managerCategory", "MANAGER");
    form.set("managerStreet", draft.managerStreet);
    form.set("managerPostalCode", draft.managerPostalCode);
    form.set("managerCity", draft.managerCity);
    try {
      const res = await fetch("/api/buildings", {
        method: "POST",
        headers: { Accept: "application/json" },
        body: form,
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        setError(json?.error ?? "Spremanje zgrade nije uspjelo.");
        setSaving(false);
        return;
      }
      window.location.href = "/customers?category=BUILDING";
    } catch {
      setError("Spremanje zgrade nije uspjelo.");
      setSaving(false);
    }
  }

  return (
    <div className="space-y-3 rounded-md border border-[#dadadd] bg-white p-3">
      <p className="text-sm font-medium">Stambena zgrada</p>
      <p className="help">Naziv zgrade unosi se ručno. OIB zgrade je opcionalan i ne preuzima OIB upravitelja.</p>
      {!persist && (
        <>
          <input type="hidden" name="createBuilding" value="1" />
          <input type="hidden" name="createManager" value={draft.managerCustomerId ? "" : "1"} />
          <input type="hidden" name="customerId" value={draft.managerCustomerId} />
          <input type="hidden" name="invoiceTo" value={draft.invoiceTo} />
          <input type="hidden" name="buildingName" value={draft.buildingName} />
          <input type="hidden" name="buildingStreet" value={draft.buildingStreet} />
          <input type="hidden" name="buildingPostalCode" value={draft.buildingPostalCode} />
          <input type="hidden" name="buildingCity" value={draft.buildingCity} />
          <input type="hidden" name="buildingOib" value={draft.buildingOib} />
          <input type="hidden" name="newManagerName" value={draft.managerName} />
          <input type="hidden" name="newManagerOib" value={draft.managerOib} />
          <input type="hidden" name="newManagerStreet" value={draft.managerStreet} />
          <input type="hidden" name="newManagerPostalCode" value={draft.managerPostalCode} />
          <input type="hidden" name="newManagerCity" value={draft.managerCity} />
          <input type="hidden" name="newManagerCategory" value="MANAGER" />
        </>
      )}
      <label className="label" htmlFor="buildingName">Naziv zgrade</label>
      <input id="buildingName" className="input" value={draft.buildingName} onChange={(e) => patch({ buildingName: e.target.value })} />
      <div className="grid gap-3 @min-[28rem]:grid-cols-3">
        <div>
          <label className="label" htmlFor="buildingStreet">Ulica i broj</label>
          <input id="buildingStreet" className="input" value={draft.buildingStreet} onChange={(e) => patch({ buildingStreet: e.target.value })} />
        </div>
        <div>
          <label className="label" htmlFor="buildingPostalCode">Poštanski broj</label>
          <input id="buildingPostalCode" className="input" value={draft.buildingPostalCode} onChange={(e) => patch({ buildingPostalCode: e.target.value })} />
        </div>
        <div>
          <label className="label" htmlFor="buildingCity">Grad</label>
          <input id="buildingCity" className="input" value={draft.buildingCity} onChange={(e) => patch({ buildingCity: e.target.value })} />
        </div>
      </div>
      <label className="label" htmlFor="buildingOib">OIB zgrade (opcionalno)</label>
      <input id="buildingOib" className="input" value={draft.buildingOib} onChange={(e) => patch({ buildingOib: e.target.value })} />

      <label className="label">Upravitelj</label>
      <input
        className="input"
        placeholder="Naziv postojećeg upravitelja"
        value={draft.managerCustomerId ? draft.managerName : draft.createManager ? "" : draft.managerName}
        onChange={(e) => void searchManagers(e.target.value)}
      />
      {hits.length > 0 && !draft.managerCustomerId && (
        <ul className="space-y-1">
          {hits.map((hit) => (
            <li key={hit.id}>
              <button
                type="button"
                className="underline"
                onClick={() => {
                  patch({
                    managerCustomerId: hit.id,
                    managerName: hit.name,
                    managerOib: hit.oib ?? "",
                    createManager: false,
                  });
                  setHits([]);
                }}
              >
                Odaberi postojećeg: {hit.name}
              </button>
            </li>
          ))}
        </ul>
      )}
      <button type="button" className="btn btn-outline" onClick={() => patch({ createManager: true, managerCustomerId: "", managerName: "" })}>
        Novi upravitelj
      </button>
      {draft.createManager && !draft.managerCustomerId && (
        <div className="space-y-2">
          <label className="label" htmlFor="managerOib">OIB upravitelja</label>
          <input id="managerOib" className="input" value={draft.managerOib} onChange={(e) => void lookupManagerOib(e.target.value)} />
          {lookupNote ? <p className="help">{lookupNote}</p> : null}
          <label className="label" htmlFor="managerName">Naziv upravitelja</label>
          <input id="managerName" className="input" value={draft.managerName} onChange={(e) => patch({ managerName: e.target.value })} />
          <label className="label" htmlFor="managerStreet">Ulica upravitelja</label>
          <input id="managerStreet" className="input" value={draft.managerStreet} onChange={(e) => patch({ managerStreet: e.target.value })} />
          <label className="label" htmlFor="managerPostalCode">Poštanski broj upravitelja</label>
          <input id="managerPostalCode" className="input" value={draft.managerPostalCode} onChange={(e) => patch({ managerPostalCode: e.target.value })} />
          <label className="label" htmlFor="managerCity">Grad upravitelja</label>
          <input id="managerCity" className="input" value={draft.managerCity} onChange={(e) => patch({ managerCity: e.target.value })} />
        </div>
      )}
      {draft.managerCustomerId ? <p className="help">Upravitelj: {draft.managerName}</p> : null}

      <fieldset className="space-y-1">
        <legend className="label">Na koga glasi račun</legend>
        <label className="flex items-center gap-2 text-sm">
          <input type="radio" checked={draft.invoiceTo === "BUILDING"} onChange={() => patch({ invoiceTo: "BUILDING" })} />
          Stambena zgrada
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="radio" checked={draft.invoiceTo === "MANAGER"} onChange={() => patch({ invoiceTo: "MANAGER" })} />
          Upravitelj
        </label>
      </fieldset>
      {error ? <p className="text-sm text-rose-700">{error}</p> : null}
      <div className="flex gap-2">
        {persist ? (
          <button type="button" className="btn btn-primary" disabled={blocked || saving} onClick={() => void saveNow()}>
            Spremi zgradu
          </button>
        ) : null}
        {onCancel ? (
          <button type="button" className="btn btn-outline" onClick={onCancel}>
            Odustani
          </button>
        ) : null}
      </div>
    </div>
  );
}
