import { NextResponse } from "next/server";
import { hasRole } from "@/lib/auth";
import { workshopDeliverySession } from "@/lib/workshopDeliverySession";
import { deliveryNoteError, issueDeliveryNoteForWorkOrder } from "@/lib/deliveryNoteIssue";
import { redirectRelative } from "@/lib/httpRedirect";

const failures: Record<string, string> = {
  NOT_LOCKED: "not_locked", ALREADY_ISSUED: "already", NOTHING_TO_SUPERSEDE: "no_active",
  SAME_CONTENT: "same_content",
};

export async function readSignature(req: Request) {
  const json = req.headers.get("content-type")?.split(";")[0].trim().toLowerCase() === "application/json";
  if (!json && (!req.body || req.headers.get("content-length") === "0")) return undefined;
  if (!json || !req.body) throw new Error("INVALID_SIGNATURE");
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 710_000) {
      await reader.cancel();
      throw new Error("INVALID_SIGNATURE");
    }
    chunks.push(value);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new Error("INVALID_SIGNATURE");
  }
}

export function issueHandler(issueKind: "first" | "reissue") {
  return async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
    const session = await workshopDeliverySession();
    if (session instanceof Response) return session;
    if (issueKind === "reissue" && !hasRole(session, "ADMIN")) {
      return NextResponse.json({ error: "Samo administrator može izdati zamjenu." }, { status: 403 });
    }
    const { id: workOrderId } = await params;
    const json = req.headers.get("accept")?.includes("application/json") ||
      req.headers.get("content-type")?.includes("application/json");
    const back = (code: string) => redirectRelative(`/work-orders/${workOrderId}?dn=${code}`);
    try {
      const { deliveryNoteId, number, signedAt } = await issueDeliveryNoteForWorkOrder({
        workOrderId, issueKind, companyId: session.companyId, accountUserId: session.accountUserId,
        signature: await readSignature(req),
      });
      return json ? NextResponse.json({ ok: true, deliveryNoteId, number, signedAt }) :
        back(issueKind === "first" ? "issued_ok" : "reissued_ok");
    } catch (e) {
      if (!json) return back(failures[e instanceof Error ? e.message : ""] ?? "fail");
      const { error, status } = deliveryNoteError(e);
      return NextResponse.json({ error }, { status });
    }
  };
}
