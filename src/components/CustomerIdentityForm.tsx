"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, UserRound, X } from "lucide-react";
import CustomerMatches, { ExistingCustomers, useCustomerMatches } from "@/components/CustomerMatches";
import {
  customerCategoryLabel,
  customerTypeFromCategory,
  suggestCategoryFromLegalForm,
  type CustomerCategoryValue,
} from "@/lib/customerCategory";
import { personDisplayName, splitPersonName, type CustomerKind } from "@/lib/customerIdentity";
import { assessCustomerCompleteness } from "@/lib/customerCompleteness";
import { searchPicker } from "@/lib/customerSearch";
import type { PickerBuilding, PickerBuildingGroup } from "@/lib/customerPickerContract";
import type { PublicRegisterHit } from "@/lib/publicRegisterContract";
import {
  lookupCustomer,
  mergeRegistryLookupIntoDraft,
  type CustomerDTO,
  type CustomerLookupResult,
} from "@/lib/registryLookupClient";
import CustomerCreateFlow from "@/components/CustomerCreateFlow";

export type CustomerIdentityFormValue = {
  type: CustomerKind | "";
  category: CustomerCategoryValue | "";
  oib: string;
  name: string;
  firstName: string;
  lastName: string;
  shortName: string;
  street: string;
  postalCode: string;
  city: string;
  contactPerson: string;
  phone: string;
  email: string;
  categoryReviewRequired?: boolean;
};

type Props = {
  namePrefix?: string;
  mode?: "create" | "edit";
  initial?: Partial<CustomerIdentityFormValue>;
  lockOib?: boolean;
  /** Stara adresa u jednom polju. Ne razdvajati automatski. */
  legacyAddress?: string | null;
  onBlockingChange?: (blocked: boolean) => void;
  onClear?: () => void;
  onExisting?: (customer: CustomerDTO) => void;
  existingAction?: string;
  onConfirm?: (value: CustomerIdentityFormValue) => void;
  onQuickCreate?: (value: CustomerIdentityFormValue) => void;
  onBuilding?: () => void;
  onBuildingConfirm?: (draft: import("@/components/BuildingEntryForm").BuildingDraft) => void;
  persistBuilding?: boolean;
  openNewToken?: number;
  duplicatesEnabled?: boolean;
  children?: ReactNode;
};

const MANUAL_CATEGORIES: CustomerCategoryValue[] = ["CRAFT", "COMPANY", "PUBLIC", "ASSOCIATION", "OTHER"];
const EDIT_CONFIRM_CATEGORIES: CustomerCategoryValue[] = ["CRAFT", "COMPANY", "PUBLIC", "ASSOCIATION", "PERSON", "OTHER"];

function emptyValue(initial?: Props["initial"]): CustomerIdentityFormValue {
  const person = initial?.type === "PERSON" ? splitPersonName(initial.name ?? "") : null;
  return {
    type: "",
    category: "",
    oib: "",
    name: "",
    firstName: person?.firstName ?? "",
    lastName: person?.lastName ?? "",
    shortName: "",
    street: "",
    postalCode: "",
    city: "",
    contactPerson: "",
    phone: "",
    email: "",
    ...initial,
  };
}

function typeFromCategory(category: CustomerCategoryValue | ""): CustomerKind | "" {
  if (!category) return "";
  return customerTypeFromCategory(category);
}

export default function CustomerIdentityForm(props: Props) {
  if ((props.mode ?? "create") === "create") {
    return (
      <CustomerCreateFlow
        namePrefix={props.namePrefix}
        onBlockingChange={props.onBlockingChange}
        onClear={props.onClear}
        onExisting={props.onExisting}
        existingAction={props.existingAction}
        onConfirm={props.onConfirm}
        onQuickCreate={props.onQuickCreate}
        onBuildingConfirm={props.onBuildingConfirm}
        persistBuilding={props.persistBuilding}
        openNewToken={props.openNewToken}
        duplicatesEnabled={props.duplicatesEnabled}
      >
        {props.children}
      </CustomerCreateFlow>
    );
  }
  return <CustomerIdentityEditForm {...props} />;
}

