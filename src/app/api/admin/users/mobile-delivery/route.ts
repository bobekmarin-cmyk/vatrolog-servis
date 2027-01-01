import { Prisma } from "@prisma/client";
import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import { z } from "zod";
import { apiHandler } from "@/lib/apiHandler";
import { requireAdminSession } from "@/lib/auth";
import { mobileError, mobilePassword, mobileUsername } from "@/lib/mobileDeliveryAuth";
import { prisma } from "@/lib/prisma";
import { checkRateLimit, clientKeyFromRequest } from "@/lib/rateLimit";

const inputSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("disable") }),
  z.object({ action: z.literal("activate"), username: mobileUsername, password: mobilePassword }),
]);

export const POST = apiHandler(async (req: Request) => {
  const { companyId, accountUserId } = await requireAdminSession();
  const limit = await checkRateLimit("mobileDeliveryProvision", companyId, { limit: 15, windowSec: 900 });
  if (limit.blocked) return mobileError("Previše promjena. Pokušajte ponovno kasnije.", 429);
  const result = inputSchema.safeParse(await req.json().catch(() => null));
  if (!result.success) {
    return mobileError("Provjerite korisničko ime i lozinku (najmanje 10 znakova, najviše 72 bajta).", 400);
  }
  const input = result.data;
  const unavailable = () => mobileError("Odaberite drugo korisničko ime za mobilni pristup.", 409);
  if (input.action === "activate" && await prisma.accountUser.findFirst({
    where: { username: { equals: input.username, mode: "insensitive" } },
    select: { id: true },
  })) return unavailable();

  const credentials = input.action === "activate"
    ? { username: input.username, passwordHash: await bcrypt.hash(input.password, 12), active: true }
    : null;
  try {
    const account = await prisma.$transaction(async (tx) => {
      const select = { id: true, username: true, active: true } as const;
      const changed = credentials
        ? await tx.mobileDeliveryAccount.upsert({
            where: { companyId }, select,
            create: { companyId, ...credentials },
            update: { ...credentials, version: { increment: 1 } },
          })
        : await tx.mobileDeliveryAccount.update({
            where: { companyId }, select,
            data: { active: false, version: { increment: 1 } },
          });
      await tx.mobileDeliverySession.deleteMany({ where: { accountId: changed.id } });
      await tx.auditLog.create({
        data: {
          companyId, actorId: accountUserId, actorType: "SELF",
          action: `mobile-delivery.${input.action}`, entity: "MobileDeliveryAccount",
          entityId: changed.id, ip: clientKeyFromRequest(req),
        },
      });
      return changed;
    });
    return NextResponse.json({ username: account.username, active: account.active });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === "P2002") return unavailable();
      if (error.code === "P2025") return mobileError("Mobilni pristup nije aktiviran.", 404);
    }
    throw error;
  }
});
