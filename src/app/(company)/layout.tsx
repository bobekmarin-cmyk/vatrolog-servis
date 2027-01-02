import { getSession, getSubscriptionInfo } from "@/lib/auth";
import { FEATURE_KEYS, getCompanyFeatures, isFeatureEnabledForRole } from "@/lib/companyFeatures";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import CompanyShell, { type CompanyNavItem, type CompanyNavSection } from "@/components/CompanyShell";
import SubscriptionExpiryBadge from "@/components/SubscriptionExpiryBadge";
import DialogProvider from "@/components/ui/DialogProvider";
import { ShellLayoutProvider } from "@/components/ShellLayoutContext";
import { countUnreadForAccount } from "@/lib/notifications";
import { isActiveToday } from "@/lib/servicerStatus";
import { getCompanyCore } from "@/lib/companyCore";

/**
 * Sve tenant rute (dashboard, radni nalozi, kupci, aparati, skladište, izvještaji, admin)
 * su iza prijave — eksplicitno ih oznacavamo kao noindex,nofollow tako da Lighthouse SEO
 * test ne snižava ocjenu na internom UI-ju, a tražilice (Google/Bing) koje slučajno dođu
 * do auth wall-a ne pokušavaju ih dalje obraditi.
 */
export const metadata: Metadata = {
  robots: { index: false, follow: false, googleBot: { index: false, follow: false } },
};

type NavItemConfig = CompanyNavItem & { featureKey: keyof typeof FEATURE_KEYS; adminOnly?: boolean };
type NavSectionConfig = {
  title?: string;
  items: NavItemConfig[];
  inactiveSection?: boolean;
  collapsible?: boolean;
};

