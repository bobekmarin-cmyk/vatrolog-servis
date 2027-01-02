"use client";

import { createContext, useContext, useMemo, useState } from "react";
import ReceiptFormClient from "@/components/ReceiptFormClient";
import ReceiptCustomerDepartmentPicker from "@/components/ReceiptCustomerDepartmentPicker";
import WorkOrderBuildingFields from "@/components/WorkOrderBuildingFields";
import BuildingEntryForm from "@/components/BuildingEntryForm";
import type { CustomerDTO } from "@/lib/registryLookupClient";

const WorkOrderCreateBlockContext = createContext<{
  blocked: boolean;
  setBlocked: (blocked: boolean) => void;
} | null>(null);

export function WorkOrderCreateBlockProvider({ children }: { children: React.ReactNode }) {
  const [blocked, setBlocked] = useState(true);
  const value = useMemo(() => ({ blocked, setBlocked }), [blocked]);
  return <WorkOrderCreateBlockContext.Provider value={value}>{children}</WorkOrderCreateBlockContext.Provider>;
}

export function WorkOrderCreateSaveButton({ formId }: { formId: string }) {
  const ctx = useContext(WorkOrderCreateBlockContext);
  return (
    <button className="btn btn-primary px-4 disabled:cursor-not-allowed disabled:opacity-50" type="submit" form={formId} disabled={Boolean(ctx?.blocked)}>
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
  buildingId,
  duplicatesEnabled = false,
}: {
  defaultCustomer?: CustomerDTO | null;
  buildingId?: string | null;
  duplicatesEnabled?: boolean;
}) {
  const ctx = useContext(WorkOrderCreateBlockContext);
  const [buildingDraft, setBuildingDraft] = useState(false);
  return (
    <div className="space-y-3">
      {buildingDraft ? (
        <BuildingEntryForm
          onCancel={() => {
            setBuildingDraft(false);
            ctx?.setBlocked(true);
          }}
          onBlockingChange={ctx?.setBlocked}
        />
      ) : (
        <ReceiptCustomerDepartmentPicker
          defaultCustomer={defaultCustomer}
          inlineCreate
          buildingSelected={Boolean(buildingId)}
          duplicatesEnabled={duplicatesEnabled}
          onBuilding={() => setBuildingDraft(true)}
          onBlockingChange={ctx?.setBlocked}
        />
      )}
      <WorkOrderBuildingFields buildingId={buildingId} />
    </div>
  );
}
