"use client";

import { useEffect, useState } from "react";
import CustomerIdentityForm, { type CustomerIdentityFormValue } from "@/components/CustomerIdentityForm";
import { customerAddressLabel, customerOibLabel } from "@/lib/customerIdentity";
import type { CustomerDTO } from "@/lib/registryLookupClient";

type Props = {
  defaultCustomer?: CustomerDTO | null;
  onChange: (customer: CustomerDTO | null) => void;
  onBlockingChange?: (blocked: boolean) => void;
  inlineCreate: boolean;
};

function CustomerSearch({ onSelect, onBack }: {
  onSelect: (customer: CustomerDTO) => void;
  onBack: () => void;
}) {
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<CustomerDTO[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const term = query.trim();

  useEffect(() => {
    if (term.length < 2) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/customers/search?q=${encodeURIComponent(term)}`, {
          signal: controller.signal,
        });
        const body = await res.json();
        if (!res.ok || !Array.isArray(body?.items)) throw new Error();
        if (!controller.signal.aborted) setItems(body.items);
      } catch {
        if (!controller.signal.aborted) setError("Ne mogu pretražiti kupce.");
      }
    }, 200);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [term, retry]);

  return (
    <div className="space-y-2">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-1">
          <label className="label" htmlFor="customer-search">Ime ili kontakt</label>
          <button type="button" className="text-xs font-medium text-(--brand) hover:underline" onClick={onBack}>
            Unesi OIB
          </button>
        </div>
        <input
          id="customer-search"
          className="input"
          type="search"
          autoFocus
          placeholder="Ime, naziv ili telefon"
          value={query}
          onChange={(e) => {
            if (e.target.value.trim() !== term) {
              setItems(null);
              setError(null);
            }
            setQuery(e.target.value);
          }}
        />
      </div>
      <div aria-live="polite" className="text-sm">
        {error ? (
          <div className="text-rose-700">
            <p>{error}</p>
            <button
              type="button"
              className="font-medium underline"
              onClick={() => {
                setError(null);
                setRetry((n) => n + 1);
              }}
            >
              Pokušaj ponovno
            </button>
          </div>
        ) : term.length >= 2 && !items ? (
          <p className="help">Tražim…</p>
        ) : items?.length === 0 ? (
          <button type="button" className="underline" onClick={onBack}>Nema rezultata. Dodaj kupca</button>
        ) : (
          <div className="divide-y rounded-md bg-white">
            {items?.map((customer) => (
              <button
                key={customer.id}
                type="button"
                className="w-full p-3 text-left hover:bg-(--background)"
                onClick={() => onSelect(customer)}
              >
                <div className="font-medium">{customer.shortName || customer.name}</div>
                <div className="text-xs text-(--muted)">
                  {customerOibLabel(customer.oib)} · {customerAddressLabel(customer.address)}
                </div>
                <div className="text-xs text-(--muted)">
                  {[customer.contactPerson, customer.phone].filter(Boolean).join(" · ")}
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default function CustomerPicker({ defaultCustomer = null, onChange, onBlockingChange, inlineCreate }: Props) {
  const [selected, setSelected] = useState(defaultCustomer);
  const [searching, setSearching] = useState(false);
  const [identityBlocked, setIdentityBlocked] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // In the edit dialog, the customer must be saved/selected before saving the order.
  const blocked = !selected && (searching || !inlineCreate || identityBlocked);
  useEffect(() => {
    onBlockingChange?.(blocked);
  }, [blocked, onBlockingChange]);

  function select(customer: CustomerDTO | null) {
    setSelected(customer);
    setSearching(false);
    setIdentityBlocked(true);
    setError(null);
    onChange(customer);
  }

  async function quickCreate(value: CustomerIdentityFormValue) {
    setError(null);
    setSaving(true);
    try {
      const res = await fetch("/api/customers/quick-create", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(value),
      });
      const json = (await res.json()) as { error?: string; customer?: CustomerDTO };
      if (!res.ok || !json.customer) {
        setError(json.error ?? "Ne mogu kreirati kupca.");
        return;
      }
      select(json.customer);
    } catch {
      setError("Ne mogu kreirati kupca.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <input type="hidden" name="customerId" value={selected?.id ?? ""} />
      {selected ? (
        <div className="rounded-md bg-white p-3 text-sm">
          <div className="flex items-start justify-between gap-3">
            <div className="font-medium">
              {selected.shortName || selected.name}{selected.oib && ` (${selected.oib})`}
            </div>
            <span className="badge badge-tight badge-success whitespace-nowrap">Odabrano</span>
          </div>
          <div className="text-(--muted)">
            {[selected.address, selected.contactPerson, selected.phone].filter(Boolean).join(" · ")}
          </div>
          <button type="button" className="mt-2 text-xs underline" onClick={() => select(null)}>
            Promijeni kupca
          </button>
        </div>
      ) : searching ? (
        <CustomerSearch onSelect={select} onBack={() => setSearching(false)} />
      ) : (
        <fieldset className="min-w-0" disabled={saving} onInput={() => setError(null)}>
          {inlineCreate && <input type="hidden" name="createCustomer" value="1" />}
          <CustomerIdentityForm
            namePrefix="newCustomer"
            onExisting={select}
            onSearch={() => {
              setError(null);
              setIdentityBlocked(true);
              setSearching(true);
            }}
            onBlockingChange={setIdentityBlocked}
            onQuickCreate={inlineCreate ? undefined : quickCreate}
          />
          {saving && <p role="status" className="help">Spremam kupca…</p>}
          {error && <p role="alert" className="mt-2 text-sm text-rose-700">{error}</p>}
        </fieldset>
      )}
    </div>
  );
}
