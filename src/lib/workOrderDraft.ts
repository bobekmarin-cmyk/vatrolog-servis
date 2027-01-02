const DRAFT_TTL_MS = 30 * 60 * 1000;
const TAB_KEY = "vatrolog.tabId";

export type WorkOrderDraft = {
  savedAt: number;
  fields: Record<string, string>;
};

function tabId(): string {
  const existing = window.sessionStorage.getItem(TAB_KEY);
  if (existing) return existing;
  const next = typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : String(Date.now());
  window.sessionStorage.setItem(TAB_KEY, next);
  return next;
}

export function workOrderDraftKey(accountUserId: string, companyId: string): string {
  return `vatrolog.workOrderDraft.${accountUserId}.${companyId}.${tabId()}`;
}

export function saveWorkOrderDraft(accountUserId: string, companyId: string, form: HTMLFormElement) {
  const fields: Record<string, string> = {};
  const data = new FormData(form);
  for (const [key, value] of data.entries()) {
    if (typeof value === "string") fields[key] = value;
  }
  const draft: WorkOrderDraft = { savedAt: Date.now(), fields };
  window.sessionStorage.setItem(workOrderDraftKey(accountUserId, companyId), JSON.stringify(draft));
}

export function readWorkOrderDraft(accountUserId: string, companyId: string): WorkOrderDraft | null {
  const raw = window.sessionStorage.getItem(workOrderDraftKey(accountUserId, companyId));
  if (!raw) return null;
  try {
    const draft = JSON.parse(raw) as WorkOrderDraft;
    if (!draft?.savedAt || Date.now() - draft.savedAt > DRAFT_TTL_MS) {
      window.sessionStorage.removeItem(workOrderDraftKey(accountUserId, companyId));
      return null;
    }
    return draft;
  } catch {
    return null;
  }
}

export function applyWorkOrderDraft(form: HTMLFormElement, draft: WorkOrderDraft) {
  for (const [name, value] of Object.entries(draft.fields)) {
    if (name === "customerId" || name === "createCustomer") continue;
    const fields = form.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
      `[name="${CSS.escape(name)}"]`,
    );
    fields.forEach((field) => {
      if (field instanceof HTMLInputElement && (field.type === "checkbox" || field.type === "radio")) {
        field.checked = field.value === value || value === "on" || value === "true";
        return;
      }
      field.value = value;
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
  }
}

export function clearWorkOrderDraft(accountUserId: string, companyId: string) {
  window.sessionStorage.removeItem(workOrderDraftKey(accountUserId, companyId));
}
