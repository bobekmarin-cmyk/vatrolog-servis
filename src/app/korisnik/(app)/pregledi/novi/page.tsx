import Link from "next/link";
import { redirect } from "next/navigation";
import { getOwnerSession } from "@/lib/ownerAuth";
import { getActiveOwnerOrgId } from "@/lib/ownerOrg";
import { ownerCanAccessExtinguisher } from "@/lib/ownerInspections";
import RegularInspectionForm from "../RegularInspectionForm";

export const dynamic = "force-dynamic";

type PageProps = { searchParams: Promise<{ ext?: string; company?: string }> };

export default async function NewInspectionPage({ searchParams }: PageProps) {
  const session = await getOwnerSession();
  if (!session) redirect("/korisnik/login");
  const ownerOrgId = await getActiveOwnerOrgId(session.ownerId);
  if (!ownerOrgId) redirect("/korisnik/odabir");

  const { ext, company } = await searchParams;
  const access = ext && company ? await ownerCanAccessExtinguisher(ownerOrgId, company, ext) : null;

  if (!access) {
    return (
      <section className="rounded-md border border-[#dadadd] bg-white p-8 text-center">
        <h1 className="text-xl font-semibold text-[#1d1d1f]">Aparat nije pronađen</h1>
        <p className="mt-2 text-sm text-[#55565c]">
          Aparat ne postoji ili nemate pristup. Pokušajte ponovno skenirati QR kod ili odabrati aparat s popisa.
        </p>
        <div className="mt-4 flex justify-center gap-3">
          <Link href="/korisnik/pregledi/skeniraj" className="btn btn-primary h-9">Skeniraj / unesi oznaku</Link>
          <Link href="/korisnik/aparati" className="btn btn-outline h-9">Popis aparata</Link>
        </div>
      </section>
    );
  }

  return (
    <>
      <section className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-[#1d1d1f]">Redovni pregled</h1>
          <p className="mt-1 text-sm text-[#55565c]">Unesite nalaz tromjesečnog pregleda aparata.</p>
        </div>
        <Link href="/korisnik/pregledi" className="text-sm text-[#b41238] hover:underline">← Natrag</Link>
      </section>

      <RegularInspectionForm
        extinguisherId={access.extinguisherId}
        companyId={access.companyId}
        internalCode={access.internalCode}
        serialNumber={access.serialNumber}
        typeCode={access.typeCode}
        manufacturerName={access.manufacturerName}
        servicerName={access.servicerName}
      />
    </>
  );
}
