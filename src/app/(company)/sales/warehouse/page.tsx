import { getSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { Warehouse } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function SalesWarehousePage() {
  const session = await getSession();
  if (!session) redirect("/login");

  return (
    <main className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Skladište prodaje</h1>
      </div>

      <section className="surface">
        <div className="surface-body space-y-3 p-8 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-md border border-[#dadadd] text-[#55565c]">
            <Warehouse size={22} strokeWidth={1.75} aria-hidden />
          </div>
          <h2 className="text-xl font-semibold">Modul u izradi</h2>
          <p className="mx-auto max-w-xl text-sm text-[#55565c]">
            Skladište robe za prodaju (odvojeno od servisnog skladišta) dolazi u jednoj od idućih verzija.
            Planirano: vlastiti šifrarnik robe, stanja, minimalne količine i automatsko umanjenje kod
            zatvaranja prodajnog naloga.
          </p>
          <p className="text-xs text-[#55565c]">
            Ako želite da ovaj modul postane prioritet, javite nam.
          </p>
        </div>
      </section>
    </main>
  );
}
