"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Modal from "@/components/ui/Modal";
import { useDialog } from "@/components/ui/useDialog";
import WorkOrderLocationDeliveryPicker, {
  type WoLocationOption,
} from "@/components/WorkOrderLocationDeliveryPicker";
import WorkOrderOptionalHeaderFields from "@/components/WorkOrderOptionalHeaderFields";

export default function EditWorkOrderHeaderButton({
  orderId,
  isAdmin,
  sessionLocationId,
  locations,
  serviceLocationId,
  deliveryMode,
  createdByUsername,
  contractNumber,
  contractDate,
  purchaseOrderNumber,
}: {
  orderId: string;
  isAdmin: boolean;
  sessionLocationId: string | null;
  locations: WoLocationOption[];
  serviceLocationId: string;
  deliveryMode: "CUSTOMER" | "SERVISER" | null;
  createdByUsername: string | null;
  contractNumber: string;
  contractDate: string;
  purchaseOrderNumber: string;
}) {
  const router = useRouter();
  const dialog = useDialog();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formKey, setFormKey] = useState(0);

  function openModal() {
    setFormKey((k) => k + 1);
    setOpen(true);
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      const fd = new FormData(e.currentTarget);
      const res = await fetch(`/api/work-orders/${orderId}/update-header`, {
        method: "POST",
        headers: { Accept: "application/json" },
        body: fd,
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        await dialog.alert({
          title: "Spremanje nije uspjelo",
          message: data?.error ?? "Greška kod izmjene zaglavlja naloga.",
          variant: "error",
        });
        return;
      }
      setOpen(false);
      router.refresh();
    } catch {
      await dialog.alert({
        title: "Spremanje nije uspjelo",
        message: "Greška kod izmjene zaglavlja naloga.",
        variant: "error",
      });
    } finally {
      setSaving(false);
    }
  }

  const pickerLocations = isAdmin
    ? locations
    : locations.filter((l) => l.id === serviceLocationId);

  return (
    <>
      <button
        type="button"
        className="btn btn-outline h-6 shrink-0 px-2 text-xs"
        onClick={openModal}
      >
        Uredi
      </button>

      <Modal
        open={open}
        onClose={() => (saving ? undefined : setOpen(false))}
        title="Uredi zaglavlje naloga"
        size="lg"
        closeOnBackdrop={!saving}
        closeOnEsc={!saving}
        footer={
          <div className="flex justify-end gap-2">
            <button
              type="button"
              className="btn btn-outline"
              disabled={saving}
              onClick={() => setOpen(false)}
            >
              Odustani
            </button>
            <button
              type="submit"
              form="edit-wo-header-form"
              className="btn btn-primary"
              disabled={saving}
            >
              {saving ? "Spremam…" : "Spremi"}
            </button>
          </div>
        }
      >
        <form
          key={formKey}
          id="edit-wo-header-form"
          className="@container space-y-4"
          onSubmit={handleSubmit}
        >
          <WorkOrderLocationDeliveryPicker
            locations={pickerLocations}
            sessionLocationId={isAdmin ? null : sessionLocationId}
            isAdmin={isAdmin}
            initialLocationId={serviceLocationId}
            initialDeliveryMode={deliveryMode === "SERVISER" ? "SERVISER" : "CUSTOMER"}
          />
          {!isAdmin ? (
            <p className="text-xs text-[#55565c]">
              Lokaciju naloga može promijeniti samo administrator.
            </p>
          ) : null}
          <WorkOrderOptionalHeaderFields
            defaultContractNumber={contractNumber}
            defaultContractDate={contractDate}
            defaultPurchaseOrderNumber={purchaseOrderNumber}
          />
          <div className="text-xs text-[#55565c]">
            <span className="font-medium">Kreirao:</span>{" "}
            <span className="font-mono text-[#1d1d1f]">{createdByUsername ?? "—"}</span>
          </div>
        </form>
      </Modal>
    </>
  );
}
