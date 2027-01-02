import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import Pagination from "@/components/Pagination";
import EmptyState from "@/components/EmptyState";
import { Building2, Search, X } from "lucide-react";
import { Suspense } from "react";
import CustomersManagerHost, { ManagerSettingsButton } from "@/components/CustomersManagerHost";
import { customerAddressLabel, customerOibLabel, presentOib } from "@/lib/customerIdentity";
import {
  CUSTOMER_CATEGORIES,
  customerCategoryBadgeClass,
  customerCategoryLabel,
  parseCustomerCategory,
} from "@/lib/customerCategory";

const PAGE_SIZE = 100;

export default async function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<{ created?: string; q?: string; page?: string; category?: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");
  const { created, q, page: pageStr, category: categoryRaw } = await searchParams;
  const query = (q ?? "").trim();
  const categoryFilter = String(categoryRaw ?? "").trim();
  const parsedCategory = parseCustomerCategory(categoryFilter);
  const reviewOnly = categoryFilter === "REVIEW";
  const pageNum = Math.max(1, Number.parseInt(pageStr ?? "1", 10) || 1);

  if (categoryFilter.toUpperCase() === "BUILDING") {
    const buildingWhere = {
      companyId: session.companyId,
      deletedAt: null,
      ...(query
        ? {
            OR: [
              { name: { contains: query, mode: "insensitive" as const } },
              { address: { contains: query, mode: "insensitive" as const } },
              { city: { contains: query, mode: "insensitive" as const } },
              { oib: { contains: query } },
              {
                managements: {
                  some: {
                    endedAt: null,
                    manager: {
                      OR: [
                        { name: { contains: query, mode: "insensitive" as const } },
                        { oib: { contains: query } },
                      ],
                    },
                  },
                },
              },
            ],
          }
        : {}),
    };
    const [buildingTotal, buildings] = await Promise.all([
      prisma.building.count({ where: buildingWhere }),
      prisma.building.findMany({
        where: buildingWhere,
        orderBy: { name: "asc" },
        skip: (pageNum - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
        include: {
          managements: {
            where: { endedAt: null },
            take: 1,
            include: { manager: { select: { id: true, name: true, shortName: true, oib: true } } },
          },
        },
      }),
    ]);

    return (
      <main className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-semibold text-[#1d1d1f]">Kupci</h1>
          <Suspense fallback={null}>
            <CustomersManagerHost />
          </Suspense>
        </div>
        <form className="flex flex-wrap items-center justify-end gap-2" method="get">
          <input type="hidden" name="category" value="BUILDING" />
          <input
            name="q"
            className="input h-9 w-[220px] sm:w-[280px] lg:w-[340px]"
            defaultValue={query}
            placeholder="Pretraži zgrade ili upravitelja..."
            autoComplete="off"
          />
          <button type="submit" className="btn btn-primary h-9 px-3">Traži</button>
          <Link href="/customers" className="btn btn-outline h-9 px-3">Svi kupci</Link>
        </form>
        <p className="text-sm text-[#55565c]">
          Filtar Stambena zgrada prikazuje lokacije. Zgrade se ne broje kao dodatni kupci.
        </p>
        <section className="surface">
          <Pagination
            basePath="/customers"
            params={{ q: query, category: "BUILDING" }}
            page={pageNum}
            pageSize={PAGE_SIZE}
            total={buildingTotal}
          />
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#f6f6f5]">
                <tr className="text-left">
                  <th className="px-2 py-2">Zgrada</th>
                  <th className="px-2 py-2">OIB zgrade</th>
                  <th className="px-2 py-2">Adresa</th>
                  <th className="px-2 py-2">Upravitelj</th>
                  <th className="px-2 py-2 text-right">Akcija</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {buildings.map((building) => {
                  const manager = building.managements[0]?.manager;
                  return (
                    <tr key={building.id} className="hover:bg-[#f6f6f5]">
                      <td className="px-2 py-2 font-medium">{building.name}</td>
                      <td className="px-2 py-2 font-mono">{customerOibLabel(building.oib)}</td>
                      <td className="px-2 py-2">{customerAddressLabel(building.address)}</td>
                      <td className="px-2 py-2">
                        {manager ? (
                          <Link
                            className="text-[#b41238] hover:underline"
                            href={`/customers?managerSettings=${encodeURIComponent(manager.id)}`}
                          >
                            {manager.shortName ?? manager.name}
                          </Link>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="px-2 py-2 text-right">
                        {manager ? (
                          <Link
                            className="text-[#b41238] hover:underline"
                            href={`/work-orders/new?customerId=${manager.id}&buildingId=${building.id}`}
                          >
                            Novi nalog
                          </Link>
                        ) : (
                          "—"
                        )}
                      </td>
                    </tr>
                  );
                })}
                {buildings.length === 0 ? (
                  <tr>
                    <td className="px-4 py-6 text-center text-sm text-[#55565c]" colSpan={5}>
                      Nema zgrada za ovaj filtar.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </section>
      </main>
    );
  }

  const where = {
    companyId: session.companyId,
    deletedAt: null,
    ...(parsedCategory ? { category: parsedCategory } : {}),
    ...(reviewOnly ? { categoryReviewRequired: true } : {}),
    ...(query
      ? {
          OR: [
            { name: { contains: query, mode: "insensitive" as const } },
            { shortName: { contains: query, mode: "insensitive" as const } },
            { oib: { contains: query } },
            { address: { contains: query, mode: "insensitive" as const } },
            { city: { contains: query, mode: "insensitive" as const } },
            { contactPerson: { contains: query, mode: "insensitive" as const } },
            { phone: { contains: query } },
            { email: { contains: query, mode: "insensitive" as const } },
          ],
        }
      : {}),
  };

  const [total, reviewCount, customers] = await Promise.all([
    prisma.customer.count({ where }),
    prisma.customer.count({
      where: { companyId: session.companyId, deletedAt: null, categoryReviewRequired: true },
    }),
    prisma.customer.findMany({
      where,
      orderBy: { name: "asc" },
      include: {
        _count: { select: { departments: true } },
        ownerLink: { select: { status: true } },
        managerProfile: { select: { id: true } },
      },
      skip: (pageNum - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }),
  ]);

  // Cross-serviser: koji od OIB-a na ovoj stranici već imaju aktivan portal kod
  // DRUGOG servisera (pa se mogu podijeliti).
  const pageOibs = customers.map((c) => presentOib(c.oib)).filter((oib): oib is string => !!oib);
  const externalActive = pageOibs.length
    ? await prisma.ownerCustomerLink.findMany({
        where: { status: "ACTIVE", companyId: { not: session.companyId }, customer: { oib: { in: pageOibs } } },
        select: { customer: { select: { oib: true } } },
      })
    : [];
  const localOibCounts = new Map<string, number>();
  for (const customer of customers) {
    const oib = presentOib(customer.oib);
    if (oib) localOibCounts.set(oib, (localOibCounts.get(oib) ?? 0) + 1);
  }
  const externalPortalOibs = new Set(
    externalActive
      .map((l) => presentOib(l.customer.oib))
      .filter((oib): oib is string => !!oib && (localOibCounts.get(oib) ?? 0) <= 1),
  );

  return (
    <main className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold text-[#1d1d1f]">Kupci</h1>
        <div className="flex flex-wrap gap-2">
          <Link className="btn btn-outline px-4" href="/customers?category=BUILDING">
            Stambena zgrada
          </Link>
          <Suspense fallback={null}>
            <CustomersManagerHost />
          </Suspense>
          <Link className="btn btn-primary px-4" href="/customers/new">
            + Novi kupac
          </Link>
        </div>
      </div>

      {reviewCount > 0 ? (
        <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          {reviewCount} {reviewCount === 1 ? "kartica treba" : "kartica treba"} pregled kategorije.{" "}
          <Link href="/customers?category=REVIEW" className="font-medium underline">
            Prikaži za pregled
          </Link>
        </div>
      ) : null}

      <form className="flex flex-wrap items-center justify-end gap-2" method="get">
        <select name="category" className="input h-9 w-[180px]" defaultValue={categoryFilter}>
          <option value="">Sve kategorije</option>
          {CUSTOMER_CATEGORIES.map((category) => (
            <option key={category} value={category}>
              {customerCategoryLabel(category)}
            </option>
          ))}
          <option value="REVIEW">Za pregled</option>
        </select>
        <input
          name="q"
          className="input h-9 w-[220px] sm:w-[280px] lg:w-[340px]"
          defaultValue={query}
          placeholder="Pretraži: naziv, adresa, OIB ili kontakt..."
          autoComplete="off"
        />
        <button type="submit" className="btn btn-primary h-9 w-9 p-0 text-base leading-none" title="Traži" aria-label="Traži">
          <Search size={16} strokeWidth={1.75} aria-hidden />
        </button>
        <Link
          href="/customers"
          className="btn btn-outline h-9 w-9 p-0 text-base leading-none"
          title="Očisti"
          aria-label="Očisti"
        >
          <X size={16} strokeWidth={1.75} aria-hidden />
        </Link>
      </form>

      {created ? (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          Kupac uspješno spremljen.
        </div>
      ) : null}

      <section className="surface">
        <Pagination
          basePath="/customers"
          params={{ q: query, category: categoryFilter }}
          page={pageNum}
          pageSize={PAGE_SIZE}
          total={total}
        />
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
          <thead className="bg-[#f6f6f5]">
            <tr className="text-left">
              <th className="px-2 py-2">Naziv</th>
              <th className="px-2 py-2">Kategorija</th>
              <th className="px-2 py-2">OIB</th>
              <th className="px-2 py-2">Adresa</th>
              <th className="px-2 py-2">Kontakt</th>
              <th className="px-2 py-2">Odj.</th>
              <th className="px-2 py-2">Portal</th>
              <th className="px-2 py-2 text-right">Akcija</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {customers.map((c) => (
              <tr key={c.id} className="whitespace-nowrap hover:bg-[#f6f6f5]">
                <td className="max-w-[180px] truncate px-2 py-2 font-medium" title={c.shortName ?? c.name}>
                  {c.shortName ?? c.name}
                </td>
                <td className="px-2 py-2">
                  <span className={customerCategoryBadgeClass(c.category)}>
                    {customerCategoryLabel(c.category, c.categoryReviewRequired)}
                  </span>
                </td>
                <td className="px-2 py-2 font-mono">{customerOibLabel(c.oib)}</td>
                <td className="max-w-[220px] truncate px-2 py-2" title={customerAddressLabel(c.address)}>
                  {customerAddressLabel(c.address)}
                </td>
                <td className="max-w-[220px] truncate px-2 py-2" title={[c.contactPerson, c.phone, c.email].filter(Boolean).join(" · ")}>
                  {[c.contactPerson, c.phone, c.email].filter(Boolean).join(" · ") || "-"}
                </td>
                <td className="px-2 py-2">{c._count.departments}</td>
                <td className="px-2 py-2">
                  {c.ownerLink?.status === "ACTIVE" ? (
                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">Aktivan</span>
                  ) : c.ownerLink?.status === "PENDING_INVITE" ? (
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">Pozvan</span>
                  ) : presentOib(c.oib) && externalPortalOibs.has(presentOib(c.oib)!) ? (
                    <Link
                      href={`/customers/${c.id}`}
                      className="rounded-full bg-[#fff2f4] px-2 py-0.5 text-[10px] font-semibold text-[#b41238] hover:bg-[#fff2f4]"
                      title="Ovaj kupac već koristi portal kod drugog servisa — možete podijeliti svoje aparate."
                    >
                      Dostupno
                    </Link>
                  ) : (
                    <span className="text-[#55565c]">—</span>
                  )}
                </td>
                <td className="px-2 py-2 text-right">
                  <div className="flex items-center justify-end gap-1">
                    <Link
                      className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#dadadd] text-[#55565c] transition-colors hover:border-[#b41238] hover:bg-[#fff2f4] hover:text-[#b41238]"
                      href={`/customers/${c.id}/analytics`}
                      title="Analitika"
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <line x1="18" y1="20" x2="18" y2="10" /><line x1="12" y1="20" x2="12" y2="4" /><line x1="6" y1="20" x2="6" y2="14" />
                      </svg>
                    </Link>
                    <Link
                      className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#dadadd] text-[#55565c] transition-colors hover:border-amber-300 hover:bg-amber-50 hover:text-amber-700"
                      href={`/reports/email-log?customerId=${c.id}`}
                      title="Poslana pošta"
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <rect width="20" height="16" x="2" y="4" rx="2" /><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
                      </svg>
                    </Link>
                    {c.managerProfile ? (
                      <Suspense fallback={null}>
                        <ManagerSettingsButton customerId={c.id} name={c.shortName ?? c.name} />
                      </Suspense>
                    ) : null}
                    <Link
                      className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#dadadd] text-[#55565c] transition-colors hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700"
                      href={`/customers/${c.id}`}
                      title="Uredi"
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" /><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                      </svg>
                    </Link>
                  </div>
                </td>
              </tr>
            ))}

            {customers.length === 0 && (
              <tr>
                <td className="p-0" colSpan={8}>
                  {query ? (
                    <div className="px-4 py-6 text-center text-sm text-[#55565c]">
                      Nema kupaca koji odgovaraju pretrazi <b>{query}</b>.{" "}
                      <Link href="/customers" className="text-[#b41238] hover:underline">
                        Očisti filter
                      </Link>
                      .
                    </div>
                  ) : (
                    <EmptyState
                      icon={Building2}
                      title="Još nema kupaca."
                      description="Dodajte prvog kupca da biste mogli otvoriti radne naloge i voditi evidenciju aparata."
                      actions={[
                        { href: "/customers/new", label: "+ Novi kupac", primary: true },
                        { href: "/work-orders/new", label: "Otvori radni nalog" },
                      ]}
                      hint="Iz radnog naloga možete odmah dodati novog kupca i njegove aparate."
                    />
                  )}
                </td>
              </tr>
            )}
          </tbody>
        </table>
        </div>
        <Pagination
          basePath="/customers"
          params={{ q: query, category: categoryFilter }}
          page={pageNum}
          pageSize={PAGE_SIZE}
          total={total}
        />
      </section>
    </main>
  );
}

