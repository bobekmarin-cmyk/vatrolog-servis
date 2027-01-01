import type { DeliverySignatureInput } from "@/lib/deliverySignatureContract";

export class WorkshopIssueError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export function deliveryPdfUrl(workOrderId: string, noteId: string) {
  return `/work-orders/${workOrderId}/delivery-note/pdf?note=${encodeURIComponent(noteId)}`;
}

/** Called directly from the user's click to reserve the PDF tab before awaiting issuance. */
export async function issueWorkshopDelivery(
  workOrderId: string,
  kind: "first" | "reissue",
  signature?: DeliverySignatureInput,
): Promise<string> {
  const tab = window.open("", "_blank");
  if (tab) {
    tab.opener = null;
    tab.document.title = "Otpremnica";
    tab.document.body.textContent = "Pripremam otpremnicu…";
  }
  try {
    const action = kind === "first" ? "issue" : "reissue";
    const response = await fetch(`/api/work-orders/${workOrderId}/delivery-notes/${action}`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        ...(signature && { "Content-Type": "application/json" }),
      },
      body: signature ? JSON.stringify(signature) : undefined,
      signal: AbortSignal.timeout(90_000),
    });
    const result = await response.json();
    if (!response.ok) {
      throw new WorkshopIssueError(result.error || "Izdavanje nije uspjelo.", response.status);
    }
    if (!result.ok || !result.deliveryNoteId || (signature && !result.signedAt)) throw new Error();
    const url = deliveryPdfUrl(workOrderId, result.deliveryNoteId);
    if (tab && !tab.closed) tab.location.replace(url);
    else window.location.assign(url);
    return result.deliveryNoteId;
  } catch (error) {
    tab?.close();
    if (error instanceof WorkshopIssueError) throw error;
    throw new Error("Nema potvrde o izdavanju. Provjerite vezu i status otpremnice u izborniku Dokumenti.");
  }
}
