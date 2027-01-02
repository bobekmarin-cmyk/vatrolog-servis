"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import CustomerDepartmentsFields from "@/components/CustomerDepartmentsFields";
import CustomerIdentityForm from "@/components/CustomerIdentityForm";
import { useDialog } from "@/components/ui/useDialog";
import LoadingOverlay from "@/components/LoadingOverlay";
import type { CustomerDTO } from "@/lib/registryLookupClient";
import BuildingEntryForm from "@/components/BuildingEntryForm";

export default function NewCustomerFromOibForm({
  from,
  duplicatesEnabled = false,
}: {
  from?: string | null;
  duplicatesEnabled?: boolean;
} = {}) {
  const dialog = useDialog();
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const navConfirmInFlight = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const [blocked, setBlocked] = useState(true);
  const [isDirty, setDirty] = useState(false);
  const [duplicateMatches, setDuplicateMatches] = useState<CustomerDTO[]>([]);
  const [duplicateError, setDuplicateError] = useState<string | null>(null);
  const [buildingMode, setBuildingMode] = useState(false);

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

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (blocked || submitting) return;
    setSubmitting(true);
    setDuplicateError(null);
    try {
      const res = await fetch("/api/customers/create", {
        method: "POST",
        headers: { Accept: "application/json" },
        body: new FormData(e.currentTarget),
      });
      const data = (await res.json().catch(() => null)) as null | {
        error?: string;
        redirectTo?: string;
        matches?: CustomerDTO[];
      };
      if (res.status === 409 && data?.matches?.length) {
        setDuplicateMatches(data.matches);
        setDuplicateError(data.error ?? "Kupac s tim OIB-om već postoji");
        setSubmitting(false);
        return;
      }
      if (!res.ok) {
        await dialog.alert({
          title: "Spremanje nije uspjelo",
          message: data?.error ?? "Greška kod spremanja kupca.",
          variant: "error",
        });
        setSubmitting(false);
        return;
      }
      setDirty(false);
      window.location.href = data?.redirectTo || (from === "work-order-new" ? "/work-orders/new" : "/customers?created=1");
    } catch {
      await dialog.alert({
        title: "Spremanje nije uspjelo",
        message: "Greška kod spremanja kupca.",
        variant: "error",
      });
      setSubmitting(false);
    }
  }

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
        onSubmit={onSubmit}
      >
        {from ? <input type="hidden" name="from" value={from} /> : null}
        {duplicateError ? (
          <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            <p className="font-medium">{duplicateError}</p>
            <ul className="mt-2 space-y-1">
              {duplicateMatches.map((match) => (
                <li key={match.id}>
                  <button
                    type="button"
                    className="underline"
                    onClick={() => {
                      setDirty(false);
                      const id = encodeURIComponent(match.id);
                      router.push(from === "work-order-new" ? `/work-orders/new?customerId=${id}` : `/customers/${id}`);
                    }}
                  >
                    Odaberi postojećeg: {match.name}
                  </button>
                </li>
              ))}
            </ul>
            {duplicatesEnabled ? (
              <button
                type="button"
                className="btn btn-outline mt-2"
                onClick={() => {
                  const form = formRef.current;
                  if (!form) return;
                  const allow = form.querySelector<HTMLInputElement>('input[name="allowDuplicateOib"]');
                  const confirmed = form.querySelector<HTMLInputElement>('input[name="confirmedMatchIds"]');
                  if (allow) allow.value = "1";
                  if (confirmed) confirmed.value = duplicateMatches.map((item) => item.id).join(",");
                  setDuplicateError(null);
                  form.requestSubmit();
                }}
              >
                Ipak dodaj drugog kupca
              </button>
            ) : null}
          </div>
        ) : null}
        {buildingMode ? (
          <BuildingEntryForm persist onCancel={() => setBuildingMode(false)} onBlockingChange={setBlocked} />
        ) : (
        <CustomerIdentityForm
          duplicatesEnabled={duplicatesEnabled}
          onBuilding={() => setBuildingMode(true)}
          onBlockingChange={setBlocked}
          onClear={() => setDirty(false)}
          onExisting={(customer) => {
            setDirty(false);
            const id = encodeURIComponent(customer.id);
            router.push(from === "work-order-new" ? `/work-orders/new?customerId=${id}` : `/customers/${id}`);
          }}
          existingAction={from === "work-order-new" ? "Odaberi" : "Otvori kupca"}
        >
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
          <details className="space-y-3">
            <summary className="cursor-pointer text-sm font-medium">Odjeljenja (opcionalno)</summary>
            <CustomerDepartmentsFields />
          </details>
        </CustomerIdentityForm>
        )}

        <div className="flex gap-2 pt-2">
          {!buildingMode ? (
          <button className="btn btn-primary px-4 disabled:cursor-not-allowed disabled:opacity-50" type="submit" disabled={submitting || blocked}>
            Spremi kupca
          </button>
          ) : null}
          <Link className="btn btn-outline px-4" href={cancelHref}>
            Odustani
          </Link>
        </div>
      </form>
    </>
  );
}
