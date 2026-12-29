"use client";

import type { LucideIcon } from "lucide-react";
import {
  Bell,
  Building2,
  CalendarDays,
  ChartColumn,
  ClipboardCheck,
  ClipboardList,
  Factory,
  FileText,
  FireExtinguisher,
  HeartPulse,
  Inbox,
  KeyRound,
  LayoutDashboard,
  Library,
  Mail,
  Mailbox,
  Package,
  QrCode,
  ScrollText,
  Settings,
  Shield,
  ShoppingCart,
  Tags,
  Users,
  Warehouse,
  Wrench,
} from "lucide-react";

export const NAV_ICON_NAMES = [
  "dashboard",
  "work-orders",
  "delivery-notes",
  "warehouse-parts",
  "warehouse-labels",
  "qr-labels",
  "sales-orders",
  "sales-warehouse",
  "customers",
  "service-plan",
  "email-log",
  "operations",
  "extinguishers",
  "users",
  "settings",
  "notifications",
  "platform-dashboard",
  "registration-requests",
  "companies",
  "platform-customers",
  "owners",
  "manufacturers",
  "catalog",
  "email-templates",
  "platform-email-log",
  "health",
  "audit",
  "owner-overview",
  "owner-extinguishers",
  "owner-inspections",
  "owner-orders",
  "owner-services",
  "owner-users",
] as const;

export type NavIconName = (typeof NAV_ICON_NAMES)[number];

const ICONS: Record<NavIconName, LucideIcon> = {
  dashboard: LayoutDashboard,
  "work-orders": ClipboardList,
  "delivery-notes": FileText,
  "warehouse-parts": Package,
  "warehouse-labels": Tags,
  "qr-labels": QrCode,
  "sales-orders": ShoppingCart,
  "sales-warehouse": Warehouse,
  customers: Building2,
  "service-plan": CalendarDays,
  "email-log": Mail,
  operations: ChartColumn,
  extinguishers: FireExtinguisher,
  users: Users,
  settings: Settings,
  notifications: Bell,
  "platform-dashboard": LayoutDashboard,
  "registration-requests": Inbox,
  companies: Building2,
  "platform-customers": Users,
  owners: KeyRound,
  manufacturers: Factory,
  catalog: Library,
  "email-templates": ScrollText,
  "platform-email-log": Mailbox,
  health: HeartPulse,
  audit: Shield,
  "owner-overview": LayoutDashboard,
  "owner-extinguishers": FireExtinguisher,
  "owner-inspections": ClipboardCheck,
  "owner-orders": FileText,
  "owner-services": Wrench,
  "owner-users": Users,
};

export function NavIcon({
  name,
  className,
  size = 16,
}: {
  name?: NavIconName;
  className?: string;
  size?: number;
}) {
  if (!name) return null;
  const Icon = ICONS[name];
  if (!Icon) return null;
  return <Icon className={className} size={size} strokeWidth={1.75} aria-hidden />;
}
