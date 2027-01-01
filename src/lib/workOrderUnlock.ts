import { prisma } from "@/lib/prisma";

/**
 * Tenant otključavanje zaključanog naloga: vraća status u IN_PROGRESS.
 * Dijelovi i naljepnice ostaju skinuti jer su servisi i dalje spremljeni.
 * Snapshot potrošnje ostaje, pa ponovno zaključavanje ne skida stanje drugi put.
 */
export async function unlockWorkOrderCore(companyId: string, workOrderId: string) {
  return prisma.$transaction(async (tx) => {
    const order = await tx.workOrder.findFirst({
      where: { id: workOrderId, companyId },
      select: { id: true },
    });
    if (!order) {
      throw new Error("Radni nalog nije pronađen za ovu tvrtku.");
    }
    await tx.workOrder.update({
      where: { id: workOrderId },
      data: {
        status: "IN_PROGRESS",
        lockedAt: null,
        lockedById: null,
        finishedAt: null,
        lastUnlockedAt: new Date(),
      },
    });
    return {
      labelResult: { reverted: 0 },
      stockResult: { restored: 0 },
    };
  });
}

/**
 * Vendor (platforma) otključavanje: SAMO otključa nalog. Skladište se ne
 * dira — servisi ostaju spremljeni, a stanje je već umanjeno pri servisu.
 */
export async function unlockWorkOrderStatusOnly(workOrderId: string) {
  await prisma.workOrder.update({
    where: { id: workOrderId },
    data: {
      status: "IN_PROGRESS",
      lockedAt: null,
      lockedById: null,
      lastUnlockedAt: new Date(),
    },
  });
}

/**
 * Postoji li za nalog račun u e-računima (koncept ili izdan)? Takav nalog
 * tenant (admin/workshop) više ne smije otključati — samo vendor iznimno.
 */
export async function hasBlockingInvoice(workOrderId: string): Promise<boolean> {
  const invoice = await prisma.workOrderInvoice.findUnique({
    where: { workOrderId },
    select: { status: true },
  });
  return !!invoice && invoice.status !== "ERROR";
}
