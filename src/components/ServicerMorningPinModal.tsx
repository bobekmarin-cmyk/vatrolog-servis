"use client";

import { useEffect, useRef, useState } from "react";
import Modal from "@/components/ui/Modal";

type ServicerStatus = {
  id: string;
  fullName: string;
  activeToday: boolean;
  hasPin: boolean;
};

async function fetchServicerStatus(): Promise<ServicerStatus[] | null> {
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const res = await fetch("/api/servicers/status", { cache: "no-store" });
      if (res.ok) return (await res.json()) as ServicerStatus[];
    } catch {
      /* retry */
    }
    if (attempt < 3) {
      await new Promise((resolve) => window.setTimeout(resolve, attempt * 200));
    }
  }
  return null;
}

export default function ServicerMorningPinModal({
  requireOnLoad = false,
  initialHasAnyPin = true,
  initialServicers = [],
}: {
  requireOnLoad?: boolean;
  initialHasAnyPin?: boolean;
  initialServicers?: ServicerStatus[];
}) {
  const pinRef = useRef<HTMLInputElement>(null);
  // Server već zna da nema aktivnog servisera. Modal je otvoren čim se klijent
  // montira, i prije /api/servicers/status. Modal i dalje čeka document.body
  // (useSyncExternalStore), pa SSR i hidracija ostaju usklađeni.
  const [open, setOpen] = useState(requireOnLoad);
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [hasAnyPin, setHasAnyPin] = useState(initialHasAnyPin);
  const [servicers, setServicers] = useState<ServicerStatus[]>(initialServicers);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    // ADMIN ne dobiva obavezni modal. WORKSHOP ga dobiva dok nema aktivnog servisera.
    if (!requireOnLoad) {
      setOpen(false);
      return;
    }

    // Server već zna da nema aktivnog servisera. Modal se mora otvoriti i ako
    // /api/servicers/status padne ili klijentski fetch kasni.
    setOpen(true);

    void (async () => {
      const list = await fetchServicerStatus();
      if (cancelled) return;
      if (!list) {
        setOpen(true);
        return;
      }
      setServicers(list);
      if (list.some((s) => s.activeToday)) {
        setOpen(false);
        return;
      }
      setHasAnyPin(list.some((s) => s.hasPin));
      setOpen(true);
    })();

    return () => {
      cancelled = true;
    };
  }, [requireOnLoad]);

  useEffect(() => {
    if (open && hasAnyPin && selectedId && pinRef.current) pinRef.current.focus();
  }, [open, hasAnyPin, selectedId]);

  function closeWithoutPin() {
    if (hasAnyPin) return;
    setOpen(false);
    setPin("");
    setError("");
    setSelectedId(null);
  }

  function closeAfterActivation() {
    setOpen(false);
    setPin("");
    setError("");
    setSelectedId(null);
  }

  function selectServicer(id: string) {
    setSelectedId(id);
    setPin("");
    setError("");
  }

  async function submit() {
    if (busy || !selectedId || pin.length !== 4) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/servicers/activate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin, servicerId: selectedId }),
      });
      const data = (await res.json().catch(() => null)) as
        | { ok?: boolean; error?: string }
        | null;
      if (!res.ok) {
        setError(data?.error ?? "Prijava nije uspjela.");
        return;
      }
      closeAfterActivation();
      window.location.reload();
    } catch {
      setError("Greška pri prijavi servisera.");
    } finally {
      setBusy(false);
    }
  }

  const selectable = servicers.filter((s) => s.hasPin);
  const selected = selectable.find((s) => s.id === selectedId) ?? null;

  return (
    <Modal
      open={open}
      title="Prijava servisera"
      variant="neutral"
      onClose={hasAnyPin ? undefined : closeWithoutPin}
      closeOnBackdrop={false}
      closeOnEsc={!hasAnyPin}
      size="sm"
      footer={
        hasAnyPin ? (
          <button
            type="button"
            className="btn btn-primary px-4 py-1.5 text-sm disabled:opacity-60"
            onClick={() => void submit()}
            disabled={busy || !selectedId || pin.length !== 4}
          >
            {busy ? "Prijava…" : "Prijavi se"}
          </button>
        ) : (
          <button
            type="button"
            className="rounded-md border border-[#dadadd] bg-white px-4 py-1.5 text-sm font-medium text-[#1d1d1f] hover:bg-[#f6f6f5]"
            onClick={closeWithoutPin}
          >
            Zatvori
          </button>
        )
      }
    >
      {hasAnyPin ? (
        <p>
          Odaberite svoje ime, zatim unesite 4-znamenkasti PIN. Ostali serviseri se
          kasnije prijavljuju u izborniku <span className="font-medium">Serviseri</span>.
        </p>
      ) : (
        <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900">
          Nijedan serviser nema postavljen PIN. Administrator ga mora postaviti u Postavke →
          Serviseri. Bez PIN-a serviser se ne može aktivirati.
        </p>
      )}

      {hasAnyPin ? (
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-[#55565c]">Serviser</p>
          {selectable.length === 0 ? (
            <p className="text-sm text-[#55565c]">Učitavam popis servisera…</p>
          ) : (
            <div className="grid gap-2">
              {selectable.map((s) => {
                const active = s.id === selectedId;
                return (
                  <button
                    key={s.id}
                    type="button"
                    className={[
                      "w-full rounded-md border px-3 py-2 text-left text-sm font-medium",
                      active
                        ? "border-[#b41238] bg-[#fff2f4] text-[#1d1d1f]"
                        : "border-[#dadadd] bg-white text-[#1d1d1f] hover:bg-[#f6f6f5]",
                    ].join(" ")}
                    onClick={() => selectServicer(s.id)}
                  >
                    {s.fullName}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      ) : null}

      {hasAnyPin && selected ? (
        <div>
          <label className="label" htmlFor="morning-servicer-pin">
            PIN za {selected.fullName}
          </label>
          <input
            ref={pinRef}
            id="morning-servicer-pin"
            type="password"
            inputMode="numeric"
            autoComplete="off"
            maxLength={4}
            className="input text-center font-mono text-lg tracking-[0.4em]"
            value={pin}
            onChange={(e) => {
              setPin(e.target.value.replace(/\D/g, "").slice(0, 4));
              setError("");
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && pin.length === 4) {
                e.preventDefault();
                void submit();
              }
            }}
          />
        </div>
      ) : null}

      {error ? <p className="text-sm text-red-600">{error}</p> : null}
    </Modal>
  );
}
