import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { redirectRelative } from "@/lib/httpRedirect";
import { verifySessionToken } from "@/lib/auth";
import { deactivateAllCompanyServicers, ensureCompanyMorningReset } from "@/lib/servicerActivation";
import { isCompanySessionExpiredAtMorningLogout } from "@/lib/servicerStatus";
import { jwtVerify } from "jose";

function clearSessionCookie(res: NextResponse) {
  res.cookies.set("vb_session", "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  res.cookies.set("vb_impersonation_mode", "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  res.cookies.set("vb_impersonation_write", "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}

async function readLogoutCompany(): Promise<{ companyId: string; morningExpired: boolean } | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get("vb_session")?.value;
  if (!token) return null;
  const secret = process.env.AUTH_SECRET;
  if (!secret) return null;
  try {
    const { payload } = await jwtVerify(token, new TextEncoder().encode(secret));
    const session = await verifySessionToken(token);
    const iatSec = typeof payload.iat === "number" ? payload.iat : null;
    return {
      companyId: session.companyId,
      morningExpired: isCompanySessionExpiredAtMorningLogout(iatSec),
    };
  } catch {
    return null;
  }
}

export async function POST() {
  const logout = await readLogoutCompany();
  if (logout) {
    if (logout.morningExpired) {
      await ensureCompanyMorningReset(logout.companyId);
    } else {
      await deactivateAllCompanyServicers(logout.companyId);
    }
  }
  const res = redirectRelative("/login");
  clearSessionCookie(res);
  return res;
}

/** GET: odjava nakon isteka sesije / obrisanog računa (redirect iz layouta). */
export async function GET() {
  const logout = await readLogoutCompany();
  if (logout?.morningExpired) {
    await ensureCompanyMorningReset(logout.companyId);
  }
  const res = redirectRelative("/login");
  clearSessionCookie(res);
  return res;
}
