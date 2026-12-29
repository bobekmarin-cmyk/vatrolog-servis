"use client";

import { useEffect, useMemo, useState } from "react";
import InlineNewCustomerFields from "@/components/InlineNewCustomerFields";
import CustomerIdentityForm from "@/components/CustomerIdentityForm";
import { customerAddressLabel, customerOibLabel } from "@/lib/customerIdentity";

export type CustomerDTO = {
  id: string;
  name: string;
  shortName?: string | null;
  oib: string | null;
  address: string | null;
  contactPerson: string | null;
  phone: string | null;
};

export type CustomerPickerProps = {
  name?: string;
  defaultCustomerId?: string;
  defaultCustomer?: CustomerDTO | null;
  required?: boolean;
  onChange?: (customer: CustomerDTO | null) => void;
  onBlockingChange?: (blocked: boolean) => void;
  enableQuickCreate?: boolean;
  inlineCreate?: boolean;
};

function selectedLabel(customer: CustomerDTO) {
  const oib = customerOibLabel(customer.oib);
  return oib === "—"
    ? `${customer.shortName ?? customer.name}`
    : `${customer.shortName ?? customer.name} (${oib})`;
}

export default function CustomerPicker({
  name = "customerId",
  defaultCustomerId = "",
  defaultCustomer = null,
  required = true,
  onChange,
  onBlockingChange,
  enableQuickCreate = false,
  inlineCreate = false,
}: CustomerPickerProps) {
  const [q, setQ] = useState("");
  const [items, setItems] = useState<CustomerDTO[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchNonce, setSearchNonce] = useState(0);
  const [selected, setSelected] = useState<CustomerDTO | null>(defaultCustomer);
  const [quickCreateLoading, setQuickCreateLoading] = useState(false);
  const [quickCreateError, setQuickCreateError] = useState<string | null>(null);
  const [quickCreateSuccess, setQuickCreateSuccess] = useState<string | null>(null);
  const [identityBlocked, setIdentityBlocked] = useState(false);
  const [quickValue, setQuickValue] = useState({
    type: "",
    oib: "",
    name: "",
    firstName: "",
    lastName: "",
    shortName: "",
    street: "",
    postalCode: "",
    city: "",
    contactPerson: "",
    phone: "",
    email: "",
  });

  useEffect(() => {
    if (!defaultCustomer) return;
    setQ(selectedLabel(defaultCustomer));
  }, [defaultCustomer]);

  useEffect(() => {
    let alive = true;

    async function run() {
      const term = q.trim();
      if (selected || term.length < 2) {
        setItems([]);
        setSearched(false);
        setSearchError(null);
        return;
      }
      setLoading(true);
      setSearchError(null);
      try {
        const res = await fetch(`/api/customers/search?q=${encodeURIComponent(term)}`);
        const json = (await res.json().catch(() => null)) as
          | { items?: CustomerDTO[]; error?: string }
          | null;
        if (!alive) return;
        if (!res.ok) {
          setItems([]);
          setSearched(false);
          setSearchError(json?.error ?? "Ne mogu pretražiti kupce.");
          return;
        }
        setItems(json?.items ?? []);
        setSearched(true);
      } catch {
        if (!alive) return;
        setItems([]);
        setSearched(false);
        setSearchError("Ne mogu pretražiti kupce.");
      } finally {
        if (alive) setLoading(false);
      }
    }

    const t = setTimeout(run, 200);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [q, selected, searchNonce]);

  const hint = useMemo(() => {
    if (!selected) return "";
    return `${customerAddressLabel(selected.address)}${selected.contactPerson ? ` · ${selected.contactPerson}` : ""}${
      selected.phone ? ` · ${selected.phone}` : ""
    }`;
  }, [selected]);

  const seedOib = q.replace(/\D/g, "").length === 11 && q.replace(/\D/g, "") === q.trim() ? q.trim() : "";
  const showCreate =
    !selected &&
    !loading &&
    !searchError &&
    searched &&
    q.trim().length >= 2 &&
    items.length === 0;

  useEffect(() => {
    if (selected) {
      onBlockingChange?.(false);
      return;
    }
    if (showCreate && inlineCreate) {
      onBlockingChange?.(identityBlocked);
      return;
    }
    if (showCreate && enableQuickCreate) {
      onBlockingChange?.(true);
      return;
    }
    onBlockingChange?.(false);
  }, [selected, showCreate, inlineCreate, enableQuickCreate, identityBlocked, onBlockingChange]);

  async function handleQuickCreate() {
    setQuickCreateError(null);
    setQuickCreateSuccess(null);
    setQuickCreateLoading(true);
    try {
      const res = await fetch("/api/customers/quick-create", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(quickValue),
      });
      const json = (await res.json()) as { error?: string; customer?: CustomerDTO };
      if (!res.ok || !json.customer) {
        setQuickCreateError(json.error ?? "Ne mogu kreirati kupca.");
        return;
      }
      setQuickCreateSuccess("Kupac je uspješno dodan.");
      setSelected(json.customer);
      setQ(selectedLabel(json.customer));
      setItems([]);
      onChange?.(json.customer);
    } catch {
      setQuickCreateError("Ne mogu kreirati kupca.");
    } finally {
      setQuickCreateLoading(false);
    }
  }

  return (
    <div className="space-y-2">
      <label className="label">Kupac</label>

      <input type="hidden" name={name} value={selected?.id ?? defaultCustomerId ?? ""} />

      {!selected ? (
        <>
          <input
            className="input"
            placeholder="Pretraži postojećeg kupca: ime, OIB, kontakt…"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setSelected(null);
              onChange?.(null);
            }}
          />

          {required && !selected && <p className="help">Pretraga traži postojeće kupce. Novi unos ide u zasebna polja ispod.</p>}

          {loading && <div className="text-sm text-[#55565c]">Tražim…</div>}

          {searchError ? (
            <div className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
              <p>{searchError}</p>
              <button
                type="button"
                className="mt-2 text-xs font-medium underline"
                onClick={() => setSearchNonce((n) => n + 1)}
              >
                Pokušaj ponovno
              </button>
            </div>
          ) : null}

          {!loading && items.length > 0 && (
            <div className="rounded-md bg-white divide-y">
              {items.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className="w-full text-left p-3 hover:bg-[#f6f6f5]"
                  onClick={() => {
                    setSelected(c);
                    setQ(selectedLabel(c));
                    setItems([]);
                    onChange?.(c);
                  }}
                >
                  <div className="font-medium">{c.shortName ?? c.name}</div>
                  <div className="text-xs text-[#55565c]">
                    {customerOibLabel(c.oib)} · {customerAddressLabel(c.address)}
                  </div>
                  {(c.contactPerson || c.phone) && (
                    <div className="text-xs text-[#55565c]">
                      {c.contactPerson ?? ""}
                      {c.contactPerson && c.phone ? " · " : ""}
                      {c.phone ?? ""}
                    </div>
                  )}
                </button>
              ))}
            </div>
          )}

          {inlineCreate && showCreate ? (
            <InlineNewCustomerFields seedQuery={q} onBlockingChange={setIdentityBlocked} />
          ) : null}

          {enableQuickCreate && !inlineCreate && showCreate ? (
            <div className="space-y-2 rounded-md border border-[#dadadd] bg-[#fff2f4] p-3">
              <p className="text-sm text-[#1d1d1f]">Kupac nije pronađen. Unesi podatke ovdje.</p>
              <CustomerIdentityForm
                seedOib={seedOib}
                includeNames={false}
                onValueChange={setQuickValue}
                onBlockingChange={setIdentityBlocked}
              />
              {quickCreateError ? (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-xs text-rose-700">{quickCreateError}</div>
              ) : null}
              <div className="flex gap-2">
                <button
                  type="button"
                  className="btn btn-primary px-3 py-1 text-xs"
                  onClick={handleQuickCreate}
                  disabled={quickCreateLoading || identityBlocked}
                >
                  {quickCreateLoading ? "Spremam..." : "Spremi kupca"}
                </button>
              </div>
            </div>
          ) : null}

          {quickCreateSuccess ? (
            <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">{quickCreateSuccess}</div>
          ) : null}
        </>
      ) : (
        <div className="rounded-md bg-white p-3 text-sm">
          <div className="flex items-start justify-between gap-3">
            <div className="font-medium">{selectedLabel(selected)}</div>
            <span className="badge badge-tight badge-success whitespace-nowrap">Odabrano</span>
          </div>
          <div className="text-[#55565c]">{hint}</div>
          <button
            type="button"
            className="mt-2 text-xs underline"
            onClick={() => {
              setSelected(null);
              setQ("");
              onChange?.(null);
            }}
          >
            Promijeni kupca
          </button>
        </div>
      )}
    </div>
  );
}
