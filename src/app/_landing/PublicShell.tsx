import Link from "next/link";
import type { ReactNode } from "react";
import "@fontsource-variable/manrope";
import "@fontsource/ibm-plex-sans/400.css";
import "@fontsource/ibm-plex-sans/600.css";
import "./landing.css";
import "./public.css";
import { PublicNav } from "./PublicNav";
import { Logo } from "./Shared";

export function PublicFooter() {
  return (
    <footer className="vl-wrap vl-bar">
      <Link href="/" aria-label="VatroLog početna">
        <Logo />
      </Link>
      <nav aria-label="Podnožje">
        <Link href="/legal/terms">Uvjeti<span className="vl-wide"> korištenja</span></Link>
        <Link href="/legal/privacy">Privatnost</Link>
        <Link href="/legal/dpa">DPA</Link>
        <Link href="/legal/google-api">
          <span className="vl-wide">Gmail integracija</span>
          <span className="vl-compact">Google API</span>
        </Link>
        <Link href="/legal/impressum">Impressum</Link>
        <Link href="/register">Probni pristup</Link>
        <Link href="/login">Prijava</Link>
      </nav>
      <small>© {new Date().getFullYear()} VatroLog</small>
    </footer>
  );
}

export default function PublicShell({
  children,
  variant = "doc",
}: {
  children: ReactNode;
  variant?: "doc" | "auth";
}) {
  if (variant === "auth") {
    return (
      <div className="vl-landing vl-public vl-public-auth" id="top">
        <main>{children}</main>
      </div>
    );
  }

  return (
    <div className={`vl-landing vl-public vl-public-${variant}`} id="top">
      <PublicNav />
      <main className="vl-wrap">{children}</main>
      <PublicFooter />
    </div>
  );
}
