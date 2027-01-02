"use client";

import { Check, LockKeyhole, Star } from "lucide-react";
import Image from "next/image";
import QRCode from "qrcode";
import { useEffect, useState, type RefObject } from "react";
import type {
  ExtinguisherEditInitial,
  ExtinguisherFormCatalog,
  ExtinguisherFormType,
} from "@/lib/extinguisherFormCatalog";
import { formatTypeChoice } from "@/lib/formatExtinguisherType";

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
  types,
  value,
  disabled,
  onChange,
}: {
  types: ExtinguisherFormType[];
  value: string;
  disabled: boolean;
  onChange: (id: string) => void;
}) {
  const favorites = types.filter((type) => type.favorite);
  const others = types.filter((type) => !type.favorite);
  const hasFavorites = favorites.length > 0;
  return (
    <>
      {hasFavorites && (
        <div className="mt-1.5 mb-1 flex flex-wrap gap-2">
          {favorites.map((type) => {
            const selected = type.id === value;
            const { main, meta } = formatTypeChoice(type);
            return (
              <button
                key={type.id}
                type="button"
                aria-pressed={selected}
                disabled={disabled}
                onClick={() => onChange(type.id)}
                className={`inline-flex min-h-9 max-w-full items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b41238] ${
                  selected
                    ? "border-[#b41238] bg-[#b41238] text-white"
                    : "border-[#dadadd] bg-white text-[#1d1d1f] enabled:hover:border-[#b41238] enabled:hover:bg-[#fff2f4]"
                }`}
              >
                {selected ? (
                  <Check size={15} strokeWidth={3} aria-hidden />
                ) : (
                  <Star size={13} className="text-[#b41238]" fill="currentColor" aria-hidden />
                )}
                <span className="break-all font-semibold">{main}</span>
                {meta && <span className={`text-xs ${selected ? "" : "text-[#55565c]"}`}>{meta}</span>}
              </button>
            );
          })}
        </div>
      )}
      {others.length > 0 && (
        <select
          className="select"
          aria-label={hasFavorites ? "Ostali tipovi aparata" : "Tip aparata"}
          disabled={disabled}
          value={others.some((type) => type.id === value) ? value : ""}
          onChange={(event) => onChange(event.target.value)}
        >
          <option value="" disabled>
            {hasFavorites ? "Ostali tipovi aparata" : "Odaberi tip aparata"}
          </option>
          {others.map((type) => (
            <option key={type.id} value={type.id}>
              {formatTypeChoice(type).label}
            </option>
          ))}
        </select>
      )}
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
  const supported = new Set(selected?.supportedTypes.map((s) => s.extinguisherTypeId));
  const types = catalog.types.filter((t) => supported.has(t.id));
  const selectedTypeId = lookup?.extinguisherTypeId ?? typeId;
  const originalPair =
    initial && selected?.id === initial.manufacturerId && selectedTypeId === initial.extinguisherTypeId;
  const supportedPair = supported.has(selectedTypeId);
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
      <fieldset>
        <legend className="label">Tip aparata</legend>
        <input type="hidden" name="extinguisherTypeId" value={selectedTypeId} />
        {!selected ? (
          <p className="help">Prvo odaberi proizvođača.</p>
        ) : !types.length ? (
          <p className="help">Ovaj proizvođač nema unesene tipove aparata.</p>
        ) : (
          <TypePicker types={types} value={selectedTypeId} disabled={!!lookup} onChange={setTypeId} />
        )}
        {originalPair && !supportedPair && (
          <p className="help">Postojeći tip više nije u ponudi. Možeš ga zadržati.</p>
        )}
      </fieldset>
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
      <div className="grid grid-cols-[minmax(0,1.4fr)_minmax(8rem,0.8fr)] gap-4">
        <div>
          <label className="label" htmlFor="ext-serial">
            Serijski broj
          </label>
          <input
            id="ext-serial"
            name="serialNumber"
            className="input"
            required={!code}
            autoComplete="off"
            value={lookup?.serialNumber ?? serial}
            disabled={!!lookup}
            onChange={(e) => setSerial(e.target.value)}
          />
        </div>
        <div>
          <label className="label" htmlFor="ext-year">
            Godina proizvodnje
          </label>
          <input
            id="ext-year"
            name="productionYear"
            type="number"
            className="input"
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
