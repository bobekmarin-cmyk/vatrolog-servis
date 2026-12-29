"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { NavIcon, type NavIconName } from "@/components/navIcons";

const ITEMS: Array<{
  href: string;
  label: string;
  icon: NavIconName;
  badgeKey?: "inspectionDue";
  adminOnly?: true;
}> = [
  { href: "/korisnik", label: "Pregled", icon: "owner-overview" },
  { href: "/korisnik/aparati", label: "Aparati", icon: "owner-extinguishers" },
  { href: "/korisnik/pregledi", label: "Redovni pregledi", icon: "owner-inspections", badgeKey: "inspectionDue" },
  { href: "/korisnik/nalozi", label: "Servisni nalozi i dokumenti", icon: "owner-orders" },
  { href: "/korisnik/moji-servisi", label: "Moji servisi", icon: "owner-services" },
  { href: "/korisnik/korisnici", label: "Korisnici", icon: "owner-users", adminOnly: true },
];

export default function OwnerNav({
  inspectionDueCount = 0,
  isAdmin = false,
  onNavigate,
}: {
  inspectionDueCount?: number;
  isAdmin?: boolean;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  return (
    <nav className="space-y-1 px-2 py-4">
      {ITEMS.filter((it) => !it.adminOnly || isAdmin).map((it) => {
        const active = it.href === "/korisnik" ? pathname === "/korisnik" : pathname.startsWith(it.href);
        const showBadge = it.badgeKey === "inspectionDue" && inspectionDueCount > 0;
        return (
          <Link
            key={it.href}
            href={it.href}
            onClick={onNavigate}
            className={[
              "flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium",
              active ? "bg-[#b41238] text-white" : "text-white/80 hover:bg-white/10 hover:text-white",
            ].join(" ")}
            aria-current={active ? "page" : undefined}
          >
            <span className="flex w-5 justify-center">
              <NavIcon name={it.icon} />
            </span>
            <span className="min-w-0 flex-1">{it.label}</span>
            {showBadge ? (
              <span className="inline-flex min-w-[1.25rem] items-center justify-center rounded-full bg-[#b41238] px-1.5 py-0.5 text-[10px] font-bold leading-none text-white tabular-nums">
                {inspectionDueCount}
              </span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}
