"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { ChevronDown, ChevronRight, Menu, Pin, X } from "lucide-react";
import LogoutButton from "@/components/LogoutButton";
import NowDateTime from "@/components/NowDateTime";
import ServicerActivationDropdown from "@/components/ServicerActivationDropdown";
import ServicerMorningPinModal from "@/components/ServicerMorningPinModal";
import VatroLogLogo from "@/components/VatroLogLogo";
import { useShellLayout } from "@/components/ShellLayoutContext";
import { NavIcon, type NavIconName } from "@/components/navIcons";
import { APP_NAME, APP_VERSION } from "@/lib/appVersion";

export type CompanyNavItem = {
  href: string;
  label: string;
  icon?: NavIconName;
  /** Ako je zadano, stavka je aktivna kad pathname odgovara nekom od prefiksa (npr. skladište dijelova + manufacturer + primke). */
  activePathPrefixes?: string[];
  /** Isključi specifičnije rute (npr. /customers/managers dok je Kupci /customers). */
  excludePathPrefixes?: string[];
  /** Crveni broj uz stavku (npr. broj nepročitanih obavijesti). 0 / undefined => bez badgea. */
  badgeCount?: number;
};

export type CompanyNavSection = {
  title?: string;
  items: CompanyNavItem[];
  /** Prikaz kao neaktivna / uskoro (zasivljeno, bez navigacije). */
  inactiveSection?: boolean;
  /** Stavke su skrivene dok korisnik ne klikne naslov sekcije (npr. Izvještaji, Admin). */
  collapsible?: boolean;
};

/** Širina privremeno proširenog izbornika koji prelazi preko sadržaja (= w-72). */
const RAIL_OVERLAY_WIDTH = "18rem";

