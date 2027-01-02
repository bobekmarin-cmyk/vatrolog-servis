"use client";

import { Check, LockKeyhole, Star } from "lucide-react";
import Image from "next/image";
import QRCode from "qrcode";
import { useEffect, useState, type RefObject } from "react";
import type {
  ExtinguisherEditInitial,
  ExtinguisherFormCatalog,
} from "@/lib/extinguisherFormCatalog";
import { groupManufacturerTypes } from "@/lib/extinguisherTypeGroups";
import { formatAgentLabel, formatTypeChoice } from "@/lib/formatExtinguisherType";

type Lookup = Pick<
  ExtinguisherEditInitial,
  "internalCode" | "manufacturerId" | "extinguisherTypeId" | "serialNumber" | "productionYear"
> & { manufacturerName: string | null; typeName: string | null };

function CodePreview({ code, typeId }: { code: string; typeId: string }) {
  const [suggestion, setSuggestion] = useState<string | null>(null);
  const [qr, setQr] = useState("");
  const value = code || suggestion;

  useEffect(() => {
    if (code || !typeId) return;
    const controller = new AbortController();
    fetch(`/api/extinguishers/next-internal-code?extinguisherTypeId=${encodeURIComponent(typeId)}`, {
      signal: controller.signal,
    })
      .then((res) => res.json())
      .then((data) => setSuggestion(data.ok ? data.suggested : ""))
      .catch(() => {
        if (!controller.signal.aborted) setSuggestion("");
      });
    return () => controller.abort();
  }, [code, typeId]);

  useEffect(() => {
    if (!value) return;
    QRCode.toDataURL(value, { margin: 1, width: 160 })
      .then(setQr)
      .catch(() => setQr(""));
  }, [value]);

  if (!value && suggestion !== null) return null;
  return (
    <div className="mt-2 flex min-h-14 items-center gap-3 text-xs text-[#55565c]">
      {qr && <Image src={qr} alt={`QR ${value}`} width={56} height={56} unoptimized />}
      <div>
        {code ? "Interni broj" : "Predloženi interni broj"}:{" "}
        <strong className="text-sm tabular-nums text-[#1d1d1f]">{value ?? "…"}</strong>
        <p>Naljepnicu možeš ispisati iz popisa aparata.</p>
      </div>
    </div>
  );
}

