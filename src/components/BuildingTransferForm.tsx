"use client";

import { useState } from "react";

type Preview = {
  extinguisherCount: number;
  openWorkOrderCount: number;
  scheduledMailCount: number;
  fromManagerName: string;
  buildingName: string;
  buildingInvoiceTo: "BUILDING" | "MANAGER" | null;
  fromManagerInvoiceSuggestion: string | null;
  fromManagerDeliveryEmails: string | null;
};

export default function BuildingTransferForm({
  buildingId,
  managers,
}: {
  buildingId: string;
  managers: Array<{ customerId: string; name: string }>;
}) {
  const [open, setOpen] = useState(false);
  const [toCustomerId, setToCustomerId] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function loadPreview() {
    setError(null);
    setPreview(null);
    if (!toCustomerId) return;
    const res = await fetch(
      `/api/buildings/${encodeURIComponent(buildingId)}/transfer-preview?toCustomerId=${encodeURIComponent(toCustomerId)}`,
    );
    const json = await res.json().catch(() => null);
    if (!res.ok) {
      setError(json?.error ?? "Pregled prijenosa nije uspio.");
      return;
    }
    setPreview(json as Preview);
  }

  async function confirmTransfer() {
    if (!toCustomerId || !preview) return;
    setBusy(true);
    setError(null);
    const form = new FormData();
    form.set("toCustomerId", toCustomerId);
    form.set("confirm", "1");
    const res = await fetch(`/api/buildings/${encodeURIComponent(buildingId)}/transfer`, {
      method: "POST",
      body: form,
    });
    const json = await res.json().catch(() => null);
    setBusy(false);
    if (!res.ok) {
      setError(json?.error ?? "Prijenos nije uspio.");
      return;
    }
    window.location.reload();
  }

  if (!open) {
    return (
      <button type="button" className="btn btn-outline h-8 px-2 text-xs" onClick={() => setOpen(true)}>
        Prijenos
      </button>
    );
  }

  return (
    <div className="min-w-[14rem] space-y-2 rounded-md border border-[#dadadd] bg-white p-2">
      <label className="label">Novi upravitelj</label>
      <select
        className="select"
        value={toCustomerId}
        onChange={(e) => {
          setToCustomerId(e.target.value);
          setPreview(null);
        }}
      >
        <option value="">Odaberite upravitelja…</option>
        {managers.map((manager) => (
          <option key={manager.customerId} value={manager.customerId}>
            {manager.name}
          </option>
        ))}
      </select>
      <div className="flex flex-wrap gap-1">
        <button type="button" className="btn btn-outline h-8 px-2 text-xs" onClick={loadPreview} disabled={!toCustomerId}>
          Prikaži posljedice
        </button>
        <button
          type="button"
          className="btn btn-outline h-8 px-2 text-xs"
          onClick={() => {
            setOpen(false);
            setPreview(null);
            setError(null);
          }}
        >
          Odustani
        </button>
      </div>
      {preview ? (
        <div className="rounded-md border border-amber-200 bg-amber-50 px-2 py-2 text-xs text-amber-950">
          <p>
            Zgrada <b>{preview.buildingName}</b> prelazi s {preview.fromManagerName}.
          </p>
          <p>Aktivni aparati: {preview.extinguisherCount}</p>
          <p>Otvoreni nalozi: {preview.openWorkOrderCount}</p>
          <p>Zakazana slanja: {preview.scheduledMailCount}</p>
          <p>
            Izbor računa na zgradi ostaje
            {preview.buildingInvoiceTo === "BUILDING"
              ? " (zgrada)"
              : preview.buildingInvoiceTo === "MANAGER"
                ? " (upravitelj)"
                : " (nije postavljen)"}
            .
          </p>
          <p>Ugovorne postavke prethodnog upravitelja se ne prenose na novoga.</p>
          <button type="button" className="btn btn-primary mt-2 h-8 px-2 text-xs" onClick={confirmTransfer} disabled={busy}>
            Potvrdi prijenos
          </button>
        </div>
      ) : null}
      {error ? <p className="text-xs text-rose-700">{error}</p> : null}
    </div>
  );
}
