"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Modal from "@/components/ui/Modal";
import { useServiceScrapMode } from "@/components/ServiceScrapModeContext";
import { formatPartUnit } from "@/lib/partsDisplay";
import type { PartUnit } from "@prisma/client";

export type PickerPart = {
  id: string;
  /** Vlastita / prikazna šifra (tenantova ili manufacturerCode fallback). */
  code: string;
  /** Šifra proizvođača — null za vlastite dijelove. */
  manufacturerCode: string | null;
  name: string;
  unit: PartUnit;
  isCustom: boolean;
  isCommon: boolean;
  /** Trenutno stanje skladišta za tenant; 0 ako nema PartStock retka. */
  stockQty: number;
};

type SelectedRow = {
  id: string;
  qty: number;
};

const DEFAULT_QTY = 1;

type StockView = "known" | "loading" | "unavailable";

type StockState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ready"; byId: Map<string, number> }
  | { status: "unavailable" };

function comparePartsByName(a: PickerPart, b: PickerPart): number {
  return a.name.localeCompare(b.name, "hr") || a.code.localeCompare(b.code, "hr");
}

function mergePartsById(
  seedParts: PickerPart[],
  catalogParts: PickerPart[] | null,
): PickerPart[] {
  if (!catalogParts) return seedParts;
  const byId = new Map<string, PickerPart>();
  for (const p of catalogParts) byId.set(p.id, p);
  for (const p of seedParts) if (!byId.has(p.id)) byId.set(p.id, p);
  return Array.from(byId.values());
}

function filterParts(source: PickerPart[], term: string): PickerPart[] {
  const q = term.trim().toLocaleLowerCase("hr");
  if (!q) return source;
  return source.filter((p) => {
    const haystack = [p.name, p.code, p.manufacturerCode ?? ""].join(" ").toLocaleLowerCase("hr");
    return haystack.includes(q);
  });
}

function partStockQty(part: PickerPart): number {
  return Number.isFinite(part.stockQty) ? part.stockQty : 0;
}

function stockLabelClass(stockQty: number): string {
  if (stockQty < 0) return "font-medium text-rose-700";
  if (stockQty === 0) return "font-medium text-amber-800";
  return "text-[#55565c]";
}

function overlayStock(parts: PickerPart[], stockState: StockState): PickerPart[] {
  if (stockState.status !== "ready") return parts;
  return parts.map((part) => ({
    ...part,
    stockQty: stockState.byId.get(part.id) ?? 0,
  }));
}

function stockViewFromState(stockState: StockState): StockView {
  if (stockState.status === "loading") return "loading";
  if (stockState.status === "unavailable") return "unavailable";
  return "known";
}

function StockHint(props: {
  part: PickerPart;
  requestedQty?: number;
  stockView?: StockView;
}) {
  const stockView = props.stockView ?? "known";
  if (stockView === "loading") {
    return <div className="mt-0.5 text-xs text-[#55565c]">Učitavam stanje skladišta…</div>;
  }
  if (stockView === "unavailable") {
    return (
      <div className="mt-0.5 text-xs font-medium text-amber-800">
        Stanje skladišta nije dostupno
      </div>
    );
  }
  const stockQty = partStockQty(props.part);
  const overStock = props.requestedQty != null && props.requestedQty > stockQty;
  return (
    <div className={"mt-0.5 text-xs " + stockLabelClass(stockQty)}>
      Na skladištu: {stockQty} {formatPartUnit(props.part.unit)}
      {overStock ? (
        <span className="ml-1.5 font-medium text-amber-800">Količina veća od skladišta</span>
      ) : null}
    </div>
  );
}

