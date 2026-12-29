import RegisterForm from "./RegisterForm";
import Link from "next/link";
import { Logo } from "../_landing/Shared";

export const metadata = {
  title: "Zahtjev za probni pristup",
  description:
    "Pošaljite zahtjev za 30-dnevni probni rad u VatroLogu. Pregledavamo zahtjev isti radni dan i odobravamo ga ručno — bez kartice, bez automatske aktivacije.",
  alternates: { canonical: "/register" },
};

export default function RegisterPage() {
  return (
    <div className="vl-auth-wide">
      <Link href="/" className="vl-auth-logo" aria-label="Natrag na početnu">
        <Logo />
      </Link>
      <h1>Zahtjev za probni pristup</h1>
      <p className="vl-auth-lead">
        Pošaljite zahtjev i pregledat ćemo ga isti radni dan. Po odobrenju
        dobivate e-mail s pozivnicom za postavljanje korisničkih računa i 30-dnevni
        probni rad — bez kartice i bez automatske naplate. Uz dogovor dolazimo s prezentacijom programa uživo na vašu lokaciju.
      </p>

      <div className="vl-auth-panel vl-auth-panel-wide">
        <RegisterForm />
      </div>

      <div className="vl-auth-back vl-auth-back-row">
        <Link href="/">← Natrag na opis proizvoda</Link>
        <Link href="/login">Već imate račun? Prijava</Link>
      </div>
    </div>
  );
}
