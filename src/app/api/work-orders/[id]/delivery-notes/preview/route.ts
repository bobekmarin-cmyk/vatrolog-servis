import { NextResponse } from "next/server";
import { getSession, hasRole } from "@/lib/auth";
import { deliveryNoteError, previewDeliveryNote } from "@/lib/deliveryNoteIssue";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Niste prijavljeni." }, { status: 401 });
  const issueKind = new URL(req.url).searchParams.get("kind");
  if (issueKind !== "first" && issueKind !== "reissue") {
    return NextResponse.json({ error: "Nepoznata vrsta izdanja." }, { status: 400 });
  }
  if (issueKind === "reissue" && !hasRole(session, "ADMIN")) {
    return NextResponse.json({ error: "Samo administrator može izdati zamjenu." }, { status: 403 });
  }
  const { id: workOrderId } = await params;
  try {
    const { buffer, version } = await previewDeliveryNote({
      workOrderId, issueKind, companyId: session.companyId, accountUserId: session.accountUserId,
    });
    return new Response(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": "inline",
        "Cache-Control": "private, no-store",
        "X-Delivery-Version": version,
      },
    });
  } catch (e) {
    const { error, status } = deliveryNoteError(e);
    return NextResponse.json({ error }, { status });
  }
}