function TypePicker({
  groups,
  value,
  previousLabel,
  disabled,
  onChange,
}: {
  groups: ReturnType<typeof groupManufacturerTypes>;
  value: string;
  previousLabel?: string;
  disabled: boolean;
  onChange: (id: string) => void;
}) {
  const hasFavorites = groups.buttons.some((group) => group.favorites.length);
  return (
    <>
      {hasFavorites && (
        <div className="mt-1.5 mb-3 grid grid-cols-3 gap-1.5 sm:gap-3">
          {groups.buttons.map(({ code, label, favorites }) => (
            <div key={code} role="group" aria-label={label} className="flex min-w-0 flex-col gap-1.5">
              <span className="text-center text-xs font-semibold text-[#55565c] [overflow-wrap:anywhere]">{label}</span>
              {!favorites.length && <span className="text-center text-[#76767a]">—</span>}
              {favorites.map((type) => {
                const selected = type.id === value;
                return (
                  <button
                    key={type.id}
                    type="button"
                    aria-pressed={selected}
                    disabled={disabled}
                    onClick={() => onChange(type.id)}
                    className={`flex min-h-11 items-center justify-center gap-1 rounded-xl border px-1 py-1.5 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b41238] sm:gap-2 ${
                      selected
                        ? "border-[#b41238] bg-[#b41238] text-white"
                        : "border-[#dadadd] bg-white text-[#1d1d1f] enabled:hover:border-[#b41238] enabled:hover:bg-[#fff2f4]"
                    }`}
                  >
                    {selected ? (
                      <Check size={15} className="shrink-0" strokeWidth={3} aria-hidden />
                    ) : (
                      <Star size={13} className="shrink-0 text-[#b41238]" fill="currentColor" aria-hidden />
                    )}
                    <span className="min-w-0 font-semibold [overflow-wrap:anywhere]">
                      {type.code}
                      <span className={`block text-xs font-normal ${selected ? "" : "text-[#55565c]"}`}>
                        {formatAgentLabel(type.agent)}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      )}
      <select
        className="select min-w-0 max-w-full"
        aria-label="Svi tipovi aparata"
        disabled={disabled}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="" disabled>Svi tipovi aparata</option>
        {previousLabel && <option value={value} disabled>{previousLabel} (izvan ponude)</option>}
        {groups.options.map(({ code, label, types }) => (
          <optgroup key={code} label={label}>
            {types.map((type) => (
              <option key={type.id} value={type.id}>{formatTypeChoice(type).label}</option>
            ))}
          </optgroup>
        ))}
      </select>
    </>
  );
}

export default function WorkOrderExtinguisherForm({
  orderId,
  itemId,
  catalog,
  initial,
  formId,
  focusRef,
  onSuccess,
  onCanSubmitChange,
  onSubmittingChange,
}: {
  orderId: string;
  itemId: string;
  catalog: ExtinguisherFormCatalog;
  initial?: ExtinguisherEditInitial;
  formId: string;
  focusRef: RefObject<HTMLSelectElement | null>;
  onSuccess: () => void;
  onCanSubmitChange: (value: boolean) => void;
  onSubmittingChange: (value: boolean) => void;
}) {
  const [internalCode, setInternalCode] = useState(initial?.internalCode ?? "");
  const [lookup, setLookup] = useState<Lookup | null | undefined>();
  const [manufacturerId, setManufacturerId] = useState(initial?.manufacturerId ?? "");
  const [typeId, setTypeId] = useState(initial?.extinguisherTypeId ?? "");
  const [serial, setSerial] = useState(initial?.serialNumber ?? "");
  const [year, setYear] = useState(String(initial?.productionYear ?? ""));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const code = initial ? "" : internalCode.trim();

  useEffect(() => {
    if (!code) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(`/api/extinguishers/lookup?internalCode=${encodeURIComponent(code)}`, {
          signal: controller.signal,
        });
        const data = await res.json();
        if (!controller.signal.aborted) setLookup(data.found ? data.extinguisher : null);
      } catch {
        if (!controller.signal.aborted) setLookup(null);
      }
    }, 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [code]);

  const manufacturers = catalog.manufacturers.filter((m) => m.authorized || m.id === initial?.manufacturerId);
  const selected = manufacturers.find((m) => m.id === (lookup?.manufacturerId ?? manufacturerId));
  const groups = groupManufacturerTypes(catalog.types, selected?.supportedTypes ?? []);
  const selectedTypeId = lookup?.extinguisherTypeId ?? typeId;
  const originalPair =
    initial && selected?.id === initial.manufacturerId && selectedTypeId === initial.extinguisherTypeId;
  const supportedPair = groups.options.some((group) => group.types.some((type) => type.id === selectedTypeId));
  const previous = originalPair && !supportedPair
    ? catalog.types.find((type) => type.id === selectedTypeId)
    : undefined;
  const canSubmit = code
    ? !!lookup && supportedPair
    : !!selected && (supportedPair || !!originalPair) && !!serial.trim() && /^(19|20)\d{2}$/.test(year);

  useEffect(() => {
    onCanSubmitChange(canSubmit && !submitting);
  }, [canSubmit, submitting, onCanSubmitChange]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit || submitting) return;
    const body = new FormData(event.currentTarget);
    setSubmitting(true);
    onSubmittingChange(true);
    setError("");
    try {
      const action = initial ? "update-extinguisher" : "fill";
      const res = await fetch(`/api/work-orders/${orderId}/items/${itemId}/${action}`, {
        method: "POST",
        headers: { Accept: "application/json" },
        body,
      });
      const data = await res.json();
      if (!res.ok || !data.ok) setError(data.error ?? "Spremanje aparata nije uspjelo.");
      else onSuccess();
    } catch {
      setError("Greška mreže — aparat nije spremljen.");
    } finally {
      setSubmitting(false);
      onSubmittingChange(false);
    }
  }

  return (
    <form id={formId} className="space-y-4" onSubmit={submit}>
      {error && (
        <p role="alert" className="text-sm text-rose-800">
          {error}
        </p>
      )}
      <div>
        <label className="label" htmlFor="ext-code">
          Interni broj
        </label>
        <div className="relative">
          <input
            id="ext-code"
            name="internalCode"
            className="input tabular-nums read-only:bg-[#f6f6f5]"
            placeholder="npr. 0100900001"
            autoComplete="off"
            value={internalCode}
            readOnly={!!initial}
            onChange={(e) => {
              if (code !== e.target.value.trim()) setLookup(undefined);
              setInternalCode(e.target.value);
            }}
          />
          {initial && <LockKeyhole size={16} className="absolute right-3 top-4 text-[#55565c]" aria-hidden />}
        </div>
        <p className="help">
          {initial
            ? "Interni broj nije moguće mijenjati."
            : "Upiši broj za automatsko popunjavanje postojećeg aparata. Za novi aparat ostavi prazno — broj se dodjeljuje automatski (šifra servisa + težina + redni broj)."}
        </p>
        {code && (
          <p
            role="status"
            className={`mt-2 text-xs ${lookup === undefined ? "text-[#55565c]" : lookup && supportedPair ? "text-emerald-800" : "text-rose-800"}`}
          >
            {lookup === undefined
              ? "Provjeravam…"
              : !lookup
                ? "Interni broj nije pronađen."
                : !selected
                  ? "Nemaš aktivno ovlaštenje za proizvođača ovog aparata."
                  : !supportedPair
                    ? "Proizvođač više nema ovaj tip u katalogu."
                    : `Nađen aparat: ${lookup.manufacturerName} · ${lookup.typeName}`}
          </p>
        )}
        {!initial && (lookup || (!code && typeId)) && (
          <CodePreview key={code || typeId} code={code} typeId={typeId} />
        )}
      </div>
      <div>
        <label className="label" htmlFor="ext-manufacturer">
          Proizvođač
        </label>
        <select
          id="ext-manufacturer"
          ref={focusRef}
          name="manufacturerId"
          className="select"
          required={!code}
          disabled={!!lookup}
          value={selected?.id ?? ""}
          onChange={(e) => {
            const next = manufacturers.find((m) => m.id === e.target.value);
            setManufacturerId(e.target.value);
            if (!next?.supportedTypes.some((s) => s.extinguisherTypeId === typeId)) setTypeId("");
          }}
        >
          <option value="">
            {manufacturers.length ? "Odaberi proizvođača" : "Nema aktivnih ovlaštenja"}
          </option>
          {manufacturers.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
              {m.authorized ? "" : " (bez aktivnog ovlaštenja)"}
            </option>
          ))}
        </select>
      </div>
      <fieldset className="min-w-0">
        <legend className="label">Tip aparata</legend>
        <input type="hidden" name="extinguisherTypeId" value={selectedTypeId} />
        {!selected ? (
          <p className="help">Prvo odaberi proizvođača.</p>
        ) : !groups.options.length && !previous ? (
          <p className="help">Ovaj proizvođač nema unesene tipove aparata.</p>
        ) : (
          <TypePicker
            groups={groups}
            value={supportedPair || previous ? selectedTypeId : ""}
            previousLabel={previous && formatTypeChoice(previous).label}
            disabled={!!lookup || !groups.options.length}
            onChange={setTypeId}
          />
        )}
        {originalPair && !supportedPair && (
          <p className="help">Postojeći tip više nije u ponudi. Možeš ga zadržati.</p>
        )}
      </fieldset>
      <div className="rounded-md border border-[#c8c8cc] bg-[#f3f3f2] p-3">
        <div className="grid grid-cols-[minmax(0,1.4fr)_minmax(7.5rem,0.8fr)] gap-3 sm:gap-4">
          <div>
            <label className="block text-xs font-semibold text-[#1d1d1f]" htmlFor="ext-serial">
              Serijski broj
            </label>
            <input
              id="ext-serial"
              name="serialNumber"
              className="input border-[#5c5c62] focus:border-[#b41238] disabled:border-[#8a8a90] disabled:bg-[#ececeb]"
              required={!code}
              autoComplete="off"
              value={lookup?.serialNumber ?? serial}
              disabled={!!lookup}
              onChange={(e) => setSerial(e.target.value)}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#1d1d1f]" htmlFor="ext-year">
              Godina proizvodnje
            </label>
            <input
              id="ext-year"
              name="productionYear"
              type="number"
              className="input border-[#5c5c62] focus:border-[#b41238] disabled:border-[#8a8a90] disabled:bg-[#ececeb]"
              min={1900}
              max={2099}
              required={!code}
              autoComplete="off"
              value={lookup?.productionYear ?? year}
              disabled={!!lookup}
              onChange={(e) => setYear(e.target.value)}
            />
          </div>
        </div>
      </div>
      <div>
        <label className="label" htmlFor="ext-description">
          Dodatni opis tipa (opcionalno)
        </label>
        <input
          id="ext-description"
          name="typeDescription"
          className="input"
          placeholder="npr. P6+, P2A, FX6"
          defaultValue={initial?.typeDescription ?? ""}
        />
      </div>
      <div>
        <label className="label" htmlFor="ext-location">
          Lokacija (opcionalno)
        </label>
        <input
          id="ext-location"
          name="serviceLocationText"
          className="input"
          defaultValue={initial?.serviceLocationText ?? ""}
        />
      </div>
    </form>
  );
}
