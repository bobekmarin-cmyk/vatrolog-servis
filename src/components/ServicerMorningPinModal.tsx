"use client";

import { useEffect, useRef, useState } from "react";
import Modal from "@/components/ui/Modal";
import { zagrebTodayKey } from "@/lib/servicerStatus";

const STORAGE_KEY = "vl.servicerMorningPin.shown";

type ServicerStatus = {
  id: string;
  fullName: string;
  activeToday: boolean;
  hasPin: boolean;
};

type PinMatch = { id: string; fullName: string };

function alreadyShownToday(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === zagrebTodayKey();
  } catch {
    return false;
  }
}

function markShownToday() {
  try {
    window.localStorage.setItem(STORAGE_KEY, zagrebTodayKey());
  } catch {
    /* ignore quota / private mode */
  }
}

export default function ServicerMorningPinModal() {
  const pinRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [matches, setMatches] = useState<PinMatch[]>([]);
  const [hasAnyPin, setHasAnyPin] = useState(true);

  useEffect(() => {
    if (alreadyShownToday()) return;
    let cancelled = false;

    void (async () => {
      try {
        const res = await fetch("/api/servicers/status", { cache: "no-store" });
        if (!res.ok) return;
        const list = (await res.json()) as ServicerStatus[];
        if (cancelled) return;
        if (list.some((s) => s.activeToday)) {
          markShownToday();
          return;
        }
        setHasAnyPin(list.some((s) => s.hasPin));
        markShownToday();
        setOpen(true);
      } catch {
        /* ignore */
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (open && pinRef.current) pinRef.current.focus();
  }, [open, matches.length]);

  function close() {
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
      close();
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
      onClose={close}
      closeOnBackdrop={false}
      closeOnEsc
      size="sm"
      footer={
        <>
          <button
            type="button"
            className="rounded-md border border-[#dadadd] bg-white px-4 py-1.5 text-sm font-medium text-[#1d1d1f] hover:bg-[#f6f6f5]"
            onClick={close}
            disabled={busy}
          >
            Kasnije
          </button>
          <button
            type="button"
            className="btn btn-primary px-4 py-1.5 text-sm disabled:opacity-60"
            onClick={() => void submit()}
            disabled={busy || pin.length !== 4 || matches.length > 0}
          >
            {busy ? "Prijava…" : "Prijavi se"}
          </button>
        </>
      }
    >
      <p>
        Unesite svoj 4-znamenkasti PIN za današnji rad. Ostali serviseri se kasnije
        prijavljuju u izborniku <span className="font-medium">Serviseri</span>.
      </p>

      {!hasAnyPin ? (
        <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900">
          Nijedan serviser nema postavljen PIN. Administrator ga postavlja u Postavke → Serviseri.
        </p>
      ) : (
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
      )}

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
