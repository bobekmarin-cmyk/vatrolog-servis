import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getBuildingManagerDetail, listBuildingManagers } from "@/lib/buildings";
import { isBuildingError } from "@/lib/buildingErrors";
import { customerOibLabel } from "@/lib/customerIdentity";
import { countActiveExtinguishersForCustomer } from "@/lib/extinguisherOwnership";
import { formatDateDdMmYyyy } from "@/lib/dateFormat";
import BuildingTransferForm from "@/components/BuildingTransferForm";

export default async function BuildingManagerDetailPage({
  params,
}: {
  params: Promise<{ customerId: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");
  const { customerId } = await params;

  const foreign = await prisma.customer.findFirst({
    where: { id: customerId },
    select: { companyId: true },
  });
  if (!foreign) notFound();
  if (foreign.companyId !== session.companyId) notFound();

  let detail;
  try {
    detail = await getBuildingManagerDetail(session.companyId, customerId);
  } catch (error) {
    if (isBuildingError(error) && error.status === 404) notFound();
    throw error;
  }

  const activeExtinguisherCount = await countActiveExtinguishersForCustomer(session.companyId, customerId);
  const otherManagers = (await listBuildingManagers(session.companyId)).filter((row) => row.customerId !== customerId);
  const customer = detail.profile.customer;
  const historicalServiceCount = await prisma.workOrder.count({
    where: { companyId: session.companyId, customerId },
  });

  return (
    <main className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{customer.shortName ?? customer.name}</h1>
          <p className="mt-1 text-sm text-[#55565c]">
            OIB: <span className="font-mono">{customerOibLabel(customer.oib)}</span>
            {" · "}
            E-mail: {customer.email || "—"}
          </p>
        </div>
        <div className="flex gap-2">
          <Link className="btn btn-outline px-4" href={`/customers/${customerId}`}>
            Kartica kupca
          </Link>
          <Link className="btn btn-outline px-4" href="/customers/managers">
            Upravitelji
          </Link>
        </div>
      </div>

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="surface p-4">
          <div className="text-xs text-[#55565c]">Zgrade</div>
          <div className="text-2xl font-semibold tabular-nums">{detail.active.length}</div>
        </div>
        <div className="surface p-4">
          <div className="text-xs text-[#55565c]">Aktivni aparati</div>
          <div className="text-2xl font-semibold tabular-nums">{activeExtinguisherCount}</div>
        </div>
        <div className="surface p-4">
          <div className="text-xs text-[#55565c]">Nalozi upravitelja</div>
          <div className="text-2xl font-semibold tabular-nums">{historicalServiceCount}</div>
        </div>
      </section>

      <section className="surface">
        <div className="surface-header">
          <h2 className="h1">Nova zgrada</h2>
        </div>
        <form className="surface-body grid grid-cols-1 gap-3 sm:grid-cols-4" action="/api/buildings" method="post">
          <input type="hidden" name="managerCustomerId" value={customerId} />
          <div>
            <label className="label">Naziv zgrade</label>
            <input name="buildingName" className="input" required />
          </div>
          <div>
            <label className="label">Adresa</label>
            <input name="buildingStreet" className="input" />
          </div>
          <div>
            <label className="label">OIB zgrade</label>
            <input name="buildingOib" className="input" />
          </div>
          <div className="flex items-end">
            <button className="btn btn-primary px-4" type="submit">
              Dodaj zgradu
            </button>
          </div>
        </form>
      </section>

      <section className="surface overflow-x-auto">
        <div className="surface-header">
          <h2 className="h1">Zgrade</h2>
        </div>
        <table className="w-full text-sm">
          <thead className="bg-[#f6f6f5] text-left text-xs">
            <tr>
              <th className="px-3 py-2">Naziv</th>
              <th className="px-3 py-2">Adresa</th>
              <th className="px-3 py-2">OIB zgrade</th>
              <th className="px-3 py-2">Nalog</th>
              <th className="px-3 py-2">Prijenos</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {detail.active.map((row) => (
              <tr key={row.building.id}>
                <td className="px-3 py-2 font-medium">{row.building.name}</td>
                <td className="px-3 py-2">{row.building.address ?? "—"}</td>
                <td className="px-3 py-2 font-mono">{customerOibLabel(row.building.oib)}</td>
                <td className="px-3 py-2">
                  <Link
                    className="text-[#b41238] hover:underline"
                    href={`/work-orders/new?customerId=${customerId}&buildingId=${row.building.id}`}
                  >
                    Novi nalog
                  </Link>
                </td>
                <td className="px-3 py-2">
                  <BuildingTransferForm
                    buildingId={row.building.id}
                    managers={otherManagers.map((manager) => ({
                      customerId: manager.customerId,
                      name: manager.shortName ?? manager.name,
                    }))}
                  />
                </td>
              </tr>
            ))}
            {detail.active.length === 0 ? (
              <tr>
                <td className="px-3 py-6 text-[#55565c]" colSpan={5}>
                  Nema aktivnih zgrada.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </section>

      <section className="surface overflow-x-auto">
        <div className="surface-header">
          <h2 className="h1">Povijest upravljanja i nalozi</h2>
        </div>
        <table className="w-full text-sm">
          <thead className="bg-[#f6f6f5] text-left text-xs">
            <tr>
              <th className="px-3 py-2">Zgrada</th>
              <th className="px-3 py-2">Od</th>
              <th className="px-3 py-2">Do</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {detail.history.map((row) => (
              <tr key={row.id}>
                <td className="px-3 py-2">{row.building.name}</td>
                <td className="px-3 py-2">{formatDateDdMmYyyy(row.startedAt)}</td>
                <td className="px-3 py-2">{row.endedAt ? formatDateDdMmYyyy(row.endedAt) : "aktivno"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="h-px bg-[#dadadd]" />
        <table className="w-full text-sm">
          <thead className="bg-[#f6f6f5] text-left text-xs">
            <tr>
              <th className="px-3 py-2">Nalog</th>
              <th className="px-3 py-2">Zgrada</th>
              <th className="px-3 py-2">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {detail.workOrders.map((order) => (
              <tr key={order.id}>
                <td className="px-3 py-2">
                  <Link className="text-[#b41238] hover:underline" href={`/work-orders/${order.id}`}>
                    {order.orderNumber}
                  </Link>
                </td>
                <td className="px-3 py-2">{order.building?.name ?? "—"}</td>
                <td className="px-3 py-2">{order.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </main>
  );
}