function CustomerIdentityEditForm({
  namePrefix = "",
  mode = "create",
  initial,
  lockOib = false,
  legacyAddress = null,
  onBlockingChange,
  onClear,
  onExisting,
  existingAction = "Odaberi",
  onConfirm,
  onQuickCreate,
  onBuilding,
  duplicatesEnabled = false,
  children,
}: Props) {
  const [value, setValue] = useState(() => emptyValue(initial));
  const [lookup, setLookup] = useState<CustomerLookupResult | { kind: "loading" } | null>(null);
  const [allowIncomplete, setAllowIncomplete] = useState(false);
  const needsCategoryConfirm = mode !== "create" && (Boolean(initial?.categoryReviewRequired) || !initial?.category);
  const [categoryConfirmed, setCategoryConfirmed] = useState(() => mode === "create" || !needsCategoryConfirm);
  const [allowDuplicateOib, setAllowDuplicateOib] = useState(false);
  const [requestKey] = useState(() => (typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : String(Date.now())));
  const businessDraft = useRef<{ value: CustomerIdentityFormValue; lookup: typeof lookup } | null>(null);
  const personDraft = useRef<{ value: CustomerIdentityFormValue; lookup: typeof lookup } | null>(null);
  const request = useRef<AbortController | null>(null);
  const oibInput = useRef<HTMLInputElement>(null);
  const fields = useRef<HTMLDivElement>(null);
  const creating = mode === "create";
  const loading = lookup?.kind === "loading";
  const isPerson = value.type === "PERSON";
  const term = isPerson ? personDisplayName(value.firstName, value.lastName) : value.name;
  const search = useCustomerMatches(creating && !isPerson ? value.name : creating ? term : "", isPerson, creating ? value.oib : "");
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
  const hasRequiredFields = completeness.complete || (allowIncomplete && identifiable && !completeness.invalidOib);
  const duplicatePending = lookup?.kind === "existing" && !allowDuplicateOib;
  const eligible = (Boolean(value.category) && lookup?.kind === "found")
    || (isPerson && !value.oib)
    || (Boolean(value.category) && lookup?.kind === "not_found")
    || (Boolean(value.category) && !value.oib)
    || (allowDuplicateOib && lookup?.kind === "existing")
    || (Boolean(value.category) && search.showManual);
  const blocked = loading || duplicatePending || (creating && (!eligible || !hasRequiredFields || (search.blocked && !allowIncomplete)));
  // Uređivanje uvijek prikazuje identifikacijska polja. Prazna kategorija, zaključani OIB
  // ili neaktivan lookup ne smiju sakriti ostatak obrasca.
  const showDetails = !creating || Boolean(value.category) || search.showManual || lookup?.kind === "found";
  const submittedCategory = creating || !needsCategoryConfirm || categoryConfirmed ? value.category : "";

  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    onBlockingChange?.(blocked);
  }, [blocked, onBlockingChange]);

  function reset(next: CustomerIdentityFormValue) {
    request.current?.abort();
    setLookup(null);
    setValue(next);
  }

  async function runLookup(oib: string, person = isPerson) {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setLookup({ kind: "loading" });
    try {
      const result = await lookupCustomer(oib, mode, controller.signal, { person });
      if (controller.signal.aborted) return;
      setLookup(result);
      if (result.kind === "found" && !(creating && person)) {
        const suggested = suggestCategoryFromLegalForm(result.data.name) ?? "";
        setValue((prev) => ({
          ...prev,
          type: creating ? (suggested ? typeFromCategory(suggested) : prev.type) : prev.type,
          category: creating ? suggested : prev.category,
          ...mergeRegistryLookupIntoDraft(prev, result.data),
        }));
      }
    } catch {
      if (controller.signal.aborted) return;
      setLookup({ kind: "error", code: null, error: "Ne mogu provjeriti OIB. Provjeri vezu.", retryable: true });
    }
  }

  function changeOib(input: string) {
    const oib = input.replace(/\s/g, "");
    if (oib === value.oib) return;
    if (!isPerson) personDraft.current = null;
    reset({ ...value, oib, type: isPerson ? "PERSON" : value.type });
    if (!oib && !value.name && !value.firstName && !value.lastName) onClear?.();
    if (/\D/.test(oib) || oib.length > 11) {
      setLookup({ kind: "error", code: "INVALID_OIB", error: "OIB mora imati točno 11 znamenki.", retryable: false });
    } else if (creating && oib.length === 11) {
      void runLookup(oib);
    }
  }

  function switchMode() {
    request.current?.abort();
    if (!isPerson) {
      businessDraft.current = value.oib || value.name ? { value, lookup } : null;
      const keepOib = lookup?.kind === "not_found";
      const person = personDraft.current ?? {
        value: emptyValue({ type: "PERSON", category: "PERSON", oib: keepOib ? value.oib : "" }),
        lookup: keepOib ? lookup : null,
      };
      setValue(person.value);
      setLookup(person.lookup);
      if (person.value.oib.length === 11) void runLookup(person.value.oib, true);
      return;
    }
    personDraft.current = { value, lookup };
    const saved = businessDraft.current;
    const next = saved?.value ?? emptyValue({ oib: value.oib, name: value.name });
    const result = saved ? saved.lookup : lookup;
    setLookup(result);
    if (!saved && result?.kind === "found") {
      setValue({ ...next, ...mergeRegistryLookupIntoDraft(next, result.data) });
    } else {
      setValue(next);
      if (result?.kind === "loading") void runLookup(next.oib, false);
    }
  }

  function chooseCategory(category: CustomerCategoryValue) {
    setCategoryConfirmed(true);
    setValue((prev) => {
      const next = { ...prev, category, type: typeFromCategory(category) };
      if (category === "PERSON") {
        const split = splitPersonName(prev.name || personDisplayName(prev.firstName, prev.lastName));
        next.firstName = prev.firstName || split.firstName;
        next.lastName = prev.lastName || split.lastName;
      }
      return next;
    });
  }

  async function applyPublicHit(hit: PublicRegisterHit) {
    const controller = new AbortController();
    try {
      const local = await searchPicker(hit.oib ? { oib: hit.oib } : { q: hit.name }, controller.signal);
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
    search.startManual();
  }

  function selectBuilding(group: PickerBuildingGroup, building: PickerBuilding) {
    onExisting?.({
      id: group.managerId,
      name: group.managerName,
      oib: group.managerOib,
      address: null,
      kind: "manager",
      category: "MANAGER",
      buildingId: building.id,
      buildingName: building.name,
      buildingAddress: building.address,
      buildingCity: building.city,
      buildingOib: building.oib,
    });
  }

  function fieldName(key: string) {
    return namePrefix ? `${namePrefix}${key.charAt(0).toUpperCase()}${key.slice(1)}` : key;
  }

  function field(key: Exclude<keyof CustomerIdentityFormValue, "type" | "category" | "oib" | "categoryReviewRequired">, label: string, required = false) {
    const name = fieldName(key);
    return (
      <div>
        <label className="label" htmlFor={name}>{label}</label>
        <input
          id={name}
          name={name}
          type={key === "phone" ? "tel" : "text"}
          inputMode={key === "postalCode" ? "numeric" : key === "email" ? "email" : undefined}
          className="input"
          required={required}
          value={value[key]}
          onChange={(e) => setValue({ ...value, [key]: e.target.value })}
          placeholder={key === "email" ? "npr. ana@tvrtka.hr, ured@tvrtka.hr" : undefined}
          autoComplete={key === "email" ? "off" : undefined}
        />
        {key === "email" ? (
          <p className="help">Više adresa odvojite zarezom.</p>
        ) : null}
      </div>
    );
  }

  const extraFields = (
    <div className="space-y-3">
      {field("street", "Ulica i broj", creating && !isPerson)}
      <div className="grid grid-cols-[2fr_3fr] gap-3">
        {field("postalCode", "Poštanski broj", creating && value.type === "CRAFT")}
        {field("city", "Grad", creating && !isPerson)}
      </div>
      <div className="grid gap-3 @min-[28rem]:grid-cols-2">
        {field("contactPerson", "Kontakt osoba (opcionalno)")}
        {field("phone", "Kontakt broj (opcionalno)")}
      </div>
      {field("email", "Email (opcionalno)")}
      {children}
    </div>
  );

  const existingCustomers = lookup?.kind === "existing"
    ? (lookup.customers.length ? lookup.customers : [lookup.customer])
    : [];

  return (
    <div ref={fields} className="@container space-y-3">
      <input type="hidden" name={fieldName("type")} value={value.type} />
      <input type="hidden" name={fieldName("category")} value={submittedCategory} />
      <input type="hidden" name={fieldName("categoryConfirmed")} value={!creating && categoryConfirmed && needsCategoryConfirm ? "1" : ""} />
      <input type="hidden" name={fieldName("allowIncomplete")} value={!creating || allowIncomplete ? "1" : ""} />
      <input type="hidden" name={fieldName("allowDuplicateOib")} value={allowDuplicateOib ? "1" : ""} />
      <input
        type="hidden"
        name={fieldName("confirmedMatchIds")}
        value={lookup?.kind === "existing" ? lookup.customers.map((item) => item.id).join(",") : ""}
      />
      <input type="hidden" name={fieldName("requestKey")} value={requestKey} />
      <div className={creating && !isPerson ? "grid gap-3 @min-[28rem]:grid-cols-[2fr_3fr]" : ""}>
        <div>
          <label className="label" htmlFor={fieldName("oib")}>
            OIB{isPerson ? " (opcionalno)" : ""}
          </label>
          <div className="mt-1 flex flex-wrap gap-2">
            <div className="relative min-w-0 flex-1">
              <input
                ref={oibInput}
                id={fieldName("oib")}
                name={fieldName("oib")}
                className="input mt-0 pr-10"
                value={value.oib}
                readOnly={lockOib && Boolean(initial?.oib)}
                required={!isPerson && (!creating || Boolean(showDetails))}
                onChange={(e) => changeOib(e.target.value)}
                placeholder="11 znamenki"
                pattern="[0-9]{11}"
                inputMode="numeric"
                autoComplete="off"
                aria-invalid={lookup?.kind === "error" && lookup.code === "INVALID_OIB"}
              />
              {creating && value.oib && (
                <button
                  type="button"
                  aria-label="Očisti OIB"
                  className="absolute inset-y-0 right-0 px-3 text-(--muted) hover:text-(--brand)"
                  onClick={() => {
                    changeOib("");
                    oibInput.current?.focus();
                  }}
                >
                  <X size={16} aria-hidden />
                </button>
              )}
            </div>
          </div>
        </div>
        {creating && !isPerson && (
          <div>
            <label className="label" htmlFor={fieldName("name")}>
              {value.type === "CRAFT" ? "Puni naziv obrta" : "Naziv kupca"}
            </label>
            <input
              className="input"
              id={fieldName("name")}
              name={fieldName("name")}
              placeholder="Puni ili skraćeni naziv"
              autoComplete="off"
              required={Boolean(value.type)}
              value={value.name}
              onChange={(e) => {
                const name = e.target.value;
                personDraft.current = null;
                if (!name && !value.oib) {
                  reset(emptyValue());
                  onClear?.();
                } else {
                  setValue({ ...value, name });
                }
              }}
              onKeyDown={(event) => {
                if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
                event.preventDefault();
                if (!event.repeat) search.requestRegistry();
              }}
            />
          </div>
        )}
      </div>
      {creating && (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-2">
            {(search.showManual || lookup?.kind === "not_found" || lookup?.kind === "found") && !isPerson && (
              <>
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
                  <button type="button" className="btn btn-outline" onClick={onBuilding}>
                    Stambena zgrada
                  </button>
                ) : null}
              </>
            )}
            <button type="button" className="btn btn-outline" onClick={switchMode}>
              {isPerson ? <ArrowLeft size={16} aria-hidden /> : <UserRound size={16} aria-hidden />}
              {isPerson ? "Natrag na tvrtku" : "Fizička osoba"}
            </button>
          </div>
        </div>
      )}
      {!creating && needsCategoryConfirm && (
        <div className="space-y-2">
          <p className="help">
            Odaberite kategoriju. Stara kartica se ne razvrstava automatski.
            {initial?.category ? ` Trenutačno: ${customerCategoryLabel(initial.category)} (nije potvrđeno).` : ""}
          </p>
          <div className="flex flex-wrap gap-2">
            {EDIT_CONFIRM_CATEGORIES.map((category) => (
              <button
                key={category}
                type="button"
                aria-pressed={categoryConfirmed && value.category === category}
                className={`btn ${categoryConfirmed && value.category === category ? "btn-primary" : "btn-outline"}`}
                onClick={() => chooseCategory(category)}
              >
                {customerCategoryLabel(category)}
              </button>
            ))}
          </div>
        </div>
      )}

      <div aria-live="polite" className="text-sm empty:hidden">
        {loading && <p className="help">{isPerson ? "Provjeravam OIB lokalno…" : "Provjeravam OIB…"}</p>}
        {lookup?.kind === "existing" && onExisting && !search.local && (
          <ExistingCustomers items={existingCustomers} onSelect={onExisting} action={existingAction} />
        )}
        {lookup?.kind === "existing" && duplicatesEnabled && !allowDuplicateOib && (
          <button type="button" className="btn btn-outline mt-2" onClick={() => setAllowDuplicateOib(true)}>
            Ipak dodaj drugog kupca
          </button>
        )}
        {lookup?.kind === "error" && (
          <div className="text-rose-700">
            <p>{lookup.error}</p>
            {lookup.retryable && (
              <button type="button" className="mt-1 font-medium underline" onClick={() => void runLookup(value.oib)}>
                Pokušaj ponovno
              </button>
            )}
          </div>
        )}
        {lookup?.kind === "found" && (creating && isPerson ? (
          <p>Ovaj OIB već postoji lokalno. Fizička osoba se ne provjerava u vanjskim registrima.</p>
        ) : (
          <p className="text-xs text-emerald-800">
            Podaci iz Sudskog registra.{!value.postalCode && " Dopuni poštanski broj."}
          </p>
        ))}
        {lookup?.kind === "not_found" && !creating && (
          <p>Nije pronađeno u Sudskom registru. Podatke možeš urediti ručno.</p>
        )}
        {lookup?.kind === "not_found" && creating && !isPerson && !search.showManual && (
          <div className="space-y-2">
            <p className="help">
              Kupac nije pronađen u Sudskom registru. Ako je riječ o obrtu, odaberite ručni unos. Za udruge, javne ustanove i druge organizacije možete pretražiti ostale registre.
            </p>
            <button type="button" className="btn btn-outline w-full" onClick={() => void search.requestPublicRegisters()}>
              Pretraži ostale registre
            </button>
            <button type="button" className="btn btn-primary w-full" onClick={search.startManual}>
              Ručni unos
            </button>
          </div>
        )}
      </div>

      {isPerson && (
        <div className="grid grid-cols-2 gap-3">
          {field("firstName", "Ime", true)}
          {field("lastName", "Prezime", true)}
        </div>
      )}
      {creating && onExisting && (!value.oib || Boolean(search.local) || Boolean(search.publicResult) || lookup?.kind === "existing") && (
        <CustomerMatches
          search={search}
          onSelect={onExisting}
          onSelectBuilding={selectBuilding}
          action={existingAction}
          onRegistry={changeOib}
          onPublic={(hit) => void applyPublicHit(hit)}
        />
      )}
      {showDetails && (
        <>
          {!value.type && !isPerson && creating && <p className="help">Odaberi kategoriju. Obrt je prvi izbor za ručni unos.</p>}
          {!isPerson && (
            <div className={creating ? "" : "grid gap-3 @min-[30rem]:grid-cols-2"}>
              {!creating && field("name", value.type === "CRAFT" ? "Puni naziv obrta" : "Naziv", true)}
              {field("shortName", "Skraćeni naziv (opcionalno)")}
            </div>
          )}
          {!creating && legacyAddress && !value.street.trim() && !value.postalCode.trim() && !value.city.trim() ? (
            <p className="help">
              Spremljena adresa: {legacyAddress}. Ulica, poštanski broj i grad nisu razdvojeni; unesite ih ručno, bez nagađanja.
            </p>
          ) : null}
          {creating && isPerson ? (
            <details className="space-y-3">
              <summary className="cursor-pointer text-sm font-medium">Dodatni podaci</summary>
              {extraFields}
            </details>
          ) : extraFields}
          {creating && identifiable && !completeness.complete && (
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                className="mt-1"
                checked={allowIncomplete}
                onChange={(e) => setAllowIncomplete(e.target.checked)}
              />
              <span>Nastavi s nepotpunim podacima{completeness.missing.length ? `: ${completeness.missing.join(", ")}` : ""}</span>
            </label>
          )}
          {onQuickCreate && (
            <button
              type="button"
              className="btn btn-primary"
              disabled={blocked}
              onClick={(event) => {
                if (event.currentTarget.form?.reportValidity()) onQuickCreate(value);
              }}
            >
              Spremi kupca
            </button>
          )}
        </>
      )}
      {onConfirm && (
        <button
          type="button"
          className="btn btn-primary w-full disabled:opacity-50"
          disabled={blocked}
          onClick={() => {
            const invalid = fields.current?.querySelector<HTMLInputElement>("input:invalid");
            if (invalid) {
              const details = invalid.closest("details");
              if (details) details.open = true;
              invalid.reportValidity();
              return;
            }
            onConfirm(value);
          }}
        >
          Potvrdi kupca
        </button>
      )}
    </div>
  );
}
