"use client";

import { useCallback, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Minus, Plus } from "lucide-react";
import { useDialog } from "@/components/ui/useDialog";
import Modal from "@/components/ui/Modal";

function todayIso(): string {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function clampQty(value: number): number {
  return Math.max(1, Math.min(200, Math.floor(value) || 1));
}

export default function ApparatusQtyPanel({
  orderId,
  initialTotalQty,
}: {
  orderId: string;
  initialTotalQty?: number;
}) {
  const router = useRouter();
  const dialog = useDialog();
  const [refreshing, startRefresh] = useTransition();
  const [totalQty, setTotalQty] = useState(initialTotalQty ?? 0);
  const [modalOpen, setModalOpen] = useState(false);
  const [qty, setQty] = useState(1);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const busy = saving || refreshing;

  const openModal = useCallback(() => {
    setQty(1);
    setNote("");
    setModalOpen(true);
  }, []);

  async function addQuantity() {
    if (busy || qty < 1) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/work-orders/${orderId}/receipt-batches`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ qty, note, receivedAt: todayIso() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        await dialog.alert({
          title: "Dodavanje nije uspjelo",
          message: data.error || "Greška pri dodavanju količine.",
          variant: "error",
        });
        return;
      }
      setTotalQty(data.receivedQty ?? totalQty + qty);
      setModalOpen(false);
      startRefresh(() => router.refresh());
    } catch {
      await dialog.alert({
        title: "Dodavanje nije uspjelo",
        message: "Greška kod dodavanja količine.",
        variant: "error",
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-center">
        <h3 className="text-sm font-semibold text-[#1d1d1f]">Količina aparata</h3>

        <div className="flex items-baseline justify-center gap-1">
          <span className="text-lg font-semibold leading-none tabular-nums text-[#1d1d1f]">
            {totalQty}
          </span>
          <span className="text-sm text-[#55565c]">kom</span>
        </div>

        <button
          type="button"
          className="btn btn-primary mt-1 h-9 w-full text-sm font-semibold"
          onClick={openModal}
          disabled={busy}
        >
          Uredi količinu
        </button>
      </div>

      <Modal
        open={modalOpen}
        onClose={() => !saving && setModalOpen(false)}
        variant="neutral"
        size="sm"
        header={
          <div
            className="flex items-center gap-3 rounded-t-md border-b border-[#dadadd] bg-white px-5 py-4"
            style={{ fontFamily: "var(--font-app-sans)" }}
          >
            <span className="h-8 w-1 shrink-0 rounded-full bg-[#b41238]" aria-hidden />
            <h2
              className="min-w-0 flex-1 truncate text-base font-semibold tracking-tight text-[#1d1d1f]"
              style={{ fontFamily: "var(--font-app-heading)" }}
            >
              Dodaj količinu
            </h2>
          </div>
        }
        footer={
          <div
            className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:justify-end"
            style={{ fontFamily: "var(--font-app-sans)" }}
          >
            <button
              type="button"
              className="btn btn-outline h-10 px-4 sm:h-9"
              disabled={saving}
              onClick={() => setModalOpen(false)}
            >
              Odustani
            </button>
            <button
              type="button"
              className="btn btn-primary h-10 px-4 sm:h-9"
              disabled={saving || qty < 1}
              onClick={addQuantity}
            >
              {saving ? "Spremam…" : "Dodaj i kreiraj primku"}
            </button>
          </div>
        }
      >
        <div className="space-y-4 text-sm" style={{ fontFamily: "var(--font-app-sans)" }}>
          <p className="rounded-md border border-[#dadadd] bg-[#fff2f4] px-3 py-2.5 leading-relaxed text-[#1d1d1f]">
            Inicijalna primka i njezina količina ostaju nepromijenjene. Nova količina stvara
            sljedeću primku i popunjava tablicu placeholderima.
          </p>

          <div>
            <label htmlFor="apparatus-qty-add" className="mb-1.5 block text-xs font-medium text-[#55565c]">
              Količina
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md border border-[#dadadd] bg-white text-[#1d1d1f] hover:bg-[#f6f6f5] disabled:opacity-50"
                aria-label="Smanji količinu"
                disabled={saving || qty <= 1}
                onClick={() => setQty((n) => clampQty(n - 1))}
              >
                <Minus size={16} strokeWidth={1.75} aria-hidden />
              </button>
              <input
                id="apparatus-qty-add"
                type="number"
                className="input mt-0 h-11 w-full text-center text-lg font-semibold tabular-nums"
                min={1}
                max={200}
                value={qty}
                disabled={saving}
                onChange={(e) => setQty(clampQty(Number(e.target.value)))}
              />
              <button
                type="button"
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md border border-[#dadadd] bg-white text-[#1d1d1f] hover:bg-[#f6f6f5] disabled:opacity-50"
                aria-label="Povećaj količinu"
                disabled={saving || qty >= 200}
                onClick={() => setQty((n) => clampQty(n + 1))}
              >
                <Plus size={16} strokeWidth={1.75} aria-hidden />
              </button>
            </div>
          </div>

          <label className="block" htmlFor="apparatus-qty-note">
            <span className="mb-1.5 block text-xs font-medium text-[#55565c]">Napomena (nije obavezna)</span>
            <textarea
              id="apparatus-qty-note"
              className="textarea mt-0 block min-h-[5.5rem] w-full resize-y"
              rows={3}
              maxLength={500}
              value={note}
              disabled={saving}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Npr. naknadna dostava"
            />
          </label>
        </div>
      </Modal>
    </>
  );
}
