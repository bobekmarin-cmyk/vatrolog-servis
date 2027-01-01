import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { redirect, notFound } from "next/navigation";
import {
  ensureRegisterIssuedOnLock,
  getLatestRegisterIssue,
  getRegisterIssueForOrder,
  readIssuedRegisterPdf,
} from "@/lib/registerIssue";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");

  const { id } = await params;
  const order = await prisma.workOrder.findFirst({
    where: { id, companyId: session.companyId },
    select: { id: true, status: true },
  });
  if (!order) notFound();

  if (order.status !== "LOCKED") {
    return new Response("Upisnik je moguće pregledati tek nakon zaključavanja radnog naloga.", {
      status: 403,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  try {
    await ensureRegisterIssuedOnLock(id);
  } catch {
    return new Response("Upisnik još nije spremljen. Otvorite izbornik Dokumenti da se izdavanje ponovi.", {
      status: 503,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  const url = new URL(req.url);
  const issueId = url.searchParams.get("issue")?.trim() || null;

  const issue = issueId
    ? await getRegisterIssueForOrder(id, issueId)
    : await getLatestRegisterIssue(id);

  if (!issue?.pdfStoragePath) {
    return new Response("Upisnik još nije izdan. Zaključajte nalog da se izda Upisnik #1.", {
      status: 403,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  if (issueId && issue.id !== issueId) notFound();

  let body: Buffer;
  try {
    body = await readIssuedRegisterPdf(issue.id);
  } catch {
    return new Response("Upisnik nije dostupan (greška čitanja datoteke).", {
      status: 500,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  return new Response(new Uint8Array(body), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${issue.filename ?? "upisnik.pdf"}"`,
      "Cache-Control": "no-store",
    },
  });
}
