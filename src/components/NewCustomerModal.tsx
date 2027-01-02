"use client";

import { useEffect, useRef, useState } from "react";
import { Building2, UserRound } from "lucide-react";
import CustomerDialog from "@/components/ui/CustomerDialog";
import { ExistingCustomers } from "@/components/CustomerMatches";
import {
  customerCategoryLabel,
  customerTypeFromCategory,
  suggestCategoryFromLegalForm,
  type CustomerCategoryValue,
} from "@/lib/customerCategory";
import { assessCustomerCompleteness } from "@/lib/customerCompleteness";
import { personDisplayName, splitPersonName } from "@/lib/customerIdentity";
import { isValidCroatianOib } from "@/lib/oib";
import { searchOtherRegisters, searchPicker } from "@/lib/customerSearch";
import { isManagerSearchCandidate, MANAGER_CREATE_CATEGORIES } from "@/lib/managerCandidates";
import {
  NO_REGISTRY_RESULT_MESSAGE,
  REGISTRY_UNAVAILABLE_MESSAGE,
  type PickerSearchItem,
} from "@/lib/customerPickerContract";
import type { PublicRegisterHit, PublicRegisterSearchResponse } from "@/lib/publicRegisterContract";
import {
  lookupCustomer,
  mergeRegistryLookupIntoDraft,
  type CustomerDTO,
  type CustomerLookupResult,
} from "@/lib/registryLookupClient";
import type { CustomerIdentityFormValue } from "@/components/CustomerIdentityForm";
import type { BuildingDraft } from "@/components/BuildingEntryForm";

const MANUAL_CATEGORIES: CustomerCategoryValue[] = ["CRAFT", "COMPANY", "PUBLIC", "ASSOCIATION", "OTHER"];

type KindChoice = "" | "PERSON" | "LEGAL";
type Step = "kind" | "person" | "legal" | "building";

type Props = {
  open: boolean;
  seedOib: string;
  seedName: string;
  duplicatesEnabled?: boolean;
  persistBuilding?: boolean;
  requireInvoiceTo?: boolean;
  onClose: () => void;
  onExisting?: (customer: CustomerDTO) => void;
  onConfirm?: (value: CustomerIdentityFormValue) => void;
  onQuickCreate?: (value: CustomerIdentityFormValue) => void;
  onDraftChange?: (value: CustomerIdentityFormValue, extras: DraftExtras) => void;
  onBuildingConfirm?: (draft: BuildingDraft) => void;
  existingAction?: string;
};

export type DraftExtras = {
  allowIncomplete: boolean;
  allowDuplicateOib: boolean;
  confirmedMatchIds: string;
};

export function emptyBuildingDraft(): BuildingDraft {
  return {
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
  };
}

export function buildingDraftReady(draft: BuildingDraft, requireInvoiceTo: boolean) {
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
  const buildingReady = Boolean(
    draft.buildingName.trim() && draft.buildingStreet.trim() && draft.buildingPostalCode.trim() && draft.buildingCity.trim(),
  );
  const invoiceReady = !requireInvoiceTo || draft.invoiceTo === "BUILDING" || draft.invoiceTo === "MANAGER";
  return managerReady && buildingReady && invoiceReady;
}

function emptyDraft(seedOib: string, seedName: string): CustomerIdentityFormValue {
  const person = splitPersonName(seedName);
  return {
    type: "",
    category: "",
    oib: seedOib,
    name: seedName,
    firstName: person.firstName,
    lastName: person.lastName,
    shortName: "",
    street: "",
    postalCode: "",
    city: "",
    contactPerson: "",
    phone: "",
    email: "",
  };
}

function typeFromCategory(category: CustomerCategoryValue | ""): CustomerIdentityFormValue["type"] {
  if (!category) return "";
  return customerTypeFromCategory(category);
}

