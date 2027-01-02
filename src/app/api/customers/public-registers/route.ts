import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { isPublicRegisterSource } from "@/lib/publicRegisterContract";
import { searchPublicRegisters } from "@/lib/publicRegisters";

export async function GET(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Niste prijavljeni." }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const q = (searchParams.get("q") ?? "").trim();
  const sourceRaw = (searchParams.get("source") ?? "").trim();
  const key = (searchParams.get("key") ?? "").trim();

  if (sourceRaw || key) {
    if (!isPublicRegisterSource(sourceRaw) || !key) {
      return NextResponse.json({ error: "Za osvježenje trebaju source i key." }, { status: 400 });
    }
    const payload = await searchPublicRegisters({ source: sourceRaw, key });
    return NextResponse.json(payload, { headers: { "Cache-Control": "private, no-store" } });
  }

  if (q.length < 2) {
    return NextResponse.json({ error: "Upišite najmanje 2 znaka naziva ili OIB." }, { status: 400 });
  }

  const payload = await searchPublicRegisters({ q });
  return NextResponse.json(payload, { headers: { "Cache-Control": "private, no-store" } });
}
