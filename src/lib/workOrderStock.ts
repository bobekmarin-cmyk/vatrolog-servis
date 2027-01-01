import type { PrismaClient } from "@prisma/client";
import { reconcilePartStockForWorkOrder } from "@/lib/partStock";
import { reconcileLabelsForWorkOrder } from "@/lib/serviceLabels";

type Tx = PrismaClient | (Parameters<PrismaClient["$transaction"]>[0] extends (arg: infer T) => unknown ? T : never);

/**
 * Nakon spremanja, izmjene, reseta ili brisanja servisa uskladi skladište
 * dijelova i naljepnica s trenutnim stanjem naloga. Company scoping ide
 * preko companyId na stavkama i zalihama.
 */
export async function reconcileWorkOrderStock(
  tx: Tx,
  params: { companyId: string; workOrderId: string },
) {
  const parts = await reconcilePartStockForWorkOrder(
    tx as Parameters<typeof reconcilePartStockForWorkOrder>[0],
    params,
  );
  const labels = await reconcileLabelsForWorkOrder(
    tx as Parameters<typeof reconcileLabelsForWorkOrder>[0],
    params,
  );
  return { parts, labels };
}
