"use client";

import { useId, useState } from "react";

type InvoiceTo = "BUILDING" | "MANAGER";

export default function BuildingInvoiceSwitch({
  buildingId,
  value,
  disabled,
  onSaved,
}: {
  buildingId: string;
  value: InvoiceTo | null;
  disabled?: boolean;
  onSaved?: (next: InvoiceTo) => void;
}) {
  const labelId = useId();
  const [current, setCurrent] = useState<InvoiceTo | null>(value);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function choose(next: InvoiceTo) {
    if (disabled || busy || next === current) return;
    const previous = current;
    setCurrent(next);
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/buildings/${encodeURIComponent(buildingId)}/invoice-to`, {
        method: "PATCH",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ invoiceTo: next }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        setCurrent(previous);
        setError(json?.error ?? "Spremanje izbora nije uspjelo.");
        return;
      }
      onSaved?.(next);
    } catch {
      setCurrent(previous);
      setError("Spremanje izbora nije uspjelo.");
    } finally {
      setBusy(false);
    }
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      event.preventDefault();
      void choose("MANAGER");
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      event.preventDefault();
      void choose("BUILDING");
    }
  }

  const thumbRight = current === "MANAGER";

  return (
    <div className="min-w-[11.5rem] space-y-1">
      <div id={labelId} className="text-[11px] font-medium text-[#55565c]">
        Račun glasi na
      </div>
      <div
        role="radiogroup"
        aria-labelledby={labelId}
        aria-disabled={disabled || busy}
        tabIndex={0}
        onKeyDown={onKeyDown}
        className="relative grid grid-cols-2 rounded-full border border-[#dadadd] bg-[#f6f6f5] p-0.5 outline-none focus-visible:ring-2 focus-visible:ring-[#b41238]"
      >
        <span
          aria-hidden
          className={`pointer-events-none absolute top-0.5 bottom-0.5 w-[calc(50%-2px)] rounded-full bg-white shadow-sm transition-transform ${
            current ? "opacity-100" : "opacity-0"
          } ${thumbRight ? "translate-x-[calc(100%+2px)]" : "translate-x-0.5"}`}
        />
        <button
          type="button"
          role="radio"
          aria-checked={current === "BUILDING"}
          disabled={disabled || busy}
          className={`relative z-10 min-h-8 rounded-full px-2 text-xs font-medium ${
            current === "BUILDING" ? "text-[#1d1d1f]" : "text-[#55565c]"
          }`}
          onClick={() => void choose("BUILDING")}
        >
          Zgrada
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={current === "MANAGER"}
          disabled={disabled || busy}
          className={`relative z-10 min-h-8 rounded-full px-2 text-xs font-medium ${
            current === "MANAGER" ? "text-[#1d1d1f]" : "text-[#55565c]"
          }`}
          onClick={() => void choose("MANAGER")}
        >
          Upravitelj
        </button>
      </div>
      {current ? null : (
        <p className="text-[11px] text-[#55565c]">Nije postavljeno. Vrijedi prijedlog upravitelja ili nema prijedloga.</p>
      )}
      {error ? <p className="text-[11px] text-rose-700">{error}</p> : null}
    </div>
  );
}
