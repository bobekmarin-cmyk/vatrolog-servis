"use client";

import { usePathname } from "next/navigation";
import PlatformShell, { type PlatformNavSection } from "@/components/PlatformShell";

const nav: PlatformNavSection[] = [
  {
    items: [{ href: "/platform", label: "Dashboard", icon: "platform-dashboard" }],
  },
  {
    label: "Serviseri",
    items: [
      { href: "/platform/registration-requests", label: "Zahtjevi", icon: "registration-requests" },
      { href: "/platform/companies", label: "Tvrtke", icon: "companies" },
    ],
  },
  {
    label: "Kupci i portal",
    items: [
      { href: "/platform/customers", label: "Kupci (po serviseru)", icon: "platform-customers" },
      { href: "/platform/owners", label: "Vlasnici (portal)", icon: "owners" },
    ],
  },
  {
    label: "Šifrarnici",
    items: [
      { href: "/platform/manufacturers", label: "Proizvođači", icon: "manufacturers" },
      { href: "/platform/katalog", label: "Katalog", icon: "catalog" },
    ],
  },
  {
    label: "Komunikacija",
    items: [
      { href: "/platform/notifications", label: "Obavijesti", icon: "notifications" },
      { href: "/platform/email-templates", label: "Email predlošci", icon: "email-templates" },
      { href: "/platform/email-log", label: "Email log", icon: "platform-email-log" },
    ],
  },
  {
    label: "Operativa",
    items: [
      { href: "/platform/health", label: "Zdravlje sustava", icon: "health" },
      { href: "/platform/audit", label: "Audit log", icon: "audit" },
      { href: "/platform/settings", label: "Postavke", icon: "settings" },
    ],
  },
];

export default function PlatformLayoutClient({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  if (pathname === "/platform/login") {
    return <>{children}</>;
  }
  return (
    <PlatformShell title="Platform" roleLabel="Owner" nav={nav}>
      {children}
    </PlatformShell>
  );
}
