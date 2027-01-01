"use client";

import { useMemo, useState } from "react";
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

export default function WorkOrderLocationDeliveryPicker({
  locations,
  sessionLocationId,
  isAdmin,
  initialLocationId,
  initialDeliveryMode = "CUSTOMER",
}: {
  locations: WoLocationOption[];
  /** Workshop: lokacija vezana uz račun; admin: uvijek null u smislu zaključavanja gumba */
  sessionLocationId: string | null;
  isAdmin: boolean;
  /** Već izračunat na serveru (izbjegava hydration mismatch). */
  initialLocationId: string;
  initialDeliveryMode?: DeliveryChoice;
}) {
  const byId = useMemo(() => new Map(locations.map((l) => [l.id, l])), [locations]);

  const [locationId, setLocationId] = useState(initialLocationId);
  const selected = byId.get(locationId);
  const isStationary = selected?.kind === "STATIONARY";

  const [deliveryMode, setDeliveryMode] = useState<DeliveryChoice>(
    initialDeliveryMode === "SERVISER" ? "SERVISER" : "CUSTOMER",
  );
  const showLocationSelector = locations.length > 1;

  function lockedForAccount(locId: string): boolean {
    if (isAdmin) return false;
    if (!sessionLocationId) return false;
    return locId !== sessionLocationId;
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
        type="hidden"
        name="deliveryMode"
        value={isStationary ? deliveryMode : ""}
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
          <legend className="label mb-1">Način isporuke</legend>
          <div className="grid grid-cols-2">
            {deliveryOptions.map(({ value, label, Icon }) => (
              <button
                key={value}
                type="button"
                aria-pressed={deliveryMode === value}
                className={[
                  "btn relative min-h-10 gap-1.5 rounded-none border px-2 text-[13px] leading-tight @min-[22rem]:text-sm",
                  "first:rounded-l-md last:-ml-px last:rounded-r-md focus-visible:z-10",
                  deliveryMode === value
                    ? "z-1 border-(--brand) bg-(--brand-soft) font-semibold text-(--brand)"
                    : "border-(--line) hover:bg-(--background)",
                ].join(" ")}
                onClick={() => setDeliveryMode(value)}
              >
                <Icon size={16} aria-hidden className="shrink-0" />
                {label}
              </button>
            ))}
          </div>
        </fieldset>
      ) : (
        <p className="help self-center text-sm">
          Servis u vozilu - na lokaciji kupca
        </p>
      )}
    </>
  );
}
