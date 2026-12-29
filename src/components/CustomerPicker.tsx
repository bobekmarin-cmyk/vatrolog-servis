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
  enableQuickCreate = false,
  inlineCreate = false,
}: CustomerPickerProps) {
  const [q, setQ] = useState("");
  const [items, setItems] = useState<CustomerDTO[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [selected, setSelected] = useState<CustomerDTO | null>(defaultCustomer);
  const [showQuickCreate, setShowQuickCreate] = useState(false);
  const [quickCreateLoading, setQuickCreateLoading] = useState(false);
  const [quickCreateError, setQuickCreateError] = useState<string | null>(null);
  const [quickCreateSuccess, setQuickCreateSuccess] = useState<string | null>(null);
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
        return;
      }
      setLoading(true);
      try {
        const res = await fetch(`/api/customers/search?q=${encodeURIComponent(term)}`);
        const json = await res.json();
        if (!alive) return;
        setItems(json.items ?? []);
        setSearched(true);
      } catch {
        if (!alive) return;
        setItems([]);
        setSearched(true);
      } finally {
        if (alive) setLoading(false);
      }
    }

    const t = setTimeout(run, 200);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [q, selected]);

  const hint = useMemo(() => {
    if (!selected) return "";
    return `${customerAddressLabel(selected.address)}${selected.contactPerson ? ` · ${selected.contactPerson}` : ""}${
      selected.phone ? ` · ${selected.phone}` : ""
    }`;
  }, [selected]);

  const seedOib = q.replace(/\D/g, "").length === 11 && q.replace(/\D/g, "") === q.trim() ? q.trim() : "";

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
      setShowQuickCreate(false);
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

          {inlineCreate && !loading && searched && q.trim().length >= 2 && items.length === 0 ? (
            <InlineNewCustomerFields seedQuery={q} />
          ) : null}

          {enableQuickCreate && !inlineCreate && !loading && q.trim().length >= 2 && items.length === 0 ? (
            <div className="rounded-md border border-[#dadadd] bg-[#f6f6f5] p-3 text-sm">
              <p className="text-[#1d1d1f]">Kupac nije pronađen.</p>
              <button
                type="button"
                className="mt-2 text-xs font-medium underline"
                onClick={() => {
                  setShowQuickCreate((v) => !v);
                  setQuickCreateError(null);
                  setQuickCreateSuccess(null);
                }}
              >
                {showQuickCreate ? "Zatvori brzo dodavanje" : "+ Dodaj novog kupca"}
              </button>
            </div>
          ) : null}

          {quickCreateSuccess ? (
            <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">{quickCreateSuccess}</div>
          ) : null}

          {enableQuickCreate && !inlineCreate && showQuickCreate ? (
            <div className="space-y-2 rounded-md border border-[#dadadd] bg-[#fff2f4] p-3">
              <CustomerIdentityForm seedOib={seedOib} includeNames={false} onValueChange={setQuickValue} />
              {quickCreateError ? (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-xs text-rose-700">{quickCreateError}</div>
              ) : null}
              <div className="flex gap-2">
                <button type="button" className="btn btn-primary px-3 py-1 text-xs" onClick={handleQuickCreate} disabled={quickCreateLoading}>
                  {quickCreateLoading ? "Spremam..." : "Spremi kupca"}
                </button>
                <button
                  type="button"
                  className="btn btn-outline px-3 py-1 text-xs"
                  onClick={() => {
                    setShowQuickCreate(false);
                    setQuickCreateError(null);
                  }}
                >
                  Odustani
                </button>
              </div>
            </div>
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
