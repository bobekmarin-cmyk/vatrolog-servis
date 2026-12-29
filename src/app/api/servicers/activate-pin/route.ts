import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import bcrypt from "bcryptjs";
import { checkRateLimit, clientKeyFromRequest } from "@/lib/rateLimit";
import { logInfo, logWarn } from "@/lib/logger";
import { activateServicer } from "@/lib/servicerActivation";

/**
 * Jutarnja prijava servisera samo PIN-om.
 * Postojeći `/api/servicers/activate` i dalje traži odabir imena + PIN.
 */
export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Niste prijavljeni." }, { status: 401 });

  const body = await req.json().catch(() => null);
  const pin = String(body?.pin ?? "");
  const servicerId = String(body?.servicerId ?? "").trim();

  if (!/^\d{4}$/.test(pin)) {
    return NextResponse.json({ error: "PIN mora imati 4 znamenke." }, { status: 400 });
  }

  const ipKey = clientKeyFromRequest(req);
  const rl = await checkRateLimit("pinActivate", `${ipKey}:pin-only`, { limit: 10, windowSec: 600 });
  if (rl.blocked) {
    logWarn("pin_activate_rate_limited", { companyId: session.companyId, ipKey, mode: "pin-only" });
    return NextResponse.json(
      { error: `Previše pokušaja. Pričekaj ${rl.retryAfterSec} s.` },
      { status: 429 },
    );
  }

  const users = await prisma.user.findMany({
    where: {
      companyId: session.companyId,
      active: true,
      role: "SERVISER",
      pin: { not: null },
      ...(servicerId ? { id: servicerId } : {}),
    },
    select: { id: true, fullName: true, pin: true },
  });

  const matches: Array<{ id: string; fullName: string }> = [];
  for (const user of users) {
    if (!user.pin) continue;
    const valid = await bcrypt.compare(pin, user.pin);
    if (valid) matches.push({ id: user.id, fullName: user.fullName });
  }

  if (matches.length === 0) {
    logWarn("pin_activate_invalid", { companyId: session.companyId, ipKey, mode: "pin-only" });
    return NextResponse.json({ error: "Neispravan PIN." }, { status: 403 });
  }

  if (matches.length > 1 && !servicerId) {
    return NextResponse.json(
      {
        error: "Isti PIN ima više servisera. Odaberite svoje ime.",
        matches: matches.map((m) => ({ id: m.id, fullName: m.fullName })),
      },
      { status: 409 },
    );
  }

  const chosen = matches[0];
  await activateServicer({ companyId: session.companyId, servicerId: chosen.id });

  logInfo("pin_activate_success", {
    companyId: session.companyId,
    servicerId: chosen.id,
    mode: "pin-only",
  });
  return NextResponse.json({ ok: true, id: chosen.id, name: chosen.fullName });
}
