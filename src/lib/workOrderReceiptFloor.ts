/**
 * Brisanje stavki na nalogu: placeholderi i aparati smiju se brisati.
 * Potvrda treba samo kad bi nakon brisanja broj stavki pao ispod količine
 * inicijalne primke. Inicijalna primka i njezina količina ostaju nepromijenjene.
 */
export function deleteNeedsReceiptConfirm(args: {
  itemCount: number;
  initialQty: number;
}): boolean {
  const initial = Math.max(0, Math.floor(args.initialQty || 0));
  if (initial <= 0) return false;
  return args.itemCount - 1 < initial;
}

export function receiptDeleteConfirmMessage(initialQty: number): string {
  const qty = Math.max(0, Math.floor(initialQty || 0));
  return `Nakon brisanja broj placeholdera i aparata bit će manji od količine na inicijalnoj primci (${qty} kom). Inicijalna primka ostaje nepromijenjena. Obrisati ipak?`;
}

/** @deprecated Koristi deleteNeedsReceiptConfirm — brisanje više nije zabranjeno. */
export function receiptFloorBlocksDelete(args: {
  itemCount: number;
  receivedQty: number;
}): boolean {
  return deleteNeedsReceiptConfirm({ itemCount: args.itemCount, initialQty: args.receivedQty });
}

/** @deprecated Koristi receiptDeleteConfirmMessage. */
export function receiptFloorMessage(receivedQty: number): string {
  return receiptDeleteConfirmMessage(receivedQty);
}
