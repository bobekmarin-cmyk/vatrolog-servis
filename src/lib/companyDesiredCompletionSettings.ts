import { prisma } from "@/lib/prisma";
import type { AccountRole } from "@/lib/auth";
import {
  normalizeDesiredCompletionWorkingDays,
  parseDesiredCompletionWorkingDays,
} from "@/lib/desiredCompletionDue";

export class DesiredCompletionSettingsError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "DesiredCompletionSettingsError";
    this.status = status;
  }
}

export async function readCompanyDesiredCompletionWorkingDays(companyId: string): Promise<number> {
  const company = await prisma.company.findFirst({
    where: { id: companyId },
    select: { desiredCompletionWorkingDays: true },
  });
  return normalizeDesiredCompletionWorkingDays(company?.desiredCompletionWorkingDays);
}

/**
 * Mijenja rok samo za tvrtku iz sesije. Tuđi companyId i radionica se odbijaju.
 * Ne dira dueAt na postojećim nalozima.
 */
export async function updateCompanyDesiredCompletionWorkingDays(args: {
  actorRole: AccountRole;
  actorCompanyId: string;
  targetCompanyId: string;
  rawDays: unknown;
}): Promise<number> {
  if (args.actorRole !== "ADMIN") {
    throw new DesiredCompletionSettingsError("Nemate ovlasti.", 403);
  }
  if (!args.actorCompanyId || args.actorCompanyId !== args.targetCompanyId) {
    throw new DesiredCompletionSettingsError("Nemate ovlasti za postavke ove tvrtke.", 403);
  }
  const parsed = parseDesiredCompletionWorkingDays(args.rawDays);
  if (!parsed.ok) {
    throw new DesiredCompletionSettingsError(parsed.error, 400);
  }

  const updated = await prisma.company.updateMany({
    where: { id: args.actorCompanyId },
    data: { desiredCompletionWorkingDays: parsed.value },
  });
  if (updated.count !== 1) {
    throw new DesiredCompletionSettingsError("Tvrtka nije pronađena.", 404);
  }
  return parsed.value;
}
