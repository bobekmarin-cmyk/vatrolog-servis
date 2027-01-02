import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { buildingErrorResponse } from "@/lib/buildingApi";
import { CustomerIdentityError } from "@/lib/customerIdentity";
import { customerWriteErrorBody, customerWriteErrorStatus } from "@/lib/customerWrite";
import { completeWorkOrderPartyFromForm, WorkOrderCompleteError } from "@/lib/workOrderComplete";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Niste prijavljeni." }, { status: 401 });
  const { id } = await params;
  const form = await req.formData();

  try {
    const result = await completeWorkOrderPartyFromForm(prisma, {
      companyId: session.companyId,
      workOrderId: id,
      actorAccountUserId: session.accountUserId,
      form,
    });
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof WorkOrderCompleteError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    const building = buildingErrorResponse(error);
    if (building) return building;
    const writeBody = customerWriteErrorBody(error);
    const writeStatus = customerWriteErrorStatus(error);
    if (writeBody && writeStatus) return NextResponse.json(writeBody, { status: writeStatus });
    if (error instanceof CustomerIdentityError) {
      return NextResponse.json({ error: error.message, missing: error.missing }, { status: 400 });
    }
    return NextResponse.json({ error: "Dopuna nije spremljena." }, { status: 500 });
  }
}
