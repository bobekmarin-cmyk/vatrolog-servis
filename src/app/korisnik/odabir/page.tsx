import { redirect } from "next/navigation";
import { getOwnerSession } from "@/lib/ownerAuth";
import { getOwnerMembershipOrgs } from "@/lib/ownerOrg";
import OwnerLogoutButton from "../(app)/OwnerLogoutButton";
import OwnerOrgPicker from "./OwnerOrgPicker";

export const metadata = {
  title: "Odabir tvrtke — Korisnički portal",
  robots: { index: false, follow: false, googleBot: { index: false, follow: false } },
};

export const dynamic = "force-dynamic";

export default async function OwnerOrgSelectPage() {
  const session = await getOwnerSession();
  if (!session) redirect("/korisnik/login");

  const orgs = await getOwnerMembershipOrgs(session.ownerId);
  if (orgs.length === 0) redirect("/korisnik/login?nema-pristupa=1");

  return (
    <div className="vl-app min-h-dvh">
      <header className="border-b border-[#dadadd] bg-white">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-4 p-4">
          <div className="leading-tight">
            <span className="text-xl font-semibold tracking-tight text-[#1d1d1f]">
              VatroLog
            </span>
            <div className="text-xs font-medium text-[#55565c]">Korisnički portal</div>
          </div>
          <OwnerLogoutButton />
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-6 p-4 py-8">
        <div>
          <h1 className="text-2xl font-semibold text-[#1d1d1f]">Odaberite tvrtku</h1>
          <p className="mt-1 text-sm text-[#55565c]">
            Vaš račun ({session.email}) povezan je s više tvrtki. Odaberite kojoj želite pristupiti.
          </p>
        </div>
        <OwnerOrgPicker orgs={orgs} />
      </main>
    </div>
  );
}
