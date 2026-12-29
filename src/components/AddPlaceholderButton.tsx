"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useDialog } from "@/components/ui/useDialog";

export default function AddPlaceholderButton({ orderId }: { orderId: string }) {
  const router = useRouter();
  const dialog = useDialog();
  const [saving, setSaving] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const busy = saving || refreshing;

  async function addOne() {
    if (busy) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/work-orders/${orderId}/items/add-placeholders`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ count: 1 }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        await dialog.alert({
          title: "Dodavanje nije uspjelo",
          message: data.error || "Greška pri dodavanju placeholdera.",
          variant: "error",
        });
        return;
      }
      startRefresh(() => router.refresh());
    } catch {
      await dialog.alert({
        title: "Dodavanje nije uspjelo",
        message: "Greška kod dodavanja placeholdera.",
        variant: "error",
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <button
      type="button"
      className="btn btn-outline h-9 px-3 text-sm"
      onClick={addOne}
      disabled={busy}
    >
      {busy ? "Dodajem…" : "Dodaj placeholder"}
    </button>
  );
}
