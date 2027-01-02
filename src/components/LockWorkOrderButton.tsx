"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useDialog } from "@/components/ui/useDialog";
import LoadingOverlay from "@/components/LoadingOverlay";

export default function LockWorkOrderButton({
  orderId,
  customerId,
  incomplete,
  buildingId,
}: {
  orderId: string;
  customerId: string;
  incomplete?: boolean;
  buildingId?: string | null;
}) {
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
      const data = (await res.json().catch(() => null)) as null | {
        error?: string;
        reason?: string;
        missing?: string[];
        customerId?: string;
      };
      const missing = data?.missing?.length ? `\n\nNedostaje: ${data.missing.join(", ")}.` : "";
      await dialog.alert({
        title: data?.reason === "incomplete_customer" ? "Nepotpuni podaci" : "Zaključavanje nije moguće",
        message: `${data?.error ?? "Nalog se nije mogao zaključati."}${missing}`,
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
      {incomplete ? (
        <Link
          className="btn btn-outline px-4"
          href={
            buildingId
              ? `/work-orders/${orderId}/complete`
              : `/customers/${customerId}?returnTo=${encodeURIComponent(`/work-orders/${orderId}`)}`
          }
        >
          Dopuni podatke
        </Link>
      ) : null}
      <button className="btn btn-primary px-4" type="button" onClick={lockOrder} disabled={pending}>
        Zaključi nalog
      </button>
    </>
  );
}
