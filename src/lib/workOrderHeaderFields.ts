export const WORK_ORDER_HEADER_TEXT_MAX = 80;

export type WorkOrderOptionalHeaderFields = {
  contractNumber: string | null;
  contractDate: Date | null;
  purchaseOrderNumber: string | null;
};

export class WorkOrderHeaderFieldError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WorkOrderHeaderFieldError";
  }
}

/** Kalendarski dan, lokalno podne — isto kao datum primitka. */
export function parseWorkOrderCalendarDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const v = String(value).trim();
  if (!v) return null;
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  const dot = /^(\d{2})\.(\d{2})\.(\d{4})\.?$/.exec(v);
  if (!iso && !dot) return null;
  const y = Number(iso ? iso[1] : dot![3]);
  const mo = Number(iso ? iso[2] : dot![2]) - 1;
  const dNum = Number(iso ? iso[3] : dot![1]);
  const d = new Date(y, mo, dNum, 12, 0, 0, 0);
  if (Number.isNaN(d.getTime())) return null;
  if (d.getFullYear() !== y || d.getMonth() !== mo || d.getDate() !== dNum) return null;
  return d;
}

function optionalHeaderText(raw: string, label: string): string | null {
  const value = raw.trim();
  if (!value) return null;
  if (value.length > WORK_ORDER_HEADER_TEXT_MAX) {
    throw new WorkOrderHeaderFieldError(`${label} može imati najviše ${WORK_ORDER_HEADER_TEXT_MAX} znakova.`);
  }
  return value;
}

export function parseWorkOrderOptionalHeaderFields(form: FormData): WorkOrderOptionalHeaderFields {
  const contractNumber = optionalHeaderText(String(form.get("contractNumber") ?? ""), "Broj ugovora");
  const purchaseOrderNumber = optionalHeaderText(
    String(form.get("purchaseOrderNumber") ?? ""),
    "Broj narudžbenice",
  );
  const contractDateRaw = String(form.get("contractDate") ?? "").trim();
  let contractDate: Date | null = null;
  if (contractDateRaw) {
    contractDate = parseWorkOrderCalendarDate(contractDateRaw);
    if (!contractDate) {
      throw new WorkOrderHeaderFieldError("Datum ugovora nije ispravan.");
    }
  }
  return { contractNumber, contractDate, purchaseOrderNumber };
}
