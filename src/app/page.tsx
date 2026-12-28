import type { Metadata } from "next";
import { getSession } from "@/lib/auth";
import { LandingNav, Demo } from "./_landing/Landing";
import Comparison from "./_landing/Comparison";
import { Features, Pricing, Faq, Contact, Footer } from "./_landing/Information";
import "@fontsource-variable/manrope";
import "@fontsource/ibm-plex-sans/400.css";
import "@fontsource/ibm-plex-sans/600.css";
import "./_landing/landing.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "VatroLog — Digitalna evidencija servisa vatrogasnih aparata",
  description:
    "Baza kupaca, servisni nalozi, skladište dijelova, ovlaštenja, naljepnice, otpremnice i upisnici u jednom alatu. Razvijeno u suradnji sa serviserima.",
  alternates: {
    canonical: "/",
  },
  openGraph: {
    title: "VatroLog — Digitalna evidencija servisa vatrogasnih aparata",
    description:
      "Digitalna evidencija servisa bez papira i Excela. Kupci, nalozi, skladište, ovlaštenja, naljepnice, otpremnice i upisnici u jednom alatu.",
    locale: "hr_HR",
    type: "website",
    url: "/",
  },
};

export default async function RootPage() {
  const session = await getSession();
  const isAuthenticated = Boolean(session);

  return (
    <div className="vl-landing" id="top">
      <LandingNav isAuthenticated={isAuthenticated} />
      <main>
        <Demo isAuthenticated={isAuthenticated} />
        <Comparison />
        <Features />
        <Pricing isAuthenticated={isAuthenticated} />
        <Faq />
        <Contact />
      </main>
      <Footer />
    </div>
  );
}
