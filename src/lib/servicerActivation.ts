import { prisma } from "@/lib/prisma";
import { lastMorningLogoutAt } from "@/lib/servicerStatus";

/**
 * Zatvori aktivacije započete prije zadnje 5:00 Europe/Zagreb.
 * Kraj intervala je sama granica 5:00, da kasniji izračun sati ne ovisi
 * o tome kad je netko prvi put otvorio aplikaciju.
 * Aktivacije započete nakon 5:00 ostaju otvorene.
 */
export async function ensureCompanyMorningReset(companyId: string, now = new Date()): Promise<void> {
  const cutoff = lastMorningLogoutAt(now);

  await prisma.$transaction([
    prisma.servicerActivation.updateMany({
      where: {
        companyId,
        endedAt: null,
        startedAt: { lt: cutoff },
      },
      data: { endedAt: cutoff },
    }),
    prisma.user.updateMany({
      where: {
        companyId,
        role: "SERVISER",
        activatedAt: { lt: cutoff },
      },
      data: { activatedAt: null },
    }),
  ]);
}

export async function activateServicer(opts: {
  companyId: string;
  servicerId: string;
  now?: Date;
}): Promise<void> {
  const now = opts.now ?? new Date();
  await ensureCompanyMorningReset(opts.companyId, now);

  const open = await prisma.servicerActivation.findFirst({
    where: {
      companyId: opts.companyId,
      servicerId: opts.servicerId,
      endedAt: null,
    },
    select: { id: true },
  });

  if (open) {
    await prisma.user.update({
      where: { id: opts.servicerId },
      data: { activatedAt: now },
    });
    return;
  }

  await prisma.$transaction([
    prisma.user.update({
      where: { id: opts.servicerId },
      data: { activatedAt: now },
    }),
    prisma.servicerActivation.create({
      data: {
        companyId: opts.companyId,
        servicerId: opts.servicerId,
        startedAt: now,
      },
    }),
  ]);
}

export async function deactivateServicer(opts: {
  companyId: string;
  servicerId: string;
  now?: Date;
}): Promise<void> {
  const now = opts.now ?? new Date();
  await prisma.$transaction([
    prisma.servicerActivation.updateMany({
      where: {
        companyId: opts.companyId,
        servicerId: opts.servicerId,
        endedAt: null,
      },
      data: { endedAt: now },
    }),
    prisma.user.updateMany({
      where: { id: opts.servicerId, companyId: opts.companyId },
      data: { activatedAt: null },
    }),
  ]);
}

/** Ručna odjava: zatvori sve otvorene aktivacije tvrtke i makni activatedAt. Povijest ostaje. */
export async function deactivateAllCompanyServicers(
  companyId: string,
  now = new Date(),
): Promise<void> {
  await prisma.$transaction([
    prisma.servicerActivation.updateMany({
      where: { companyId, endedAt: null },
      data: { endedAt: now },
    }),
    prisma.user.updateMany({
      where: { companyId, role: "SERVISER", activatedAt: { not: null } },
      data: { activatedAt: null },
    }),
  ]);
}
