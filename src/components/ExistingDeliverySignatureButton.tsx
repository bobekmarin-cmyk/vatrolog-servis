"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import DeliverySignaturePanel from "./DeliverySignaturePanel";

type Props = {
  workOrderId: string;
  deliveryNoteId: string;
  onRefresh?: () => void;
};

export default function ExistingDeliverySignatureButton({ workOrderId, deliveryNoteId, onRefresh }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [refreshing, startTransition] = useTransition();

  function close() {
    setOpen(false);
    // The original may have been superseded or signed elsewhere even if the
    // user cancelled after a failed preview or a lost POST response.
    onRefresh?.();
    startTransition(() => router.refresh());
  }

  return (
    <>
      <button type="button" className="btn btn-primary h-8 px-3 text-sm disabled:opacity-50"
        aria-haspopup="dialog" disabled={refreshing} onClick={() => setOpen(true)}>
        Potpiši
      </button>
      {open && (
        <DeliverySignaturePanel source="existing" workOrderId={workOrderId} deliveryNoteId={deliveryNoteId}
          onCancel={close} onSigned={close} />
      )}
    </>
  );
}