function pathMatches(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

function isItemActive(pathname: string, item: CompanyNavItem): boolean {
  if (item.excludePathPrefixes?.some((p) => pathMatches(pathname, p))) return false;
  if (item.activePathPrefixes?.length) {
    return item.activePathPrefixes.some((p) => pathMatches(pathname, p));
  }
  const { href } = item;
  if (href === "/dashboard") return pathname === "/dashboard";
  return pathMatches(pathname, href);
}

function NavBadge({ count }: { count: number }) {
  const label = count > 99 ? "99+" : String(count);
  return (
    <span
      className="ml-auto inline-flex min-w-[1.25rem] items-center justify-center rounded-full bg-[#b41238] px-1.5 py-0.5 text-[10px] font-bold leading-none text-white tabular-nums"
      aria-label={`${count} nepročitanih`}
    >
      {label}
    </span>
  );
}

function RailBadge({ count }: { count: number }) {
  const label = count > 9 ? "9+" : String(count);
  return (
    <span
      className="absolute -right-0.5 -top-0.5 inline-flex min-w-[1rem] items-center justify-center rounded-full bg-[#b41238] px-1 py-0.5 text-[9px] font-bold leading-none text-white tabular-nums"
      aria-label={`${count} nepročitanih`}
    >
      {label}
    </span>
  );
}

function NavItem(item: CompanyNavItem & { disabled?: boolean }) {
  const { href, label, icon, disabled, badgeCount } = item;
  const pathname = usePathname();
  const active = !disabled && isItemActive(pathname, item);
  const showBadge = !disabled && typeof badgeCount === "number" && badgeCount > 0;

  if (disabled) {
    return (
      <span
        className="flex cursor-not-allowed items-center gap-2 rounded-md px-3 py-2 text-sm text-white/55"
        title="Modul prodaje još nije aktivan — uskoro."
        aria-disabled="true"
      >
        {icon ? (
          <span className="flex w-5 justify-center opacity-50">
            <NavIcon name={icon} />
          </span>
        ) : null}
        <span className="font-medium">{label}</span>
      </span>
    );
  }

  return (
    <Link
      href={href}
      // Sidebar je uvijek u vidnom polju, pa bi Next prefetchao SVE stavke na
      // svakom otvaranju stranice — a svaki prefetch je pun server render s
      // vlastitim upitima. To je bio najveci izvor suvisnog opterecenja.
      prefetch={false}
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
      {showBadge ? <NavBadge count={badgeCount as number} /> : null}
    </Link>
  );
}

function RailNavItem(item: CompanyNavItem & { disabled?: boolean }) {
  const { href, label, icon, disabled, badgeCount } = item;
  const pathname = usePathname();
  const active = !disabled && isItemActive(pathname, item);
  const showBadge = !disabled && typeof badgeCount === "number" && badgeCount > 0;

  const inner = (
    <>
      <span aria-hidden className="leading-none">
        {icon ? <NavIcon name={icon} size={18} /> : label.slice(0, 1)}
      </span>
      {showBadge ? <RailBadge count={badgeCount as number} /> : null}
    </>
  );

  if (disabled) {
    return (
      <span
        className="relative flex h-10 w-10 cursor-not-allowed items-center justify-center rounded-md text-white/40"
        title={`${label} — uskoro`}
        aria-disabled="true"
      >
        {inner}
      </span>
    );
  }

  return (
    <Link
      href={href}
      prefetch={false}
      className={[
        "relative flex h-10 w-10 items-center justify-center rounded-md",
        active ? "bg-[#b41238] text-white" : "text-white/75 hover:bg-white/10 hover:text-white",
      ].join(" ")}
      title={label}
      aria-label={label}
      aria-current={active ? "page" : undefined}
    >
      {inner}
    </Link>
  );
}

function SectionHeader({
  title,
  isActive,
  muted,
  collapsible,
  expanded,
  onToggle,
}: {
  title: string;
  isActive: boolean;
  muted?: boolean;
  collapsible?: boolean;
  expanded?: boolean;
  onToggle?: () => void;
}) {
  const cls = [
    "px-3 pt-3 pb-1 text-[10px] font-semibold uppercase tracking-wider",
    muted ? "text-white/45" : isActive ? "text-white/85" : "text-white/65",
  ].join(" ");

  if (collapsible && onToggle) {
    return (
      <button
        type="button"
        className={cls + " flex w-full items-center justify-between gap-2 text-left hover:text-white"}
        onClick={onToggle}
        aria-expanded={expanded}
      >
        <span>{title}</span>
        <span className="opacity-80" aria-hidden>
          {expanded ? <ChevronDown size={14} strokeWidth={1.75} /> : <ChevronRight size={14} strokeWidth={1.75} />}
        </span>
      </button>
    );
  }

  return <div className={cls}>{title}</div>;
}

function BrandMark() {
  return (
    <span
      className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-[#b41238] text-sm font-black text-white"
      aria-hidden
    >
      V
    </span>
  );
}

export default function CompanyShell(props: {
  companyName: string;
  roleLabel: string;
  sections: CompanyNavSection[];
  topBarExtra?: React.ReactNode;
  activeServicerCount?: number;
  requireMorningPin?: boolean;
  initialHasAnyPin?: boolean;
  initialServicers?: Array<{ id: string; fullName: string; hasPin: boolean; activeToday: boolean }>;
  children: React.ReactNode;
}) {
  const {
    companyName,
    roleLabel,
    sections,
    topBarExtra,
    activeServicerCount,
    requireMorningPin,
    initialHasAnyPin,
    initialServicers,
    children,
  } = props;
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const [manualSectionOpen, setManualSectionOpen] = useState<Record<string, boolean | undefined>>({});

  const { contentDrawerOpen } = useShellLayout();
  const [railHovered, setRailHovered] = useState(false);
  const [railPinned, setRailPinned] = useState(false);

  // Svaki novi drawer kreće od skupljene trake (hover/pin se ne pamte).
  const [lastDrawerOpen, setLastDrawerOpen] = useState(contentDrawerOpen);
  if (lastDrawerOpen !== contentDrawerOpen) {
    setLastDrawerOpen(contentDrawerOpen);
    setRailHovered(false);
    setRailPinned(false);
  }

  const railMode = contentDrawerOpen;
  const railExpanded = railMode && (railHovered || railPinned);

  function renderSections(collapsed: boolean) {
    return sections.map((section, idx) => {
      if (section.items.length === 0) return null;
      const sectionActive =
        !section.inactiveSection && section.items.some((i) => isItemActive(pathname, i));
      const sectionKey = section.title ?? `nav-${idx}`;
      const hasActiveInSection = section.items.some((i) => isItemActive(pathname, i));
      const expanded = hasActiveInSection
        ? true
        : manualSectionOpen[sectionKey] !== undefined
          ? (manualSectionOpen[sectionKey] as boolean)
          : !section.collapsible;

      if (collapsed) {
        return (
          <div key={idx} className={section.inactiveSection ? "opacity-[0.52]" : undefined}>
            <div className="flex flex-col items-center gap-1">
              {section.items.map((i) => (
                <RailNavItem key={i.href} {...i} disabled={section.inactiveSection} />
              ))}
            </div>
            {idx !== sections.length - 1 && <div className="mx-auto my-2 h-px w-6 bg-white/15" />}
          </div>
        );
      }

      return (
        <div key={idx} className={section.inactiveSection ? "rounded-md opacity-[0.52]" : undefined}>
          {section.title ? (
            <SectionHeader
              title={section.title}
              isActive={sectionActive}
              muted={section.inactiveSection}
              collapsible={section.collapsible}
              expanded={section.collapsible ? expanded : undefined}
              onToggle={
                section.collapsible
                  ? () => {
                      setManualSectionOpen((prev) => ({
                        ...prev,
                        [sectionKey]: !expanded,
                      }));
                    }
                  : undefined
              }
            />
          ) : null}
          {section.collapsible && !expanded ? null : (
            <div className="space-y-1">
              {section.items.map((i) => (
                <NavItem key={i.href} {...i} disabled={section.inactiveSection} />
              ))}
            </div>
          )}
          {idx !== sections.length - 1 && <div className="my-3 h-px bg-white/10" />}
        </div>
      );
    });
  }

  return (
    <div className="vl-app">
      {/* TOP BAR */}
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

            <div className="flex min-w-0 items-center gap-2">
              <div className="truncate text-sm font-semibold">{companyName}</div>
              <span className="badge badge-neutral badge-tight">{roleLabel}</span>
            </div>
          </div>

          <div className="pointer-events-none absolute left-1/2 top-1/2 hidden -translate-x-1/2 -translate-y-1/2 md:block">
            <VatroLogLogo size="sm" />
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <NowDateTime className="hidden text-xs text-[#55565c] sm:inline" />
            {topBarExtra}
            <ServicerActivationDropdown initialActiveCount={activeServicerCount ?? 0} />
            <LogoutButton className="btn btn-outline" label="Odjava" />
            {requireMorningPin === true ? (
              <ServicerMorningPinModal
                requireOnLoad
                initialHasAnyPin={initialHasAnyPin !== false}
                initialServicers={initialServicers ?? []}
              />
            ) : null}
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-[1800px] px-3 py-5 sm:px-4">
        <div className="flex items-start gap-0">
          {/* MOBILE OVERLAY */}
          {open && (
            <div
              className="fixed inset-0 z-40 bg-black/40 md:hidden"
              onClick={() => setOpen(false)}
              aria-hidden="true"
            />
          )}

          {/* SIDEBAR */}
          <aside
            className={[
              "z-50 w-72 bg-[#1d1d1f]",
              "fixed left-0 top-0 h-dvh",
              "transition-transform",
              open ? "translate-x-0" : "-translate-x-full",
              "md:sticky md:left-auto md:top-20 md:h-auto md:translate-x-0 md:rounded-md",
              "md:transition-[width] md:duration-200 md:ease-out",
              // Iznad backdropa drawera da izbornik ostane upotrebljiv dok je drawer otvoren.
              railMode
                ? "md:z-[9999] md:w-[4.25rem] md:overflow-visible md:rounded-none md:bg-transparent"
                : "md:z-auto md:w-72 md:max-h-[calc(100dvh-6rem)] md:overflow-y-auto",
            ].join(" ")}
            aria-label="Izbornik"
            onMouseEnter={railMode ? () => setRailHovered(true) : undefined}
            onMouseLeave={railMode ? () => setRailHovered(false) : undefined}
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

            {/* MOBITEL + normalni desktop izbornik */}
            <nav className={["space-y-2 px-2 py-4", railMode ? "md:hidden" : ""].join(" ")}>
              {renderSections(false)}
            </nav>

            {/* DESKTOP TRAKA S IKONAMA (dok je drawer otvoren) */}
            {railMode ? (
              <div className="hidden md:block">
                <div
                  className={[
                    "flex flex-col items-center gap-1 rounded-md bg-[#1d1d1f] px-2 py-4",
                    "transition-opacity duration-150",
                    railExpanded ? "opacity-0" : "opacity-100",
                  ].join(" ")}
                >
                  <div className="mb-2">
                    <BrandMark />
                  </div>
                  {renderSections(true)}
                </div>

                {/* Privremeno prošireni izbornik preko sadržaja */}
                <div
                  className={[
                    "absolute left-0 top-0 max-h-[calc(100dvh-6rem)] overflow-y-auto rounded-md bg-[#1d1d1f]",
                    "transition-opacity duration-150",
                    railExpanded
                      ? "pointer-events-auto opacity-100"
                      : "pointer-events-none opacity-0",
                  ].join(" ")}
                  style={{ width: RAIL_OVERLAY_WIDTH }}
                  aria-hidden={!railExpanded}
                >
                  <div className="flex items-center justify-between gap-2 px-4 pt-4">
                    <div className="flex items-center gap-2">
                      <BrandMark />
                      <span className="text-sm font-semibold text-white">Izbornik</span>
                    </div>
                    <button
                      type="button"
                      className={[
                        "inline-flex h-8 w-8 items-center justify-center rounded-md text-xs",
                        railPinned
                          ? "bg-white/20 text-white"
                          : "text-white/70 hover:bg-white/10 hover:text-white",
                      ].join(" ")}
                      onClick={() => setRailPinned((v) => !v)}
                      title={railPinned ? "Otkvači izbornik" : "Prikvači izbornik"}
                      aria-label={railPinned ? "Otkvači izbornik" : "Prikvači izbornik"}
                      aria-pressed={railPinned}
                    >
                      <Pin size={14} strokeWidth={1.75} aria-hidden />
                    </button>
                  </div>
                  <nav className="space-y-2 px-2 py-4">{renderSections(false)}</nav>
                </div>
              </div>
            ) : null}
          </aside>

          {/* CONTENT */}
          <div className="min-w-0 flex-1 md:ml-4">
            <div className="px-1 py-1 sm:px-0">{children}</div>
          </div>
        </div>

        {/* Global app footer sa legal linkovima */}
        <footer className="mt-4 px-2 text-xs text-[#55565c]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              {APP_NAME} v{APP_VERSION}
            </div>
            {/* prefetch={false}: legal stranice se otvaraju rijetko, a u footeru
                su na svakoj stranici — bez ovoga se prefetchaju stalno. */}
            <nav className="flex flex-wrap gap-3">
              <Link href="/admin/privacy" prefetch={false} className="hover:text-[#1d1d1f]">
                Privatnost i GDPR
              </Link>
              <Link href="/legal/terms" prefetch={false} className="hover:text-[#1d1d1f]">
                Uvjeti
              </Link>
              <Link href="/legal/privacy" prefetch={false} className="hover:text-[#1d1d1f]">
                Politika privatnosti
              </Link>
              <Link href="/legal/dpa" prefetch={false} className="hover:text-[#1d1d1f]">
                DPA
              </Link>
              <Link href="/legal/impressum" prefetch={false} className="hover:text-[#1d1d1f]">
                Impressum
              </Link>
            </nav>
          </div>
        </footer>
      </div>
    </div>
  );
}
