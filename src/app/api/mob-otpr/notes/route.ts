import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSignableDeliveryPdf, listSignableDeliveryNotes } from "@/lib/deliveryNoteIssue";
import { loginRequired, mobileError, mobileSession, mobileTokenHash } from "@/lib/mobileDeliveryAuth";
import { mobileNoteError, recentNoteWhere, summary, summarySelect, unavailable } from "@/lib/mobileDeliveryNotes";
import { mobileDeliveryRanges, recentDelivery } from "@/lib/mobileDeliveryWindow";
import { prisma } from "@/lib/prisma";

export async function GET(req: NextRequest) {
  const session = await mobileSession(mobileTokenHash(req));
  if (!session) return loginRequired();
  const { companyId, lockedNoteId, expiresAt } = session;
  const now = new Date();
  if (lockedNoteId) {
    // Never fall back to a list, even if the note is replaced or leaves the window.
    const note = await prisma.deliveryNote.findFirst({
      where: { ...recentNoteWhere(companyId, now), id: lockedNoteId },
      select: summarySelect,
    });
    const current = note && summary(note);
    return NextResponse.json({
      kind: "locked", expiresAt,
      note: current && { id: current.id, number: current.number, signed: current.signed },
    });
  }
  const [open, signed] = await Promise.all([
    Promise.all(mobileDeliveryRanges(now).map(({ gte, lt }) => listSignableDeliveryNotes(companyId, gte, lt))),
    prisma.deliveryNote.findMany({
      where: {
        ...recentNoteWhere(companyId, now), signedAt: { not: null }, signedPdfStoragePath: { not: null },
      },
      select: summarySelect, orderBy: { issuedAt: "desc" },
    }),
  ]);
  // The list may be slow to assemble. A concurrent handoff must win.
  const latest = await mobileSession(session.tokenHash);
  if (!latest) return loginRequired();
  if (latest.lockedNoteId) return mobileError("Uređaj je predan kupcu. Osvježite prikaz.", 409);
  const completedIds = new Set(signed.map((note) => note.id));
  const notes = open.flat()
    .filter((note) => !completedIds.has(note.id))
    .sort((a, b) => b.issuedAt.getTime() - a.issuedAt.getTime())
    .map(({ id, number, issuedAt, customerName }) => ({ id, number, issuedAt, customerName, signed: false }));
  for (const note of signed) {
    const row = summary(note);
    if (row) notes.push(row);
  }
  return NextResponse.json({ kind: "list", expiresAt, notes });
}

export async function POST(req: NextRequest) {
  const session = await mobileSession(mobileTokenHash(req));
  if (!session) return loginRequired();
  if (session.lockedNoteId) return unavailable();
  // Handing over a browser that is also logged into a privileged app would
  // leave a way back to that data outside of the mobile session.
  if (["vb_session", "vb_platform_session", "vb_owner_session"].some((name) => req.cookies.has(name))) {
    return mobileError("Prije predaje odjavite se iz ostalih VatroLog računa ili otvorite mobilni portal u privatnom prozoru.", 403);
  }
  const input = z.object({ id: z.string().min(1).max(100) }).safeParse(await req.json().catch(() => null));
  if (!input.success) return unavailable();
  const { id } = input.data;
  const { companyId, tokenHash } = session;
  const candidate = await prisma.deliveryNote.findFirst({
    where: { ...recentNoteWhere(companyId), id, signedAt: null }, select: summarySelect,
  });
  if (!candidate || !summary(candidate)) return unavailable();
  try {
    const pdf = await getSignableDeliveryPdf(companyId, id);
    if (!recentDelivery(pdf.issuedAt)) return unavailable();
    const locked = await prisma.mobileDeliverySession.updateMany({
      where: { tokenHash, lockedNoteId: null, expiresAt: { gt: new Date() } },
      data: { lockedNoteId: id, lockedVersion: pdf.version },
    });
    if (!locked.count) return unavailable();
    if (!await mobileSession(tokenHash)) return loginRequired();
    return NextResponse.json({
      kind: "locked", expiresAt: session.expiresAt,
      note: { id, number: pdf.number, signed: false },
    });
  } catch (error) {
    return mobileNoteError(error);
  }
}
