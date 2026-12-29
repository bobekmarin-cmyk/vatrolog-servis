import Link from "next/link";
import { redirect } from "next/navigation";
import { getOwnerSession } from "@/lib/ownerAuth";
import ScanClient from "./ScanClient";

export const dynamic = "force-dynamic";

export default async function ScanPage() {
  const session = await getOwnerSession();
  if (!session) redirect("/korisnik/login");

  return (
    <>
      <section className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-[#1d1d1f]">Skeniraj aparat</h1>
          <p className="mt-1 text-sm text-[#55565c]">Skenirajte QR kod ili unesite oznaku za unos redovnog pregleda.</p>
        </div>
        <Link href="/korisnik/pregledi" className="text-sm text-[#b41238] hover:underline">← Natrag</Link>
      </section>

      <ScanClient />
    </>
  );
}
