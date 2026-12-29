"use client";

import { useEffect, useState } from "react";
import CustomerIdentityForm, { type CustomerIdentityFormValue } from "@/components/CustomerIdentityForm";
import type { CustomerDTO } from "@/lib/registryLookupClient";

type Props = {
  defaultCustomer?: CustomerDTO | null;
  onChange: (customer: CustomerDTO | null) => void;
  onBlockingChange?: (blocked: boolean) => void;
  inlineCreate: boolean;
};

export default function CustomerPicker({ defaultCustomer = null, onChange, onBlockingChange, inlineCreate }: Props) {
  const [selected, setSelected] = useState(defaultCustomer);
  const [identityBlocked, setIdentityBlocked] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // In the edit dialog, the customer must be saved/selected before saving the order.
  const blocked = !selected && (!inlineCreate || identityBlocked);
  useEffect(() => {
    onBlockingChange?.(blocked);
  }, [blocked, onBlockingChange]);

  function select(customer: CustomerDTO | null) {
    setSelected(customer);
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
      ) : (
        <fieldset className="min-w-0" disabled={saving} onInput={() => setError(null)}>
          {inlineCreate && <input type="hidden" name="createCustomer" value="1" />}
          <CustomerIdentityForm
            namePrefix="newCustomer"
            onExisting={select}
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
