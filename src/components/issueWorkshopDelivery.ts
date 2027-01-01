import type { DeliverySignatureInput } from "@/lib/deliverySignatureContract";

export class WorkshopIssueError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export function deliveryPdfUrl(workOrderId: string, noteId: string) {
  return `/work-orders/${workOrderId}/delivery-note/pdf?note=${encodeURIComponent(noteId)}`;
}

export function deliverySignUrl(workOrderId: string, noteId: string) {
  return `/api/work-orders/${workOrderId}/delivery-notes/${encodeURIComponent(noteId)}/sign`;
}

export function issueWorkshopDelivery(
  workOrderId: string,
  kind: "first" | "reissue",
  signature?: DeliverySignatureInput,
): Promise<string> {
  const action = kind === "first" ? "issue" : "reissue";
  return postDelivery(workOrderId, `/api/work-orders/${workOrderId}/delivery-notes/${action}`, signature);
}

export function signWorkshopDelivery(workOrderId: string, noteId: string, signature: DeliverySignatureInput) {
  return postDelivery(workOrderId, deliverySignUrl(workOrderId, noteId), signature, noteId);
}

/** Reserve a tab during the click. Only navigate it after the server confirms the exact document. */
async function postDelivery(
  workOrderId: string,
  endpoint: string,
  signature?: DeliverySignatureInput,
  existingNoteId?: string,
): Promise<string> {
  const tab = window.open("", "_blank");
  if (tab) {
    tab.opener = null;
    tab.document.title = "Otpremnica";
    tab.document.body.textContent = "Pripremam otpremnicu…";
  }
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        Accept: "application/json",
        ...(signature && { "Content-Type": "application/json" }),
      },
      body: signature ? JSON.stringify(signature) : undefined,
      signal: AbortSignal.timeout(90_000),
    });
    const result = await response.json().catch(() => null);
    if (!response.ok) {
      const fallback = existingNoteId ? "Potpisivanje nije uspjelo." : "Izdavanje nije uspjelo.";
      throw new WorkshopIssueError(result?.error || fallback, response.status);
    }
    if (!result?.ok || !result.deliveryNoteId || (signature && !result.signedAt) ||
      (existingNoteId && result.deliveryNoteId !== existingNoteId)) throw new Error();
    const url = deliveryPdfUrl(workOrderId, result.deliveryNoteId);
    if (tab && !tab.closed) tab.location.replace(url);
    else window.location.assign(url);
    return result.deliveryNoteId;
  } catch (error) {
    tab?.close();
    if (error instanceof WorkshopIssueError) throw error;
    if (existingNoteId) throw new Error("Nema potvrde o potpisu. Provjerite vezu i pokušajte ponovno.");
    throw new Error("Nema potvrde o izdavanju. Provjerite vezu i status otpremnice u izborniku Dokumenti.");
  }
}
