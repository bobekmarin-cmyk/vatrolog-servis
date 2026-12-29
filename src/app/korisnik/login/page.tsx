import Link from "next/link";
import { redirect } from "next/navigation";
import { Check } from "lucide-react";
import { getOwnerSession } from "@/lib/ownerAuth";
import OwnerLoginForm from "./OwnerLoginForm";

export const metadata = {
  title: "Korisnički portal — prijava",
  robots: { index: false, follow: false, googleBot: { index: false, follow: false } },
};

export default async function OwnerLoginPage() {
  const session = await getOwnerSession();
  if (session) redirect("/korisnik");

  return (
    <main className="vl-app flex min-h-dvh items-center justify-center p-4 sm:p-6">
      <div className="grid w-full max-w-5xl overflow-hidden rounded-md border border-[#dadadd] bg-white md:grid-cols-2">
        {/* Lijevo: brending + opis */}
        <div className="flex flex-col justify-center gap-5 bg-[#b41238] p-8 text-white sm:p-10">
          <div>
            <div className="text-3xl font-semibold tracking-tight">
              <span className="text-white">Vatro</span>
              <span className="text-white/80">Log</span>
            </div>
            <div className="mt-1 text-sm font-medium text-white/80">Korisnički portal</div>
          </div>

          <h1 className="text-2xl font-semibold leading-snug sm:text-3xl">
            Svi vaši vatrogasni aparati na jednom mjestu
          </h1>
          <p className="text-sm leading-relaxed text-white/90">
            Portal za vlasnike i korisnike vatrogasnih aparata. Pregledajte servisne naloge i dokumente,
            pratite rokove i vodite evidenciju redovnih (tromjesečnih) pregleda.
          </p>

          <ul className="space-y-2 text-sm text-white/90">
            <li className="flex items-start gap-2">
              <Check aria-hidden className="mt-0.5 shrink-0" size={16} strokeWidth={1.75} />
              Svi aparati i servisni nalozi, neovisno o servisu
            </li>
            <li className="flex items-start gap-2">
              <Check aria-hidden className="mt-0.5 shrink-0" size={16} strokeWidth={1.75} />
              Primke, upisnici i otpremnice za preuzimanje
            </li>
            <li className="flex items-start gap-2">
              <Check aria-hidden className="mt-0.5 shrink-0" size={16} strokeWidth={1.75} />
              Podsjetnici i unos redovnih pregleda
            </li>
          </ul>
        </div>

        {/* Desno: forma za prijavu */}
        <div className="flex flex-col justify-center p-8 sm:p-10">
          <h2 className="text-xl font-semibold text-[#1d1d1f]">Prijava</h2>
          <p className="mt-1 text-sm text-[#55565c]">Prijavite se za pristup svojim aparatima.</p>

          <div className="mt-6">
            <OwnerLoginForm />
          </div>

          <div className="mt-4 text-xs text-[#55565c]">
            <Link href="/korisnik/forgot-password" className="hover:text-[#b41238] hover:underline">
              Zaboravljena lozinka?
            </Link>
          </div>

          <p className="mt-6 border-t border-[#dadadd] pt-4 text-xs text-[#55565c]">
            Pristup portalu dobivate pozivnicom od svog servisa. Ako je niste primili, obratite se servisu.
          </p>
        </div>
      </div>
    </main>
  );
}
