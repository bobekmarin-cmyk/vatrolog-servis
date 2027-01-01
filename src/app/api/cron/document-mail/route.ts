import { guardCronRequest } from "@/lib/cronAuth";
import { recoverDocumentMail } from "@/lib/documentMail";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!process.env.CRON_SECRET?.trim()) {
    return Response.json({ error: "CRON_SECRET nije postavljen." }, { status: 503 });
  }
  const denied = guardCronRequest(req);
  if (denied) return denied;
  return Response.json({ ok: true, inspected: await recoverDocumentMail() });
}

export const POST = GET;
