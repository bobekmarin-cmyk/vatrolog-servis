import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { splitEmailAddresses } from "@/lib/emailAddresses";
import { parsePartySnapshot } from "@/lib/partySnapshot";

type Db = Prisma.TransactionClient | typeof prisma;

export const MANAGER_EMAIL_REQUIRED = "Dopunite e-mail upravitelja.";
export const HISTORICAL_SEND_CONFIRM = "Naknadno slanje starog dokumenta traži potvrdu prikazanih adresa.";
export const SUPERSEDED_SEND = "Poništena ili zamijenjena izdanja se ne šalju.";

export type DeliveryOrder = {
  id: string;
  companyId: string;
  customerId: string;
  departmentId: string | null;
  buildingId: string | null;
  customer: { email: string | null; companyId: string; deletedAt: Date | null };
  department: { email: string | null; companyId: string; customerId: string } | null;
  managerProfile?: { deliveryEmails: string | null } | null;
};

export type RecipientResolution =
  | { ok: true; recipients: string[]; managerOnly: boolean; managerCustomerId: string }
  | { ok: false; error: string; status: number };

function unique(values: (string | null | undefined)[]): string[] {
  return splitEmailAddresses(...values);
}

export function managerDeliveryEmails(order: DeliveryOrder): string[] {
  const selected = order.managerProfile?.deliveryEmails?.trim();
  if (selected) return unique([selected]);
  return unique([order.customer.email]);
}

/** Jedno poslužiteljsko pravilo: kod zgrade primatelj je samo upravitelj. */
export function resolveDocumentRecipients(
  order: DeliveryOrder,
  requestedToEmail?: string | null,
): RecipientResolution {
  if (order.customer.companyId !== order.companyId || order.customer.deletedAt) {
    return { ok: false, error: "Nalog ili primatelj nije pronađen.", status: 404 };
  }

  if (order.buildingId) {
    const manager = managerDeliveryEmails(order);
    if (!manager.length) {
      return { ok: false, error: MANAGER_EMAIL_REQUIRED, status: 400 };
    }
    if (requestedToEmail != null && requestedToEmail.trim()) {
      const requested = unique([requestedToEmail]);
      const allowed = new Set(manager.map((email) => email.toLowerCase()));
      if (!requested.length || requested.some((email) => !allowed.has(email.toLowerCase()))) {
        return { ok: false, error: MANAGER_EMAIL_REQUIRED, status: 400 };
      }
    }
    return {
      ok: true,
      recipients: manager,
      managerOnly: true,
      managerCustomerId: order.customerId,
    };
  }

  const defaults = unique([order.customer.email, order.department?.email]);
  const recipients = requestedToEmail === undefined || requestedToEmail === null
    ? defaults
    : unique([requestedToEmail]);
  if (!recipients.length) {
    return { ok: false, error: "Nedostaje e-mail adresa primatelja.", status: 400 };
  }
  return {
    ok: true,
    recipients,
    managerOnly: false,
    managerCustomerId: order.customerId,
  };
}

export async function loadDeliveryOrder(db: Db, companyId: string, workOrderId: string) {
  return db.workOrder.findFirst({
    where: { id: workOrderId, companyId },
    select: {
      id: true,
      companyId: true,
      customerId: true,
      departmentId: true,
      buildingId: true,
      partySnapshot: true,
      customer: {
        select: {
          companyId: true,
          email: true,
          deletedAt: true,
          managerProfile: { select: { deliveryEmails: true } },
        },
      },
      department: { select: { companyId: true, customerId: true, email: true } },
    },
  });
}

export function asDeliveryOrder(
  order: NonNullable<Awaited<ReturnType<typeof loadDeliveryOrder>>>,
): DeliveryOrder {
  return {
    id: order.id,
    companyId: order.companyId,
    customerId: order.customerId,
    departmentId: order.departmentId,
    buildingId: order.buildingId,
    customer: order.customer,
    department: order.department,
    managerProfile: order.customer.managerProfile,
  };
}

export function issuedManagerId(snapshot: unknown, fallbackCustomerId: string): string {
  const parsed = parsePartySnapshot(snapshot);
  return parsed?.manager?.id ?? parsed?.customer.id ?? fallbackCustomerId;
}

export function recipientsChanged(stored: string, current: string[]): boolean {
  const a = unique([stored]).map((email) => email.toLowerCase()).sort().join(",");
  const b = [...current].map((email) => email.toLowerCase()).sort().join(",");
  return a !== b;
}

export async function haltJobsAwaitingConfirmation(
  db: Db,
  input: {
    companyId: string;
    workOrderId: string;
    currentManagerId: string;
    currentRecipients: string[];
  },
): Promise<number> {
  const jobs = await db.documentMailJob.findMany({
    where: {
      companyId: input.companyId,
      workOrderId: input.workOrderId,
      status: { in: ["PENDING", "PREPARING", "FAILED"] },
    },
    select: { id: true, managerCustomerId: true, recipients: true, customerId: true },
  });
  let halted = 0;
  for (const job of jobs) {
    const issuedManager = job.managerCustomerId ?? job.customerId;
    if (
      issuedManager !== input.currentManagerId ||
      recipientsChanged(job.recipients, input.currentRecipients)
    ) {
      await db.documentMailJob.update({
        where: { id: job.id },
        data: {
          awaitingConfirmation: true,
          status: "PENDING",
          error: HISTORICAL_SEND_CONFIRM,
        },
      });
      halted += 1;
    }
  }
  return halted;
}
