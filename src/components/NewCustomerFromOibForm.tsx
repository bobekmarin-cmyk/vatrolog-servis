"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import CustomerDepartmentsFields from "@/components/CustomerDepartmentsFields";
import CustomerIdentityForm from "@/components/CustomerIdentityForm";
import { useDialog } from "@/components/ui/useDialog";
import LoadingOverlay from "@/components/LoadingOverlay";

export default function NewCustomerFromOibForm({
  from,
}: {
  from?: string | null;
} = {}) {
  const dialog = useDialog();
  const formRef = useRef<HTMLFormElement>(null);
  const navConfirmInFlight = useRef(false);
  const [showDepartments, setShowDepartments] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [dirty, setDirty] = useState(false);

  const isDirty = dirty || showDepartments;

  useEffect(() => {
    const beforeUnload = (e: BeforeUnloadEvent) => {
      if (!isDirty || submitting) return;
      e.preventDefault();
      e.returnValue = "";
    };

    const onDocumentClick = (e: MouseEvent) => {
      if (!isDirty || submitting) return;
      if (navConfirmInFlight.current) return;
      const target = e.target as HTMLElement | null;
      const link = target?.closest("a") as HTMLAnchorElement | null;
      if (!link || !link.href) return;
      if (link.href === window.location.href) return;

      e.preventDefault();
      e.stopPropagation();
      const targetHref = link.href;
      navConfirmInFlight.current = true;

      dialog
        .confirm({
          title: "Nespremljene izmjene",
          message: "Imaš nespremljene izmjene. Želiš napustiti stranicu?",
          confirmLabel: "Napusti",
          danger: true,
        })
        .then((ok) => {
          navConfirmInFlight.current = false;
          if (ok) window.location.href = targetHref;
        });
    };

    window.addEventListener("beforeunload", beforeUnload);
    document.addEventListener("click", onDocumentClick, true);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      document.removeEventListener("click", onDocumentClick, true);
    };
  }, [isDirty, submitting, dialog]);

  const cancelHref = useMemo(
    () => (from === "work-order-new" ? "/work-orders/new" : "/customers"),
    [from],
  );

  return (
    <>
      {submitting ? (
        <LoadingOverlay
          title="Spremam kupca..."
          message={
            from === "work-order-new"
              ? "Molimo pričekajte, vraćamo vas na novi radni nalog."
              : "Molimo pričekajte, otvara se popis kupaca."
          }
        />
      ) : null}
      <form
        ref={formRef}
        className="surface p-4 space-y-4"
        action="/api/customers/create"
        method="post"
        onInput={() => setDirty(true)}
        onSubmit={(e) => {
          if (blocked) {
            e.preventDefault();
            return;
          }
          setSubmitting(true);
        }}
      >
        {from ? <input type="hidden" name="from" value={from} /> : null}
        <CustomerIdentityForm onBlockingChange={setBlocked} />

        <div className="flex items-center gap-3 rounded-lg border border-[#dadadd] bg-[#f6f6f5] px-3 py-2">
          <input
            type="checkbox"
            name="autoNotify"
            id="autoNotifyNew"
            className="h-4 w-4 rounded border-[#dadadd] text-[#b41238]"
          />
          <div>
            <label htmlFor="autoNotifyNew" className="text-sm font-medium cursor-pointer">
              Automatske email obavijesti
            </label>
            <p className="text-xs text-[#55565c]">
              Kupac će automatski dobivati obavijesti o isteku servisa vatrogasnih aparata.
            </p>
          </div>
        </div>

        <div className="h-px bg-black/10" />
        <div className="space-y-2">
          <button
            type="button"
            className="flex w-full items-center justify-between rounded-md border border-[#dadadd] bg-white px-3 py-2 text-left text-sm font-semibold hover:bg-[#f6f6f5]"
            onClick={() => setShowDepartments((s) => !s)}
            aria-expanded={showDepartments}
            aria-controls="customer-departments-section"
          >
            <span>Odjeljenja (opcionalno)</span>
            <span className="text-[#55565c]">{showDepartments ? "▾" : "▸"}</span>
          </button>
          {!showDepartments ? (
            <p className="help">Rijetko se koristi — možeš preskočiti i dodati kasnije.</p>
          ) : (
            <div id="customer-departments-section">
              <CustomerDepartmentsFields />
            </div>
          )}
        </div>

        <div className="flex gap-2 pt-2">
          <button className="btn btn-primary px-4" type="submit" disabled={submitting || blocked}>
            Spremi kupca
          </button>
          <Link className="btn btn-outline px-4" href={cancelHref}>
            Odustani
          </Link>
        </div>
      </form>
    </>
  );
}
