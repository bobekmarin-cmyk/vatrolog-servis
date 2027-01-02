import Link from "next/link";
import { Minus, Plus } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import WorkOrderLocationDeliveryPicker from "@/components/WorkOrderLocationDeliveryPicker";
import WorkOrderOptionalHeaderFields from "@/components/WorkOrderOptionalHeaderFields";
import ReceiptDatesFields from "@/components/ReceiptDatesFields";
import ReceiptQuantityField from "@/components/ReceiptQuantityField";
import {
  WorkOrderCreateBlockProvider,
  WorkOrderCreateCustomerPicker,
  WorkOrderCreateForm,
  WorkOrderCreateSaveButton,
} from "@/components/WorkOrderCreateBlock";
import WorkOrderDraftKeeper from "@/components/WorkOrderDraftKeeper";
import { customerOibDuplicatesEnabled } from "@/lib/customerOibUniqueness";
import { readCompanyDesiredCompletionWorkingDays } from "@/lib/companyDesiredCompletionSettings";

function toInputDate(d: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}.`;
}

export default async function NewWorkOrderPage({
  searchParams,
}: {
  searchParams: Promise<{ customerId?: string; created?: string; buildingId?: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");

  const sp = await searchParams;
  const preselectId = (sp.customerId ?? "").trim();
  const buildingId = (sp.buildingId ?? "").trim();
  const justCreated = sp.created === "1";
  const duplicatesEnabled = await customerOibDuplicatesEnabled();

  let defaultCustomer:
    | {
        id: string;
        name: string;
        shortName: string | null;
        oib: string | null;
        address: string | null;
        contactPerson: string | null;
        phone: string | null;
      }
    | null = null;

  let resolvedCustomerId = preselectId;
  if (!resolvedCustomerId && buildingId) {
    const management = await prisma.buildingManagement.findFirst({
      where: { buildingId, companyId: session.companyId, endedAt: null, building: { deletedAt: null } },
      select: { managerCustomerId: true },
    });
    if (management) resolvedCustomerId = management.managerCustomerId;
  }

  if (resolvedCustomerId) {
    const c = await prisma.customer.findFirst({
      where: { id: resolvedCustomerId, companyId: session.companyId, deletedAt: null },
      select: {
        id: true,
        name: true,
        shortName: true,
        oib: true,
        address: true,
        contactPerson: true,
        phone: true,
      },
    });
    if (c) defaultCustomer = c;
  }

  const locations = await prisma.companyServiceLocation.findMany({
    where: {
      companyId: session.companyId,
      active: true,
      accounts: { some: { role: "WORKSHOP", active: true } },
    },
    orderBy: [{ kind: "asc" }, { ordinal: "asc" }],
    select: { id: true, kind: true, label: true },
  });

  const pickerLocations = locations.map((l) => ({
    id: l.id,
    kind: l.kind as "STATIONARY" | "VEHICLE",
    label: l.label,
  }));

  const isAdmin = session.role === "ADMIN";
  let initialLocationId = pickerLocations[0]?.id ?? "";
  if (!isAdmin && session.serviceLocationId) {
    if (pickerLocations.some((l) => l.id === session.serviceLocationId)) {
      initialLocationId = session.serviceLocationId;
    }
  }

  const workshopLocationMissing =
    session.role === "WORKSHOP" &&
    !!session.serviceLocationId &&
    !pickerLocations.some((l) => l.id === session.serviceLocationId);

  const defaultReceivedAt = toInputDate(new Date());
  const formId = "work-order-form";
  const desiredCompletionWorkingDays = await readCompanyDesiredCompletionWorkingDays(session.companyId);

  return (
    <WorkOrderCreateBlockProvider>
    <WorkOrderDraftKeeper
      formId={formId}
      accountUserId={session.accountUserId}
      companyId={session.companyId}
    />
    <main className="max-w-none space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Novi radni nalog</h1>
          <p className="mt-1 text-sm text-[#55565c]">
            Kreiraj nalog s kupcem i brojem aparata. Stavke se popunjavaju na detalju naloga.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <WorkOrderCreateSaveButton formId={formId} />
          <Link className="btn btn-outline px-4" href="/work-orders">
            Odustani
          </Link>
        </div>
      </div>

      {workshopLocationMissing ? (
        <div className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">
          Vaša servisna lokacija nije u aktivnoj listi (vjerojatno deaktivirana). Kontaktirajte
          podršku — bez toga radni nalozi za vašu lokaciju nisu dostupni.
        </div>
      ) : null}

      {justCreated && defaultCustomer ? (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          Kupac <strong>{defaultCustomer.shortName || defaultCustomer.name}</strong> je uspješno
          kreiran i automatski odabran. Potvrdi kupca za ovaj radni nalog.
        </div>
      ) : null}

      <WorkOrderCreateForm formId={formId}>
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-1">
            <div className="rounded-md bg-[#f6f6f5] px-3 py-2">
              <div className="table-muted">Broj naloga</div>
              <div className="table-strong">Generira se nakon spremanja</div>
            </div>

            <div className="rounded-md border border-[#dadadd] bg-[#fff2f4] p-3">
              <WorkOrderCreateCustomerPicker defaultCustomer={defaultCustomer} buildingId={buildingId || null} duplicatesEnabled={duplicatesEnabled} />
            </div>
          </div>

          <section aria-labelledby="intake-heading" className="@container min-w-0 space-y-4 lg:col-span-2">
            <h2 id="intake-heading" className="text-base font-semibold">Podaci o zaprimanju</h2>
            <div className="grid gap-4 @min-[36rem]:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_11.5rem]">
              <ReceiptDatesFields
                defaultReceivedAt={defaultReceivedAt}
                workingDays={desiredCompletionWorkingDays}
              />
              <ReceiptQuantityField defaultValue={1} min={0} prominent />
            </div>
            <WorkOrderLocationDeliveryPicker
              locations={pickerLocations}
              sessionLocationId={
                session.role === "ADMIN" ? null : session.serviceLocationId ?? null
              }
              isAdmin={isAdmin}
              initialLocationId={initialLocationId}
              initialDeliveryMode={null}
            />
            <details className="group border-t border-(--line) pt-2">
              <summary className="flex min-h-10 w-fit cursor-pointer items-center gap-1.5 rounded-md text-sm font-medium text-(--brand) hover:underline [&::-webkit-details-marker]:hidden">
                <Plus size={16} aria-hidden className="group-open:hidden" />
                <Minus size={16} aria-hidden className="hidden group-open:block" />
                <span className="group-open:hidden">
                  <span className="group-has-[textarea:not(:placeholder-shown)]:hidden">Dodaj</span>
                  <span className="hidden group-has-[textarea:not(:placeholder-shown)]:inline">Prikaži</span>
                  {" "}napomenu
                </span>
                <span className="hidden group-open:inline">Sakrij napomenu</span>
              </summary>
              <textarea name="note" aria-label="Napomena" placeholder="Napomena" className="textarea block" rows={3} />
            </details>
            <WorkOrderOptionalHeaderFields collapsible />
          </section>
        </div>
      </WorkOrderCreateForm>
    </main>
    </WorkOrderCreateBlockProvider>
  );
}