export default async function CompanyLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) redirect("/login");

  // Ova cetiri izvora ne ovise jedan o drugom. Serijski su znacili cetiri
  // odvojena kruga do baze na SVAKOJ stranici tenanta.
  const [subInfo, company, features, unreadNotifications, servicers] =
    await Promise.all([
      getSubscriptionInfo(session.companyId),
      getCompanyCore(session.companyId),
      getCompanyFeatures(session.companyId),
      countUnreadForAccount({
        accountUserId: session.accountUserId,
        role: session.role,
      }),
      prisma.user.findMany({
        where: {
          companyId: session.companyId,
          active: true,
          role: "SERVISER",
        },
        orderBy: { fullName: "asc" },
        select: { id: true, fullName: true, pin: true, activatedAt: true },
      }),
    ]);
  const morningServicers = servicers.map((s) => ({
    id: s.id,
    fullName: s.fullName,
    hasPin: !!s.pin,
    activeToday: isActiveToday(s.activatedAt),
  }));
  const activeServicerCount = morningServicers.filter((s) => s.activeToday).length;
  const servicerPinCount = morningServicers.filter((s) => s.hasPin).length;

  if (subInfo.status !== "active") {
    redirect("/subscription-expired");
  }

  if (!company) {
    redirect("/api/auth/logout");
  }

  const sectionsAll: NavSectionConfig[] = [
    {
      items: [{ href: "/dashboard", label: "Dashboard", icon: "dashboard", featureKey: "DASHBOARD" }],
    },
    {
      title: "SERVIS",
      items: [
        { href: "/work-orders", label: "Radni nalozi", icon: "work-orders", featureKey: "WORK_ORDERS" },
        {
          href: "/otpremnice",
          label: "Otpremnice",
          icon: "delivery-notes",
          featureKey: "WORK_ORDERS",
        },
        {
          href: "/warehouse/parts",
          label: "Skladište – dijelovi",
          icon: "warehouse-parts",
          featureKey: "WAREHOUSE",
          activePathPrefixes: ["/warehouse/parts", "/warehouse/manufacturer", "/warehouse/receipts"],
        },
        {
          href: "/warehouse/labels",
          label: "Skladište – naljepnice",
          icon: "warehouse-labels",
          featureKey: "WAREHOUSE",
          activePathPrefixes: ["/warehouse/labels"],
        },
        {
          href: "/qr-naljepnice",
          label: "QR naljepnice",
          icon: "qr-labels",
          featureKey: "QR_LABELS",
          activePathPrefixes: ["/qr-naljepnice"],
        },
      ],
    },
    {
      title: "PRODAJA",
      inactiveSection: true,
      items: [
        { href: "/sales/orders", label: "Prodajni nalozi", icon: "sales-orders", featureKey: "SALES_ORDERS" },
        {
          href: "/sales/warehouse",
          label: "Skladište – prodaja",
          icon: "sales-warehouse",
          featureKey: "SALES_WAREHOUSE",
        },
      ],
    },
    {
      title: "IZVJEŠTAJI",
      collapsible: true,
      items: [
        {
          href: "/customers",
          label: "Kupci",
          icon: "customers",
          featureKey: "CUSTOMERS",
          excludePathPrefixes: ["/customers/managers"],
        },
        {
          href: "/customers/managers",
          label: "Upravitelji zgrada",
          icon: "customers",
          featureKey: "CUSTOMERS",
        },
        { href: "/reports/monthly", label: "Plan servisa", icon: "service-plan", featureKey: "REPORTS_MONTHLY" },
        { href: "/reports/email-log", label: "Poslana pošta", icon: "email-log", featureKey: "REPORTS_MONTHLY" },
        {
          href: "/reports/operations",
          label: "Servisna analitika",
          icon: "operations",
          featureKey: "REPORTS_MONTHLY",
          activePathPrefixes: ["/reports/operations"],
          adminOnly: true,
        },
        { href: "/extinguishers", label: "Aparati", icon: "extinguishers", featureKey: "EXTINGUISHERS" },
      ],
    },
    {
      title: "Admin",
      collapsible: true,
      items: [
        { href: "/admin/users", label: "Korisnici", icon: "users", featureKey: "ADMIN_SETTINGS" },
        { href: "/admin/settings", label: "Postavke", icon: "settings", featureKey: "ADMIN_SETTINGS" },
        { href: "/notifications", label: "Obavijesti", icon: "notifications", featureKey: "ADMIN_SETTINGS" },
      ],
    },
  ];

  const sections: CompanyNavSection[] = sectionsAll
    .map((section) => ({
      title: section.title,
      inactiveSection: section.inactiveSection,
      collapsible: section.collapsible,
      items: section.items
        .filter((i) => {
          if (i.href === "/notifications") return session.role === "ADMIN";
          if (i.adminOnly && session.role !== "ADMIN") return false;
          return isFeatureEnabledForRole(session.role, features, FEATURE_KEYS[i.featureKey]);
        })
        .map(
          (i): CompanyNavItem => ({
            href: i.href,
            label: i.label,
            icon: i.icon,
            activePathPrefixes: i.activePathPrefixes,
            excludePathPrefixes: i.excludePathPrefixes,
            badgeCount: i.href === "/notifications" ? unreadNotifications : undefined,
          }),
        ),
    }))
    .filter((section) => section.items.length > 0);

  const roleLabel = session.role === "ADMIN" ? "Admin" : "Serviser";

  const expiryBadge =
    subInfo.expiringSoon && subInfo.activeUntil && subInfo.daysUntilExpiry !== null ? (
      <SubscriptionExpiryBadge
        daysUntilExpiry={subInfo.daysUntilExpiry}
        activeUntilIso={subInfo.activeUntil.toISOString()}
      />
    ) : null;

  return (
    <DialogProvider>
      <ShellLayoutProvider>
        <CompanyShell
          companyName={company?.name ?? "Tvrtka"}
          roleLabel={roleLabel}
          sections={sections}
          topBarExtra={expiryBadge}
          activeServicerCount={activeServicerCount}
          requireMorningPin={session.role === "WORKSHOP" && activeServicerCount === 0}
          initialHasAnyPin={servicerPinCount > 0}
          initialServicers={morningServicers}
        >
          {children}
        </CompanyShell>
      </ShellLayoutProvider>
    </DialogProvider>
  );
}
