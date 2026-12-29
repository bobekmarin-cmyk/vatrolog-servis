/**
 * Zaključavanje naloga: nema praznih placeholdera, a svaki uneseni aparat
 * mora biti servisiran ili rashodovan.
 */

export type LockGuardItem = {
  isPlaceholder: boolean;
  extinguisherId: string | null;
  servicedAt: Date | null;
  extinguisher?: {
    status?: string | null;
    scrapReason?: string | null;
    scrappedAt?: Date | null;
  } | null;
};

export function isScrappedExtinguisher(
  ex: LockGuardItem["extinguisher"],
): boolean {
  if (!ex) return false;
  return ex.status === "SCRAPPED" || !!ex.scrapReason || !!ex.scrappedAt;
}

/** Polja koja vraćaju aparat iz rashoda u aktivno stanje. */
export function clearedScrapFields(): {
  status: "ACTIVE";
  scrappedAt: null;
  scrapReason: null;
} {
  return {
    status: "ACTIVE",
    scrappedAt: null,
    scrapReason: null,
  };
}

export function workOrderLockBlockers(items: LockGuardItem[]): {
  placeholderCount: number;
  unfinishedCount: number;
} {
  let placeholderCount = 0;
  let unfinishedCount = 0;
  for (const item of items) {
    if (item.isPlaceholder || !item.extinguisherId) {
      placeholderCount += 1;
      continue;
    }
    const scrapped = isScrappedExtinguisher(item.extinguisher);
    if (!item.servicedAt && !scrapped) unfinishedCount += 1;
  }
  return { placeholderCount, unfinishedCount };
}

export function workOrderLockBlockMessage(items: LockGuardItem[]): string | null {
  const { placeholderCount, unfinishedCount } = workOrderLockBlockers(items);
  if (placeholderCount === 0 && unfinishedCount === 0) return null;

  const parts: string[] = [];
  if (placeholderCount > 0) {
    parts.push(
      placeholderCount === 1
        ? "ostao je 1 prazan placeholder"
        : `ostalo je ${placeholderCount} praznih placeholdera`,
    );
  }
  if (unfinishedCount > 0) {
    parts.push(
      unfinishedCount === 1
        ? "1 aparat nije servisiran ni rashodovan"
        : `${unfinishedCount} aparata nije servisirano ni rashodovano`,
    );
  }
  return `Nalog se ne može zaključati: ${parts.join(", ")}. Svi placeholderi moraju biti popunjeni aparatima, a svi aparati servisirani ili rashodovani.`;
}
