import { workshopDeliverySession } from "@/lib/workshopDeliverySession";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { notFound } from "next/navigation";
import { getActiveDeliveryNote } from "@/lib/deliveryNoteIssue";
import { readDeliveryNotePdf } from "@/lib/deliveryNoteFiles";
import { buildWorkOrderPdfNames } from "@/lib/workOrderDocumentNames";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await workshopDeliverySession();
  if (session instanceof Response) {
    if (session.status === 401) redirect("/login");
    return session;
  }

  const { id } = await params;

  const order = await prisma.workOrder.findFirst({
    where: { id, companyId: session.companyId },
    include: { company: true, customer: true },
  });

  if (!order) notFound();

  if (order.status !== "LOCKED") {
    return new Response("Otpremnicu je moguće pregledati tek nakon zaključavanja radnog naloga.", {
      status: 403,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  const url = new URL(req.url);
  const noteId = url.searchParams.get("note")?.trim() || null;

  const note = noteId
    ? await prisma.deliveryNote.findFirst({
        where: {
          id: noteId,
          workOrderId: order.id,
          companyId: session.companyId,
          pdfStoragePath: { not: null },
        },
      })
    : await getActiveDeliveryNote(prisma, session.companyId, order.id);

  if (!note?.pdfStoragePath) {
    return new Response(
      "Otpremnica još nije izdana. Na stranici radnog naloga kliknite „Izdaj otpremnicu“, zatim ponovno otvorite PDF ili pošaljite mail.",
      {
        status: 403,
        headers: { "Content-Type": "text/plain; charset=utf-8" },
      },
    );
  }

  const pdfNames = buildWorkOrderPdfNames(
    {
      serviceCode: order.company.serviceCode,
      usernameSlug: order.company.usernameSlug,
    },
    {
      orderNumber: order.orderNumber,
      customer: order.customer,
    },
    "otpremnica",
  );

  let body: Buffer;
  try {
    body = await readDeliveryNotePdf(note);
  } catch {
    return new Response("Arhivska otpremnica nije dostupna (greška čitanja datoteke).", {
      status: 500,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  const filename = note.number
    ? `otpremnica_${note.number.replace(/[^a-zA-Z0-9-]+/g, "_")}.pdf`
    : pdfNames.fileName;

  return new Response(new Uint8Array(body), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
