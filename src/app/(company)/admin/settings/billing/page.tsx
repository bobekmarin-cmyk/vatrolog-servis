import { getSession, getSubscriptionInfo } from "@/lib/auth";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { PLANS, isStripeEnabled } from "@/lib/billing";
import { PLAN_LABELS } from "@/lib/subscriptionPlan";
import BillingActions from "./BillingActions";

export const metadata = { title: "Pretplata i naplata" };

export default async function SettingsBillingPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.role !== "ADMIN") redirect("/");

  const company = await prisma.company.findUnique({
    where: { id: session.companyId },
    select: {
      name: true,
      plan: true,
      activeUntil: true,
      trialEndsAt: true,
      stripeSubscriptionId: true,
      stripePriceId: true,
    },
  });

  const subInfo = await getSubscriptionInfo(session.companyId);
  const stripeEnabled = isStripeEnabled();
  const currentPlan = company?.plan ?? "PREMIUM";

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold">Pretplata i naplata</h2>
        <p className="text-sm text-[#55565c]">Pregled i upravljanje pretplatom za {company?.name}.</p>
      </div>

      <section className="rounded-md border border-[#dadadd] bg-white p-6">
        <h3 className="text-base font-semibold">Trenutno stanje</h3>
        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-4">
          <div className="rounded-lg border border-[#dadadd] p-4">
            <div className="text-xs text-[#55565c]">Plan</div>
            <div className="mt-1 text-lg font-semibold text-red-700">
              {PLAN_LABELS[currentPlan] ?? currentPlan}
            </div>
          </div>
          <div className="rounded-lg border border-[#dadadd] p-4">
            <div className="text-xs text-[#55565c]">Status</div>
            <div
              className={`mt-1 text-lg font-semibold ${
                subInfo.status === "active"
                  ? "text-green-700"
                  : subInfo.status === "expired"
                    ? "text-red-700"
                    : "text-orange-700"
              }`}
            >
              {subInfo.status === "active"
                ? "Aktivna"
                : subInfo.status === "expired"
                  ? "Istekla"
                  : "Blokirano"}
            </div>
          </div>
          <div className="rounded-lg border border-[#dadadd] p-4">
            <div className="text-xs text-[#55565c]">Vrijedi do</div>
            <div className="mt-1 text-lg font-semibold">
              {company?.activeUntil ? company.activeUntil.toLocaleDateString("hr-HR") : "Neograničeno"}
            </div>
          </div>
          <div className="rounded-lg border border-[#dadadd] p-4">
            <div className="text-xs text-[#55565c]">Trial</div>
            <div className="mt-1 text-lg font-semibold">
              {company?.trialEndsAt ? `do ${company.trialEndsAt.toLocaleDateString("hr-HR")}` : "—"}
            </div>
          </div>
        </div>
      </section>

      <section className="rounded-md border border-[#dadadd] bg-white p-6">
        <h3 className="text-base font-semibold">Planovi</h3>
        <p className="mt-1 text-sm text-[#55565c]">
          Za promjenu plana kontaktirajte podršku — promjena se aktivira odmah po dogovoru.
        </p>
        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
          {PLANS.map((plan) => {
            const isCurrent = plan.planEnum === currentPlan;
            return (
              <div
                key={plan.id}
                className={`relative flex flex-col rounded-lg border p-4 ${
                  isCurrent ? "border-red-500 ring-1 ring-red-500" : "border-[#dadadd]"
                }`}
              >
                {isCurrent && (
                  <span className="absolute -top-3 left-4 rounded-full bg-red-600 px-3 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-white">
                    Vaš plan
                  </span>
                )}
                <div className="text-lg font-semibold">{plan.label}</div>
                <div className="mt-2 text-2xl font-semibold">
                  {plan.priceEurMonthly} €
                  <span className="text-sm font-normal text-[#55565c]">/mj</span>
                </div>
                <ul className="mt-3 flex-1 space-y-1 text-sm text-[#1d1d1f]">
                  {plan.features.map((f) => (
                    <li key={f}>• {f}</li>
                  ))}
                </ul>
                <div className="mt-4">
                  {isCurrent ? (
                    <div className="block w-full rounded-md border border-[#dadadd] bg-[#f6f6f5] py-2 text-center font-medium text-[#55565c]">
                      Aktivan plan
                    </div>
                  ) : (
                    <BillingActions
                      plan={plan.id}
                      stripeEnabled={stripeEnabled}
                      hasSubscription={!!company?.stripeSubscriptionId}
                    />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {!stripeEnabled && (
        <section className="rounded-md border border-amber-200 bg-amber-50 p-6">
          <h3 className="font-semibold">Ručna naplata</h3>
          <p className="mt-2 text-sm text-[#1d1d1f]">
            Stripe online naplata trenutno nije aktivna za Vaš račun. Za promjenu plana ili obnovu
            pretplate kontaktirajte nas:
          </p>
          <ul className="ml-5 mt-2 list-disc text-sm text-[#1d1d1f]">
            <li>
              Email:{" "}
              <a href="mailto:info@vatrolog.com" className="text-red-600 hover:underline">
                info@vatrolog.com
              </a>
            </li>
            <li>
              Telefon:{" "}
              <a href="tel:+385976123983" className="text-red-600 hover:underline">
                097 612 3983
              </a>{" "}
              (radnim danom 9:00 – 17:00)
            </li>
            <li>Generirat ćemo Vam predračun i nakon plaćanja aktivirati pretplatu.</li>
          </ul>
        </section>
      )}
    </div>
  );
}
