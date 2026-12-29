"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Search, X } from "lucide-react";
import { splitPersonName, type CustomerKind } from "@/lib/customerIdentity";
import {
  lookupCustomer,
  mergeRegistryLookupIntoDraft,
  type CustomerDTO,
  type CustomerLookupResult,
} from "@/lib/registryLookupClient";

export type CustomerIdentityFormValue = {
  type: CustomerKind | "";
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
  initial?: Partial<CustomerIdentityFormValue>;
  lockOib?: boolean;
  onBlockingChange?: (blocked: boolean) => void;
  onClear?: () => void;
  onExisting?: (customer: CustomerDTO) => void;
  onSearch?: () => void;
  onQuickCreate?: (value: CustomerIdentityFormValue) => void;
  existingForOrder?: boolean;
  children?: ReactNode;
};

function emptyValue(initial?: Props["initial"]): CustomerIdentityFormValue {
  const person = initial?.type === "PERSON" ? splitPersonName(initial.name ?? "") : null;
  return {
    type: "",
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

export default function CustomerIdentityForm({
  namePrefix = "",
  mode = "create",
  initial,
  lockOib = false,
  onBlockingChange,
  onClear,
  onExisting,
  onSearch,
  onQuickCreate,
  existingForOrder,
  children,
}: Props) {
  const [value, setValue] = useState(() => emptyValue(initial));
  const [lookup, setLookup] = useState<CustomerLookupResult | { kind: "loading" } | null>(null);
  const request = useRef<AbortController | null>(null);
  const oibInput = useRef<HTMLInputElement>(null);
  const creating = mode === "create";
  const loading = lookup?.kind === "loading";
  const blocked = loading || (creating && !value.type);
  const isPerson = value.type === "PERSON";
  const withoutOib = creating && isPerson && !value.oib;

  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    onBlockingChange?.(blocked);
  }, [blocked, onBlockingChange]);

  function reset(next: CustomerIdentityFormValue) {
    request.current?.abort();
    setLookup(null);
    setValue(next);
  }

  async function runLookup(oib: string) {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setLookup({ kind: "loading" });
    try {
      const result = await lookupCustomer(oib, mode, controller.signal);
      if (controller.signal.aborted) return;
      setLookup(result);
      if (result.kind === "existing") {
        onExisting?.(result.customer);
      } else if (result.kind === "found") {
        setValue((prev) => ({
          ...prev,
          type: creating ? "LEGAL" : prev.type || "LEGAL",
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
    // A correction must always re-check the type, even for a previously chosen person.
    const draft = creating
      ? emptyValue(oib ? { firstName: value.firstName, lastName: value.lastName } : undefined)
      : value;
    reset({ ...draft, oib });
    if (!oib) onClear?.();
    if (/\D/.test(oib) || oib.length > 11) {
      setLookup({ kind: "error", code: "INVALID_OIB", error: "OIB mora imati točno 11 znamenki.", retryable: false });
    } else if (creating && oib.length === 11) {
      void runLookup(oib);
    }
  }

  function fieldName(key: keyof CustomerIdentityFormValue) {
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
          type={key === "email" ? "email" : key === "phone" ? "tel" : "text"}
          inputMode={key === "postalCode" ? "numeric" : undefined}
          className="input"
          required={required}
          value={value[key]}
          onChange={(e) => setValue({ ...value, [key]: e.target.value })}
        />
      </div>
    );
  }

  const extraFields = (
    <div className="space-y-3">
      {field("street", "Ulica i broj", !isPerson)}
      <div className="grid grid-cols-[2fr_3fr] gap-3">
        {field("postalCode", "Poštanski broj", value.type === "CRAFT")}
        {field("city", "Grad", !isPerson)}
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
    <div className="@container space-y-3">
      <input type="hidden" name={fieldName("type")} value={value.type} />
      {withoutOib ? (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="font-medium">Fizička osoba bez OIB-a</span>
          <button
            type="button"
            className="text-xs underline"
            onClick={() => reset(emptyValue({ firstName: value.firstName, lastName: value.lastName }))}
          >
            Unesi OIB
          </button>
        </div>
      ) : (
        <div>
          <div className="flex flex-wrap items-center justify-between gap-1">
            <label className="label" htmlFor={fieldName("oib")}>
              OIB{!creating && isPerson ? " (opcionalno)" : ""}
            </label>
            {onSearch && (
              <button
                type="button"
                className="inline-flex items-center gap-1 text-xs font-medium text-(--brand) hover:underline"
                onClick={onSearch}
              >
                <Search size={14} aria-hidden /> Traži po imenu ili kontaktu
              </button>
            )}
          </div>
          <div className="mt-1 flex flex-wrap gap-2">
            <div className="relative min-w-0 flex-1">
              <input
                ref={oibInput}
                id={fieldName("oib")}
                name={fieldName("oib")}
                className="input mt-0 pr-10"
                value={value.oib}
                readOnly={lockOib && Boolean(initial?.oib)}
                required={!isPerson}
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
      )}

      <div aria-live="polite" className="text-sm empty:hidden">
        {loading && <p className="help">Provjeravam OIB…</p>}
        {lookup?.kind === "existing" && (
          <p>
            Kupac već postoji:{" "}
            <a
              className="font-medium underline"
              href={existingForOrder
                ? `/work-orders/new?customerId=${encodeURIComponent(lookup.customer.id)}`
                : `/customers/${encodeURIComponent(lookup.customer.id)}`}
            >
              {lookup.customer.name}
            </a>
          </p>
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
        {lookup?.kind === "found" && (
          <p className="text-xs text-emerald-800">
            Podaci iz Sudskog registra.{!value.postalCode && " Dopuni poštanski broj."}
          </p>
        )}
        {lookup?.kind === "not_found" && (creating ? (
          <fieldset>
            <legend className="font-medium">Pripada li ovaj OIB obrtu ili fizičkoj osobi?</legend>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {(["CRAFT", "PERSON"] as const).map((type) => (
                <button
                  key={type}
                  type="button"
                  aria-pressed={value.type === type}
                  className={`btn ${value.type === type ? "btn-primary" : "btn-outline"}`}
                  onClick={() => {
                    if (value.type === type) return;
                    setValue(emptyValue({
                      oib: value.oib,
                      type,
                      firstName: value.firstName,
                      lastName: value.lastName,
                    }));
                  }}
                >
                  {type === "CRAFT" ? "Obrt" : "Fizička osoba"}
                </button>
              ))}
            </div>
          </fieldset>
        ) : (
          <p>Nije pronađeno u Sudskom registru. Podatke možeš urediti ručno.</p>
        ))}
      </div>

      {creating && !value.oib && !isPerson && (
        <button
          type="button"
          className="text-sm font-medium text-(--brand) underline underline-offset-2"
          onClick={() => reset({ ...value, type: "PERSON" })}
        >
          Fizička osoba bez OIB-a
        </button>
      )}

      {value.type && (
        <>
          {isPerson ? (
            <div className="grid grid-cols-2 gap-3">
              {field("firstName", "Ime", true)}
              {field("lastName", "Prezime", true)}
            </div>
          ) : (
            <div className="grid gap-3 @min-[30rem]:grid-cols-2">
              {field("name", value.type === "CRAFT" ? "Puni naziv obrta" : "Naziv", true)}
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
    </div>
  );
}
