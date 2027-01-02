import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { customerDisplayName } from "@/lib/customerDisplay";
import { displayManufacturer } from "@/lib/manufacturerDisplay";
import { formatExtinguisherTypeName } from "@/lib/formatExtinguisherType";
import { formatDateDdMmYyyy } from "@/lib/dateFormat";
import { calcValidUntil, formatValidUntilHR } from "@/lib/validity";
import { resolveExtStatus } from "@/lib/extinguisherStatus";
import CustomerExtinguisherTable from "@/components/CustomerExtinguisherTable";
import { listExtinguisherPlacements } from "@/lib/extinguisherOwnership";

export default async function CustomerAnalyticsPage({ params }: { params: Promise<{ customerId: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");

  const { customerId } = await params;

  const customer = await prisma.customer.findFirst({
    where: { id: customerId, companyId: session.companyId },
  });
  if (!customer) notFound();

  const placements = await listExtinguisherPlacements(session.companyId);
  const currentIds = placements
    .filter((row) => row.currentCustomerId === customerId)
    .map((row) => row.extinguisherId);

  const items = currentIds.length
    ? await prisma.workOrderItem.findMany({
        where: {
          companyId: session.companyId,
          extinguisherId: { in: currentIds },
          servicedAt: { not: null },
        },
        orderBy: { servicedAt: "desc" },
        include: {
          extinguisher: { include: { manufacturer: true, type: { include: { agent: true, construction: true } } } },
          workOrder: { select: { id: true, orderNumber: true } },
        },
      })
    : [];

  const extMap = new Map<string, typeof items[number]>();
  for (const item of items) {
    if (!item.extinguisherId) continue;
    if (!extMap.has(item.extinguisherId)) {
      extMap.set(item.extinguisherId, item);
    }
  }

  const uniqueItems = Array.from(extMap.values());

  const now = new Date();
  now.setHours(0, 0, 0, 0);
  const in30 = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
  const in90 = new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000);

  const totalCount = uniqueItems.length;
  let validCount = 0;
  let expiredCount = 0;
  let scrappedCount = 0;
  let due30Count = 0;
  let due90Count = 0;

  type RowData = {
    id: string;
    internalCode: string;
    manufacturer: string;
    typeName: string;
    serial: string;
    year: number;
    labelNumber: string;
    servicedAt: string;
    ppDue: string;
    ppStatus: "valid" | "expired" | "soon" | "none";
    upDue: string;
    upStatus: "valid" | "expired" | "soon" | "none";
    status: "serviced" | "expired" | "scrapped";
    statusLabel: string;
    workOrderId: string;
    orderNumber: string;
  };

  function dueStat(d: Date | null | undefined): "valid" | "expired" | "soon" | "none" {
    if (!d) return "none";
    if (d < now) return "expired";
    if (d < in30) return "soon";
    return "valid";
  }

  const STATUS_LABELS: Record<string, string> = {
    serviced: "Servisiran",
    expired: "Istekao servis",
    scrapped: "Rashodovan",
  };

  const rows: RowData[] = [];
  for (const item of uniqueItems) {
    const ex = item.extinguisher!;
    const isScrapped = ex.status === "SCRAPPED" || !!ex.scrapReason || !!ex.scrappedAt;

    const pp = item.nextPeriodicDue ?? ex.nextPeriodicDue ?? (item.servicedAt ? calcValidUntil(item.servicedAt) : null);
    const up = item.nextInternalDue ?? ex.nextInternalDue;

    if (isScrapped) {
      scrappedCount++;
    } else if (!pp || pp < now) {
      expiredCount++;
    } else {
      validCount++;
      if (pp < in30) due30Count++;
      if (pp < in90) due90Count++;
    }

    const status = resolveExtStatus(isScrapped, !pp || pp < now);

    rows.push({
      id: ex.id,
      internalCode: ex.internalCode,
      manufacturer: displayManufacturer(ex.manufacturer),
      typeName: ex.type ? formatExtinguisherTypeName(ex.type) : "-",
      serial: ex.serialNumber,
      year: ex.productionYear,
      labelNumber: item.labelNumber ?? "-",
      status,
      statusLabel: STATUS_LABELS[status] ?? status,
      servicedAt: formatDateDdMmYyyy(item.servicedAt) ?? "-",
      ppDue: formatValidUntilHR(pp),
      ppStatus: dueStat(pp),
      upDue: formatValidUntilHR(up),
      upStatus: dueStat(up),
      workOrderId: item.workOrder.id,
      orderNumber: item.workOrder.orderNumber,
    });
  }

  rows.sort((a, b) => {
    const statusOrder = { scrapped: 9, expired: 0, soon: 1, none: 2, valid: 3 };
    if (a.status === "scrapped" && b.status !== "scrapped") return 1;
    if (b.status === "scrapped" && a.status !== "scrapped") return -1;
    return (statusOrder[a.ppStatus] ?? 9) - (statusOrder[b.ppStatus] ?? 9);
  });

  const expiringRows = rows.filter(
    (r) =>
      r.status !== "scrapped" &&
      (r.ppStatus === "expired" || r.ppStatus === "soon" || r.upStatus === "expired" || r.upStatus === "soon"),
  );

  return (
    <main className="max-w-6xl space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-[#1d1d1f]">{customerDisplayName(customer)}</h1>
          <p className="text-sm text-[#55565c]">
            Analitika aparata po aktualnoj lokaciji. Broj servisa ostaje na kupcu naloga.
          </p>
        </div>
        <div className="flex gap-2">
          <Link className="btn btn-outline px-4" href={`/customers/${customerId}`}>Uredi kupca</Link>
          <Link className="btn btn-outline px-4" href="/customers">← Kupci</Link>
        </div>
      </div>

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <div className="surface p-4">
          <div className="text-xs text-[#55565c]">Ukupno aparata</div>
          <div className="text-2xl font-semibold tabular-nums text-[#1d1d1f]">{totalCount}</div>
        </div>
        <div className="surface p-4">
          <div className="text-xs text-[#55565c]">Ispravan servis</div>
          <div className="text-2xl font-semibold tabular-nums text-emerald-700">{validCount}</div>
        </div>
        <div className="surface p-4">
          <div className="text-xs text-[#55565c]">Istekao servis</div>
          <div className={`text-2xl font-semibold tabular-nums ${expiredCount > 0 ? "text-amber-800" : "text-[#1d1d1f]"}`}>
            {expiredCount}
          </div>
        </div>
        <div className="surface p-4">
          <div className="text-xs text-[#55565c]">Rashodovano</div>
          <div className="text-2xl font-semibold tabular-nums text-[#1d1d1f]">{scrappedCount}</div>
        </div>
        <div className="surface p-4">
          <div className="text-xs text-[#55565c]">Dospijeva (30d)</div>
          <div className={`text-2xl font-semibold tabular-nums ${due30Count > 0 ? "text-amber-800" : "text-[#1d1d1f]"}`}>
            {due30Count}
          </div>
        </div>
        <div className="surface p-4">
          <div className="text-xs text-[#55565c]">Dospijeva (90d)</div>
          <div className={`text-2xl font-semibold tabular-nums ${due90Count > 0 ? "text-amber-800" : "text-[#1d1d1f]"}`}>
            {due90Count}
          </div>
        </div>
      </section>

      <section className="surface">
        <div className="surface-header pb-3">
          <div>
            <h2 className="text-sm font-semibold text-[#1d1d1f]">Rokovi koji ističu</h2>
            <p className="text-xs text-[#55565c]">
              PP ili UP rok istekao ili dospijeva u 30 dana. Brojke dolaze iz istih redaka kao tablica aparata.
            </p>
          </div>
        </div>
        <div className="h-px bg-[#dadadd]" />
        {expiringRows.length === 0 ? (
          <p className="px-4 py-6 text-sm text-[#55565c]">Nema aparata s rokom koji ističe u sljedećih 30 dana.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#dadadd] text-left text-xs font-medium uppercase text-[#55565c]">
                  <th className="px-4 py-2">Interni kod</th>
                  <th className="px-4 py-2">PP rok</th>
                  <th className="px-4 py-2">UP rok</th>
                  <th className="px-4 py-2">Nalog</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#dadadd]">
                {expiringRows.map((r) => (
                  <tr key={r.id} className="hover:bg-[#f6f6f5]">
                    <td className="px-4 py-2 font-mono text-xs font-medium">{r.internalCode}</td>
                    <td className="px-4 py-2 whitespace-nowrap">
                      <DueMark status={r.ppStatus} date={r.ppDue} />
                    </td>
                    <td className="px-4 py-2 whitespace-nowrap">
                      <DueMark status={r.upStatus} date={r.upDue} />
                    </td>
                    <td className="px-4 py-2">
                      <Link href={`/work-orders/${r.workOrderId}`} className="text-xs text-[#b41238] hover:underline">
                        {r.orderNumber}
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <CustomerExtinguisherTable rows={rows} />
    </main>
  );
}

function DueMark({
  status,
  date,
}: {
  status: "valid" | "expired" | "soon" | "none";
  date: string;
}) {
  const tone =
    status === "expired"
      ? "text-[#b41238]"
      : status === "soon"
        ? "text-amber-800"
        : "text-[#55565c]";
  const label =
    status === "expired" ? "Istekao" : status === "soon" ? "Uskoro" : status === "none" ? "Nema" : "Vrijedi";
  return (
    <span className={`text-xs font-medium ${tone}`}>
      {label}
      <span className="ml-1 font-normal text-[#55565c]">{date}</span>
    </span>
  );
}
