import { getSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { ShoppingCart } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function SalesOrdersPage() {
  const session = await getSession();
  if (!session) redirect("/login");

  return (
    <main className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Prodajni nalozi</h1>
      </div>

      <section className="surface">
        <div className="surface-body space-y-3 p-8 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-md border border-[#dadadd] text-[#55565c]">
            <ShoppingCart size={22} strokeWidth={1.75} aria-hidden />
          </div>
          <h2 className="text-xl font-semibold">Modul u izradi</h2>
          <p className="mx-auto max-w-xl text-sm text-[#55565c]">
            Prodajni nalozi dolaze u jednoj od idućih verzija. Planirano: unos naloga, stavke, automatsko
            povezivanje sa skladištem prodaje i PDF ispis.
          </p>
          <p className="text-xs text-[#55565c]">
            Ako želite da ovaj modul postane prioritet, javite nam.
          </p>
        </div>
      </section>
    </main>
  );
}
