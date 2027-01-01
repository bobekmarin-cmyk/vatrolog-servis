import { todayStart } from "@/lib/servicerStatus";

export type SearchParams = Record<string, string | string[] | undefined>;
export const registryPath = "/otpremnice";
export const pageSize = 50;

export function registryRedirect(params: SearchParams) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined) continue;
    for (const item of Array.isArray(value) ? value : [value]) query.append(key, item);
  }
  return query.size ? `${registryPath}?${query}` : registryPath;
}

function first(value: SearchParams[string]) {
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? "";
}

function dateKey(value: string) {
  if (!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) return "";
  const date = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().startsWith(value) ? value : "";
}

export function registryFilters(params: SearchParams) {
  const status = first(params.status);
  const signed = first(params.signed);
  const page = Number(first(params.page));
  return {
    page: Number.isSafeInteger(page) && page > 0 ? page : 1,
    filters: {
      q: first(params.q),
      from: dateKey(first(params.from)),
      to: dateKey(first(params.to)),
      status: ["active", "replaced", "processing"].includes(status) ? status : "",
      signed: ["yes", "no"].includes(signed) ? signed : "",
    },
  };
}

/** Pomakni kalendarski datum prije pretvorbe u zagrebačku ponoć (dan može trajati 23 ili 25 sati). */
export function registryMidnight(key: string, nextDay = false) {
  const date = new Date(`${key}T12:00:00Z`);
  if (nextDay) date.setUTCDate(date.getUTCDate() + 1);
  return todayStart(date);
}

export function noteActions(note: {
  locked: boolean;
  ready: boolean;
  supersededAt: Date | null;
  signedAt: Date | null;
  sameRecipient: boolean;
  hasSnapshot: boolean;
  registerReady: boolean;
}) {
  const archive = note.locked && note.ready;
  const mail = archive && !note.supersededAt && note.sameRecipient;
  return {
    archive,
    mail,
    sign: mail && !note.signedAt && note.hasSnapshot && note.registerReady,
  };
}

export type SendStatus = "SENT" | "FAILED" | "PENDING" | "UNSENT";

// Isti prioritet kao /document-mail: kod djelomičnog uspjeha dva zapisa imaju isto vrijeme.
export function deliverySendStatuses(rows: {
  documentId: string | null; status: string; at: Date | null;
}[]) {
  const latest = new Map<string, { status: SendStatus; at: number }>();
  for (const { documentId, status, at } of rows) {
    if (!documentId || !at) continue;
    const existing = latest.get(documentId);
    const time = at.getTime();
    if (!existing || time > existing.at || (time === existing.at && status === "FAILED")) {
      latest.set(documentId, {
        status: status === "SENT" || status === "FAILED" ? status : "PENDING",
        at: time,
      });
    }
  }
  return latest;
}
