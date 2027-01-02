"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, UserRound, X } from "lucide-react";
import CustomerMatches, { ExistingCustomers, useCustomerMatches } from "@/components/CustomerMatches";
import { personDisplayName, splitPersonName, type CustomerKind } from "@/lib/customerIdentity";
import {
  CUSTOMER_CATEGORIES,
  customerCategoryLabel,
  customerTypeFromCategory,
  parseCustomerCategory,
  type CustomerCategoryValue,
} from "@/lib/customerCategory";
import { assessCustomerCompleteness } from "@/lib/customerCompleteness";
import {
  lookupCustomer,
  mergeRegistryLookupIntoDraft,
  type CustomerDTO,
  type CustomerLookupResult,
} from "@/lib/registryLookupClient";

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
};

type Props = {
  namePrefix?: string;
  mode?: "create" | "edit";
  initial?: Partial<CustomerIdentityFormValue> & { categoryReviewRequired?: boolean | null };
  lockOib?: boolean;
  onBlockingChange?: (blocked: boolean) => void;
  onClear?: () => void;
  onExisting?: (customer: CustomerDTO) => void;
  existingAction?: string;
  onConfirm?: (value: CustomerIdentityFormValue) => void;
  onQuickCreate?: (value: CustomerIdentityFormValue) => void;
  children?: ReactNode;
};

function emptyValue(initial?: Props["initial"]): CustomerIdentityFormValue {
  const person = initial?.type === "PERSON" ? splitPersonName(initial.name ?? "") : null;
  const category =
    parseCustomerCategory(initial?.category) ??
    (initial?.categoryReviewRequired
      ? ""
      : initial?.type === "PERSON" || initial?.type === "CRAFT"
        ? initial.type
        : "");
  return {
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
    type: category ? customerTypeFromCategory(category) : (initial?.type ?? ""),
    category,
  };
}

