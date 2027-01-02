"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

type Props = {
  orderId: string;
  building: {
    name: string;
    street: string | null;
    postalCode: string | null;
    city: string | null;
    oib: string | null;
    representativeName: string | null;
    representativePhone: string | null;
    representativeEmail: string | null;
  } | null;
  manager: {
    name: string;
    street: string | null;
    postalCode: string | null;
    city: string | null;
    oib: string | null;
    email: string | null;
  };
  invoiceTo: "BUILDING" | "MANAGER" | null;
};

export default function WorkOrderCompleteForm({ orderId, building, manager, invoiceTo }: Props) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    const form = new FormData(event.currentTarget);
    const res = await fetch(`/api/work-orders/${orderId}/complete`, { method: "POST", body: form });
    const body = await res.json().catch(() => null);
    setSaving(false);
    if (!res.ok) {
      setError(body?.error ?? "Dopuna nije spremljena.");
      return;
    }
    router.push(`/work-orders/${orderId}`);
    router.refresh();
  }

  return (
    <form className="surface space-y-4 p-4" onSubmit={(event) => void onSubmit(event)}>
      {building ? (
        <fieldset className="space-y-3">
          <legend className="text-base font-semibold">Zgrada</legend>
          <label className="block">
            <span className="label">Naziv zgrade</span>
            <input className="input" name="buildingName" defaultValue={building.name} required />
          </label>
          <label className="block">
            <span className="label">Ulica i broj</span>
            <input className="input" name="buildingStreet" defaultValue={building.street ?? ""} />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="label">Poštanski broj</span>
              <input className="input" name="buildingPostalCode" defaultValue={building.postalCode ?? ""} />
            </label>
            <label className="block">
              <span className="label">Grad</span>
              <input className="input" name="buildingCity" defaultValue={building.city ?? ""} />
            </label>
          </div>
          <label className="block">
            <span className="label">OIB zgrade</span>
            <input className="input" name="buildingOib" defaultValue={building.oib ?? ""} />
            <span className="help">OIB upravitelja se ne prenosi na zgradu.</span>
          </label>
          <fieldset className="space-y-1">
            <legend className="label">Na koga glasi račun</legend>
            <label className="flex items-center gap-2 text-sm">
              <input type="radio" name="invoiceTo" value="BUILDING" defaultChecked={invoiceTo === "BUILDING"} />
              Stambena zgrada
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="radio" name="invoiceTo" value="MANAGER" defaultChecked={invoiceTo === "MANAGER"} />
              Upravitelj
            </label>
          </fieldset>
        </fieldset>
      ) : null}

      <fieldset className="space-y-3">
        <legend className="text-base font-semibold">{building ? "Upravitelj" : "Kupac"}</legend>
        <label className="block">
          <span className="label">Naziv</span>
          <input className="input" name="managerName" defaultValue={manager.name} required />
        </label>
        <label className="block">
          <span className="label">Ulica i broj</span>
          <input className="input" name="managerStreet" defaultValue={manager.street ?? ""} />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="label">Poštanski broj</span>
            <input className="input" name="managerPostalCode" defaultValue={manager.postalCode ?? ""} />
          </label>
          <label className="block">
            <span className="label">Grad</span>
            <input className="input" name="managerCity" defaultValue={manager.city ?? ""} />
          </label>
        </div>
        <label className="block">
          <span className="label">OIB</span>
          <input className="input" name="managerOib" defaultValue={manager.oib ?? ""} />
        </label>
        <label className="block">
          <span className="label">E-mail</span>
          <input className="input" name="managerEmail" defaultValue={manager.email ?? ""} />
        </label>
      </fieldset>

      {error ? <p className="text-sm text-rose-700">{error}</p> : null}
      <div className="flex gap-2">
        <button className="btn btn-primary px-4" type="submit" disabled={saving}>
          Spremi i vrati se na nalog
        </button>
        <a className="btn btn-outline px-4" href={`/work-orders/${orderId}`}>
          Natrag na nalog
        </a>
      </div>
    </form>
  );
}
