import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import {
  updateWorkOrderHeader,
  WorkOrderHeaderUpdateError,
} from "@/lib/workOrderHeaderUpdate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Izmjena zaglavlja otvorenog naloga: lokacija (samo admin), način isporuke
 * i neobavezna polja ugovora / narudžbenice. Kreirao se ne dira.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Niste prijavljeni." }, { status: 401 });

  const { id } = await params;
  const form = await req.formData();

  try {
    await updateWorkOrderHeader({ session, orderId: id, form, req });
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof WorkOrderHeaderUpdateError) {
      return NextResponse.json({ error: e.message }, { status: e.status });
    }
    throw e;
  }
}