export default function CustomerIdentityForm({
  namePrefix = "",
  mode = "create",
  initial,
  lockOib = false,
  onBlockingChange,
  onClear,
  onExisting,
  existingAction = "Odaberi",
  onConfirm,
  onQuickCreate,
  children,
}: Props) {
  const [value, setValue] = useState(() => emptyValue(initial));
  const [lookup, setLookup] = useState<CustomerLookupResult | { kind: "loading" } | null>(null);
  const [allowIncomplete, setAllowIncomplete] = useState(false);
  const [allowDuplicateOib, setAllowDuplicateOib] = useState(false);
  const [requestKey] = useState(() => (typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : String(Date.now())));
  const businessDraft = useRef<{ value: CustomerIdentityFormValue; lookup: typeof lookup } | null>(null);
  const personDraft = useRef<{ value: CustomerIdentityFormValue; lookup: typeof lookup } | null>(null);
  const request = useRef<AbortController | null>(null);
  const oibInput = useRef<HTMLInputElement>(null);
  const fields = useRef<HTMLDivElement>(null);
  const creating = mode === "create";
  const loading = lookup?.kind === "loading";
  const isPerson = value.category === "PERSON" || value.type === "PERSON";
  const term = isPerson ? personDisplayName(value.firstName, value.lastName) : value.name;
  const search = useCustomerMatches(creating && !value.oib ? term : "", isPerson);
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
    || (allowDuplicateOib && lookup?.kind === "existing");
  const blocked = loading || duplicatePending || (creating && (!eligible || !hasRequiredFields || (search.blocked && !allowIncomplete)));
  const showDetails = Boolean(value.category) || search.showBusinessDetails;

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
      const result = await lookupCustomer(oib, mode, controller.signal);
      if (controller.signal.aborted) return;
      setLookup(result);
      if (result.kind === "found" && !(creating && person)) {
        setValue((prev) => ({
          ...prev,
          category: prev.category || "COMPANY",
          type: creating ? "LEGAL" : prev.type || "LEGAL",
          ...mergeRegistryLookupIntoDraft(prev, result.data),
        }));
      }
      if (result.kind === "existing") {
        setAllowDuplicateOib(false);
      }
    } catch {
      if (controller.signal.aborted) return;
      setLookup({ kind: "error", code: null, error: "Ne mogu provjeriti OIB. Provjeri vezu.", retryable: true });
    }
  }

  function changeOib(input: string) {
    const oib = input.replace(/\s/g, "");
    if (oib === value.oib) return;
    // Never carry data imported for a different OIB into the next lookup.
    const draft = creating && value.category && value.category !== "PERSON" ? emptyValue() : value;
    if (!isPerson) personDraft.current = null;
    reset({ ...draft, oib });
    if (!oib && !draft.name && !draft.firstName && !draft.lastName) onClear?.();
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
      if (person.lookup?.kind === "loading") void runLookup(person.value.oib, true);
      return;
    }
    personDraft.current = { value, lookup };
    const saved = businessDraft.current;
    const next = saved?.value ?? emptyValue({ oib: value.oib });
    const result = saved ? saved.lookup : lookup;
    setLookup(result);
    if (!saved && result?.kind === "found") {
      setValue({ ...next, type: "LEGAL", category: next.category || "COMPANY", ...mergeRegistryLookupIntoDraft(next, result.data) });
    } else {
      setValue(next);
      if (result?.kind === "loading") void runLookup(next.oib, false);
    }
  }

  function fieldName(key: string) {
    return namePrefix ? `${namePrefix}${key.charAt(0).toUpperCase()}${key.slice(1)}` : key;
  }

  function field(key: Exclude<keyof CustomerIdentityFormValue, "type" | "oib">, label: string, required = false) {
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
      {field("street", "Ulica i broj", !isPerson && !allowIncomplete)}
      <div className="grid grid-cols-[2fr_3fr] gap-3">
        {field("postalCode", "Poštanski broj", !isPerson && !allowIncomplete)}
        {field("city", "Grad", !isPerson && !allowIncomplete)}
      </div>
      <div className="grid gap-3 @min-[28rem]:grid-cols-2">
        {field("contactPerson", "Kontakt osoba (opcionalno)")}
        {field("phone", "Kontakt broj (opcionalno)")}
      </div>
      {field("email", "Email (opcionalno)")}
      {children}
    </div>
  );

  return (
    <div ref={fields} className="@container space-y-3">
      <input type="hidden" name={fieldName("type")} value={value.type} />
      <input type="hidden" name={fieldName("category")} value={value.category} />
      <input type="hidden" name={fieldName("allowIncomplete")} value={allowIncomplete ? "1" : ""} />
      <input type="hidden" name={fieldName("allowDuplicateOib")} value={allowDuplicateOib ? "1" : ""} />
      <input
        type="hidden"
        name={fieldName("confirmedMatchIds")}
        value={lookup?.kind === "existing" ? lookup.matches.map((item) => item.id).join(",") : ""}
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
                required={!isPerson && !allowIncomplete && (!creating || Boolean(showDetails))}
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
            {!creating && (
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => void runLookup(value.oib)}
                disabled={loading || value.oib.length !== 11}
              >
                Dohvati podatke
              </button>
            )}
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
              placeholder="Naziv, ime ili kontakt"
              autoComplete="off"
              required={Boolean(value.type)}
              value={value.name}
              onChange={(e) => {
                const name = e.target.value;
                personDraft.current = null;
                if (!name && !value.oib) {
                  reset(emptyValue());
                  onClear?.();
                } else if (value.oib && !value.type && lookup?.kind !== "not_found") {
                  reset({ ...value, oib: "", name });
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
      {(creating || mode === "edit") && (
        <div className="space-y-2">
          {(lookup?.kind === "not_found" || !value.oib || lookup?.kind === "found") && !isPerson && (
            <p className="text-sm font-medium">Odaberi kategoriju kupca.</p>
          )}
          <div className="flex flex-wrap gap-2">
            {!isPerson && (
              <select
                className="input h-9 w-[200px]"
                value={value.category}
                onChange={(e) => {
                  const category = parseCustomerCategory(e.target.value) ?? "";
                  setValue({
                    ...value,
                    category,
                    type: category ? customerTypeFromCategory(category) : "",
                  });
                }}
              >
                <option value="">Kategorija</option>
                {CUSTOMER_CATEGORIES.filter((category) => category !== "PERSON").map((category) => (
                  <option key={category} value={category}>
                    {customerCategoryLabel(category)}
                  </option>
                ))}
              </select>
            )}
            {creating ? (
            <button type="button" className="btn btn-outline" onClick={switchMode}>
              {isPerson ? <ArrowLeft size={16} aria-hidden /> : <UserRound size={16} aria-hidden />}
              {isPerson ? "Natrag na tvrtku" : "Fizička osoba"}
            </button>
            ) : null}
          </div>
        </div>
      )}

      <div aria-live="polite" className="text-sm empty:hidden">
        {loading && <p className="help">Provjeravam OIB…</p>}
        {lookup?.kind === "existing" && (
          <div className="space-y-2">
            <p className="font-medium">Kupac s tim OIB-om već postoji</p>
            {onExisting ? (
              <ExistingCustomers items={lookup.matches} onSelect={onExisting} action="Odaberi postojećeg" />
            ) : (
              <ExistingCustomers items={lookup.matches} onSelect={() => undefined} action="Odaberi postojećeg" />
            )}
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => setAllowDuplicateOib(true)}
            >
              Ipak dodaj drugog kupca
            </button>
          </div>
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
          <p>Ovaj OIB pripada tvrtki {lookup.data.name}. Vrati se na tvrtku ili ispravi OIB.</p>
        ) : (
          <p className="text-xs text-emerald-800">
            Podaci iz Sudskog registra.{!value.postalCode && " Dopuni poštanski broj."}
          </p>
        ))}
        {lookup?.kind === "not_found" && !creating && (
          <p>Nije pronađeno u Sudskom registru. Podatke možeš urediti ručno.</p>
        )}
      </div>

      {isPerson && (
        <div className="grid grid-cols-2 gap-3">
          {field("firstName", "Ime", true)}
          {field("lastName", "Prezime", true)}
        </div>
      )}
      {creating && onExisting && (
        <CustomerMatches search={search} onSelect={onExisting} action={existingAction} onRegistry={changeOib} />
      )}
      {showDetails && (
        <>
          {!completeness.complete && identifiable && !completeness.invalidOib && (
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                className="mt-1"
                checked={allowIncomplete}
                onChange={(e) => setAllowIncomplete(e.target.checked)}
              />
              <span>
                Nastavi s nepotpunim podacima
                {completeness.missing.length ? ` (${completeness.missing.join(", ")})` : ""}
              </span>
            </label>
          )}
          {!value.category && <p className="help">Odaberi kategoriju kupca.</p>}
          {!isPerson && (
            <div className={creating ? "" : "grid gap-3 @min-[30rem]:grid-cols-2"}>
              {!creating && field("name", value.type === "CRAFT" ? "Puni naziv obrta" : "Naziv", true)}
              {field("shortName", "Skraćeni naziv (opcionalno)")}
            </div>
          )}
          {creating && isPerson ? (
            <details className="space-y-3">
              <summary className="cursor-pointer text-sm font-medium">Dodatni podaci</summary>
              {extraFields}
            </details>
          ) : extraFields}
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
            // Only validate this section. The rest of the order may still be incomplete.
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
