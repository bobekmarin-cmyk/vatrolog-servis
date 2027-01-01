import bcrypt from "bcryptjs";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { checkRateLimit, clientKeyFromRequest } from "@/lib/rateLimit";
import {
  endMobileSession, loginRequired, mobileError, mobilePassword, mobileSession,
  mobileTokenHash, mobileUsername, startMobileSession,
} from "@/lib/mobileDeliveryAuth";

const credentials = z.object({ username: mobileUsername.optional(), password: mobilePassword });
// Equalize bcrypt work for unknown usernames. Never accepted as a credential.
const dummyHash = "$2b$12$kvkr.XJRmC0GMqMoaW8JKe3SYM4f59aBGoCnt3qDICCrEjw9Ckv1e";
const invalid = () => mobileError("Korisničko ime ili lozinka nisu ispravni.", 400);
const limited = () => mobileError("Previše pokušaja prijave. Pokušajte ponovno kasnije.", 429);

export async function POST(req: NextRequest) {
  const ip = await checkRateLimit("mobileDeliveryLoginIp", clientKeyFromRequest(req), {
    limit: 60, windowSec: 300,
  });
  if (ip.blocked) return limited();
  const input = credentials.safeParse(await req.json().catch(() => null));
  if (!input.success) return invalid();
  const { username, password } = input.data;
  const session = await mobileSession(mobileTokenHash(req));
  // A handed-over device may only return to its own account by re-authenticating.
  const lockedAccount = session?.lockedNoteId ? session.accountId : null;
  if (!lockedAccount && !username) return loginRequired();
  const account = await prisma.mobileDeliveryAccount.findUnique({
    where: lockedAccount ? { id: lockedAccount } : { username },
    select: {
      id: true, version: true, passwordHash: true, active: true,
      company: { select: { activeUntil: true, blocked: true, deletedAt: true } },
    },
  });
  const attempts = await checkRateLimit("mobileDeliveryLoginAccount", account?.id ?? "unknown", {
    limit: 20, windowSec: 300,
  });
  if (attempts.blocked) return limited();
  const matches = await bcrypt.compare(password, account?.passwordHash ?? dummyHash);
  if (!matches || !account?.active) return invalid();
  const { activeUntil, deletedAt, blocked } = account.company;
  if (deletedAt || blocked || (activeUntil && activeUntil <= new Date())) return invalid();
  return startMobileSession(req, account);
}

export async function DELETE(req: NextRequest) {
  return endMobileSession(req);
}
