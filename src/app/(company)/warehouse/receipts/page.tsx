import { getSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import Link from "next/link";
import { formatDateDdMmYyyy } from "@/lib/dateFormat";

export const dynamic = "force-dynamic";

export default async function ReceiptsListPage() {
  const session = await getSession();
  if (!session) redirect("/login");

  const receipts = await prisma.stockReceipt.findMany({
    where: { companyId: session.companyId },
    orderBy: { receiptDate: "desc" },
    include: {
      _count: { select: { items: true } },
      items: { select: { quantity: true } },
      createdBy: { select: { username: true, email: true } },
    },
    take: 200,
  });

  return (
    <main className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-xs uppercase tracking-wide text-[#55565c]">
            <Link href="/warehouse/parts" className="hover:underline">
              Skladište dijelova
            </Link>{" "}
            / Primke
          </div>
          <h1 className="text-2xl font-semibold">Skladišne primke</h1>
          <p className="mt-1 text-sm text-[#55565c]">
            Popis svih ulaznih dokumenata. Svaka primka povećava stanje dijelova navedenih u stavkama.
          </p>
        </div>
        <Link href="/warehouse/receipts/new" className="btn btn-primary h-10">
          + Nova primka
        </Link>
      </div>

      <section className="overflow-x-auto rounded-md border border-[#dadadd] bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-[#f6f6f5] text-left">
              <tr>
                <th className="px-3 py-2">Broj</th>
                <th className="px-3 py-2">Datum</th>
                <th className="px-3 py-2">Dobavljač</th>
                <th className="px-3 py-2">Referenca</th>
                <th className="px-3 py-2 text-right">Stavki</th>
                <th className="px-3 py-2 text-right">Ukupno kom.</th>
                <th className="px-3 py-2">Unio</th>
                <th className="px-3 py-2 text-right">Detalj</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {receipts.map((r) => {
                const totalQty = r.items.reduce((s, i) => s + i.quantity, 0);
                return (
                  <tr key={r.id} className="hover:bg-[#f6f6f5]">
                    <td className="px-3 py-2 font-mono text-xs">{r.number}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{formatDateDdMmYyyy(r.receiptDate)}</td>
                    <td className="px-3 py-2">{r.supplierName}</td>
                    <td className="px-3 py-2 text-[#55565c]">{r.reference ?? "—"}</td>
                    <td className="px-3 py-2 text-right">{r._count.items}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{totalQty}</td>
                    <td className="px-3 py-2 text-[#55565c]">
                      {r.createdBy?.username ?? r.createdBy?.email ?? "—"}
                    </td>
                    <td className="px-3 py-2 text-right">
                      <Link
                        href={`/warehouse/receipts/${r.id}`}
                        className="text-xs font-medium text-[#1d1d1f] hover:underline"
                      >
                        Otvori →
                      </Link>
                    </td>
                  </tr>
                );
              })}
              {receipts.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-3 py-10 text-center text-[#55565c]">
                    Još nema primki. Kliknite <strong>Nova primka</strong> da unesete prvu.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