export default function NewCustomerModal({
  open,
  seedOib,
  seedName,
  duplicatesEnabled = false,
  persistBuilding = false,
  requireInvoiceTo = true,
  onClose,
  onExisting,
  onConfirm,
  onQuickCreate,
  onDraftChange,
  onBuildingConfirm,
  existingAction = "Odaberi",
}: Props) {
  const [step, setStep] = useState<Step>("kind");
  const [kind, setKind] = useState<KindChoice>("");
  const [value, setValue] = useState(() => emptyDraft(seedOib, seedName));
  const [building, setBuilding] = useState<BuildingDraft>(emptyBuildingDraft);
  const [managerHits, setManagerHits] = useState<PickerSearchItem[]>([]);
  const [managerOibMatches, setManagerOibMatches] = useState<Array<{ id: string; name: string; oib: string | null; category?: string | null }>>([]);
  const [managerNote, setManagerNote] = useState<string | null>(null);
  const [managerCategoryManual, setManagerCategoryManual] = useState(false);
  const [managerPublicResult, setManagerPublicResult] = useState<PublicRegisterSearchResponse | null>(null);
  const [managerPublicError, setManagerPublicError] = useState<string | null>(null);
  const [managerPublicPending, setManagerPublicPending] = useState(false);
  const [lookup, setLookup] = useState<CustomerLookupResult | { kind: "loading" } | null>(null);
  const [allowIncomplete, setAllowIncomplete] = useState(false);
  const [allowDuplicateOib, setAllowDuplicateOib] = useState(false);
  const [publicResult, setPublicResult] = useState<PublicRegisterSearchResponse | null>(null);
  const [publicError, setPublicError] = useState<string | null>(null);
  const [publicPending, setPublicPending] = useState(false);
  const [buildingError, setBuildingError] = useState<string | null>(null);
  const [buildingSaving, setBuildingSaving] = useState(false);
  const request = useRef<AbortController | null>(null);
  const seedKey = useRef<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const nextKey = `${seedOib}|${seedName}`;
    if (seedKey.current === nextKey) return;
    seedKey.current = nextKey;
    setStep("kind");
    setKind("");
    setValue(emptyDraft(seedOib, seedName));
    setBuilding({
      ...emptyBuildingDraft(),
      buildingOib: seedOib,
      buildingName: seedName,
    });
    setManagerHits([]);
    setManagerOibMatches([]);
    setManagerNote(null);
    setManagerCategoryManual(false);
    setManagerPublicResult(null);
    setManagerPublicError(null);
    setManagerPublicPending(false);
    setLookup(null);
    setAllowIncomplete(false);
    setAllowDuplicateOib(false);
    setPublicResult(null);
    setPublicError(null);
    setPublicPending(false);
    setBuildingError(null);
    setBuildingSaving(false);
  }, [open, seedOib, seedName]);

  useEffect(() => () => request.current?.abort(), []);

  const confirmedMatchIds = lookup?.kind === "existing" ? lookup.customers.map((item) => item.id).join(",") : "";

  useEffect(() => {
    if (!open) return;
    onDraftChange?.(value, { allowIncomplete, allowDuplicateOib, confirmedMatchIds });
  }, [open, value, allowIncomplete, allowDuplicateOib, confirmedMatchIds, onDraftChange]);

  const isPerson = kind === "PERSON";
  const completeness = assessCustomerCompleteness({
    customer: {
      category: value.category || null,
      name: isPerson ? personDisplayName(value.firstName, value.lastName) : value.name,
      oib: value.oib,
      street: value.street,
      postalCode: value.postalCode,
      city: value.city,
    },
  });
  const identifiable = Boolean(value.category) && (isPerson
    ? Boolean(value.firstName.trim() && value.lastName.trim())
    : Boolean(value.name.trim()));
  const duplicatePending = lookup?.kind === "existing" && !allowDuplicateOib;
  const loading = lookup?.kind === "loading";
  const customerReady = Boolean(kind) && identifiable && !loading && !duplicatePending
    && (completeness.complete || (allowIncomplete && !completeness.invalidOib));
  const buildingReady = buildingDraftReady(building, requireInvoiceTo && !persistBuilding);

  async function runLookup(oib: string, person: boolean) {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setLookup({ kind: "loading" });
    try {
      const result = await lookupCustomer(oib, "create", controller.signal, { person });
      if (controller.signal.aborted) return;
      setLookup(result);
      if (result.kind === "found" && !person) {
        const suggested = suggestCategoryFromLegalForm(result.data.name) ?? "";
        setValue((prev) => ({
          ...prev,
          type: suggested ? typeFromCategory(suggested) : prev.type || "LEGAL",
          category: suggested || prev.category,
          ...mergeRegistryLookupIntoDraft(prev, result.data),
        }));
      }
    } catch {
      if (controller.signal.aborted) return;
      setLookup({ kind: "error", code: null, error: "Ne mogu provjeriti OIB. Provjeri vezu.", retryable: true });
    }
  }

  function chooseKind(next: KindChoice) {
    setKind(next);
    setLookup(null);
    setPublicResult(null);
    if (next === "PERSON") {
      const person = splitPersonName(value.name || seedName);
      setValue((prev) => ({
        ...prev,
        type: "PERSON",
        category: "PERSON",
        firstName: prev.firstName || person.firstName,
        lastName: prev.lastName || person.lastName,
        oib: seedOib || prev.oib,
      }));
      setStep("person");
      const oib = (seedOib || value.oib).replace(/\s/g, "");
      if (/^\d{11}$/.test(oib) && isValidCroatianOib(oib)) void runLookup(oib, true);
      return;
    }
    setValue((prev) => ({
      ...prev,
      type: prev.type === "PERSON" ? "" : prev.type,
      category: prev.category === "PERSON" ? "" : prev.category,
      name: prev.name || seedName,
      oib: seedOib || prev.oib,
    }));
    setStep("legal");
    const oib = (seedOib || value.oib).replace(/\s/g, "");
    if (/^\d{11}$/.test(oib) && isValidCroatianOib(oib)) void runLookup(oib, false);
  }

  function changeOib(input: string) {
    const oib = input.replace(/\s/g, "");
    setValue((prev) => ({ ...prev, oib }));
    setLookup(null);
    if (!oib) return;
    if (/\D/.test(oib) || oib.length > 11) {
      setLookup({ kind: "error", code: "INVALID_OIB", error: "OIB mora imati točno 11 znamenki.", retryable: false });
      return;
    }
    if (oib.length === 11) {
      if (!isValidCroatianOib(oib)) {
        setLookup({ kind: "error", code: "INVALID_OIB", error: "Kontrolna znamenka OIB-a nije valjana.", retryable: false });
        return;
      }
      void runLookup(oib, isPerson);
    }
  }

  function chooseCategory(category: CustomerCategoryValue) {
    setValue((prev) => ({ ...prev, category, type: typeFromCategory(category) }));
  }

  function openBuilding() {
    setBuilding((prev) => ({
      ...prev,
      buildingOib: prev.buildingOib || value.oib || seedOib,
      buildingName: prev.buildingName || value.name || seedName,
    }));
    setStep("building");
  }

  function goBack() {
    if (step === "building") {
      setStep("legal");
      return;
    }
    if (step === "person" || step === "legal") {
      setStep("kind");
      setKind("");
      setLookup(null);
    }
  }

  async function requestPublicRegisters() {
    const q = value.oib.trim() || value.name.trim();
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

  async function applyPublicHit(hit: PublicRegisterHit) {
    try {
      const local = await searchPicker(hit.oib ? { oib: hit.oib } : { q: hit.name }, new AbortController().signal);
      if (local.items.length || local.buildingGroups.length) {
        setLookup({
          kind: "existing",
          customer: {
            id: local.items[0]?.id ?? local.buildingGroups[0].managerId,
            name: local.items[0]?.name ?? local.buildingGroups[0].managerName,
            oib: local.items[0]?.oib ?? local.buildingGroups[0].managerOib,
            address: local.items[0]?.address ?? null,
          },
          customers: local.items.map((item) => ({
            id: item.id,
            name: item.name,
            shortName: item.shortName,
            oib: item.oib,
            address: item.address,
            city: item.city,
            category: item.category,
            kind: item.kind,
          })),
          buildingGroups: local.buildingGroups,
        });
        return;
      }
    } catch {
      // Lokalna ponovna provjera nije uspjela; nacrt i dalje smije krenuti iz javnog zapisa.
    }
    const suggested = suggestCategoryFromLegalForm(hit.legalForm) ?? "";
    setLookup({ kind: "not_found", error: "Javni zapis je odabran. Provjeri podatke prije spremanja." });
    setValue((prev) => ({
      ...prev,
      name: hit.name || prev.name,
      shortName: hit.shortName ?? prev.shortName,
      oib: hit.oib ?? prev.oib,
      street: hit.address ?? prev.street,
      postalCode: hit.postalCode ?? prev.postalCode,
      city: hit.city ?? prev.city,
      category: suggested,
      type: typeFromCategory(suggested),
    }));
  }

  function field(
    key: Exclude<keyof CustomerIdentityFormValue, "type" | "category" | "oib" | "categoryReviewRequired">,
    label: string,
    required = false,
  ) {
    return (
      <div>
        <label className="label" htmlFor={`modal-${key}`}>{label}</label>
        <input
          id={`modal-${key}`}
          type={key === "phone" ? "tel" : "text"}
          inputMode={key === "postalCode" ? "numeric" : key === "email" ? "email" : undefined}
          className="input"
          required={required}
          value={value[key]}
          onChange={(e) => setValue({ ...value, [key]: e.target.value })}
          placeholder={key === "email" ? "npr. ana@tvrtka.hr, ured@tvrtka.hr" : undefined}
          autoComplete="off"
        />
      </div>
    );
  }

  function patchBuilding(next: Partial<BuildingDraft>) {
    setBuilding((prev) => ({ ...prev, ...next }));
  }

  async function searchManagers(term: string) {
    patchBuilding({ managerName: term, managerCustomerId: "", createManager: false });
    if (term.trim().length < 2) {
      setManagerHits([]);
      return;
    }
    const digits = term.replace(/\s/g, "");
    const result = await searchPicker(
      /^\d{11}$/.test(digits) ? { oib: digits } : { q: term },
      new AbortController().signal,
    );
    setManagerHits(result.items.filter(isManagerSearchCandidate));
  }

  function chooseExistingManager(item: { id: string; name: string; oib?: string | null; category?: string | null }) {
    patchBuilding({
      managerCustomerId: item.id,
      managerName: item.name,
      managerOib: item.oib ?? "",
      managerCategory: item.category ?? "",
      createManager: false,
    });
    setManagerHits([]);
    setManagerOibMatches([]);
    setManagerNote("Pronađen je postojeći kupac. Povezat ćemo taj zapis i zadržati njegovu kategoriju.");
  }

  function chooseManagerCategory(category: CustomerCategoryValue) {
    setManagerCategoryManual(true);
    patchBuilding({ managerCategory: category });
  }

  async function lookupManagerOib(oib: string) {
    patchBuilding({ managerOib: oib, createManager: true, managerCustomerId: "" });
    setManagerOibMatches([]);
    setManagerPublicResult(null);
    setManagerPublicError(null);
    if (!/^\d{11}$/.test(oib)) return;
    setManagerNote("Provjeravam OIB upravitelja…");
    try {
      const result = await lookupCustomer(oib, "create", new AbortController().signal);
      if (result.kind === "existing") {
        const matches = (result.customers.length ? result.customers : [result.customer]).filter(isManagerSearchCandidate);
        if (matches.length > 1) {
          setManagerOibMatches(matches);
          setManagerNote("Više kupaca ima taj OIB. Odaberite točan zapis.");
          return;
        }
        if (matches.length === 1) {
          chooseExistingManager(matches[0]);
          return;
        }
        setManagerNote("Nema jednoznačnog kupca s tim OIB-om. Unesite upravitelja ručno.");
        return;
      }
      if (result.kind === "found") {
        const suggested = managerCategoryManual
          ? building.managerCategory
          : (suggestCategoryFromLegalForm(result.data.name) ?? building.managerCategory);
        patchBuilding({
          managerName: result.data.name || building.managerName,
          managerStreet: result.data.street || building.managerStreet,
          managerPostalCode: result.data.postalCode || building.managerPostalCode,
          managerCity: result.data.city || building.managerCity,
          managerCategory: suggested,
          createManager: true,
        });
        setManagerNote("Podaci iz Sudskog registra. Kategoriju potvrdite ili odaberite ručno.");
        return;
      }
      setManagerNote(result.kind === "not_found" ? "Nije pronađeno u Sudskom registru. Unesite upravitelja ručno ili pretražite ostale registre." : result.error);
    } catch {
      setManagerNote("Provjera trenutačno nije moguća");
    }
  }

  async function requestManagerPublicRegisters() {
    const q = building.managerOib.trim() || building.managerName.trim();
    if (q.length < 2) return;
    setManagerPublicPending(true);
    setManagerPublicError(null);
    try {
      const result = await searchOtherRegisters(q, new AbortController().signal);
      setManagerPublicResult(result);
    } catch (error) {
      setManagerPublicError(error instanceof Error ? error.message : "Ostali registri trenutačno nisu dostupni.");
    } finally {
      setManagerPublicPending(false);
    }
  }

  async function applyManagerPublicHit(hit: PublicRegisterHit) {
    try {
      const local = await searchPicker(hit.oib ? { oib: hit.oib } : { q: hit.name }, new AbortController().signal);
      const matches = local.items.filter(isManagerSearchCandidate);
      if (matches.length > 1) {
        setManagerOibMatches(matches);
        setManagerNote("Više kupaca odgovara javnom zapisu. Odaberite točan zapis.");
        return;
      }
      if (matches.length === 1) {
        chooseExistingManager(matches[0]);
        return;
      }
    } catch {
      // Lokalna ponovna provjera nije uspjela; nacrt i dalje smije krenuti iz javnog zapisa.
    }
    const suggested = managerCategoryManual ? building.managerCategory : (suggestCategoryFromLegalForm(hit.legalForm) ?? "");
    patchBuilding({
      managerName: hit.name || building.managerName,
      managerOib: hit.oib ?? building.managerOib,
      managerStreet: hit.address ?? building.managerStreet,
      managerPostalCode: hit.postalCode ?? building.managerPostalCode,
      managerCity: hit.city ?? building.managerCity,
      managerCategory: suggested,
      createManager: true,
      managerCustomerId: "",
    });
    setManagerNote("Javni zapis je odabran. Provjerite podatke i kategoriju prije spremanja.");
  }

  function finishCustomer() {
    if (!customerReady) return;
    const draft = {
      ...value,
      name: isPerson ? personDisplayName(value.firstName, value.lastName) : value.name,
    };
    onDraftChange?.(draft, { allowIncomplete, allowDuplicateOib, confirmedMatchIds });
    if (onConfirm) onConfirm(draft);
    else if (onQuickCreate) onQuickCreate(draft);
    onClose();
  }

  async function finishBuilding() {
    if (!buildingReady || buildingSaving) return;
    if (persistBuilding) {
      setBuildingSaving(true);
      setBuildingError(null);
      const form = new FormData();
      form.set("buildingName", building.buildingName);
      form.set("buildingStreet", building.buildingStreet);
      form.set("buildingPostalCode", building.buildingPostalCode);
      form.set("buildingCity", building.buildingCity);
      form.set("buildingOib", building.buildingOib);
      if (building.managerCustomerId) form.set("managerCustomerId", building.managerCustomerId);
      form.set("managerName", building.managerName);
      form.set("managerOib", building.managerOib);
      form.set("managerCategory", building.managerCategory);
      form.set("managerStreet", building.managerStreet);
      form.set("managerPostalCode", building.managerPostalCode);
      form.set("managerCity", building.managerCity);
      try {
        const res = await fetch("/api/buildings", {
          method: "POST",
          headers: { Accept: "application/json" },
          body: form,
        });
        const json = await res.json().catch(() => null);
        if (!res.ok) {
          setBuildingError(json?.error ?? "Spremanje zgrade nije uspjelo.");
          setBuildingSaving(false);
          return;
        }
        window.location.href = "/customers?category=BUILDING";
      } catch {
        setBuildingError("Spremanje zgrade nije uspjelo.");
        setBuildingSaving(false);
      }
      return;
    }
    onBuildingConfirm?.(building);
    onClose();
  }

  const existingCustomers = lookup?.kind === "existing"
    ? (lookup.customers.length ? lookup.customers : [lookup.customer])
    : [];
  const showManualLegal = kind === "LEGAL" && (
    lookup?.kind === "not_found"
    || lookup?.kind === "error"
    || lookup?.kind === "found"
    || (!value.oib && Boolean(kind))
  );

  const footer = step === "kind" ? (
    <button type="button" className="btn btn-outline" onClick={onClose}>Odustani</button>
  ) : (
    <>
      <button type="button" className="btn btn-outline" onClick={goBack}>Natrag</button>
      <button type="button" className="btn btn-outline" onClick={onClose}>Odustani</button>
      {step === "building" ? (
        <button
          type="button"
          className="btn btn-primary"
          disabled={!buildingReady || buildingSaving}
          onClick={() => void finishBuilding()}
        >
          {persistBuilding ? "Spremi zgradu" : "Potvrdi kupca"}
        </button>
      ) : (
        <button type="button" className="btn btn-primary" disabled={!customerReady} onClick={finishCustomer}>
          {onQuickCreate ? "Spremi kupca" : "Potvrdi kupca"}
        </button>
      )}
    </>
  );

  return (
    <CustomerDialog
      open={open}
      title="Novi kupac"
      onClose={onClose}
      size="xl"
      footer={footer}
    >
      {step === "kind" && (
        <div className="space-y-4">
          <p>Odaberi vrstu kupca.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <button
              type="button"
              className="flex min-h-36 flex-col items-center justify-center gap-3 rounded-md border border-(--line) bg-white px-4 py-6 text-center text-base font-medium text-(--foreground) transition-colors hover:border-(--brand) hover:bg-(--brand-soft) focus-visible:border-(--brand) focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-(--brand)"
              onClick={() => chooseKind("PERSON")}
            >
              <UserRound size={36} aria-hidden className="text-(--foreground)" />
              Fizička osoba
            </button>
            <button
              type="button"
              className="flex min-h-36 flex-col items-center justify-center gap-3 rounded-md border border-(--line) bg-white px-4 py-6 text-center text-base font-medium text-(--foreground) transition-colors hover:border-(--brand) hover:bg-(--brand-soft) focus-visible:border-(--brand) focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-(--brand)"
              onClick={() => chooseKind("LEGAL")}
            >
              <Building2 size={36} aria-hidden className="text-(--foreground)" />
              Pravni subjekt
            </button>
          </div>
        </div>
      )}

      {step === "person" && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            {field("firstName", "Ime", true)}
            {field("lastName", "Prezime", true)}
          </div>
          <div>
            <label className="label" htmlFor="modal-oib">OIB (opcionalno)</label>
            <input
              id="modal-oib"
              className="input"
              value={value.oib}
              onChange={(e) => changeOib(e.target.value)}
              placeholder="11 znamenki"
              inputMode="numeric"
              autoComplete="off"
            />
          </div>
          {field("street", "Ulica i broj")}
          <div className="grid grid-cols-[2fr_3fr] gap-3">
            {field("postalCode", "Poštanski broj")}
            {field("city", "Grad")}
          </div>
          {field("contactPerson", "Kontakt osoba (opcionalno)")}
          {field("phone", "Kontakt broj (opcionalno)")}
          {field("email", "Email (opcionalno)")}
        </div>
      )}

      {step === "legal" && (
        <div className="space-y-3">
          <div>
            <label className="label" htmlFor="modal-oib">OIB</label>
            <input
              id="modal-oib"
              className="input"
              value={value.oib}
              onChange={(e) => changeOib(e.target.value)}
              placeholder="11 znamenki"
              inputMode="numeric"
              autoComplete="off"
            />
          </div>
          {field("name", value.type === "CRAFT" ? "Puni naziv obrta" : "Naziv kupca", true)}
          {loading && <p className="help">Provjeravam OIB…</p>}
          {lookup?.kind === "found" && (
            <p className="text-xs text-emerald-800">
              Podaci iz Sudskog registra.{!value.postalCode && " Dopuni poštanski broj."}
            </p>
          )}
          {lookup?.kind === "not_found" && (
            <p className="help">
              {NO_REGISTRY_RESULT_MESSAGE} Ako je riječ o obrtu ili zgradi, unesite podatke ručno.
            </p>
          )}
          {lookup?.kind === "error" && (
            <div className="text-rose-700">
              <p>{lookup.retryable ? REGISTRY_UNAVAILABLE_MESSAGE : lookup.error}</p>
              {lookup.retryable && (
                <button type="button" className="mt-1 font-medium underline" onClick={() => void runLookup(value.oib, false)}>
                  Pokušaj ponovno
                </button>
              )}
            </div>
          )}
          {showManualLegal && (
            <div className="flex flex-wrap gap-2">
              {MANUAL_CATEGORIES.map((category) => (
                <button
                  key={category}
                  type="button"
                  aria-pressed={value.category === category}
                  className={`btn ${value.category === category ? "btn-primary" : "btn-outline"}`}
                  onClick={() => chooseCategory(category)}
                >
                  {customerCategoryLabel(category)}
                </button>
              ))}
              {onBuildingConfirm || persistBuilding ? (
                <button type="button" className="btn btn-outline" onClick={openBuilding}>
                  Stambena zgrada
                </button>
              ) : null}
            </div>
          )}
          {(lookup?.kind === "not_found" || lookup?.kind === "error") && (
            <button type="button" className="btn btn-outline w-full" onClick={() => void requestPublicRegisters()}>
              Pretraži ostale registre
            </button>
          )}
          {publicPending && <p className="help">Pretražujem ostale registre…</p>}
          {publicError && <p className="text-rose-700">{publicError}</p>}
          {publicResult && (
            <div className="space-y-2">
              {publicResult.results.map((hit) => (
                <button
                  type="button"
                  key={`${hit.source}:${hit.key}`}
                  className="block w-full rounded-md border border-(--line) bg-white p-3 text-left hover:bg-(--background)"
                  onClick={() => void applyPublicHit(hit)}
                >
                  <span className="block font-medium">{hit.name}</span>
                  <span className="text-xs text-(--muted)">
                    {[hit.source, hit.oib ? `OIB ${hit.oib}` : null, hit.city, hit.address].filter(Boolean).join(" · ")}
                  </span>
                </button>
              ))}
            </div>
          )}
          {field("shortName", "Skraćeni naziv (opcionalno)")}
          {field("street", "Ulica i broj", value.category !== "OTHER")}
          <div className="grid grid-cols-[2fr_3fr] gap-3">
            {field("postalCode", "Poštanski broj", value.category === "CRAFT")}
            {field("city", "Grad", value.category !== "OTHER")}
          </div>
          {field("contactPerson", "Kontakt osoba (opcionalno)")}
          {field("phone", "Kontakt broj (opcionalno)")}
          {field("email", "Email (opcionalno)")}
        </div>
      )}

      {step === "building" && (
        <div className="space-y-3">
          <p className="text-sm font-medium">Stambena zgrada</p>
          <p className="help">Naziv zgrade unosi se ručno. OIB zgrade je opcionalan i ne preuzima OIB upravitelja.</p>
          <label className="label" htmlFor="modal-buildingName">Naziv zgrade</label>
          <input id="modal-buildingName" className="input" value={building.buildingName} onChange={(e) => patchBuilding({ buildingName: e.target.value })} />
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="label" htmlFor="modal-buildingStreet">Ulica i broj</label>
              <input id="modal-buildingStreet" className="input" value={building.buildingStreet} onChange={(e) => patchBuilding({ buildingStreet: e.target.value })} />
            </div>
            <div>
              <label className="label" htmlFor="modal-buildingPostalCode">Poštanski broj</label>
              <input id="modal-buildingPostalCode" className="input" value={building.buildingPostalCode} onChange={(e) => patchBuilding({ buildingPostalCode: e.target.value })} />
            </div>
            <div>
              <label className="label" htmlFor="modal-buildingCity">Grad</label>
              <input id="modal-buildingCity" className="input" value={building.buildingCity} onChange={(e) => patchBuilding({ buildingCity: e.target.value })} />
            </div>
          </div>
          <label className="label" htmlFor="modal-buildingOib">OIB zgrade (opcionalno)</label>
          <input id="modal-buildingOib" className="input" value={building.buildingOib} onChange={(e) => patchBuilding({ buildingOib: e.target.value })} />

          <label className="label" htmlFor="modal-managerSearch">Upravitelj</label>
          <input
            id="modal-managerSearch"
            className="input"
            placeholder="Naziv ili OIB postojećeg kupca"
            value={building.managerCustomerId ? building.managerName : building.createManager ? "" : building.managerName}
            onChange={(e) => void searchManagers(e.target.value)}
          />
          {managerHits.length > 0 && !building.managerCustomerId && (
            <ul className="space-y-1">
              {managerHits.map((hit) => (
                <li key={hit.id}>
                  <button
                    type="button"
                    className="underline"
                    onClick={() => {
                      chooseExistingManager(hit);
                    }}
                  >
                    Odaberi postojećeg: {hit.name}
                    {hit.category ? ` · ${customerCategoryLabel(hit.category)}` : ""}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <button type="button" className="btn btn-outline" onClick={() => {
            setManagerCategoryManual(false);
            setManagerOibMatches([]);
            setManagerPublicResult(null);
            patchBuilding({ createManager: true, managerCustomerId: "", managerName: "", managerCategory: "" });
          }}>
            Novi upravitelj
          </button>
          {building.createManager && !building.managerCustomerId && (
            <div className="space-y-2">
              <label className="label" htmlFor="modal-managerOib">OIB upravitelja</label>
              <input id="modal-managerOib" className="input" value={building.managerOib} onChange={(e) => void lookupManagerOib(e.target.value)} />
              {managerNote ? <p className="help">{managerNote}</p> : null}
              {managerOibMatches.length > 0 && (
                <ul className="space-y-1">
                  {managerOibMatches.map((hit) => (
                    <li key={hit.id}>
                      <button type="button" className="underline" onClick={() => chooseExistingManager(hit)}>
                        Odaberi postojećeg: {hit.name}
                        {hit.category ? ` · ${customerCategoryLabel(hit.category)}` : ""}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <label className="label" htmlFor="modal-managerName">Naziv upravitelja</label>
              <input id="modal-managerName" className="input" value={building.managerName} onChange={(e) => patchBuilding({ managerName: e.target.value })} />
              <p className="label">Kategorija upravitelja</p>
              <div className="flex flex-wrap gap-2">
                {MANAGER_CREATE_CATEGORIES.map((category) => (
                  <button
                    key={category}
                    type="button"
                    aria-pressed={building.managerCategory === category}
                    className={`btn ${building.managerCategory === category ? "btn-primary" : "btn-outline"}`}
                    onClick={() => chooseManagerCategory(category)}
                  >
                    {customerCategoryLabel(category)}
                  </button>
                ))}
              </div>
              <button type="button" className="btn btn-outline w-full" onClick={() => void requestManagerPublicRegisters()}>
                Pretraži ostale registre
              </button>
              {managerPublicPending && <p className="help">Pretražujem ostale registre…</p>}
              {managerPublicError && <p className="text-rose-700">{managerPublicError}</p>}
              {managerPublicResult && (
                <div className="space-y-2">
                  {managerPublicResult.results.map((hit) => (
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
              <label className="label" htmlFor="modal-managerStreet">Ulica upravitelja</label>
              <input id="modal-managerStreet" className="input" value={building.managerStreet} onChange={(e) => patchBuilding({ managerStreet: e.target.value })} />
              <label className="label" htmlFor="modal-managerPostalCode">Poštanski broj upravitelja</label>
              <input id="modal-managerPostalCode" className="input" value={building.managerPostalCode} onChange={(e) => patchBuilding({ managerPostalCode: e.target.value })} />
              <label className="label" htmlFor="modal-managerCity">Grad upravitelja</label>
              <input id="modal-managerCity" className="input" value={building.managerCity} onChange={(e) => patchBuilding({ managerCity: e.target.value })} />
            </div>
          )}
          {building.managerCustomerId ? <p className="help">Upravitelj: {building.managerName}</p> : null}

          {!persistBuilding && (
            <fieldset className="space-y-1">
              <legend className="label">Na koga glasi račun</legend>
              <label className="flex items-center gap-2 text-sm">
                <input type="radio" name="modal-invoiceTo" checked={building.invoiceTo === "BUILDING"} onChange={() => patchBuilding({ invoiceTo: "BUILDING" })} />
                Stambena zgrada
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input type="radio" name="modal-invoiceTo" checked={building.invoiceTo === "MANAGER"} onChange={() => patchBuilding({ invoiceTo: "MANAGER" })} />
                Upravitelj
              </label>
            </fieldset>
          )}
          {buildingError ? <p className="text-sm text-rose-700">{buildingError}</p> : null}
        </div>
      )}

      {lookup?.kind === "existing" && onExisting && step !== "building" && step !== "kind" && (
        <div className="mt-3">
          <ExistingCustomers items={existingCustomers} onSelect={onExisting} action={existingAction} />
          {duplicatesEnabled && !allowDuplicateOib && (
            <button type="button" className="btn btn-outline mt-2" onClick={() => setAllowDuplicateOib(true)}>
              Ipak dodaj drugog kupca
            </button>
          )}
        </div>
      )}
      {lookup?.kind === "error" && step === "person" && (
        <p className="mt-2 text-rose-700">{lookup.error}</p>
      )}
      {step !== "kind" && step !== "building" && identifiable && !completeness.complete && (
        <label className="mt-3 flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            className="mt-1"
            checked={allowIncomplete}
            onChange={(e) => setAllowIncomplete(e.target.checked)}
          />
          <span>Nastavi s nepotpunim podacima{completeness.missing.length ? `: ${completeness.missing.join(", ")}` : ""}</span>
        </label>
      )}
    </CustomerDialog>
  );
}
