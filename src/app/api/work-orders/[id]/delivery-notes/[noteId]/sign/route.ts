import { NextResponse } from "next/server";
import {
  acceptWorkshopDeliverySignature, deliveryNoteError, getWorkshopDeliveryPdf,
} from "@/lib/deliveryNoteIssue";
import { workshopDeliverySession } from "@/lib/workshopDeliverySession";
import { readSignature } from "../../issueHandler";

type Context = { params: Promise<{ id: string; noteId: string }> };

async function handle(req: Request, { params }: Context) {
  try {
    const session = await workshopDeliverySession();
    if (session instanceof Response) return session;
    const { id: workOrderId, noteId } = await params;
    const { companyId, accountUserId } = session;
    const note = { workOrderId, noteId, companyId, accountUserId };
    if (req.method === "POST") {
      const signature = await readSignature(req);
      if (!signature) throw new Error("INVALID_SIGNATURE");
      const result = await acceptWorkshopDeliverySignature({ ...note, signature });
      return NextResponse.json({ ok: true, ...result });
    }

    const { buffer, version } = await getWorkshopDeliveryPdf(note);
    return new Response(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": "inline",
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "X-Delivery-Version": version,
      },
    });
  } catch (cause) {
    const { error, status } = deliveryNoteError(cause);
    return NextResponse.json({ error }, { status });
  }
}

export { handle as GET, handle as POST };