export default function WorkOrderPartsPicker(props: {
  kind: string;
  /** Već odabrani dijelovi — dovoljni za prikaz tablice bez punog kataloga. */
  seedParts: PickerPart[];
  initialSelected: Array<{ id: string; quantity: number }>;
  /** Puni katalog; dohvaća se tek kad se otvori „Dodaj dio”. */
  loadCatalog?: () => Promise<PickerPart[]>;
  /** Svježe stanje skladišta; dohvaća se na svako otvaranje „Dodaj dio”. */
  loadStock?: () => Promise<Map<string, number>>;
}) {
  const { seedParts, loadCatalog, loadStock } = props;
  const scrapMode = useServiceScrapMode();
  const selectionBackupRef = useRef<Map<string, number> | null>(null);

  const [catalogParts, setCatalogParts] = useState<PickerPart[] | null>(null);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const catalogRequestedRef = useRef(false);
  const [stockState, setStockState] = useState<StockState>({ status: "idle" });
  const stockRequestRef = useRef(0);

  const catalogMerged = useMemo(
    () => mergePartsById(seedParts, catalogParts),
    [seedParts, catalogParts],
  );
  const parts = useMemo(
    () => overlayStock(catalogMerged, stockState),
    [catalogMerged, stockState],
  );
  const stockView = stockViewFromState(stockState);

  const ensureCatalog = useCallback(() => {
    if (!loadCatalog || catalogRequestedRef.current) return;
    catalogRequestedRef.current = true;
    setCatalogLoading(true);
    setCatalogError(null);
    loadCatalog()
      .then((list) => setCatalogParts(list))
      .catch(() => {
        catalogRequestedRef.current = false;
        setCatalogError("Katalog dijelova nije dostupan. Pokušajte ponovno.");
      })
      .finally(() => setCatalogLoading(false));
  }, [loadCatalog]);

  const refreshStock = useCallback(() => {
    if (!loadStock) return;
    const requestId = ++stockRequestRef.current;
    setStockState({ status: "loading" });
    loadStock()
      .then((byId) => {
        if (stockRequestRef.current !== requestId) return;
        setStockState({ status: "ready", byId });
      })
      .catch(() => {
        if (stockRequestRef.current !== requestId) return;
        setStockState({ status: "unavailable" });
      });
  }, [loadStock]);

  const partsById = useMemo(() => {
    const m = new Map<string, PickerPart>();
    for (const p of parts) m.set(p.id, p);
    return m;
  }, [parts]);

  const [selected, setSelected] = useState<Map<string, number>>(() => {
    const m = new Map<string, number>();
    for (const row of props.initialSelected) {
      const q = Math.max(1, Math.floor(row.quantity || DEFAULT_QTY));
      m.set(row.id, q);
    }
    return m;
  });

  const [pickerOpen, setPickerOpen] = useState(false);
  const [editingQty, setEditingQty] = useState<SelectedRow | null>(null);

  useEffect(() => {
    if (scrapMode) {
      queueMicrotask(() => {
        setSelected((prev) => {
          if (prev.size > 0) {
            selectionBackupRef.current = new Map(prev);
          }
          return new Map();
        });
      });
      return;
    }
    if (selectionBackupRef.current !== null) {
      queueMicrotask(() => {
        setSelected(selectionBackupRef.current!);
        selectionBackupRef.current = null;
      });
    }
  }, [scrapMode]);

  const selectedRows = useMemo<Array<SelectedRow & { part: PickerPart }>>(() => {
    const list: Array<SelectedRow & { part: PickerPart }> = [];
    for (const [id, qty] of selected) {
      const p = partsById.get(id);
      if (p) list.push({ id, qty, part: p });
    }
    return list.sort((a, b) => comparePartsByName(a.part, b.part));
  }, [selected, partsById]);

  const commonParts = useMemo(
    () => parts.filter((p) => p.isCommon).sort(comparePartsByName),
    [parts],
  );

  function commitQty(id: string, qty: number) {
    setSelected((prev) => {
      if (!prev.has(id)) return prev;
      const n = new Map(prev);
      n.set(id, Math.max(1, Math.floor(qty || DEFAULT_QTY)));
      return n;
    });
    setEditingQty(null);
  }

  function remove(id: string) {
    setSelected((prev) => {
      if (!prev.has(id)) return prev;
      const n = new Map(prev);
      n.delete(id);
      return n;
    });
  }

  return (
    <div className="surface p-4">
      {Array.from(selected).map(([id, qty]) => (
        <div key={id} className="hidden">
          <input type="hidden" name="partIds" value={id} />
          <input type="hidden" name={`partQty_${id}`} value={String(qty)} />
        </div>
      ))}

      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="text-sm font-semibold text-[#1d1d1f]">Rezervni dijelovi</div>
          <button
            type="button"
            className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-[#dadadd] bg-[#f6f6f5] text-[10px] font-bold leading-none text-[#55565c] hover:bg-[#f6f6f5]"
            title="Rezervni dijelovi ugrađeni na ovoj stavki servisa. Količina i jedinica spremaju se za otpremnicu i kasniji obračun."
            aria-label="Informacija o rezervnim dijelovima."
          >
            i
          </button>
        </div>
        <div className="flex items-center gap-3">
          <div className="subtle">Odabrano: {selected.size}</div>
          <button
            type="button"
            className="btn btn-primary px-4"
            onClick={() => {
              ensureCatalog();
              refreshStock();
              setPickerOpen(true);
            }}
            onMouseEnter={ensureCatalog}
            onFocus={ensureCatalog}
          >
            Dodaj dio
          </button>
        </div>
      </div>

      {selectedRows.length === 0 ? (
        <p className="mt-4 text-sm text-[#55565c]">Nema odabranih dijelova.</p>
      ) : (
        <div className="mt-3 max-h-[260px] overflow-auto rounded-md border border-[#dadadd] bg-white">
          <table className="w-full border-collapse text-sm">
            <thead className="bg-white text-xs font-semibold uppercase tracking-wide text-[#55565c]">
              <tr>
                <th className="border-b border-[#dadadd] px-3 py-2 text-left whitespace-nowrap">Šifra</th>
                <th className="border-b border-[#dadadd] px-3 py-2 text-left whitespace-nowrap">Šifra proizvođača</th>
                <th className="border-b border-[#dadadd] px-3 py-2 text-left">Naziv</th>
                <th className="border-b border-[#dadadd] px-3 py-2 text-left whitespace-nowrap">Količina</th>
                <th className="border-b border-[#dadadd] px-3 py-2 text-left whitespace-nowrap">Skladište</th>
                <th className="border-b border-[#dadadd] px-3 py-2 text-right">Akcije</th>
              </tr>
            </thead>
            <tbody>
              {selectedRows.map(({ id, qty, part }) => (
                <tr key={id} className="border-b border-[#dadadd] last:border-0 hover:bg-[#f6f6f5]">
                  <td className="px-3 py-2 font-mono text-xs font-semibold whitespace-nowrap text-[#1d1d1f]">
                    {part.code}
                  </td>
                  <td className="px-3 py-2 font-mono text-xs whitespace-nowrap text-[#55565c]">
                    {part.manufacturerCode ?? "—"}
                  </td>
                  <td className="px-3 py-2 text-[#1d1d1f]">
                    <div className="clamp-2 max-w-[520px]" title={part.name}>
                      {part.name}
                    </div>
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap text-[#1d1d1f]">
                    <span className="font-medium text-[#1d1d1f]">{qty}</span>{" "}
                    <span className="text-xs text-[#55565c]">{formatPartUnit(part.unit)}</span>
                  </td>
                  <td className="px-3 py-2">
                    <StockHint part={part} requestedQty={qty} stockView={stockView} />
                  </td>
                  <td className="px-3 py-2 text-right whitespace-nowrap">
                    <button
                      type="button"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#55565c] hover:bg-[#f6f6f5] hover:text-[#1d1d1f]"
                      onClick={() => setEditingQty({ id, qty })}
                      aria-label={`Uredi količinu za ${part.name}`}
                      title="Uredi količinu"
                    >
                      <EditIcon />
                    </button>
                    <button
                      type="button"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#55565c] hover:bg-red-50 hover:text-red-700"
                      onClick={() => remove(id)}
                      aria-label={`Ukloni ${part.name}`}
                      title="Ukloni"
                    >
                      <TrashIcon />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <PartsSelectionModal
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        parts={parts}
        commonParts={commonParts}
        loading={catalogLoading}
        errorText={catalogError}
        stockView={stockView}
        onRetry={() => {
          ensureCatalog();
          refreshStock();
        }}
        initialSelected={selected}
        onSave={(next) => {
          setSelected(next);
          setPickerOpen(false);
        }}
      />

      <EditQuantityModal
        key={editingQty?.id ?? "__closed__"}
        row={editingQty}
        part={editingQty ? partsById.get(editingQty.id) ?? null : null}
        stockView={stockView}
        onClose={() => setEditingQty(null)}
        onSave={commitQty}
      />
    </div>
  );
}

function PartsSelectionModal(props: {
  open: boolean;
  onClose: () => void;
  parts: PickerPart[];
  commonParts: PickerPart[];
  loading: boolean;
  errorText: string | null;
  stockView: StockView;
  onRetry: () => void;
  initialSelected: Map<string, number>;
  onSave: (next: Map<string, number>) => void;
}) {
  const {
    open,
    onClose,
    parts,
    commonParts,
    loading,
    errorText,
    stockView,
    onRetry,
    initialSelected,
    onSave,
  } = props;
  const [search, setSearch] = useState("");
  const [draft, setDraft] = useState<Map<string, number>>(() => new Map(initialSelected));
  const [quantities, setQuantities] = useState<Map<string, number>>(() => new Map(initialSelected));
  const commonIds = useMemo(() => new Set(commonParts.map((p) => p.id)), [commonParts]);

  useEffect(() => {
    if (open) {
      queueMicrotask(() => {
        setSearch("");
        setDraft(new Map(initialSelected));
        setQuantities(new Map(initialSelected));
      });
    }
  }, [open, initialSelected]);

  function getQty(id: string): number {
    return quantities.get(id) ?? draft.get(id) ?? DEFAULT_QTY;
  }

  function setModalQty(id: string, raw: string) {
    const next = Math.max(1, Math.floor(Number(raw) || DEFAULT_QTY));
    setQuantities((prev) => {
      const n = new Map(prev);
      n.set(id, next);
      return n;
    });
    setDraft((prev) => {
      const n = new Map(prev);
      if (n.has(id)) n.set(id, next);
      return n;
    });
  }

  function add(id: string) {
    setDraft((prev) => {
      if (prev.has(id)) return prev;
      const n = new Map(prev);
      n.set(id, getQty(id));
      return n;
    });
  }

  function removeFromDraft(id: string) {
    setDraft((prev) => {
      const n = new Map(prev);
      n.delete(id);
      return n;
    });
  }

  const otherParts = useMemo(
    () => parts.filter((p) => !commonIds.has(p.id)).sort(comparePartsByName),
    [parts, commonIds],
  );

  const searching = search.trim().length > 0;
  const filteredCommon = useMemo(() => filterParts(commonParts, search), [commonParts, search]);
  const filteredOther = useMemo(
    () => (searching ? filterParts(otherParts, search) : []),
    [otherParts, search, searching],
  );
  const selectedOtherParts = useMemo(() => {
    const selected = otherParts.filter((p) => draft.has(p.id));
    if (!searching) return selected;
    const visibleIds = new Set(filteredOther.map((p) => p.id));
    return selected.filter((p) => !visibleIds.has(p.id));
  }, [otherParts, draft, searching, filteredOther]);

  function renderRows(rows: PickerPart[], emptyText: string) {
    if (rows.length === 0) {
      return (
        <tr>
          <td className="p-4 text-[#55565c]" colSpan={6}>
            {emptyText}
          </td>
        </tr>
      );
    }

    return rows.map((p) => {
      const already = draft.has(p.id);
      return (
        <tr key={p.id} className="hover:bg-[#f6f6f5]">
          <td className="table-cell font-mono text-xs whitespace-nowrap font-semibold text-[#1d1d1f]">
            {p.code}
          </td>
          <td className="table-cell font-mono text-xs whitespace-nowrap text-[#55565c]">
            {p.manufacturerCode ?? "—"}
          </td>
          <td className="table-cell">
            <div className="clamp-2 max-w-[460px]" title={p.name}>
              {p.name}
            </div>
            <StockHint part={p} requestedQty={getQty(p.id)} stockView={stockView} />
          </td>
          <td className="table-cell whitespace-nowrap text-xs">
            <span
              className={
                "inline-flex items-center rounded-full px-2 py-0.5 font-medium " +
                (p.isCustom ? "bg-[#fff2f4] text-[#b41238]" : "bg-[#f6f6f5] text-[#1d1d1f]")
              }
            >
              {p.isCustom ? "Vlastiti" : "Proizvođački"}
            </span>
          </td>
          <td className="table-cell whitespace-nowrap">
            <div className="flex items-center gap-1">
              <input
                type="number"
                min={1}
                step={1}
                value={getQty(p.id)}
                onChange={(e) => setModalQty(p.id, e.target.value)}
                className="input h-8 w-16 px-2 text-right text-sm"
                aria-label={`Količina za ${p.name}`}
              />
              <span className="text-xs text-[#55565c]">{formatPartUnit(p.unit)}</span>
            </div>
          </td>
          <td className="table-cell text-right whitespace-nowrap">
            {already ? (
              <button
                type="button"
                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-red-600 hover:bg-red-50"
                onClick={() => removeFromDraft(p.id)}
                aria-label={`Ukloni ${p.name}`}
                title="Ukloni"
              >
                <TrashIcon />
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-outline h-8 px-3 text-xs"
                onClick={() => add(p.id)}
              >
                Dodaj
              </button>
            )}
          </td>
        </tr>
      );
    });
  }

  return (
    <Modal
      open={open}
      title="Dodaj dio"
      variant="neutral"
      onClose={onClose}
      size="xl"
      footer={
        <>
          <button
            type="button"
            className="rounded-md border border-[#dadadd] bg-white px-4 py-1.5 text-sm font-medium text-[#1d1d1f] hover:bg-[#f6f6f5]"
            onClick={onClose}
          >
            Odustani
          </button>
          <button
            type="button"
            className="rounded-md bg-[#b41238] px-4 py-1.5 text-sm font-semibold text-white hover:bg-[#c21b43]"
            onClick={() => onSave(new Map(draft))}
          >
            Spremi odabir ({draft.size})
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Pretraži po nazivu ili šifri…"
          className="input w-full"
          autoFocus
        />

        {errorText ? (
          <div className="flex items-center justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-900">
            <span>{errorText}</span>
            <button type="button" className="btn btn-outline h-8 px-3 text-xs" onClick={onRetry}>
              Pokušaj ponovno
            </button>
          </div>
        ) : null}

        {stockView === "unavailable" ? (
          <div className="flex items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            <span>Stanje skladišta nije dostupno. Odabir dijelova ostaje moguć.</span>
            <button type="button" className="btn btn-outline h-8 px-3 text-xs" onClick={onRetry}>
              Pokušaj ponovno
            </button>
          </div>
        ) : null}

        <div>
          <div className="mb-2 text-sm font-semibold text-[#1d1d1f]">
            Uobičajeni dijelovi
          </div>
          <div
            className={
              "overflow-auto rounded-md border border-[#dadadd] bg-white " +
              (searching || selectedOtherParts.length > 0 ? "max-h-[28vh]" : "max-h-[52vh]")
            }
          >
            <table className="table">
              <thead className="table-head sticky top-0 bg-white">
                <tr>
                  <th className="table-cell whitespace-nowrap">Šifra (vlastita)</th>
                  <th className="table-cell whitespace-nowrap">Šifra proizv.</th>
                  <th className="table-cell">Naziv</th>
                  <th className="table-cell whitespace-nowrap">Izvor</th>
                  <th className="table-cell whitespace-nowrap">Količina</th>
                  <th className="table-cell text-right">Akcija</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {renderRows(
                  filteredCommon,
                  loading
                    ? "Učitavam katalog dijelova…"
                    : searching
                      ? "Nema uobičajenih dijelova za ovu pretragu."
                      : "Nema uobičajenih dijelova za ovaj aparat. Označite ih zvjezdicom u Postavke → Rezervni dijelovi.",
                )}
              </tbody>
            </table>
          </div>
        </div>

        {selectedOtherParts.length > 0 ? (
          <div>
            <div className="mb-2 text-sm font-semibold text-[#1d1d1f]">Odabrani ostali dijelovi</div>
            <div className="max-h-[22vh] overflow-auto rounded-md border border-[#dadadd] bg-white">
              <table className="table">
                <thead className="table-head sticky top-0 bg-white">
                  <tr>
                    <th className="table-cell whitespace-nowrap">Šifra (vlastita)</th>
                    <th className="table-cell whitespace-nowrap">Šifra proizv.</th>
                    <th className="table-cell">Naziv</th>
                    <th className="table-cell whitespace-nowrap">Izvor</th>
                    <th className="table-cell whitespace-nowrap">Količina</th>
                    <th className="table-cell text-right">Akcija</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {renderRows(selectedOtherParts, "Nema odabranih ostalih dijelova.")}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}

        {searching ? (
          <div>
            <div className="mb-2 text-sm font-semibold text-[#1d1d1f]">Ostali dijelovi</div>
            <div className="max-h-[34vh] overflow-auto rounded-md border border-[#dadadd] bg-white">
              <table className="table">
                <thead className="table-head sticky top-0 bg-white">
                  <tr>
                    <th className="table-cell whitespace-nowrap">Šifra (vlastita)</th>
                    <th className="table-cell whitespace-nowrap">Šifra proizv.</th>
                    <th className="table-cell">Naziv</th>
                    <th className="table-cell whitespace-nowrap">Izvor</th>
                    <th className="table-cell whitespace-nowrap">Količina</th>
                    <th className="table-cell text-right">Akcija</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {renderRows(
                    filteredOther,
                    loading ? "Učitavam katalog dijelova…" : "Nema rezultata.",
                  )}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}
      </div>
    </Modal>
  );
}

function EditQuantityModal(props: {
  row: SelectedRow | null;
  part: PickerPart | null;
  stockView: StockView;
  onClose: () => void;
  onSave: (id: string, qty: number) => void;
}) {
  const { row, part, stockView, onClose, onSave } = props;
  const [qty, setQtyLocal] = useState(() => row?.qty ?? DEFAULT_QTY);

  return (
    <Modal
      open={row !== null}
      title="Uredi količinu"
      variant="neutral"
      onClose={onClose}
      size="sm"
      footer={
        <>
          <button
            type="button"
            className="rounded-md border border-[#dadadd] bg-white px-4 py-1.5 text-sm font-medium text-[#1d1d1f] hover:bg-[#f6f6f5]"
            onClick={onClose}
          >
            Odustani
          </button>
          <button
            type="button"
            className="rounded-md bg-[#b41238] px-4 py-1.5 text-sm font-semibold text-white hover:bg-[#c21b43]"
            onClick={() => row && onSave(row.id, qty)}
            disabled={!row}
          >
            Spremi
          </button>
        </>
      }
    >
      <div className="space-y-3">
        {part && (
          <div className="text-sm text-[#1d1d1f]">
            <div className="font-medium text-[#1d1d1f]">{part.name}</div>
            <div className="mt-1 font-mono text-xs text-[#55565c]">{part.code}</div>
            <StockHint part={part} requestedQty={qty} stockView={stockView} />
          </div>
        )}
        <label className="block">
          <span className="label">Količina</span>
          <div className="flex items-center gap-2">
            <input
              type="number"
              min={1}
              step={1}
              value={qty}
              onChange={(e) => setQtyLocal(Math.max(1, Math.floor(Number(e.target.value) || DEFAULT_QTY)))}
              className="input w-24 text-right"
              autoFocus
            />
            {part && <span className="text-sm text-[#55565c]">{formatPartUnit(part.unit)}</span>}
          </div>
        </label>
      </div>
    </Modal>
  );
}

function EditIcon() {
  return (
    <svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 20 20" fill="none">
      <path
        d="M4 13.5V16h2.5L14 8.5 11.5 6 4 13.5Z"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="m12 5.5 1-1a1.4 1.4 0 0 1 2 2l-1 1"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 20 20" fill="none">
      <path
        d="M5 6h10M8 6V4h4v2m-6 0 .7 10h6.6L14 6"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
