"use client";

import { useState } from "react";
import { Minus, Plus } from "lucide-react";
import DatePickerInput from "@/components/DatePickerInput";

export default function WorkOrderOptionalHeaderFields({
  defaultContractNumber = "",
  defaultContractDate = "",
  defaultPurchaseOrderNumber = "",
  collapsible = false,
}: {
  defaultContractNumber?: string;
  defaultContractDate?: string;
  defaultPurchaseOrderNumber?: string;
  collapsible?: boolean;
}) {
  const [contractDate, setContractDate] = useState(defaultContractDate);

  const fields = (
    <div className="grid gap-3 @min-[26rem]:grid-cols-3">
      <div>
        <label htmlFor="contractNumber" className="label leading-5">
          Ugovor
        </label>
        <input
          id="contractNumber"
          name="contractNumber"
          className="input h-10"
          maxLength={80}
          defaultValue={defaultContractNumber}
          placeholder="Neobavezno"
          autoComplete="off"
        />
      </div>
      <div>
        <label htmlFor="contractDate" className="label leading-5">
          Datum ugovora
        </label>
        <DatePickerInput
          id="contractDate"
          calendarLabel="Odaberi datum ugovora"
          fitViewport
          className="input h-10"
          name="contractDate"
          value={contractDate}
          onChange={setContractDate}
        />
      </div>
      <div>
        <label htmlFor="purchaseOrderNumber" className="label leading-5">
          Narudžbenica
        </label>
        <input
          id="purchaseOrderNumber"
          name="purchaseOrderNumber"
          className="input h-10"
          maxLength={80}
          defaultValue={defaultPurchaseOrderNumber}
          placeholder="Neobavezno"
          autoComplete="off"
        />
      </div>
    </div>
  );

  if (!collapsible) return fields;

  return (
    <details className="group rounded-md border border-[#dadadd] bg-[#f6f6f5] px-3 py-2">
      <summary className="flex min-h-10 w-fit cursor-pointer items-center gap-1.5 rounded-md text-sm font-medium text-(--brand) hover:underline [&::-webkit-details-marker]:hidden">
        <Plus size={16} aria-hidden className="group-open:hidden" />
        <Minus size={16} aria-hidden className="hidden group-open:block" />
        Dodatne mogućnosti
      </summary>
      <div className="mt-2 pb-1">{fields}</div>
    </details>
  );
}
