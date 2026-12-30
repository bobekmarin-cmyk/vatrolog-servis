"use client";

import InternalInspectionSection from "@/components/InternalInspectionSection";
import ServiceFormWithScrap from "@/components/ServiceFormWithScrap";
import ServicerPickerGrid from "@/components/ServicerPickerGrid";
import WorkOrderCustomServicesPicker from "@/components/WorkOrderCustomServicesPicker";
import WorkOrderPartsPicker from "@/components/WorkOrderPartsPicker";
import { useCallback, type RefObject } from "react";
import { fetchServiceFormCatalog, fetchServiceFormStock } from "@/lib/serviceFormCatalogClient";
import type { ServiceFormPayload } from "@/lib/serviceFormData";
import { useServiceScrapMode } from "@/components/ServiceScrapModeContext";

function InfoDot({ text }: { text: string }) {
  return (
    <button
      type="button"
      className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-[#dadadd] bg-[#f6f6f5] text-[10px] font-bold leading-none text-[#55565c] hover:bg-[#f6f6f5]"
      title={text}
      aria-label={text}
    >
      i
    </button>
  );
}

/** Polja moraju biti unutar ServiceFormWithScrap da vide način rashoda. */
function ServiceDrawerFields({
  data,
  focusRef,
}: {
  data: ServiceFormPayload;
  focusRef?: RefObject<HTMLInputElement | null>;
}) {
  const scrapMode = useServiceScrapMode();

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:items-start md:gap-5">
      <div className="flex min-w-0 flex-col gap-3">
        <div className={scrapMode ? "opacity-55" : undefined}>
          <label className="label flex flex-wrap items-center gap-1.5" htmlFor="labelNumber">
            <span>Broj naljepnice</span>
            <InfoDot text="Naljepnica mora biti jedinstvena kroz cijelu bazu." />
          </label>
          <input
            id="labelNumber"
            name="labelNumber"
            ref={focusRef}
            className="input font-mono"
            defaultValue={data.labelNumber}
            required={!scrapMode}
            disabled={scrapMode}
            autoComplete="off"
          />
        </div>
        <div>
          <label className="label flex flex-wrap items-center gap-1.5">
            <span>Lokacija</span>
            <InfoDot text="Opcionalna lokacija ili napomena koja se zapisuje na upisniku." />
          </label>
          <input
            name="serviceLocationText"
            className="input"
            defaultValue={data.serviceLocationText}
            autoComplete="off"
          />
        </div>
      </div>

      <div className="min-w-0">
        <label className="label flex flex-wrap items-center gap-1.5">
          <span>Serviser</span>
          <InfoDot text="Odaberi servisera koji je prijavljen za današnji dan. Neaktivni serviseri su zasivljeni." />
        </label>
        <ServicerPickerGrid
          servicers={data.servicers}
          initialServicerId={data.initialServicerId}
          staleServicerHint={data.staleServicerHint}
          compact
        />
      </div>
    </div>
  );
}

/**
 * Forma „Servisiraj aparat” unutar drawera naloga — kompaktan layout
 * (naljepnica / serviser / lokacija u jednom redu) da se manje skrola.
 */
export default function ServiceDrawerForm({
  data,
  formId,
  focusRef,
  onSuccess,
  onCancel,
  onSubmittingChange,
  onScrapModeChange,
}: {
  data: ServiceFormPayload;
  formId: string;
  focusRef?: RefObject<HTMLInputElement | null>;
  onSuccess: () => void;
  onCancel: () => void;
  onSubmittingChange: (submitting: boolean) => void;
  onScrapModeChange: (scrap: boolean) => void;
}) {
  const { orderId, itemId, catalogKey } = data;

  const loadParts = useCallback(
    async () => (await fetchServiceFormCatalog({ orderId, itemId, catalogKey })).parts,
    [orderId, itemId, catalogKey],
  );
  const loadStock = useCallback(
    async () => fetchServiceFormStock({ orderId, itemId }),
    [orderId, itemId],
  );
  const loadCustomServices = useCallback(
    async () => (await fetchServiceFormCatalog({ orderId, itemId, catalogKey })).customServices,
    [orderId, itemId, catalogKey],
  );

  return (
    <ServiceFormWithScrap
      embedded
      formId={formId}
      onSuccess={onSuccess}
      onCancel={onCancel}
      onSubmittingChange={onSubmittingChange}
      onScrapModeChange={onScrapModeChange}
      action={`/api/work-orders/${data.orderId}/items/${data.itemId}/service`}
      resetAction={`/api/work-orders/${data.orderId}/items/${data.itemId}/reset`}
      canReset={data.canReset}
      workOrderId={data.orderId}
      extinguisherSummaryLeft={
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="font-mono text-xl font-bold tracking-tight text-[#1d1d1f] sm:text-2xl">
              {data.serialNumber}/{data.productionYear}
            </div>
            <div className="mt-0.5 text-sm text-[#1d1d1f]">
              <span className="font-bold text-[#1d1d1f]">{data.typeLabel}</span>
              <span className="text-[#55565c]"> · </span>
              <span className="text-[#55565c]">{data.manufacturerName}</span>
            </div>
          </div>
          <a
            className="btn btn-outline px-3 py-1 text-xs"
            href={`/extinguishers/${data.extinguisherId}/qr-label`}
            target="_blank"
            rel="noreferrer"
          >
            Ispiši QR naljepnicu
          </a>
        </div>
      }
      servicerLocationLeft={<ServiceDrawerFields data={data} focusRef={focusRef} />}
      internalInspectionLeft={
        <InternalInspectionSection
          compact
          agentCode={data.internalInspection.agentCode}
          manufacturerName={data.internalInspection.manufacturerName}
          productionYear={data.internalInspection.productionYear}
          serviceYear={data.internalInspection.serviceYear}
          existingNextInternalYear={data.internalInspection.existingNextInternalYear}
          defaultInternalDone={data.internalInspection.defaultInternalDone}
          intervalYears={data.internalInspection.intervalYears}
          ruleLabel={data.internalInspection.ruleLabel}
          computedFirstUpYear={data.internalInspection.computedFirstUpYear}
          computedNextIfDone={data.internalInspection.computedNextIfDone}
        />
      }
      rightContent={
        <>
          <WorkOrderPartsPicker
            kind={data.typeLabel}
            seedParts={data.seedParts}
            initialSelected={data.initialSelectedParts}
            loadCatalog={loadParts}
            loadStock={loadStock}
          />
          <div>
            <WorkOrderCustomServicesPicker
              seedServices={data.seedCustomServices}
              initialSelectedIds={data.initialSelectedCustomServiceIds}
              loadCatalog={loadCustomServices}
            />
          </div>
        </>
      }
    />
  );
}
