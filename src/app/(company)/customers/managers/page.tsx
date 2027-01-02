import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { listBuildingManagers } from "@/lib/buildings";
import { customerOibLabel } from "@/lib/customerIdentity";
import EmptyState from "@/components/EmptyState";
import { Building2 } from "lucide-react";

export default async function BuildingManagersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");
  const { q } = await searchParams;
  const query = (q ?? "").trim();
  const managers = await listBuildingManagers(session.companyId, query);

  return (
    <main className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-[#1d1d1f]">Upravitelji zgrada</h1>
          <p className="mt-1 text-sm text-[#55565c]">Upravitelj je kupac naloga. Zgrada je servisna lokacija.</p>
        </div>
        <Link className="btn btn-outline px-4" href="/customers">
          Kupci
        </Link>
      </div>

      <form className="flex flex-wrap items-center justify-end gap-2" method="get">
        <input
          name="q"
          className="input h-9 w-[220px] sm:w-[280px]"
          defaultValue={query}
          placeholder="Naziv ili OIB upravitelja"
          autoComplete="off"
        />
        <button type="submit" className="btn btn-primary h-9 px-3">
          Traži
        </button>
      </form>

      <section className="surface">
        <div className="surface-header">
          <h2 className="h1">Novi upravitelj</h2>
        </div>
        <form className="surface-body grid grid-cols-1 gap-3 sm:grid-cols-4" action="/api/building-managers" method="post">
          <div>
            <label className="label">Naziv</label>
            <input name="name" className="input" required />
          </div>
          <div>
            <label className="label">Kategorija</label>
            <select name="category" className="select" defaultValue="MANAGER">
              <option value="MANAGER">Upravitelj</option>
              <option value="COMPANY">Tvrtka</option>
              <option value="CRAFT">Obrt</option>
              <option value="PUBLIC">Javni sektor</option>
              <option value="ASSOCIATION">Udruga</option>
              <option value="OTHER">Ostalo</option>
            </select>
          </div>
          <div>
            <label className="label">OIB (kasnije)</label>
            <input name="oib" className="input" inputMode="numeric" />
          </div>
          <div className="flex items-end">
            <button className="btn btn-primary px-4" type="submit">
              Spremi upravitelja
            </button>
          </div>
        </form>
      </section>

      <section className="surface overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-[#f6f6f5]">
            <tr className="text-left">
              <th className="px-2 py-2">Naziv</th>
              <th className="px-2 py-2">OIB</th>
              <th className="px-2 py-2">Mjesto</th>
              <th className="px-2 py-2">Zgrade</th>
              <th className="px-2 py-2 text-right">Akcija</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {managers.map((manager) => (
              <tr key={manager.customerId} className="hover:bg-[#f6f6f5]">
                <td className="px-2 py-2 font-medium">{manager.shortName ?? manager.name}</td>
                <td className="px-2 py-2 font-mono">{customerOibLabel(manager.oib)}</td>
                <td className="px-2 py-2">{manager.city ?? "—"}</td>
                <td className="px-2 py-2">{manager.buildingCount}</td>
                <td className="px-2 py-2 text-right">
                  <Link className="text-[#b41238] hover:underline" href={`/customers/managers/${manager.customerId}`}>
                    Detalj
                  </Link>
                </td>
              </tr>
            ))}
            {managers.length === 0 ? (
              <tr>
                <td className="p-0" colSpan={5}>
                  <EmptyState
                    icon={Building2}
                    title="Nema upravitelja."
                    description="Dodajte upravitelja s nazivom i kategorijom. Adresa i OIB mogu kasnije."
                  />
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </section>
    </main>
  );
}
