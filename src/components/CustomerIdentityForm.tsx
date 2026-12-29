"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { isValidCroatianOib } from "@/lib/oib";
import {
  customerKindLabel,
  parseCustomerKind,
  splitPersonName,
  type CustomerKind,
} from "@/lib/customerIdentity";
import {
  interpretRegistryLookup,
  mergeRegistryLookupIntoDraft,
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
  initial?: Partial<CustomerIdentityFormValue> & { type?: string | null; oib?: string | null };
  seedOib?: string;
  lockOib?: boolean;
  showContactFields?: boolean;
  includeNames?: boolean;
  onBlockingChange?: (blocked: boolean) => void;
  onValueChange?: (value: CustomerIdentityFormValue) => void;
};

function fieldName(prefix: string, key: string) {
  if (!prefix) return key;
  return `${prefix}${key.charAt(0).toUpperCase()}${key.slice(1)}`;
}

function emptyValue(initial?: Props["initial"], seedOib = ""): CustomerIdentityFormValue {
  const type = parseCustomerKind(initial?.type) ?? "";
  const split = splitPersonName(initial?.name ?? "");
  return {
    type,
    oib: String(initial?.oib ?? seedOib).replace(/\D/g, "").slice(0, 11),
    name: initial?.name ?? "",
    firstName: initial?.firstName ?? (type === "PERSON" ? split.firstName : ""),
    lastName: initial?.lastName ?? (type === "PERSON" ? split.lastName : ""),
    shortName: initial?.shortName ?? "",
    street: initial?.street ?? "",
    postalCode: initial?.postalCode ?? "",
    city: initial?.city ?? "",
    contactPerson: initial?.contactPerson ?? "",
    phone: initial?.phone ?? "",
    email: initial?.email ?? "",
  };
}

const INVALID_OIB_CHECKSUM = "Kontrolna znamenka OIB-a nije valjana.";

