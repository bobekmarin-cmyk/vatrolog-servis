import { redirect } from "next/navigation";
import { getOwnerSession } from "@/lib/ownerAuth";
import { getOwnerMembershipOrgs, getActiveOwnerOrgId, touchMembershipAccess } from "@/lib/ownerOrg";
import { getOwnerActiveLinks, getOwnerExtinguishers } from "@/lib/ownerPortalData";
import { getOwnerInspectionStates } from "@/lib/ownerInspections";
import OwnerShell from "./OwnerShell";

export const metadata = {
  title: "Korisnički portal",
  robots: { index: false, follow: false, googleBot: { index: false, follow: false } },
};

export const dynamic = "force-dynamic";

export default async function OwnerAppLayout({ children }: { children: React.ReactNode }) {
  const session = await getOwnerSession();
  if (!session) redirect("/korisnik/login");

  const orgs = await getOwnerMembershipOrgs(session.ownerId);
  if (orgs.length === 0) redirect("/korisnik/login?nema-pristupa=1");

  const activeOrgId = await getActiveOwnerOrgId(session.ownerId);
  if (!activeOrgId) redirect("/korisnik/odabir");

  void touchMembershipAccess(session.ownerId, activeOrgId);

  const activeOrg = orgs.find((o) => o.ownerOrgId === activeOrgId) ?? null;
  const isAdmin = activeOrg?.role === "ADMIN";

  let inspectionDueCount = 0;
  try {
    const links = await getOwnerActiveLinks(activeOrgId);
    if (links.length > 0) {
      const exts = await getOwnerExtinguishers(links);
      const states = await getOwnerInspectionStates(
        activeOrgId,
        exts.map((e) => ({ id: e.id, lastPeriodicAt: e.lastPeriodicAt })),
      );
      inspectionDueCount = [...states.values()].filter((s) => s.overdue).length;
    }
  } catch {
    inspectionDueCount = 0;
  }

  // Tvrtka (aktivni subjekt) gore, ime korisnika ispod.
  const primaryName = activeOrg?.name ?? activeOrg?.oib ?? session.name ?? session.email;
  const secondaryName = session.name ?? session.email;
  const roleLabel = isAdmin ? "Admin" : "Član";

  return (
    <OwnerShell
      companyName={primaryName}
      userName={secondaryName && secondaryName !== primaryName ? secondaryName : null}
      roleLabel={roleLabel}
      orgs={orgs}
      activeOrgId={activeOrgId}
      inspectionDueCount={inspectionDueCount}
      isAdmin={isAdmin}
    >
      {children}
    </OwnerShell>
  );
}
