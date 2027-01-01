import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { acceptMobileDeliverySignature, getSignableDeliveryPdf } from "@/lib/deliveryNoteIssue";
import { loginRequired, mobileError, mobileSession, mobileTokenHash } from "@/lib/mobileDeliveryAuth";
import { checkHandoff, mobileNoteError, recentNoteWhere, unavailable } from "@/lib/mobileDeliveryNotes";
import { recentDelivery } from "@/lib/mobileDeliveryWindow";
import { prisma } from "@/lib/prisma";
import { checkRateLimit } from "@/lib/rateLimit";

type Context = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: Context) {
  const session = await mobileSession(mobileTokenHash(req));
  if (!session) return loginRequired();
  const { id } = await params;
  if (id !== session.lockedNoteId) return unavailable();
  const note = await prisma.deliveryNote.findFirst({
    where: { ...recentNoteWhere(session.companyId), id, signedAt: null }, select: { id: true },
  });
  if (!note) return unavailable();
  try {
    const pdf = await getSignableDeliveryPdf(session.companyId, id);
    if (pdf.version !== session.lockedVersion || !recentDelivery(pdf.issuedAt)) return unavailable();
    if (!await mobileSession(session.tokenHash)) return loginRequired();
    return new Response(new Uint8Array(pdf.buffer), {
      headers: {
        "Cache-Control": "private, no-store",
        "Content-Type": "application/pdf",
        "Content-Disposition": "inline",
        "X-Content-Type-Options": "nosniff",
        "X-Delivery-Version": pdf.version,
      },
    });
  } catch (error) {
    return mobileNoteError(error);
  }
}

const signatureSchema = z.object({
  version: z.string().min(1).max(2048),
  signatureDataUrl: z.string().min(1).max(700_000),
  signerName: z.string().max(100).optional(),
  accepted: z.literal(true),
});

export async function POST(req: NextRequest, { params }: Context) {
  const session = await mobileSession(mobileTokenHash(req));
  if (!session) return loginRequired();
  const { id } = await params;
  if (id !== session.lockedNoteId) return unavailable();
  const limit = await checkRateLimit("mobileDeliverySign", session.tokenHash, { limit: 12, windowSec: 60 });
  if (limit.blocked) return mobileError("Previše pokušaja. Pokušajte ponovno za minutu.", 429);
  if (Number(req.headers.get("content-length")) > 710_000) return mobileError("Potpis je prevelik.", 413);
  const input = signatureSchema.safeParse(await req.json().catch(() => null));
  if (!input.success) return mobileError("Provjerite potpis i potvrdite preuzimanje.", 400);
  if (input.data.version !== session.lockedVersion) return unavailable();
  // Include already-signed notes here only for the core's exact, idempotent retry.
  const note = await prisma.deliveryNote.findFirst({
    where: { ...recentNoteWhere(session.companyId), id }, select: { id: true },
  });
  if (!note) return unavailable();
  try {
    await acceptMobileDeliverySignature({
      companyId: session.companyId, noteId: id, accountId: session.accountId,
      signature: input.data,
      authorize: (tx, issuedAt) => checkHandoff(tx, session.tokenHash, id, input.data.version, issuedAt),
    });
    // Keep the device locked after success. Only staff can return to the list.
    return NextResponse.json({ ok: true });
  } catch (error) {
    return mobileNoteError(error);
  }
}
