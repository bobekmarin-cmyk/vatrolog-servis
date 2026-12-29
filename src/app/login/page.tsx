import CompanyLoginForm from "./CompanyLoginForm";
import Link from "next/link";
import { Logo } from "../_landing/Shared";

export const metadata = {
  title: "Prijava",
  alternates: { canonical: "/login" },
  robots: { index: false, follow: false, googleBot: { index: false, follow: false } },
};

export default function LoginPage() {
  return (
    <div className="vl-auth-narrow">
      <Link href="/" className="vl-auth-logo" aria-label="Natrag na početnu">
        <Logo />
      </Link>
      <h1>Prijava</h1>
      <p className="vl-auth-lead">Prijavi se svojim korisničkim računom tvrtke.</p>

      <div className="vl-auth-panel">
        <CompanyLoginForm />
      </div>

      <div className="vl-auth-links">
        <Link href="/forgot-password">Zaboravljena lozinka?</Link>
        <Link href="/register">Zatraži probni pristup</Link>
      </div>

      <p className="vl-auth-note">
        Ako nemaš pristupne podatke, javi se administratoru tvrtke.
      </p>
      <p className="vl-auth-note">
        Niste dobili potvrdu emaila?{" "}
        <Link href="/verify-email?status=resend">Pošaljite novu potvrdu.</Link>
      </p>

      <p className="vl-auth-back">
        <Link href="/">← Natrag na opis proizvoda</Link>
      </p>
    </div>
  );
}
