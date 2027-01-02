"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { UserRound, Wrench } from "lucide-react";

export type WoLocationOption = {
  id: string;
  kind: "STATIONARY" | "VEHICLE";
  label: string;
};

const deliveryOptions = [
  { value: "CUSTOMER", label: "Dostavlja kupac", Icon: UserRound },
  { value: "SERVISER", label: "Preuzima serviser", Icon: Wrench },
] as const;

type DeliveryChoice = (typeof deliveryOptions)[number]["value"];

function normalizeDeliveryMode(value: string | null | undefined): DeliveryChoice | null {
  if (value === "SERVISER" || value === "CUSTOMER") return value;
  return null;
}

export default function WorkOrderLocationDeliveryPicker({
  locations,
  sessionLocationId,
  isAdmin,
  initialLocationId,
  initialDeliveryMode = null,
}: {
  locations: WoLocationOption[];
  /** Workshop: lokacija vezana uz račun; admin: uvijek null u smislu zaključavanja gumba */
  sessionLocationId: string | null;
  isAdmin: boolean;
  /** Već izračunat na serveru (izbjegava hydration mismatch). */
  initialLocationId: string;
  initialDeliveryMode?: DeliveryChoice | null;
}) {
  const byId = useMemo(() => new Map(locations.map((l) => [l.id, l])), [locations]);
  const hiddenRef = useRef<HTMLInputElement | null>(null);

  const [locationId, setLocationId] = useState(initialLocationId);
  const selected = byId.get(locationId);
  const isStationary = selected?.kind === "STATIONARY";

  const [deliveryMode, setDeliveryMode] = useState<DeliveryChoice | null>(
    normalizeDeliveryMode(initialDeliveryMode),
  );
  const showLocationSelector = locations.length > 1;

  useEffect(() => {
    const input = hiddenRef.current;
    if (!input) return;

    const syncFromField = () => {
      setDeliveryMode(normalizeDeliveryMode(input.value));
    };

    // Nacrt se može vratiti prije ili poslije ovog efekta.
    syncFromField();
    input.addEventListener("input", syncFromField);
    input.addEventListener("change", syncFromField);
    return () => {
      input.removeEventListener("input", syncFromField);
      input.removeEventListener("change", syncFromField);
    };
  }, []);

  function lockedForAccount(locId: string): boolean {
    if (isAdmin) return false;
    if (!sessionLocationId) return false;
    return locId !== sessionLocationId;
  }

  function chooseDeliveryMode(value: DeliveryChoice) {
    setDeliveryMode((current) => (current === value ? null : value));
  }

  if (locations.length === 0) {
    return (
      <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
        Nema aktivnih servisnih lokacija. Dodaj lokacije pri kreiranju tvrtke ili putem platforme.
      </div>
    );
  }

  // Dinamički font: cilj je da uvijek bude vidljivo barem ~10 znakova labele.
  // Kratke labele dobivaju standardni text-xs (12px), duže se postupno smanjuju.
  function labelFontClass(label: string): string {
    const len = label.length;
    if (len <= 10) return "text-xs";          // 12px - sve stane bez problema
    if (len <= 14) return "text-[11px]";      // tighter
    return "text-[10px]";                      // dugačke labele - i dalje ~10+ znakova vidljivo
  }

  return (
    <>
      <input type="hidden" name="serviceLocationId" value={locationId} />
      <input
        ref={hiddenRef}
        type="hidden"
        name="deliveryMode"
        value={isStationary ? deliveryMode ?? "" : ""}
      />

      {showLocationSelector ? (
        <div role="group" aria-label="Servisna lokacija" className="col-span-full grid grid-cols-2 gap-2 @min-[32rem]:grid-cols-4">
          <span className="label col-span-full">Servisna lokacija</span>
          {locations.map((loc) => {
            const active = locationId === loc.id;
            const disabled = lockedForAccount(loc.id);
            const tooltip = disabled
              ? "Ovaj servis vidite samo sa svoje lokacije. Prijavite se odgovarajućim korisnikom."
              : loc.label;
            return (
              <button
                key={loc.id}
                type="button"
                title={tooltip}
                aria-pressed={active}
                aria-disabled={disabled}
                disabled={disabled}
                className={[
                  "btn h-10 w-full min-w-0 px-2 flex items-center justify-start gap-1.5",
                  active ? "border border-(--brand) bg-(--brand-soft) text-(--brand)" : "btn-outline",
                  disabled ? "opacity-40 cursor-not-allowed" : "",
                ].join(" ")}
                onClick={() => {
                  if (!disabled) setLocationId(loc.id);
                }}
              >
                <span
                  className={`badge badge-tight shrink-0 ${loc.kind === "STATIONARY" ? "badge-info" : "badge-success"}`}
                >
                  {loc.kind === "STATIONARY" ? "S" : "V"}
                </span>
                <span
                  className={`font-medium leading-tight whitespace-normal break-words ${labelFontClass(loc.label)}`}
                >
                  {loc.label}
                </span>
              </button>
            );
          })}
        </div>
      ) : null}

      {isStationary ? (
        <fieldset className="min-w-0">
          <legend className="mb-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span className="text-[11px] font-medium text-(--muted)">Način isporuke</span>
            <span className="text-[11px] text-(--muted)">nije obavezno</span>
          </legend>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Način isporuke, nije obavezno">
            {deliveryOptions.map(({ value, label, Icon }) => {
              const active = deliveryMode === value;
              return (
                <button
                  key={value}
                  type="button"
                  aria-pressed={active}
                  className={[
                    "btn h-9 min-h-9 gap-1 rounded-md border px-2.5 text-xs leading-tight touch-manipulation",
                    active
                      ? "border-(--brand) bg-(--brand-soft) font-semibold text-(--brand)"
                      : "border-(--line) bg-white text-[#55565c] hover:bg-(--background)",
                  ].join(" ")}
                  onClick={() => chooseDeliveryMode(value)}
                >
                  <Icon size={13} aria-hidden className="shrink-0" />
                  {label}
                </button>
              );
            })}
          </div>
          <p className="mt-1 text-[11px] text-(--muted)" aria-live="polite">
            {deliveryMode ? "Ponovni klik poništava odabir." : "Nijedan način nije odabran."}
          </p>
        </fieldset>
      ) : (
        <p className="help self-center text-sm">
          Servis u vozilu - na lokaciji kupca
        </p>
      )}
    </>
  );
}
