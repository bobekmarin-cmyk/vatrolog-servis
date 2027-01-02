"use client";

import { useEffect, useRef, useState } from "react";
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
import {
  NO_REGISTRY_RESULT_MESSAGE,
  REGISTRY_UNAVAILABLE_MESSAGE,
} from "@/lib/customerPickerContract";
import type { PublicRegisterHit, PublicRegisterSearchResponse } from "@/lib/publicRegisterContract";
import {
  lookupCustomer,
  mergeRegistryLookupIntoDraft,
  type CustomerDTO,
  type CustomerLookupResult,
} from "@/lib/registryLookupClient";
import type { CustomerIdentityFormValue } from "@/components/CustomerIdentityForm";

const MANUAL_CATEGORIES: CustomerCategoryValue[] = ["CRAFT", "COMPANY", "PUBLIC", "ASSOCIATION", "OTHER"];

type KindChoice = "" | "PERSON" | "LEGAL";

type Props = {
  open: boolean;
  seedOib: string;
  seedName: string;
  duplicatesEnabled?: boolean;
  onClose: () => void;
  onExisting?: (customer: CustomerDTO) => void;
  onConfirm?: (value: CustomerIdentityFormValue) => void;
  onQuickCreate?: (value: CustomerIdentityFormValue) => void;
  onDraftChange?: (value: CustomerIdentityFormValue, extras: DraftExtras) => void;
  onBuilding?: () => void;
  existingAction?: string;
};

export type DraftExtras = {
  allowIncomplete: boolean;
  allowDuplicateOib: boolean;
  confirmedMatchIds: string;
};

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
  onClose,
  onExisting,
  onConfirm,
  onQuickCreate,
  onDraftChange,
  onBuilding,
  existingAction = "Odaberi",
}: Props) {
  const [kind, setKind] = useState<KindChoice>("");
  const [value, setValue] = useState(() => emptyDraft(seedOib, seedName));
  const [lookup, setLookup] = useState<CustomerLookupResult | { kind: "loading" } | null>(null);
  const [allowIncomplete, setAllowIncomplete] = useState(false);
  const [allowDuplicateOib, setAllowDuplicateOib] = useState(false);
  const [publicResult, setPublicResult] = useState<PublicRegisterSearchResponse | null>(null);
  const [publicError, setPublicError] = useState<string | null>(null);
  const [publicPending, setPublicPending] = useState(false);
  const request = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!open) return;
    setKind("");
    setValue(emptyDraft(seedOib, seedName));
    setLookup(null);
    setAllowIncomplete(false);
    setAllowDuplicateOib(false);
    setPublicResult(null);
    setPublicError(null);
    setPublicPending(false);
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
  const ready = Boolean(kind) && identifiable && !loading && !duplicatePending
    && (completeness.complete || (allowIncomplete && !completeness.invalidOib));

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

  function finish() {
    if (!ready) return;
    const draft = {
      ...value,
      name: isPerson ? personDisplayName(value.firstName, value.lastName) : value.name,
    };
    onDraftChange?.(draft, { allowIncomplete, allowDuplicateOib, confirmedMatchIds });
    if (onConfirm) onConfirm(draft);
    else if (onQuickCreate) onQuickCreate(draft);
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

  return (
    <CustomerDialog
      open={open}
      title="Novi kupac"
      onClose={onClose}
      footer={kind ? (
        <>
          <button type="button" className="btn btn-outline" onClick={onClose}>Odustani</button>
          <button type="button" className="btn btn-primary" disabled={!ready} onClick={finish}>
            {onQuickCreate ? "Spremi kupca" : "Potvrdi kupca"}
          </button>
        </>
      ) : (
        <button type="button" className="btn btn-outline" onClick={onClose}>Odustani</button>
      )}
    >
      {!kind && (
        <div className="space-y-3">
          <p>Odaberi vrstu kupca.</p>
          {seedOib ? <p className="help">OIB {seedOib} prenesen je iz pretrage.</p> : null}
          {seedName ? <p className="help">Naziv „{seedName}” ostaje u nacrtu.</p> : null}
          <div className="grid gap-2">
            <button type="button" className="btn btn-outline w-full" onClick={() => chooseKind("PERSON")}>
              Fizička osoba
            </button>
            <button type="button" className="btn btn-primary w-full" onClick={() => chooseKind("LEGAL")}>
              Pravni subjekt
            </button>
          </div>
        </div>
      )}

      {kind === "PERSON" && (
        <div className="space-y-3">
          <button type="button" className="text-sm underline" onClick={() => { setKind(""); setLookup(null); }}>
            Natrag na vrstu kupca
          </button>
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

      {kind === "LEGAL" && (
        <div className="space-y-3">
          <button type="button" className="text-sm underline" onClick={() => { setKind(""); setLookup(null); }}>
            Natrag na vrstu kupca
          </button>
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
              {onBuilding ? (
                <button type="button" className="btn btn-outline" onClick={() => { onClose(); onBuilding(); }}>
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

      {lookup?.kind === "existing" && onExisting && (
        <div className="mt-3">
          <ExistingCustomers items={existingCustomers} onSelect={onExisting} action={existingAction} />
          {duplicatesEnabled && !allowDuplicateOib && (
            <button type="button" className="btn btn-outline mt-2" onClick={() => setAllowDuplicateOib(true)}>
              Ipak dodaj drugog kupca
            </button>
          )}
        </div>
      )}
      {lookup?.kind === "error" && kind === "PERSON" && (
        <p className="mt-2 text-rose-700">{lookup.error}</p>
      )}
      {kind && identifiable && !completeness.complete && (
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
