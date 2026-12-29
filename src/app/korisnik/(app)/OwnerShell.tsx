"use client";

import Link from "next/link";
import { useState } from "react";
import { Menu, X } from "lucide-react";
import NowDateTime from "@/components/NowDateTime";
import VatroLogLogo from "@/components/VatroLogLogo";
import OwnerLogoutButton from "./OwnerLogoutButton";
import OwnerNav from "./OwnerNav";
import OwnerOrgSwitcher from "./OwnerOrgSwitcher";

type Org = { ownerOrgId: string; oib: string; name: string | null };

export default function OwnerShell(props: {
  companyName: string;
  userName: string | null;
  roleLabel: string;
  orgs: Org[];
  activeOrgId: string;
  inspectionDueCount: number;
  isAdmin: boolean;
  children: React.ReactNode;
}) {
  const {
    companyName,
    userName,
    roleLabel,
    orgs,
    activeOrgId,
    inspectionDueCount,
    isAdmin,
    children,
  } = props;
  const [open, setOpen] = useState(false);

  return (
    <div className="vl-app">
      <header className="sticky top-0 z-40 border-b border-[#dadadd] bg-white">
        <div className="relative mx-auto flex h-14 max-w-[1800px] items-center justify-between gap-3 px-3 text-[#1d1d1f] sm:px-4">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-[#dadadd] bg-white hover:bg-[#f6f6f5] md:hidden"
              onClick={() => setOpen(true)}
              aria-label="Otvori izbornik"
            >
              <Menu size={18} strokeWidth={1.75} />
            </button>
            <div className="min-w-0">
              <div className="flex min-w-0 items-center gap-2">
                <div className="truncate text-sm font-semibold">{companyName}</div>
                <span className="badge badge-neutral badge-tight">{roleLabel}</span>
              </div>
              {userName ? <div className="truncate text-xs text-[#55565c]">{userName}</div> : null}
            </div>
          </div>

          <div className="pointer-events-none absolute left-1/2 top-1/2 hidden -translate-x-1/2 -translate-y-1/2 sm:block">
            <Link href="/korisnik" aria-label="Korisnički portal">
              <VatroLogLogo size="sm" />
            </Link>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <NowDateTime className="hidden text-xs text-[#55565c] sm:inline" />
            <OwnerOrgSwitcher orgs={orgs} activeOrgId={activeOrgId} />
            <OwnerLogoutButton />
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-[1800px] px-3 py-5 sm:px-4">
        <div className="flex items-start">
          {open && (
            <div
              className="fixed inset-0 z-40 bg-black/40 md:hidden"
              onClick={() => setOpen(false)}
              aria-hidden="true"
            />
          )}

          <aside
            className={[
              "z-50 w-72 bg-[#1d1d1f]",
              "fixed left-0 top-0 h-dvh md:sticky md:top-20 md:h-auto md:max-h-[calc(100dvh-6rem)] md:overflow-y-auto md:rounded-md",
              "transition-transform md:translate-x-0",
              open ? "translate-x-0" : "-translate-x-full md:translate-x-0",
            ].join(" ")}
            aria-label="Izbornik"
          >
            <div className="flex h-14 items-center justify-between px-3 md:hidden">
              <div className="text-sm font-semibold text-white">Izbornik</div>
              <button
                type="button"
                className="inline-flex h-9 w-9 items-center justify-center rounded-md bg-white/10 text-white hover:bg-white/15"
                onClick={() => setOpen(false)}
                aria-label="Zatvori izbornik"
              >
                <X size={18} strokeWidth={1.75} />
              </button>
            </div>
            <OwnerNav
              inspectionDueCount={inspectionDueCount}
              isAdmin={isAdmin}
              onNavigate={() => setOpen(false)}
            />
          </aside>

          <main className="min-w-0 flex-1 md:ml-4">{children}</main>
        </div>
      </div>
    </div>
  );
}
