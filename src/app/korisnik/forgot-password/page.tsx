import Link from "next/link";
import VatroLogLogo from "@/components/VatroLogLogo";
import OwnerForgotPasswordForm from "./OwnerForgotPasswordForm";

export const metadata = {
  title: "Korisnički portal — zaboravljena lozinka",
  robots: { index: false, follow: false, googleBot: { index: false, follow: false } },
};

export default function OwnerForgotPasswordPage() {
  return (
    <main className="vl-app flex min-h-dvh items-center justify-center p-6">
      <div className="w-full max-w-sm surface p-6">
        <div className="flex justify-center mb-4">
          <VatroLogLogo size="lg" />
        </div>
        <h1 className="text-2xl font-semibold">Zaboravljena lozinka</h1>
        <p className="mt-1 text-sm text-[#55565c]">Pošaljite si link za postavljanje nove lozinke.</p>
        <div className="mt-6">
          <OwnerForgotPasswordForm />
        </div>
        <div className="mt-4 text-xs text-[#55565c]">
          <Link href="/korisnik/login" className="hover:text-[#b41238] hover:underline">← Natrag na prijavu</Link>
        </div>
      </div>
    </main>
  );
}
