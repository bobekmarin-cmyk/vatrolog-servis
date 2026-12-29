"use client";

import { createContext, useContext, useMemo, useState } from "react";
import ReceiptFormClient from "@/components/ReceiptFormClient";
import ReceiptCustomerDepartmentPicker from "@/components/ReceiptCustomerDepartmentPicker";

type CustomerDTO = {
  id: string;
  name: string;
  shortName?: string | null;
  oib: string | null;
  address: string | null;
  contactPerson: string | null;
  phone: string | null;
};

const WorkOrderCreateBlockContext = createContext<{
  blocked: boolean;
  setBlocked: (blocked: boolean) => void;
} | null>(null);

export function WorkOrderCreateBlockProvider({ children }: { children: React.ReactNode }) {
  const [blocked, setBlocked] = useState(false);
  const value = useMemo(() => ({ blocked, setBlocked }), [blocked]);
  return <WorkOrderCreateBlockContext.Provider value={value}>{children}</WorkOrderCreateBlockContext.Provider>;
}

export function WorkOrderCreateSaveButton({ formId }: { formId: string }) {
  const ctx = useContext(WorkOrderCreateBlockContext);
  return (
    <button className="btn btn-primary px-4" type="submit" form={formId} disabled={Boolean(ctx?.blocked)}>
      Spremi
    </button>
  );
}

export function WorkOrderCreateForm({
  formId,
  children,
}: {
  formId: string;
  children: React.ReactNode;
}) {
  const ctx = useContext(WorkOrderCreateBlockContext);
  return (
    <ReceiptFormClient
      action="/api/work-orders/create"
      formId={formId}
      className="surface p-4"
      submitBlocked={Boolean(ctx?.blocked)}
    >
      {children}
    </ReceiptFormClient>
  );
}

export function WorkOrderCreateCustomerPicker({
  defaultCustomer,
}: {
  defaultCustomer?: CustomerDTO | null;
}) {
  const ctx = useContext(WorkOrderCreateBlockContext);
  return (
    <ReceiptCustomerDepartmentPicker
      defaultCustomer={defaultCustomer}
      inlineCreate
      onBlockingChange={ctx?.setBlocked}
    />
  );
}
