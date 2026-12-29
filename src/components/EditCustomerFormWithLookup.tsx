"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useDialog } from "@/components/ui/useDialog";
import CustomerIdentityForm from "@/components/CustomerIdentityForm";
import { parseCustomerKind } from "@/lib/customerIdentity";

type Props = {
  customerId: string;
  initial: {
    type?: string | null;
    name: string;
    shortName: string | null;
    oib: string | null;
    street: string | null;
    postalCode: string | null;
    city: string | null;
    contactPerson: string | null;
    phone: string | null;
    email: string | null;
    note: string | null;
    autoNotify: boolean;
    discountServicesPct: string;
    discountLabelsPct: string;
    discountPartsPct: string;
  };
};

export default function EditCustomerFormWithLookup({ customerId, initial }: Props) {
  const dialog = useDialog();
  const navConfirmInFlight = useRef(false);
  const [note, setNote] = useState(initial.note ?? "");
  const [autoNotify, setAutoNotify] = useState(initial.autoNotify);
  const [discountServicesPct, setDiscountServicesPct] = useState(initial.discountServicesPct);
  const [discountLabelsPct, setDiscountLabelsPct] = useState(initial.discountLabelsPct);
  const [discountPartsPct, setDiscountPartsPct] = useState(initial.discountPartsPct);
  const [submitting, setSubmitting] = useState(false);
  const [identityDirty, setIdentityDirty] = useState(false);

  const isDirty = useMemo(
    () =>
      identityDirty ||
      note !== (initial.note ?? "") ||
      autoNotify !== initial.autoNotify ||
      discountServicesPct !== initial.discountServicesPct ||
      discountLabelsPct !== initial.discountLabelsPct ||
      discountPartsPct !== initial.discountPartsPct,
    [identityDirty, note, autoNotify, discountServicesPct, discountLabelsPct, discountPartsPct, initial],
  );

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

  return (
    <form
      className="space-y-4"
      action={`/api/customers/${customerId}/update`}
      method="post"
      onInput={() => setIdentityDirty(true)}
      onSubmit={() => setSubmitting(true)}
    >
      <CustomerIdentityForm
        mode="edit"
        lockOib={Boolean(initial.oib)}
        initial={{
          type: parseCustomerKind(initial.type) ?? "",
          name: initial.name,
          shortName: initial.shortName ?? "",
          oib: initial.oib ?? "",
          street: initial.street ?? "",
          postalCode: initial.postalCode ?? "",
          city: initial.city ?? "",
          contactPerson: initial.contactPerson ?? "",
          phone: initial.phone ?? "",
          email: initial.email ?? "",
        }}
      />
      <p className="help">
        {initial.oib
          ? "OIB je zaključan. Po njemu možeš osvježiti naziv i adresu prema registru. Poštanski broj ostaje ako ga registar ne vrati."
          : "OIB možeš dodati kasnije. Prazan OIB se ne koristi za povezivanje s drugim kupcima."}
      </p>

      <div>
        <label className="label">Napomena</label>
        <textarea name="note" className="textarea" rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
      </div>

      <div className="rounded-lg border border-[#dadadd] bg-[#f6f6f5] px-3 py-3">
        <div className="text-sm font-medium">Rabati za fakturiranje</div>
        <p className="mt-0.5 text-xs text-[#55565c]">
          Postotak popusta po kategorijama — primjenjuje se na stavke pri kreiranju računa u e-računima.
          Prazno = bez rabata.
        </p>
        <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label className="label">Usluge servisa (%)</label>
            <input
              name="discountServicesPct"
              className="input"
              type="number"
              min={0}
              max={100}
              step="0.01"
              value={discountServicesPct}
              onChange={(e) => setDiscountServicesPct(e.target.value)}
              placeholder="0"
            />
          </div>
          <div>
            <label className="label">Servisne naljepnice (%)</label>
            <input
              name="discountLabelsPct"
              className="input"
              type="number"
              min={0}
              max={100}
              step="0.01"
              value={discountLabelsPct}
              onChange={(e) => setDiscountLabelsPct(e.target.value)}
              placeholder="0"
            />
          </div>
          <div>
            <label className="label">Rezervni dijelovi (%)</label>
            <input
              name="discountPartsPct"
              className="input"
              type="number"
              min={0}
              max={100}
              step="0.01"
              value={discountPartsPct}
              onChange={(e) => setDiscountPartsPct(e.target.value)}
              placeholder="0"
            />
          </div>
        </div>
      </div>

      <div className="flex items-center gap-3 rounded-lg border border-[#dadadd] bg-[#f6f6f5] px-3 py-2">
        <input
          type="checkbox"
          name="autoNotify"
          id="autoNotify"
          className="h-4 w-4 rounded border-[#dadadd] text-[#b41238]"
          checked={autoNotify}
          onChange={(e) => setAutoNotify(e.target.checked)}
        />
        <div>
          <label htmlFor="autoNotify" className="text-sm font-medium cursor-pointer">
            Automatske email obavijesti
          </label>
          <p className="text-xs text-[#55565c]">Kupac će automatski dobivati obavijesti o isteku servisa vatrogasnih aparata.</p>
        </div>
      </div>

      <div className="flex gap-2 pt-2">
        <button className="btn btn-primary px-4" type="submit" disabled={submitting}>
          Spremi
        </button>
        <Link className="btn btn-outline px-4" href="/customers">
          Odustani
        </Link>
      </div>
    </form>
  );
}
