import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { loadWorkOrderParty } from "@/lib/workOrderParty";
import WorkOrderCompleteForm from "@/components/WorkOrderCompleteForm";

export default async function WorkOrderCompletePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");
  const { id } = await params;
  const order = await loadWorkOrderParty(prisma, session.companyId, id);
  if (!order) notFound();
  if (order.status === "LOCKED") redirect(`/work-orders/${id}`);

  const manager = order.management?.manager ?? order.customer;

  return (
    <main className="mx-auto max-w-2xl space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Dopuni podatke</h1>
          <p className="mt-1 text-sm text-[#55565c]">
            Nalog {order.orderNumber}. Spremanje vraća na isti nalog.
          </p>
        </div>
        <Link className="btn btn-outline px-4" href={`/work-orders/${id}`}>
          Natrag na nalog
        </Link>
      </div>
      <WorkOrderCompleteForm
        orderId={order.id}
        invoiceTo={order.invoiceTo}
        building={
          order.building
            ? {
                name: order.building.name,
                street: order.building.street,
                postalCode: order.building.postalCode,
                city: order.building.city,
                oib: order.building.oib,
                representativeName: order.building.representativeName,
                representativePhone: order.building.representativePhone,
                representativeEmail: order.building.representativeEmail,
              }
            : null
        }
        manager={{
          name: manager.name,
          street: manager.street,
          postalCode: manager.postalCode,
          city: manager.city,
          oib: manager.oib,
          email: manager.email,
        }}
      />
    </main>
  );
}
