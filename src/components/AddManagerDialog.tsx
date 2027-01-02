"use client";

import { useState } from "react";
import CustomerDialog from "@/components/ui/CustomerDialog";
import { customerCategoryLabel } from "@/lib/customerCategory";
import { isManagerSearchCandidate, MANAGER_CREATE_CATEGORIES } from "@/lib/managerCandidates";
import { searchPicker } from "@/lib/customerSearch";
import type { PickerSearchItem } from "@/lib/customerPickerContract";

export default function AddManagerDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<PickerSearchItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function search() {
    setError(null);
    const q = query.trim();
    if (q.length < 2) {
      setHits([]);
      return;
    }
    const digits = q.replace(/\s/g, "");
    const result = await searchPicker(
      /^\d{11}$/.test(digits) ? { oib: digits } : { q },
      new AbortController().signal,
    );
    setHits(result.items.filter(isManagerSearchCandidate));
  }

  async function assignExisting(customerId: string) {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/building-managers", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ customerId }),
    });
    const json = await res.json().catch(() => null);
    setBusy(false);
    if (!res.ok) {
      setError(json?.error ?? "Dodjela uloge nije uspjela.");
      return;
    }
    window.location.assign(`/customers?managerSettings=${encodeURIComponent(json.customerId)}`);
  }

  async function createNew(form: HTMLFormElement) {
    setBusy(true);
    setError(null);
    const data = new FormData(form);
    const res = await fetch("/api/building-managers", {
      method: "POST",
      headers: { accept: "application/json" },
      body: data,
    });
    const json = await res.json().catch(() => null);
    setBusy(false);
    if (!res.ok) {
      setError(json?.error ?? "Spremanje upravitelja nije uspjelo.");
      return;
    }
    window.location.assign(`/customers?managerSettings=${encodeURIComponent(json.customerId)}`);
  }

  return (
    <CustomerDialog open={open} title="Dodaj upravitelja" onClose={onClose} size="lg">
      <div className="space-y-4">
        {error ? <p className="text-sm text-rose-700">{error}</p> : null}
        <section className="space-y-2">
          <h3 className="text-sm font-semibold">Postojeći kupac</h3>
          <p className="help">Uloga se dodjeljuje postojećoj kartici. Novi kupac se ne stvara. Kategorija ostaje izvorna.</p>
          <div className="flex gap-2">
            <input
              className="input"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Naziv ili OIB"
              autoComplete="off"
            />
            <button type="button" className="btn btn-outline px-3" onClick={() => void search()}>
              Traži
            </button>
          </div>
          <ul className="divide-y rounded-md border border-[#dadadd]">
            {hits.map((hit) => (
              <li key={hit.id} className="flex items-center justify-between gap-2 px-3 py-2">
                <span>
                  {hit.shortName ?? hit.name}
                  {hit.category ? <span className="ml-2 text-xs text-[#55565c]">{customerCategoryLabel(hit.category)}</span> : null}
                  {hit.oib ? <span className="ml-2 font-mono text-xs text-[#55565c]">{hit.oib}</span> : null}
                </span>
                <button
                  type="button"
                  className="btn btn-outline h-8 px-2 text-xs"
                  disabled={busy}
                  onClick={() => void assignExisting(hit.id)}
                >
                  Dodijeli ulogu
                </button>
              </li>
            ))}
          </ul>
        </section>

        <section className="space-y-2">
          <h3 className="text-sm font-semibold">Novi upravitelj</h3>
          <form
            className="grid grid-cols-1 gap-2 sm:grid-cols-2"
            onSubmit={(event) => {
              event.preventDefault();
              void createNew(event.currentTarget);
            }}
          >
            <div>
              <label className="label">Naziv</label>
              <input name="name" className="input" required />
            </div>
            <div>
              <label className="label">Kategorija</label>
              <select name="category" className="select" defaultValue="" required>
                <option value="" disabled>Odaberite kategoriju</option>
                {MANAGER_CREATE_CATEGORIES.map((category) => (
                  <option key={category} value={category}>{customerCategoryLabel(category)}</option>
                ))}
                <option value="MANAGER">Upravitelj</option>
              </select>
            </div>
            <div>
              <label className="label">OIB</label>
              <input name="oib" className="input" inputMode="numeric" required />
            </div>
            <div>
              <label className="label">Ulica i broj</label>
              <input name="street" className="input" required />
            </div>
            <div>
              <label className="label">Poštanski broj</label>
              <input name="postalCode" className="input" required />
            </div>
            <div>
              <label className="label">Grad</label>
              <input name="city" className="input" required />
            </div>
            <div className="sm:col-span-2">
              <button className="btn btn-primary px-3" type="submit" disabled={busy}>
                Spremi upravitelja
              </button>
            </div>
          </form>
        </section>
      </div>
    </CustomerDialog>
  );
}
