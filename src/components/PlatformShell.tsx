"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Menu, X } from "lucide-react";
import NowDateTime from "@/components/NowDateTime";
import PlatformLogoutButton from "@/components/PlatformLogoutButton";
import { NavIcon, type NavIconName } from "@/components/navIcons";

export type PlatformNavItem = {
  href: string;
  label: string;
  icon?: NavIconName;
};

export type PlatformNavSection = {
  /** Label sekcije (mali uppercase header). Ako je prazan, sekcija se renderira bez naslova. */
  label?: string;
  items: PlatformNavItem[];
};

function NavItem({ href, label, icon }: PlatformNavItem) {
  const pathname = usePathname();
  const active = pathname === href || (href !== "/platform" && pathname.startsWith(href + "/"));

  return (
    <Link
      href={href}
      className={[
        "group flex items-center gap-2 rounded-md px-3 py-2 text-sm",
        active ? "bg-[#b41238] text-white" : "text-white/80 hover:bg-white/10 hover:text-white",
      ].join(" ")}
      aria-current={active ? "page" : undefined}
    >
      {icon ? (
        <span className="flex w-5 justify-center">
          <NavIcon name={icon} />
        </span>
      ) : null}
      <span className="font-medium">{label}</span>
    </Link>
  );
}

export default function PlatformShell(props: {
  title: string;
  roleLabel: string;
  /** Ravna lista (legacy) ili lista sekcija s naslovima. */
  nav: PlatformNavItem[] | PlatformNavSection[];
  children: React.ReactNode;
}) {
  const { title, roleLabel, nav, children } = props;
  const [open, setOpen] = useState(false);

  const sections: PlatformNavSection[] = isSectioned(nav) ? nav : [{ items: nav }];

  return (
    <div className="vl-app">
      {/* TOP BAR */}
      <header className="sticky top-0 z-40 border-b border-[#dadadd] bg-white">
        <div className="mx-auto flex h-14 max-w-[1800px] items-center justify-between gap-3 px-3 text-[#1d1d1f] sm:px-4">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-[#dadadd] bg-white hover:bg-[#f6f6f5] md:hidden"
              onClick={() => setOpen(true)}
              aria-label="Otvori izbornik"
            >
              <Menu size={18} strokeWidth={1.75} />
            </button>

            <div className="flex min-w-0 items-center gap-2">
              <div className="truncate text-sm font-semibold">{title}</div>
              <span className="badge badge-neutral badge-tight">{roleLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <NowDateTime className="hidden text-xs text-[#55565c] sm:inline" />
            <PlatformLogoutButton className="btn btn-outline" label="Odjava" />
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-[1800px] px-3 py-5 sm:px-4">
        <div className="flex items-start">
          {/* MOBILE OVERLAY */}
          {open && (
            <div className="fixed inset-0 z-40 bg-black/40 md:hidden" onClick={() => setOpen(false)} aria-hidden="true" />
          )}

          {/* SIDEBAR */}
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

            <nav className="px-2 py-4">
              {sections.map((section, idx) => (
                <div key={section.label ?? `s-${idx}`} className={idx === 0 ? "" : "mt-5"}>
                  {section.label ? (
                    <div className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-white/40">
                      {section.label}
                    </div>
                  ) : null}
                  <div className="space-y-1">
                    {section.items.map((i) => (
                      <NavItem key={i.href} href={i.href} label={i.label} icon={i.icon} />
                    ))}
                  </div>
                </div>
              ))}
            </nav>
          </aside>

          {/* CONTENT */}
          <div className="min-w-0 flex-1 md:ml-4">
            <div className="px-1 py-1 sm:px-0">{children}</div>
          </div>
        </div>
      </div>
    </div>
  );
}

function isSectioned(nav: PlatformNavItem[] | PlatformNavSection[]): nav is PlatformNavSection[] {
  return nav.length > 0 && "items" in (nav[0] as object);
}
