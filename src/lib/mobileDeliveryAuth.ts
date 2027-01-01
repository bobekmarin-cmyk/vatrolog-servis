import { createHash, randomBytes } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { nextMorningLogoutAt } from "@/lib/servicerStatus";

const cookie = "vb_mobile_delivery";
const cookieOptions = {
  path: "/api/mob-otpr",
  httpOnly: true,
  sameSite: "strict" as const,
  secure: process.env.NODE_ENV === "production",
};
const digest = (token: string) => createHash("sha256").update(token).digest("hex");

export const mobileUsername = z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9._-]{3,49}$/);
export const mobilePassword = z.string().min(10).max(72)
  .refine((value) => value.trim().length >= 10 && Buffer.byteLength(value) <= 72);

export function mobileError(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

export const loginRequired = () => mobileError("Potrebna je nova prijava.", 401);

export function mobileTokenHash(req: NextRequest) {
  const token = req.cookies.get(cookie)?.value;
  return token ? digest(token) : null;
}

export async function mobileSession(tokenHash: string | null, db: Prisma.TransactionClient = prisma) {
  if (!tokenHash) return null;
  const session = await db.mobileDeliverySession.findUnique({
    where: { tokenHash },
    select: {
      accountId: true, version: true, expiresAt: true, lockedNoteId: true, lockedVersion: true,
      account: {
        select: {
          companyId: true, version: true, active: true,
          company: { select: { activeUntil: true, blocked: true, deletedAt: true } },
        },
      },
    },
  });
  const now = new Date();
  if (!session || session.expiresAt <= now) return null;
  const { account } = session;
  const { activeUntil, blocked, deletedAt } = account.company;
  if (!account.active || session.version !== account.version || blocked || deletedAt ||
      (activeUntil && activeUntil <= now)) return null;
  return {
    tokenHash, companyId: account.companyId, accountId: session.accountId,
    lockedNoteId: session.lockedNoteId, lockedVersion: session.lockedVersion,
    expiresAt: session.expiresAt,
  };
}

export async function startMobileSession(
  req: NextRequest,
  account: { id: string; version: number },
) {
  const token = randomBytes(32).toString("base64url");
  const now = new Date();
  const expiresAt = nextMorningLogoutAt(now);
  const previous = mobileTokenHash(req);
  // Rotate only this device's session. A concurrent password reset/force logout
  // invalidates the version we authenticated, including on a new session.
  await prisma.$transaction([
    prisma.mobileDeliverySession.deleteMany({
      where: {
        OR: [
          ...(previous ? [{ tokenHash: previous }] : []),
          { accountId: account.id, expiresAt: { lte: now } },
          { accountId: account.id, version: { lt: account.version } },
        ],
      },
    }),
    prisma.mobileDeliverySession.create({
      data: { tokenHash: digest(token), accountId: account.id, version: account.version, expiresAt },
    }),
  ]);
  const res = NextResponse.json({ ok: true });
  res.cookies.set(cookie, token, { ...cookieOptions, expires: expiresAt });
  return res;
}

export async function endMobileSession(req: NextRequest) {
  const tokenHash = mobileTokenHash(req);
  if (tokenHash) await prisma.mobileDeliverySession.deleteMany({ where: { tokenHash } });
  const res = NextResponse.json({ ok: true });
  res.cookies.set(cookie, "", { ...cookieOptions, maxAge: 0 });
  return res;
}
