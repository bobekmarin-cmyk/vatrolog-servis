import Link from "next/link";
import { redirect, notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import EditCustomerFormWithLookup from "@/components/EditCustomerFormWithLookup";
import CustomerPortalAccountsCard from "./CustomerPortalAccountsCard";
import { findExistingPortalOwnerByOib } from "@/lib/ownerSharing";
import { getCustomerPortalStatus } from "@/lib/customerPortalAccounts";
import { companyPlanAllows, planUpgradeMessage } from "@/lib/subscriptionPlan";
import { getCompanyFeatures, isFeatureEnabledForRole, FEATURE_KEYS } from "@/lib/companyFeatures";
import { customerOibLabel } from "@/lib/customerIdentity";
import {
  customerCategoryBadgeClass,
  customerCategoryLabel,
  customerDataSourceLabel,
} from "@/lib/customerCategory";
import { formatDateTimeHr } from "@/lib/dateFormat";
import { assessCustomerCompleteness } from "@/lib/customerCompleteness";

export default async function CustomerEditPage({
  params,
  searchParams,
}: {
  params: Promise<{ customerId: string }>;
  searchParams: Promise<{ error?: string; success?: string; returnTo?: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");

  const { customerId } = await params;
  const { error, success, returnTo } = await searchParams;
  const backToOrder = returnTo && /^\/work-orders\/[A-Za-z0-9_-]+$/.test(returnTo) ? returnTo : null;
  if (!customerId) notFound();

  const customer = await prisma.customer.findFirst({
    where: { id: customerId, companyId: session.companyId, deletedAt: null },
    include: {
      departments: { orderBy: { name: "asc" } },
      ownerLink: { select: { status: true, invitedEmail: true, acceptedAt: true, invitedAt: true } },
      managerProfile: { select: { id: true } },
    },
  });

  if (!customer) notFound();

  // Cross-serviser: ako ovaj kupac (po OIB-u) već ima aktivan portal kod drugog
  // servisera, a kod nas još nije aktivan, ponudi dijeljenje umjesto pozivnice.
  const existingPortalForOib =
    customer.ownerLink?.status === "ACTIVE"
      ? false
      : !!(await findExistingPortalOwnerByOib(customer.oib, session.companyId));

  const portalStatus = await getCustomerPortalStatus(customer.oib, customer.id);
  const portalAllowed = await companyPlanAllows(session.companyId, "CUSTOMER_PORTAL");
  // Vendor (platforma) po tvrtki određuje vidi li ova rola modul Korisnički portal.
  const features = await getCompanyFeatures(session.companyId);
  const portalFeatureEnabled = isFeatureEnabledForRole(
    session.role,
    features,
    FEATURE_KEYS.CUSTOMER_PORTAL,
  );

  return (
    <main className="max-w-5xl space-y-6">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-semibold">{customer.shortName ?? customer.name}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-[#55565c]">
            <span className={customerCategoryBadgeClass(customer.category)}>
              {customerCategoryLabel(customer.category, customer.categoryReviewRequired)}
            </span>
            <span>
              OIB: <span className="font-mono">{customerOibLabel(customer.oib)}</span>
            </span>
          </p>
          <p className="mt-1 text-xs text-[#55565c]">
            Izvor: {customerDataSourceLabel(customer.dataSource)}
            {" · "}
            Provjera: {customer.lastVerifiedAt ? formatDateTimeHr(customer.lastVerifiedAt) : "Nepoznato"}
          </p>
        </div>
        <div className="flex gap-2">
          {customer.managerProfile ? (
            <Link className="btn btn-outline px-4" href={`/customers?managerSettings=${encodeURIComponent(customerId)}`}>
              Postavke upravitelja
            </Link>
          ) : null}
          <Link className="btn btn-outline px-4" href={`/customers/${customerId}/analytics`}>
            Analitika
          </Link>
          {backToOrder ? (
            <Link className="btn btn-outline px-4" href={backToOrder}>
              Natrag na nalog
            </Link>
          ) : (
            <Link className="btn btn-outline px-4" href="/customers">
              ← Kupci
            </Link>
          )}
        </div>
      </div>

      {/* Uredi kupca */}
      <section className="surface">
        <div className="surface-header">
          <h2 className="h1">Podaci kupca</h2>
        </div>
        <div className="surface-body">
          {error ? (
            <div className="mb-4 rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</div>
          ) : null}
          {success ? (
            <div className="mb-4 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
              Kupac uspješno spremljen.
            </div>
          ) : null}
          {customer.categoryReviewRequired ? (
            <div className="mb-4 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              Kategorija ove kartice nije potvrđena. Odaberite kategoriju prije zaključavanja naloga.
            </div>
          ) : null}
          {(() => {
            const completeness = assessCustomerCompleteness({
              customer: {
                category: customer.category,
                categoryReviewRequired: customer.categoryReviewRequired,
                name: customer.name,
                oib: customer.oib,
                street: customer.street,
                postalCode: customer.postalCode,
                city: customer.city,
              },
            });
            return completeness.complete ? null : (
              <div className="mb-4 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                Nepotpuni podaci: {completeness.missing.join(", ")}.
              </div>
            );
          })()}
          <EditCustomerFormWithLookup
            customerId={customer.id}
            initial={{
              type: customer.type,
              category: customer.category,
              categoryReviewRequired: customer.categoryReviewRequired,
              name: customer.name,
              shortName: customer.shortName,
              oib: customer.oib,
              street: customer.street,
              postalCode: customer.postalCode,
              city: customer.city,
              contactPerson: customer.contactPerson,
              phone: customer.phone,
              email: customer.email,
              note: customer.note,
              autoNotify: customer.autoNotify,
              discountServicesPct:
                customer.discountServicesPct != null ? String(customer.discountServicesPct) : "",
              discountLabelsPct:
                customer.discountLabelsPct != null ? String(customer.discountLabelsPct) : "",
              discountPartsPct:
                customer.discountPartsPct != null ? String(customer.discountPartsPct) : "",
              dataSource: customer.dataSource,
            }}
          />
        </div>
      </section>

      {/* Odjeljenja */}
      <section className="surface">
        <details className="group">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 rounded-md px-4 py-3 text-left text-sm font-semibold hover:bg-[#f6f6f5]">
            <span>Odjeljenja (opcionalno)</span>
            <span className="text-[#55565c] group-open:hidden">▸</span>
            <span className="hidden text-[#55565c] group-open:inline">▾</span>
          </summary>
          <div className="surface-body space-y-4 border-t border-[#dadadd]">
            <div className="subtle">Ukupno: {customer.departments.length}</div>
            {/* Add */}
            <form className="grid grid-cols-1 gap-3 sm:grid-cols-4" action={`/api/customers/${customer.id}/departments/create`} method="post">
              <div className="sm:col-span-1">
                <label className="label">Naziv odjela</label>
                <input name="name" className="input" placeholder="npr. Vozni park" required />
              </div>
              <div>
                <label className="label">Kontakt osoba</label>
                <input name="contactPerson" className="input" placeholder="npr. Ivan Ivić" />
              </div>
              <div>
                <label className="label">Kontakt broj</label>
                <input name="phone" className="input" placeholder="npr. 091 123 4567" />
              </div>
              <div>
                <label className="label">Kontakt email</label>
                <input name="email" type="text" inputMode="email" autoComplete="off" className="input" placeholder="npr. vozni.park@colas.hr, ured@colas.hr" />
                <p className="help">Više adresa odvojite zarezom.</p>
              </div>
              <div className="sm:col-span-4">
                <button className="btn btn-primary px-4" type="submit">
                  + Dodaj odjel
                </button>
              </div>
            </form>

            <div className="h-px bg-black/10" />

            {/* List */}
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-[#f6f6f5]">
                  <tr className="text-left text-xs font-semibold text-[#55565c]">
                    <th className="p-3">Naziv</th>
                    <th className="p-3">Kontakt osoba</th>
                    <th className="p-3">Telefon</th>
                    <th className="p-3">Email</th>
                    <th className="p-3 text-right">Akcije</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {customer.departments.map((d) => (
                    <tr key={d.id} className="align-top hover:bg-[#f6f6f5]">
                      <td className="p-3">
                        <input form={`dept-${d.id}`} name="name" className="input" defaultValue={d.name} required />
                      </td>
                      <td className="p-3">
                        <input
                          form={`dept-${d.id}`}
                          name="contactPerson"
                          className="input"
                          defaultValue={d.contactPerson ?? ""}
                          placeholder="Kontakt osoba"
                        />
                      </td>
                      <td className="p-3">
                        <input
                          form={`dept-${d.id}`}
                          name="phone"
                          className="input"
                          defaultValue={d.phone ?? ""}
                          placeholder="Telefon"
                        />
                      </td>
                      <td className="p-3">
                        <input
                          form={`dept-${d.id}`}
                          name="email"
                          type="text"
                          inputMode="email"
                          autoComplete="off"
                          className="input"
                          defaultValue={d.email ?? ""}
                          placeholder="Email, više adresa odvojite zarezom"
                        />
                      </td>
                      <td className="p-3 text-right text-[#55565c]">
                        <div className="flex justify-end gap-2">
                          {/* Put the <form> inside <td> (valid HTML), and link inputs via form=... */}
                          <form
                            id={`dept-${d.id}`}
                            action={`/api/customers/${customer.id}/departments/${d.id}/update`}
                            method="post"
                          >
                            <button className="btn btn-outline" type="submit">
                              Spremi
                            </button>
                          </form>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {customer.departments.length === 0 && (
                    <tr>
                      <td className="p-6 text-[#55565c]" colSpan={5}>
                        Nema odjeljenja. Dodaj prvo gore.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </details>
      </section>

      {!portalFeatureEnabled ? null : portalAllowed ? (
        <CustomerPortalAccountsCard
          customerId={customer.id}
          customerEmail={customer.email}
          linkStatus={customer.ownerLink?.status ?? null}
          invitedEmail={customer.ownerLink?.invitedEmail ?? null}
          existingPortalForOib={existingPortalForOib}
          portalActive={portalStatus.portalActive}
          hasPendingInvite={portalStatus.hasPendingInvite}
        />
      ) : (
        <section className="surface">
          <div className="surface-body flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-[#1d1d1f]">Korisnički portal</h2>
              <p className="mt-1 text-sm text-[#55565c]">{planUpgradeMessage("CUSTOMER_PORTAL")}</p>
            </div>
            <span className="rounded-full bg-[#f6f6f5] px-3 py-1 text-xs font-semibold text-[#55565c]">
              Standard plan
            </span>
          </div>
        </section>
      )}
    </main>
  );
}

