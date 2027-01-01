import type { PrismaClient } from "@prisma/client";

type Tx = PrismaClient | (Parameters<PrismaClient["$transaction"]>[0] extends (arg: infer T) => unknown ? T : never);

async function lockWorkOrderRow(
  client: PrismaClient,
  params: { companyId: string; workOrderId: string },
): Promise<void> {
  const order = await client.workOrder.findFirst({
    where: { id: params.workOrderId, companyId: params.companyId },
    select: { id: true },
  });
  if (!order) {
    throw new Error("Radni nalog nije pronađen za ovu tvrtku.");
  }
  // Row lock: dva istovremena spremanja servisa na istom nalogu ne smiju
  // dvaput skinuti istu količinu.
  await client.workOrder.update({
    where: { id: params.workOrderId },
    data: { updatedAt: new Date() },
  });
}

async function applyPartStockDelta(
  client: PrismaClient,
  params: { companyId: string; partId: string; delta: number },
): Promise<{ stockQty: number; minStockQty: number } | null> {
  if (params.delta === 0) return null;

  // Native upsert + atomic decrement: dva naloga koja istovremeno skidaju
  // isti dio ne smiju prepisati jedan drugome količinu. Prvi red se stvara
  // istim upsertom, pa ni prvo skidanje ne gubi odbitak.
  const row = await client.partStock.upsert({
    where: { companyId_partId: { companyId: params.companyId, partId: params.partId } },
    create: {
      companyId: params.companyId,
      partId: params.partId,
      stockQty: -params.delta,
      minStockQty: 0,
    },
    update: {
      stockQty: { decrement: params.delta },
    },
  });
  return { stockQty: row.stockQty, minStockQty: row.minStockQty };
}

/**
 * Uskladi stanje dijelova s trenutno spremljenim servisima naloga.
 * Snapshot (WorkOrderPartConsumption) pamti što je već skinuto, pa ponovno
 * spremanje, zaključavanje ili otključavanje ne skida istu količinu dvaput.
 * Stanje smije ići u minus.
 */
export async function reconcilePartStockForWorkOrder(
  tx: Tx,
  params: { companyId: string; workOrderId: string },
): Promise<{ decremented: number; lowStock: Array<{ partId: string; stockQty: number; minStockQty: number }> }> {
  const client = tx as PrismaClient;
  await lockWorkOrderRow(client, params);

  const parts = await client.workOrderItemPart.findMany({
    where: { companyId: params.companyId, workOrderItem: { workOrderId: params.workOrderId } },
    select: { partId: true, quantity: true },
  });

  const desired = new Map<string, number>();
  for (const p of parts) {
    desired.set(p.partId, (desired.get(p.partId) ?? 0) + (p.quantity ?? 1));
  }

  const snapshotRows = await client.workOrderPartConsumption.findMany({
    where: { workOrderId: params.workOrderId },
    select: { partId: true, quantity: true },
  });
  const snapshot = new Map(snapshotRows.map((row) => [row.partId, row.quantity]));

  const partIds = new Set([...desired.keys(), ...snapshot.keys()]);
  const lowStock: Array<{ partId: string; stockQty: number; minStockQty: number }> = [];
  let decremented = 0;

  for (const partId of partIds) {
    const nextQty = desired.get(partId) ?? 0;
    const prevQty = snapshot.get(partId) ?? 0;
    const delta = nextQty - prevQty;
    if (delta === 0) continue;

    const applied = await applyPartStockDelta(client, {
      companyId: params.companyId,
      partId,
      delta,
    });
    if (applied) {
      decremented++;
      if (delta > 0 && applied.stockQty <= applied.minStockQty) {
        lowStock.push({ partId, stockQty: applied.stockQty, minStockQty: applied.minStockQty });
      }
    }

    if (nextQty === 0) {
      await client.workOrderPartConsumption.deleteMany({
        where: { workOrderId: params.workOrderId, partId },
      });
    } else if (prevQty === 0) {
      await client.workOrderPartConsumption.create({
        data: { workOrderId: params.workOrderId, partId, quantity: nextQty },
      });
    } else {
      await client.workOrderPartConsumption.update({
        where: { workOrderId_partId: { workOrderId: params.workOrderId, partId } },
        data: { quantity: nextQty },
      });
    }
  }

  return { decremented, lowStock };
}

/**
 * Zaključavanje i dalje zove ovu funkciju kao sigurnosnu mrežu za otvorene
 * naloge čiji su servisi spremljeni prije skidanja na spremanju. Ako je
 * snapshot već usklađen, stanje se ne dira.
 */
export async function decrementStockForWorkOrder(
  tx: Tx,
  params: { companyId: string; workOrderId: string },
): Promise<{ decremented: number; lowStock: Array<{ partId: string; stockQty: number; minStockQty: number }> }> {
  return reconcilePartStockForWorkOrder(tx, params);
}

/**
 * Vrati na stanje sve što je po snapshotu ranije skinuto i pobriši snapshot.
 * Otključavanje ovo više ne zove: servisi ostaju spremljeni, pa stanje mora
 * ostati umanjeno.
 */
export async function restoreStockForWorkOrder(
  tx: Tx,
  params: { companyId: string; workOrderId: string },
): Promise<{ restored: number }> {
  const client = tx as PrismaClient;

  const rows = await client.workOrderPartConsumption.findMany({
    where: { workOrderId: params.workOrderId },
    select: { partId: true, quantity: true },
  });

  let restored = 0;
  for (const row of rows) {
    await applyPartStockDelta(client, {
      companyId: params.companyId,
      partId: row.partId,
      delta: -row.quantity,
    });
    restored++;
  }

  if (rows.length > 0) {
    await client.workOrderPartConsumption.deleteMany({
      where: { workOrderId: params.workOrderId },
    });
    return { restored };
  }

  const parts = await client.workOrderItemPart.findMany({
    where: { companyId: params.companyId, workOrderItem: { workOrderId: params.workOrderId } },
    select: { partId: true, quantity: true },
  });

  const totalByPart = new Map<string, number>();
  for (const p of parts) {
    totalByPart.set(p.partId, (totalByPart.get(p.partId) ?? 0) + (p.quantity ?? 1));
  }

  for (const [partId, qty] of totalByPart) {
    await applyPartStockDelta(client, {
      companyId: params.companyId,
      partId,
      delta: -qty,
    });
    restored++;
  }

  return { restored };
}
