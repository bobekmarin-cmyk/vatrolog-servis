"use client";

import { useEffect, useRef, useState } from "react";
import Modal from "@/components/ui/Modal";

type ServicerStatus = {
  id: string;
  fullName: string;
  activeToday: boolean;
  hasPin: boolean;
};

type PinMatch = { id: string; fullName: string };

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
}: {
  requireOnLoad?: boolean;
  initialHasAnyPin?: boolean;
}) {
  const pinRef = useRef<HTMLInputElement>(null);
  // Server već zna da nema aktivnog servisera. Modal je otvoren čim se klijent
  // montira, i prije /api/servicers/status. Modal i dalje čeka document.body
  // (useSyncExternalStore), pa SSR i hidracija ostaju usklađeni.
  const [open, setOpen] = useState(requireOnLoad);
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [matches, setMatches] = useState<PinMatch[]>([]);
  const [hasAnyPin, setHasAnyPin] = useState(initialHasAnyPin);

  useEffect(() => {
    let cancelled = false;

    // Server već zna da nema aktivnog servisera. Modal se mora otvoriti i ako
    // /api/servicers/status padne ili klijentski fetch kasni.
    if (requireOnLoad) setOpen(true);

    void (async () => {
      const list = await fetchServicerStatus();
      if (cancelled) return;
      if (!list) {
        if (requireOnLoad) setOpen(true);
        return;
      }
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
    if (open && hasAnyPin && pinRef.current) pinRef.current.focus();
  }, [open, hasAnyPin, matches.length]);

  function closeWithoutPin() {
    if (hasAnyPin) return;
    setOpen(false);
    setPin("");
    setError("");
    setMatches([]);
  }

  function closeAfterActivation() {
    setOpen(false);
    setPin("");
    setError("");
    setMatches([]);
  }

  async function submit(servicerId?: string) {
    if (busy || pin.length !== 4) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/servicers/activate-pin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(servicerId ? { pin, servicerId } : { pin }),
      });
      const data = (await res.json().catch(() => null)) as
        | { ok?: boolean; name?: string; error?: string; matches?: PinMatch[] }
        | null;
      if (res.status === 409 && data?.matches?.length) {
        setMatches(data.matches);
        setError(data.error ?? "Odaberite svoje ime.");
        return;
      }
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
            disabled={busy || pin.length !== 4 || matches.length > 0}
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
          Za nastavak rada prijavite servisera 4-znamenkastim PIN-om. Ostali serviseri se
          kasnije prijavljuju u izborniku <span className="font-medium">Serviseri</span>.
        </p>
      ) : (
        <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900">
          Nijedan serviser nema postavljen PIN. Administrator ga mora postaviti u Postavke →
          Serviseri. Bez PIN-a serviser se ne može aktivirati.
        </p>
      )}

      {hasAnyPin ? (
        <div>
          <label className="label" htmlFor="morning-servicer-pin">
            PIN
          </label>
          <input
            ref={pinRef}
            id="morning-servicer-pin"
            type="password"
            inputMode="numeric"
            autoComplete="off"
            maxLength={4}
            placeholder="••••"
            className="input text-center font-mono text-lg tracking-[0.4em]"
            value={pin}
            onChange={(e) => {
              setPin(e.target.value.replace(/\D/g, "").slice(0, 4));
              setError("");
              setMatches([]);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && pin.length === 4 && matches.length === 0) {
                e.preventDefault();
                void submit();
              }
            }}
          />
        </div>
      ) : null}

      {matches.length > 0 ? (
        <div className="space-y-2">
          <p className="text-sm text-[#55565c]">Isti PIN ima više servisera. Odaberite svoje ime.</p>
          <div className="grid gap-2">
            {matches.map((m) => (
              <button
                key={m.id}
                type="button"
                className="btn btn-outline w-full justify-center"
                disabled={busy}
                onClick={() => void submit(m.id)}
              >
                {m.fullName}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {error ? <p className="text-sm text-red-600">{error}</p> : null}
    </Modal>
  );
}
