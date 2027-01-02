import type { AccountRole } from "@/lib/auth";

export type WorkOrderItemDeleteDecision =
  | { allowed: true }
  | { allowed: false; status: 403 | 409; error: string };

/**
 * Admin briše bilo koju stavku, uključujući servisirane.
 * Radionica briše placeholdere i aparate koji još nisu servisirani.
 * Zaključan nalog ostaje blokiran za sve.
 */
export function decideWorkOrderItemDelete(args: {
  role: AccountRole;
  orderStatus: string;
  isPlaceholder: boolean;
  servicedAt: Date | string | null;
}): WorkOrderItemDeleteDecision {
  if (args.orderStatus === "LOCKED") {
    return { allowed: false, status: 409, error: "Nalog je zaključan." };
  }
  if (args.role === "ADMIN") {
    return { allowed: true };
  }
  if (args.role === "WORKSHOP") {
    if (args.servicedAt) {
      return {
        allowed: false,
        status: 403,
        error: "Servisirani aparat može obrisati samo admin.",
      };
    }
    return { allowed: true };
  }
  return { allowed: false, status: 403, error: "Samo admin može brisati stavke." };
}

export function canShowWorkOrderItemDelete(role: AccountRole, serviced: boolean): boolean {
  return role === "ADMIN" || (role === "WORKSHOP" && !serviced);
}
