"use client";

import { Menu, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, useState } from "react";
import { Logo } from "./Shared";

const pages = [
  ["/legal/terms", "Uvjeti korištenja"],
  ["/legal/privacy", "Privatnost"],
  ["/legal/dpa", "DPA"],
  ["/legal/google-api", "Gmail integracija"],
  ["/legal/impressum", "Impressum"],
] as const;

export function PublicNav() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);

  return (
    <header
      className="vl-header"
      onKeyDown={(event) => {
        if (open && event.key === "Escape") {
          setOpen(false);
          toggle.current?.focus();
        }
      }}
    >
      <div className="vl-wrap vl-bar">
        <Link href="/" onClick={() => setOpen(false)} aria-label="VatroLog početna">
          <Logo />
        </Link>
        <div className="vl-actions">
          <Link
            className="vl-login"
            href="/login"
            aria-current={pathname === "/login" ? "page" : undefined}
          >
            Prijava
          </Link>
          <Link
            className="vl-cta vl-public-cta"
            href="/register"
            aria-current={pathname === "/register" ? "page" : undefined}
          >
            Probni pristup
          </Link>
          <button
            ref={toggle}
            className="vl-mobile"
            type="button"
            aria-expanded={open}
            aria-controls="vl-public-nav"
            aria-label={open ? "Zatvori izbornik" : "Otvori izbornik"}
            onClick={() => setOpen(!open)}
          >
            {open ? <X /> : <Menu />}
          </button>
        </div>
        <nav id="vl-public-nav" aria-label="Javne stranice" data-open={open}>
          {pages.map(([href, label]) => (
            <Link
              key={href}
              href={href}
              aria-current={pathname === href ? "page" : undefined}
              onClick={() => setOpen(false)}
            >
              {label}
            </Link>
          ))}
          <Link className="vl-mobile" href="/register" onClick={() => setOpen(false)}>
            Probni pristup
          </Link>
        </nav>
      </div>
    </header>
  );
}
