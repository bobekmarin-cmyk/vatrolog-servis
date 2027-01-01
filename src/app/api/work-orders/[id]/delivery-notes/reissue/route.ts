import { NextResponse } from "next/server";
import { getSession, hasRole } from "@/lib/auth";
import { issueDeliveryNoteForWorkOrder } from "@/lib/deliveryNoteIssue";
import { redirectRelative } from "@/lib/httpRedirect";

function wantsJson(req: Request) {
  return (req.headers.get("accept") ?? "").includes("application/json");
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Niste prijavljeni." }, { status: 401 });
  }
  if (!hasRole(session, "ADMIN")) {
    return NextResponse.json({ error: "Samo administrator može izdati novu otpremnicu (zamjenu)." }, { status: 403 });
  }

  const { id: workOrderId } = await params;
  const json = wantsJson(req);

  try {
    const issued = await issueDeliveryNoteForWorkOrder({
      workOrderId,
      companyId: session.companyId,
      accountUserId: session.accountUserId,
      issueKind: "reissue",
    });
    if (json) {
      return NextResponse.json({
        ok: true,
        deliveryNoteId: issued.deliveryNoteId,
        number: issued.number,
      });
    }
    return redirectRelative(`/work-orders/${workOrderId}?dn=reissued_ok`, 303);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (json) {
      if (msg === "NOT_LOCKED") {
        return NextResponse.json({ error: "Nalog mora biti zaključan prije izdavanja otpremnice." }, { status: 409 });
      }
      if (msg === "NOTHING_TO_SUPERSEDE") {
        return NextResponse.json({ error: "Nema aktivne otpremnice za zamjenu." }, { status: 409 });
      }
      if (msg === "SAME_CONTENT") {
        return NextResponse.json(
          { error: "Otpremnica za trenutne podatke je već izdana." },
          { status: 409 },
        );
      }
      return NextResponse.json({ error: "Izdavanje otpremnice nije uspjelo." }, { status: 500 });
    }
    if (msg === "NOT_LOCKED") {
      return redirectRelative(`/work-orders/${workOrderId}?dn=not_locked`, 303);
    }
    if (msg === "NOTHING_TO_SUPERSEDE") {
      return redirectRelative(`/work-orders/${workOrderId}?dn=no_active`, 303);
    }
    if (msg === "SAME_CONTENT") {
      return redirectRelative(`/work-orders/${workOrderId}?dn=same_content`, 303);
    }
    return redirectRelative(`/work-orders/${workOrderId}?dn=fail`, 303);
  }
}
