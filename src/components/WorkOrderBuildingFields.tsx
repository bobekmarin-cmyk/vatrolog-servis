"use client";

import { useEffect, useState } from "react";

type BuildingPayload = {
  building: { id: string; name: string; address: string | null; oib: string | null };
  manager: { id: string; name: string; shortName: string | null; oib: string | null };
  suggestedInvoiceTo: "BUILDING" | "MANAGER" | null;
  suggestedInvoiceSource?: "BUILDING" | "MANAGER" | null;
};

export default function WorkOrderBuildingFields({
  buildingId,
}: {
  buildingId?: string | null;
}) {
  const id = String(buildingId ?? "").trim();
  const [data, setData] = useState<BuildingPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [invoiceTo, setInvoiceTo] = useState("");

  useEffect(() => {
    if (!id) return;
    let alive = true;
    fetch(`/api/buildings/${encodeURIComponent(id)}`)
      .then(async (res) => {
        const json = await res.json().catch(() => null);
        if (!alive) return;
        if (!res.ok) {
          setError(json?.error ?? "Zgrada nije dostupna.");
          return;
        }
        setData(json as BuildingPayload);
        setInvoiceTo("");
      })
      .catch(() => {
        if (alive) setError("Zgrada nije dostupna.");
      });
    return () => {
      alive = false;
    };
  }, [id]);

  if (!id) return null;

  return (
    <div className="space-y-3 rounded-md border border-[#dadadd] bg-white p-3">
      <input type="hidden" name="buildingId" value={id} />
      {error ? <p className="text-sm text-rose-700">{error}</p> : null}
      {data ? (
        <>
          <div>
            <div className="text-xs text-[#55565c]">Zgrada</div>
            <div className="font-medium">{data.building.name}</div>
            <div className="text-sm text-[#55565c]">{data.building.address ?? "—"}</div>
            <div className="text-sm">
              OIB zgrade: <span className="font-mono">{data.building.oib || "—"}</span>
            </div>
          </div>
          <div>
            <div className="text-xs text-[#55565c]">Upravitelj (kupac naloga)</div>
            <div className="font-medium">{data.manager.shortName ?? data.manager.name}</div>
            <div className="text-sm">
              OIB upravitelja: <span className="font-mono">{data.manager.oib || "—"}</span>
            </div>
          </div>
          <fieldset className="space-y-1">
            <legend className="label">Na koga glasi račun</legend>
            {data.suggestedInvoiceTo ? (
              <p className="help">
                {data.suggestedInvoiceSource === "BUILDING"
                  ? `Postavka zgrade: ${data.suggestedInvoiceTo === "BUILDING" ? "zgrada" : "upravitelj"}. Potvrdite izbor.`
                  : `Prijedlog upravitelja: ${data.suggestedInvoiceTo === "BUILDING" ? "zgrada" : "upravitelj"}. Potvrdite izbor.`}
              </p>
            ) : (
              <p className="help">Nema prijedloga. Izbor možete spremiti sada ili prije zaključavanja.</p>
            )}
            <label className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name="invoiceTo"
                value="BUILDING"
                checked={invoiceTo === "BUILDING"}
                onChange={() => setInvoiceTo("BUILDING")}
              />
              Stambena zgrada
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name="invoiceTo"
                value="MANAGER"
                checked={invoiceTo === "MANAGER"}
                onChange={() => setInvoiceTo("MANAGER")}
              />
              Upravitelj
            </label>
          </fieldset>
        </>
      ) : (
        <p className="help">Učitavam zgradu…</p>
      )}
    </div>
  );
}
