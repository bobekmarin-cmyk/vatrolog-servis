"use client";

import { useEffect, useState } from "react";
import { lookupCustomer } from "@/lib/registryLookupClient";
import { searchOtherRegisters, searchPicker } from "@/lib/customerSearch";
import type { PickerSearchItem } from "@/lib/customerPickerContract";
import {
  customerCategoryLabel,
  suggestCategoryFromLegalForm,
  type CustomerCategoryValue,
} from "@/lib/customerCategory";
import { isManagerSearchCandidate, MANAGER_CREATE_CATEGORIES } from "@/lib/managerCandidates";
import type { PublicRegisterHit, PublicRegisterSearchResponse } from "@/lib/publicRegisterContract";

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
  managerCategory: string;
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
  managerCategory: "",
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
  const [oibMatches, setOibMatches] = useState<Array<{ id: string; name: string; oib: string | null; category?: string | null }>>([]);
  const [lookupNote, setLookupNote] = useState<string | null>(null);
  const [categoryManual, setCategoryManual] = useState(false);
  const [publicResult, setPublicResult] = useState<PublicRegisterSearchResponse | null>(null);
  const [publicError, setPublicError] = useState<string | null>(null);
  const [publicPending, setPublicPending] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const managerReady = draft.managerCustomerId
    ? true
    : Boolean(
      draft.createManager
      && draft.managerName.trim()
      && draft.managerOib.trim()
      && draft.managerStreet.trim()
      && draft.managerCity.trim()
      && draft.managerCategory,
    );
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
    const digits = term.replace(/\s/g, "");
    const result = await searchPicker(
      /^\d{11}$/.test(digits) ? { oib: digits } : { q: term },
      new AbortController().signal,
    );
    setHits(result.items.filter(isManagerSearchCandidate));
  }

  function chooseExistingManager(item: { id: string; name: string; oib?: string | null; category?: string | null }) {
    patch({
      managerCustomerId: item.id,
      managerName: item.name,
      managerOib: item.oib ?? "",
      managerCategory: item.category ?? "",
      createManager: false,
    });
    setHits([]);
    setOibMatches([]);
    setLookupNote("Pronađen je postojeći kupac. Povezat ćemo taj zapis i zadržati njegovu kategoriju.");
  }

  function chooseManagerCategory(category: CustomerCategoryValue) {
    setCategoryManual(true);
    patch({ managerCategory: category });
  }

  async function lookupManagerOib(oib: string) {
    patch({ managerOib: oib, createManager: true, managerCustomerId: "" });
    setOibMatches([]);
    setPublicResult(null);
    setPublicError(null);
    if (!/^\d{11}$/.test(oib)) return;
    setLookupNote("Provjeravam OIB upravitelja…");
    try {
      const result = await lookupCustomer(oib, "create", new AbortController().signal);
      if (result.kind === "existing") {
        const matches = (result.customers.length ? result.customers : [result.customer]).filter(isManagerSearchCandidate);
        if (matches.length > 1) {
          setOibMatches(matches);
          setLookupNote("Više kupaca ima taj OIB. Odaberite točan zapis.");
          return;
        }
        if (matches.length === 1) {
          chooseExistingManager(matches[0]);
          return;
        }
        setLookupNote("Nema jednoznačnog kupca s tim OIB-om. Unesite upravitelja ručno.");
        return;
      }
      if (result.kind === "found") {
        const suggested = categoryManual ? draft.managerCategory : (suggestCategoryFromLegalForm(result.data.name) ?? draft.managerCategory);
        patch({
          managerName: result.data.name || draft.managerName,
          managerStreet: result.data.street || draft.managerStreet,
          managerPostalCode: result.data.postalCode || draft.managerPostalCode,
          managerCity: result.data.city || draft.managerCity,
          managerCategory: suggested,
          createManager: true,
        });
        setLookupNote("Podaci iz Sudskog registra. Kategoriju potvrdite ili odaberite ručno.");
        return;
      }
      setLookupNote(result.kind === "not_found" ? "Nije pronađeno u Sudskom registru. Unesite upravitelja ručno ili pretražite ostale registre." : result.error);
    } catch {
      setLookupNote("Provjera trenutačno nije moguća");
    }
  }

  async function requestManagerPublicRegisters() {
    const q = draft.managerOib.trim() || draft.managerName.trim();
    if (q.length < 2) return;
    setPublicPending(true);
    setPublicError(null);
    try {
      const result = await searchOtherRegisters(q, new AbortController().signal);
      setPublicResult(result);
    } catch (error) {
      setPublicError(error instanceof Error ? error.message : "Ostali registri trenutačno nisu dostupni.");
    } finally {
      setPublicPending(false);
    }
  }

  async function applyManagerPublicHit(hit: PublicRegisterHit) {
    try {
      const local = await searchPicker(hit.oib ? { oib: hit.oib } : { q: hit.name }, new AbortController().signal);
      const matches = local.items.filter(isManagerSearchCandidate);
      if (matches.length > 1) {
        setOibMatches(matches);
        setLookupNote("Više kupaca odgovara javnom zapisu. Odaberite točan zapis.");
        return;
      }
      if (matches.length === 1) {
        chooseExistingManager(matches[0]);
        return;
      }
    } catch {
      // Lokalna ponovna provjera nije uspjela; nacrt i dalje smije krenuti iz javnog zapisa.
    }
    const suggested = categoryManual ? draft.managerCategory : (suggestCategoryFromLegalForm(hit.legalForm) ?? "");
    patch({
      managerName: hit.name || draft.managerName,
      managerOib: hit.oib ?? draft.managerOib,
      managerStreet: hit.address ?? draft.managerStreet,
      managerPostalCode: hit.postalCode ?? draft.managerPostalCode,
      managerCity: hit.city ?? draft.managerCity,
      managerCategory: suggested,
      createManager: true,
      managerCustomerId: "",
    });
    setLookupNote("Javni zapis je odabran. Provjerite podatke i kategoriju prije spremanja.");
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
    form.set("managerCategory", draft.managerCategory);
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
          <input type="hidden" name="newManagerCategory" value={draft.managerCategory} />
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
        placeholder="Naziv ili OIB postojećeg kupca"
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
                onClick={() => chooseExistingManager(hit)}
              >
                Odaberi postojećeg: {hit.name}
                {hit.category ? ` · ${customerCategoryLabel(hit.category)}` : ""}
              </button>
            </li>
          ))}
        </ul>
      )}
      <button type="button" className="btn btn-outline" onClick={() => {
        setCategoryManual(false);
        setOibMatches([]);
        setPublicResult(null);
        patch({ createManager: true, managerCustomerId: "", managerName: "", managerCategory: "" });
      }}>
        Novi upravitelj
      </button>
      {draft.createManager && !draft.managerCustomerId && (
        <div className="space-y-2">
          <label className="label" htmlFor="managerOib">OIB upravitelja</label>
          <input id="managerOib" className="input" value={draft.managerOib} onChange={(e) => void lookupManagerOib(e.target.value)} />
          {lookupNote ? <p className="help">{lookupNote}</p> : null}
          {oibMatches.length > 0 && (
            <ul className="space-y-1">
              {oibMatches.map((hit) => (
                <li key={hit.id}>
                  <button type="button" className="underline" onClick={() => chooseExistingManager(hit)}>
                    Odaberi postojećeg: {hit.name}
                    {hit.category ? ` · ${customerCategoryLabel(hit.category)}` : ""}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <label className="label" htmlFor="managerName">Naziv upravitelja</label>
          <input id="managerName" className="input" value={draft.managerName} onChange={(e) => patch({ managerName: e.target.value })} />
          <p className="label">Kategorija upravitelja</p>
          <div className="flex flex-wrap gap-2">
            {MANAGER_CREATE_CATEGORIES.map((category) => (
              <button
                key={category}
                type="button"
                aria-pressed={draft.managerCategory === category}
                className={`btn ${draft.managerCategory === category ? "btn-primary" : "btn-outline"}`}
                onClick={() => chooseManagerCategory(category)}
              >
                {customerCategoryLabel(category)}
              </button>
            ))}
          </div>
          <button type="button" className="btn btn-outline w-full" onClick={() => void requestManagerPublicRegisters()}>
            Pretraži ostale registre
          </button>
          {publicPending && <p className="help">Pretražujem ostale registre…</p>}
          {publicError && <p className="text-rose-700">{publicError}</p>}
          {publicResult && (
            <div className="space-y-2">
              {publicResult.results.map((hit) => (
                <button
                  type="button"
                  key={`${hit.source}:${hit.key}`}
                  className="block w-full rounded-md border border-(--line) bg-white p-3 text-left hover:bg-(--background)"
                  onClick={() => void applyManagerPublicHit(hit)}
                >
                  <span className="block font-medium">{hit.name}</span>
                  <span className="text-xs text-(--muted)">
                    {[hit.source, hit.oib ? `OIB ${hit.oib}` : null, hit.city, hit.address].filter(Boolean).join(" · ")}
                  </span>
                </button>
              ))}
            </div>
          )}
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
