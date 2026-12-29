"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useDialog } from "@/components/ui/useDialog";
import LoadingOverlay from "@/components/LoadingOverlay";

export default function LockWorkOrderButton({ orderId }: { orderId: string }) {
  const router = useRouter();
  const dialog = useDialog();
  const [pending, setPending] = useState(false);

  async function lockOrder() {
    if (pending) return;
    setPending(true);
    try {
      const res = await fetch(`/api/work-orders/${orderId}/lock`, {
        method: "POST",
        headers: { Accept: "application/json" },
        redirect: "manual",
      });
      if (res.ok || res.type === "opaqueredirect") {
        router.refresh();
        return;
      }
      const data = (await res.json().catch(() => null)) as null | { error?: string };
      await dialog.alert({
        title: "Zaključavanje nije moguće",
        message: data?.error ?? "Nalog se nije mogao zaključati.",
        variant: "warning",
      });
    } catch {
      await dialog.alert({
        title: "Zaključavanje nije uspjelo",
        message: "Greška pri zaključavanju naloga.",
        variant: "error",
      });
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      {pending ? (
        <LoadingOverlay
          title="Zaključavam nalog..."
          message="Molimo pričekajte, pripremaju se završni podaci naloga."
        />
      ) : null}
      <button className="btn btn-primary px-4" type="button" onClick={lockOrder} disabled={pending}>
        Zaključi nalog
      </button>
    </>
  );
}
