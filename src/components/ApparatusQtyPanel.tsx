"use client";

import { useCallback, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useDialog } from "@/components/ui/useDialog";
import Modal from "@/components/ui/Modal";

function todayIso(): string {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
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
      <div className="flex w-full flex-col items-center gap-1.5 text-center">
        <div className="flex flex-wrap items-baseline justify-center gap-x-2 gap-y-0.5">
          <div className="text-sm font-semibold text-[#1d1d1f]">Količina aparata</div>
          {totalQty > 0 ? (
            <div className="text-[11px] tabular-nums text-[#55565c]">
              Primke: <span className="font-semibold text-[#1d1d1f]">{totalQty}</span> kom
            </div>
          ) : null}
        </div>
        <button
          type="button"
          className="btn btn-outline h-8 px-3 text-sm"
          onClick={openModal}
          disabled={busy}
        >
          Uredi
        </button>
      </div>

      <Modal
        open={modalOpen}
        onClose={() => !saving && setModalOpen(false)}
        title="Dodaj količinu"
        variant="neutral"
        size="sm"
        footer={
          <div className="flex justify-end gap-2">
            <button
              type="button"
              className="btn btn-outline px-4"
              disabled={saving}
              onClick={() => setModalOpen(false)}
            >
              Odustani
            </button>
            <button
              type="button"
              className="btn btn-primary px-4"
              disabled={saving || qty < 1}
              onClick={addQuantity}
            >
              {saving ? "Spremam…" : "Dodaj i kreiraj primku"}
            </button>
          </div>
        }
      >
        <div className="space-y-3 text-sm">
          <p className="text-[#55565c]">
            Inicijalna primka i njezina količina ostaju nepromijenjene. Nova količina stvara
            sljedeću primku i popunjava tablicu placeholderima.
          </p>
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-[#55565c]">Količina</span>
            <input
              type="number"
              className="input h-9 w-full"
              min={1}
              max={200}
              value={qty}
              disabled={saving}
              onChange={(e) => setQty(Math.max(1, Math.min(200, Math.floor(Number(e.target.value) || 1))))}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-[#55565c]">Napomena (nije obavezna)</span>
            <textarea
              className="textarea block w-full"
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