export default function CustomerIdentityForm({
  namePrefix = "",
  mode = "create",
  initial,
  seedOib = "",
  lockOib = false,
  showContactFields = true,
  includeNames = true,
  onBlockingChange,
  onValueChange,
}: Props) {
  const [value, setValue] = useState<CustomerIdentityFormValue>(() => emptyValue(initial, seedOib));
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [lookupRetryable, setLookupRetryable] = useState(false);
  const [lookupSuccess, setLookupSuccess] = useState(false);
  const [needsKindChoice, setNeedsKindChoice] = useState(false);
  const [oibCheckMessage, setOibCheckMessage] = useState<string | null>(null);
  const [oibDuplicate, setOibDuplicate] = useState(false);
  const lookupSeq = useRef(0);
  const lastAutoOib = useRef("");
  const onBlockingChangeRef = useRef(onBlockingChange);
  onBlockingChangeRef.current = onBlockingChange;

  const cleanedOib = value.oib.replace(/\D/g, "");
  const oibLocked = lockOib && Boolean(initial?.oib);
  const showKindChoice = needsKindChoice && mode === "create";
  const showFields =
    mode === "edit" ||
    lookupSuccess ||
    value.type === "CRAFT" ||
    value.type === "PERSON" ||
    value.type === "LEGAL";

  const blocked = lookupLoading || oibDuplicate || (mode === "create" && !value.type);
  useEffect(() => {
    onBlockingChangeRef.current?.(blocked);
  }, [blocked]);
  useEffect(() => {
    return () => {
      onBlockingChangeRef.current?.(false);
    };
  }, []);
  useEffect(() => {
    onValueChange?.(value);
  }, [value, onValueChange]);

  function patch(partial: Partial<CustomerIdentityFormValue>) {
    setValue((prev) => ({ ...prev, ...partial }));
  }

  function invalidateLookup() {
    lookupSeq.current += 1;
    lastAutoOib.current = "";
    setLookupLoading(false);
    setLookupError(null);
    setLookupRetryable(false);
    setLookupSuccess(false);
    setNeedsKindChoice(false);
    setOibCheckMessage(null);
    setOibDuplicate(false);
  }

  async function checkAvailability(oib: string, seq: number): Promise<boolean> {
    if (!isValidCroatianOib(oib)) {
      if (seq === lookupSeq.current) {
        setOibDuplicate(false);
        setOibCheckMessage(null);
      }
      return false;
    }
    try {
      const res = await fetch(`/api/customers/oib-availability?oib=${oib}`, {
        method: "GET",
        headers: { Accept: "application/json" },
      });
      const payload = (await res.json()) as {
        available?: boolean;
        existingCustomer?: { name?: string } | null;
        error?: string;
      };
      if (seq !== lookupSeq.current) return false;
      if (!res.ok) {
        setOibDuplicate(false);
        setOibCheckMessage(payload.error ?? "Ne mogu provjeriti OIB.");
        return false;
      }
      if (payload.available) {
        setOibDuplicate(false);
        setOibCheckMessage("OIB je slobodan.");
        return true;
      }
      setOibDuplicate(true);
      setOibCheckMessage(
        `OIB je već zauzet (${payload.existingCustomer?.name ?? "postojeći kupac"}). Odaberi postojećeg kupca iz pretrage.`,
      );
      return false;
    } catch {
      if (seq !== lookupSeq.current) return false;
      setOibDuplicate(false);
      setOibCheckMessage("Ne mogu provjeriti OIB.");
      return false;
    }
  }

  async function runLookup(oib: string) {
    if (oib.length !== 11) return;
    if (!isValidCroatianOib(oib)) {
      invalidateLookup();
      setLookupError(INVALID_OIB_CHECKSUM);
      setLookupRetryable(false);
      return;
    }

    const seq = ++lookupSeq.current;
    setLookupLoading(true);
    setLookupError(null);
    setLookupRetryable(false);
    setLookupSuccess(false);
    setNeedsKindChoice(false);

    try {
      if (mode === "create") {
        const available = await checkAvailability(oib, seq);
        if (seq !== lookupSeq.current) return;
        if (!available) return;
      }

      const res = await fetch(`/api/customers/registry-lookup?oib=${oib}`, {
        method: "GET",
        headers: { Accept: "application/json" },
      });
      const payload = await res.json().catch(() => ({}));
      if (seq !== lookupSeq.current) return;

      const result = interpretRegistryLookup(res.status, payload);
      if (result.kind === "found") {
        setValue((prev) => ({
          ...prev,
          type: mode === "edit" ? prev.type || "LEGAL" : "LEGAL",
          oib: result.data.oib.replace(/\D/g, "").slice(0, 11) || prev.oib,
          ...mergeRegistryLookupIntoDraft(
            {
              name: prev.name,
              shortName: prev.shortName,
              street: prev.street,
              postalCode: prev.postalCode,
              city: prev.city,
              email: prev.email,
            },
            result.data,
          ),
        }));
        setLookupSuccess(true);
        setNeedsKindChoice(false);
        return;
      }

      if (result.kind === "not_found") {
        setNeedsKindChoice(mode === "create");
        setLookupError(null);
        if (mode === "edit") {
          setLookupError("Nije pronađeno u Sudskom registru. Podatke možeš urediti ručno.");
        }
        return;
      }

      setLookupError(result.error);
      setLookupRetryable(result.retryable);
    } catch {
      if (seq !== lookupSeq.current) return;
      setLookupError("Ne mogu dohvatiti podatke iz registra. Pokušaj ponovno.");
      setLookupRetryable(true);
    } finally {
      if (seq === lookupSeq.current) setLookupLoading(false);
    }
  }

  useEffect(() => {
    if (mode !== "create") return;
    if (cleanedOib.length !== 11) return;
    if (!isValidCroatianOib(cleanedOib)) {
      if (lastAutoOib.current === cleanedOib) return;
      lastAutoOib.current = cleanedOib;
      setLookupError(INVALID_OIB_CHECKSUM);
      setLookupRetryable(false);
      setLookupSuccess(false);
      setNeedsKindChoice(false);
      return;
    }
    if (lastAutoOib.current === cleanedOib) return;
    lastAutoOib.current = cleanedOib;
    void runLookup(cleanedOib);
    // Auto-dohvat samo kad OIB postane 11 znamenki.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cleanedOib, mode]);

  useEffect(() => {
    if (!seedOib) return;
    const next = seedOib.replace(/\D/g, "").slice(0, 11);
    if (next.length === 11) patch({ oib: next });
  }, [seedOib]);

  const names = useMemo(
    () => ({
      type: fieldName(namePrefix, "type"),
      oib: fieldName(namePrefix, "oib"),
      name: fieldName(namePrefix, "name"),
      firstName: fieldName(namePrefix, "firstName"),
      lastName: fieldName(namePrefix, "lastName"),
      shortName: fieldName(namePrefix, "shortName"),
      street: fieldName(namePrefix, "street"),
      postalCode: fieldName(namePrefix, "postalCode"),
      city: fieldName(namePrefix, "city"),
      contactPerson: fieldName(namePrefix, "contactPerson"),
      phone: fieldName(namePrefix, "phone"),
      email: fieldName(namePrefix, "email"),
    }),
    [namePrefix],
  );

  const isPerson = value.type === "PERSON";
  const oibRequired = value.type === "LEGAL" || value.type === "CRAFT";
  const addressRequired = value.type === "LEGAL" || value.type === "CRAFT";

  return (
    <div className="@container space-y-3">
      {includeNames ? <input type="hidden" name={names.type} value={value.type} /> : null}
      {includeNames && isPerson ? (
        <input type="hidden" name={names.name} value={`${value.firstName} ${value.lastName}`.trim()} />
      ) : null}

      <div>
        <label className="label" htmlFor={names.oib}>
          OIB {isPerson ? "(opcionalno)" : ""}
        </label>
        <div className="mt-1 flex flex-col gap-2 @min-[28rem]:flex-row">
          <input
            id={names.oib}
            name={includeNames ? names.oib : undefined}
            className="input mt-0 min-w-0 flex-1 font-mono"
            value={value.oib}
            readOnly={oibLocked}
            required={oibRequired}
            onChange={(e) => {
              const next = e.target.value.replace(/\D/g, "").slice(0, 11);
              const keepPerson = mode !== "edit" && value.type === "PERSON";
              invalidateLookup();
              patch({
                oib: next,
                type: mode === "edit" || keepPerson ? value.type : "",
                name: mode === "edit" || keepPerson ? value.name : "",
                firstName: mode === "edit" || keepPerson ? value.firstName : "",
                lastName: mode === "edit" || keepPerson ? value.lastName : "",
                shortName: mode === "edit" ? value.shortName : "",
                street: mode === "edit" || keepPerson ? value.street : "",
                postalCode: mode === "edit" || keepPerson ? value.postalCode : "",
                city: mode === "edit" || keepPerson ? value.city : "",
                email: mode === "edit" || keepPerson ? value.email : "",
              });
            }}
            placeholder={isPerson ? "OIB ako postoji" : "11 znamenki"}
            inputMode="numeric"
          />
          <button
            type="button"
            className="btn btn-outline whitespace-nowrap"
            onClick={() => {
              lastAutoOib.current = "";
              void runLookup(cleanedOib);
            }}
            disabled={lookupLoading || cleanedOib.length !== 11}
          >
            {lookupLoading ? "Dohvaćam..." : "Dohvati podatke"}
          </button>
        </div>
        <p className="help mt-1">
          Nakon 11 valjanih znamenki podaci se dohvaćaju iz Sudskog registra. Poštanski broj možeš dopisati ručno.
        </p>
        {oibCheckMessage ? (
          <p className={`text-xs ${oibDuplicate ? "text-rose-600" : "text-emerald-700"}`}>{oibCheckMessage}</p>
        ) : null}
      </div>

      {mode === "create" ? (
        <button
          type="button"
          className="text-sm underline"
          onClick={() => {
            invalidateLookup();
            patch({
              type: "PERSON",
              oib: "",
              name: "",
              shortName: "",
              street: "",
              postalCode: "",
              city: "",
              email: "",
            });
          }}
        >
          Unesi fizičku osobu bez OIB-a
        </button>
      ) : null}

      {lookupError ? (
        <div className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
          <p>{lookupError}</p>
          {lookupRetryable ? (
            <button
              type="button"
              className="mt-2 text-xs font-medium underline"
              onClick={() => {
                lastAutoOib.current = "";
                void runLookup(cleanedOib);
              }}
            >
              Pokušaj ponovno
            </button>
          ) : null}
        </div>
      ) : null}

      {lookupSuccess ? (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          Podaci su dohvaćeni iz Sudskog registra. Ako poštanski broj nije stigao, upiši ga ručno.
        </div>
      ) : null}

      {showKindChoice ? (
        <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-3 text-sm text-amber-950">
          <p className="font-medium">OIB nije pronađen u Sudskom registru. Odaberi vrstu kupca.</p>
          <div className="mt-2 grid grid-cols-1 gap-2 @min-[22rem]:grid-cols-2">
            <button
              type="button"
              className={`btn h-10 ${value.type === "CRAFT" ? "btn-primary" : "btn-outline"}`}
              onClick={() => patch({ type: "CRAFT" })}
            >
              Obrt
            </button>
            <button
              type="button"
              className={`btn h-10 ${value.type === "PERSON" ? "btn-primary" : "btn-outline"}`}
              onClick={() => patch({ type: "PERSON" })}
            >
              Fizička osoba
            </button>
          </div>
        </div>
      ) : null}

      {showFields && value.type ? (
        <div className="space-y-3 rounded-md border border-[#dadadd] bg-[#f6f6f5] p-3">
          <p className="text-xs font-medium text-[#55565c]">{customerKindLabel(value.type)}</p>
          {isPerson ? (
            <div className="grid grid-cols-1 gap-3 @min-[22rem]:grid-cols-2">
              <div>
                <label className="label" htmlFor={names.firstName}>
                  Ime
                </label>
                <input
                  id={names.firstName}
                  name={includeNames ? names.firstName : undefined}
                  className="input mt-1"
                  required
                  value={value.firstName}
                  onChange={(e) => patch({ firstName: e.target.value })}
                />
              </div>
              <div>
                <label className="label" htmlFor={names.lastName}>
                  Prezime
                </label>
                <input
                  id={names.lastName}
                  name={includeNames ? names.lastName : undefined}
                  className="input mt-1"
                  required
                  value={value.lastName}
                  onChange={(e) => patch({ lastName: e.target.value })}
                />
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 @min-[22rem]:grid-cols-2">
              <div>
                <label className="label" htmlFor={names.name}>
                  Naziv
                </label>
                <input
                  id={names.name}
                  name={includeNames ? names.name : undefined}
                  className="input mt-1"
                  required
                  value={value.name}
                  onChange={(e) => patch({ name: e.target.value })}
                />
              </div>
              <div>
                <label className="label" htmlFor={names.shortName}>
                  Skraćeni naziv
                </label>
                <input
                  id={names.shortName}
                  name={includeNames ? names.shortName : undefined}
                  className="input mt-1"
                  value={value.shortName}
                  onChange={(e) => patch({ shortName: e.target.value })}
                />
              </div>
            </div>
          )}

          <div>
            <label className="label" htmlFor={names.street}>
              Ulica i broj {addressRequired ? "" : "(opcionalno)"}
            </label>
            <input
              id={names.street}
              name={includeNames ? names.street : undefined}
              className="input mt-1"
              required={addressRequired}
              value={value.street}
              onChange={(e) => patch({ street: e.target.value })}
            />
          </div>
          <div className="grid grid-cols-1 gap-3 @min-[22rem]:grid-cols-2">
            <div>
              <label className="label" htmlFor={names.postalCode}>
                Poštanski broj
              </label>
              <input
                id={names.postalCode}
                name={includeNames ? names.postalCode : undefined}
                className="input mt-1"
                value={value.postalCode}
                onChange={(e) => patch({ postalCode: e.target.value })}
                inputMode="numeric"
                placeholder="Upiši ako nije stigao iz registra"
              />
            </div>
            <div>
              <label className="label" htmlFor={names.city}>
                Grad {addressRequired ? "" : "(opcionalno)"}
              </label>
              <input
                id={names.city}
                name={includeNames ? names.city : undefined}
                className="input mt-1"
                required={addressRequired}
                value={value.city}
                onChange={(e) => patch({ city: e.target.value })}
              />
            </div>
          </div>
        </div>
      ) : null}

      {showContactFields ? (
        <>
          <div className="grid grid-cols-1 gap-3 @min-[22rem]:grid-cols-2">
            <div>
              <label className="label" htmlFor={names.contactPerson}>
                Kontakt osoba (opcionalno)
              </label>
              <input
                id={names.contactPerson}
                name={includeNames ? names.contactPerson : undefined}
                className="input mt-1"
                value={value.contactPerson}
                onChange={(e) => patch({ contactPerson: e.target.value })}
              />
            </div>
            <div>
              <label className="label" htmlFor={names.phone}>
                Kontakt broj (opcionalno)
              </label>
              <input
                id={names.phone}
                name={includeNames ? names.phone : undefined}
                className="input mt-1"
                value={value.phone}
                onChange={(e) => patch({ phone: e.target.value })}
              />
            </div>
          </div>
          <div>
            <label className="label" htmlFor={names.email}>
              Email (opcionalno)
            </label>
            <input
              id={names.email}
              name={includeNames ? names.email : undefined}
              type="email"
              className="input mt-1"
              value={value.email}
              onChange={(e) => patch({ email: e.target.value })}
            />
          </div>
        </>
      ) : null}
    </div>
  );
}
