import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { buildingErrorResponse, requireCustomersSession } from "@/lib/buildingApi";
import {
  ensureBuildingManagerProfile,
  getBuildingManagerDetail,
  listBuildingManagers,
  parseInvoiceSuggestion,
  updateBuildingManagerSettings,
} from "@/lib/buildings";
import { isBuildingError } from "@/lib/buildingErrors";
import { countActiveExtinguishersForCustomer } from "@/lib/extinguisherOwnership";
import { formatDateDdMmYyyy } from "@/lib/dateFormat";

export async function GET(_req: Request, { params }: { params: Promise<{ customerId: string }> }) {
  const auth = await requireCustomersSession();
  if (auth.error || !auth.session) return auth.error;
  await getSession();
  const { customerId } = await params;

  const foreign = await prisma.customer.findFirst({
    where: { id: customerId },
    select: { companyId: true },
  });
  if (!foreign) return NextResponse.json({ error: "Upravitelj nije pronađen." }, { status: 404 });
  if (foreign.companyId !== auth.session.companyId) {
    return NextResponse.json({ error: "Nemate ovlasti." }, { status: 403 });
  }

  try {
    const detail = await getBuildingManagerDetail(auth.session.companyId, customerId);
    const [activeExtinguisherCount, historicalServiceCount, managers] = await Promise.all([
      countActiveExtinguishersForCustomer(auth.session.companyId, customerId),
      prisma.workOrder.count({ where: { companyId: auth.session.companyId, customerId } }),
      listBuildingManagers(auth.session.companyId),
    ]);
    const customer = detail.profile.customer;
    return NextResponse.json({
      manager: {
        customerId: detail.profile.customerId,
        name: customer.name,
        oib: customer.oib,
        email: customer.email,
        invoiceSuggestion: detail.profile.invoiceSuggestion,
      },
      customer: {
        id: customer.id,
        name: customer.name,
        shortName: customer.shortName,
        oib: customer.oib,
        email: customer.email,
        address: customer.address,
        city: customer.city,
      },
      invoiceSuggestion: detail.profile.invoiceSuggestion,
      deliveryEmails: detail.profile.deliveryEmails,
      buildingCount: detail.active.length,
      buildings: detail.active.map((row) => row.building),
      history: detail.history,
      workOrders: detail.workOrders,
      activeExtinguisherCount,
      historicalServiceCount,
      buildingRows: detail.active.map((row) => ({
        id: row.building.id,
        name: row.building.name,
        address: row.building.address,
        oib: row.building.oib,
        invoiceTo: row.building.invoiceTo,
      })),
      historyRows: detail.history.map((row) => ({
        id: row.id,
        buildingName: row.building.name,
        startedAt: formatDateDdMmYyyy(row.startedAt),
        endedAt: row.endedAt ? formatDateDdMmYyyy(row.endedAt) : null,
      })),
      workOrderRows: detail.workOrders.map((order) => ({
        id: order.id,
        orderNumber: order.orderNumber,
        status: order.status,
        buildingName: order.building?.name ?? null,
      })),
      otherManagers: managers
        .filter((row) => row.customerId !== customerId)
        .map((row) => ({ customerId: row.customerId, name: row.shortName ?? row.name })),
    });
  } catch (error) {
    if (isBuildingError(error) && error.status === 404) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }
    return buildingErrorResponse(error) ?? NextResponse.json({ error: "Greška." }, { status: 500 });
  }
}

async function readSettings(req: Request) {
  const contentType = req.headers.get("content-type") ?? "";
  let invoiceSuggestion: string | null | undefined;
  let deliveryEmails: string | null | undefined;
  if (contentType.includes("application/json")) {
    const body = (await req.json().catch(() => ({}))) as {
      invoiceSuggestion?: string | null;
      deliveryEmails?: string | null;
    };
    if ("invoiceSuggestion" in body) invoiceSuggestion = body.invoiceSuggestion ?? null;
    if ("deliveryEmails" in body) deliveryEmails = body.deliveryEmails ?? null;
  } else {
    const form = await req.formData();
    if (form.has("invoiceSuggestion")) invoiceSuggestion = String(form.get("invoiceSuggestion") ?? "");
    if (form.has("deliveryEmails")) deliveryEmails = String(form.get("deliveryEmails") ?? "");
  }
  return { invoiceSuggestion, deliveryEmails };
}

export async function POST(req: Request, { params }: { params: Promise<{ customerId: string }> }) {
  const auth = await requireCustomersSession();
  if (auth.error || !auth.session) return auth.error;
  await getSession();
  const { customerId } = await params;
  const form = await req.formData();
  try {
    await ensureBuildingManagerProfile(prisma, auth.session.companyId, customerId, {
      invoiceSuggestion: parseInvoiceSuggestion(String(form.get("invoiceSuggestion") ?? "")),
      deliveryEmails: String(form.get("deliveryEmails") ?? "").trim() || null,
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return buildingErrorResponse(error) ?? NextResponse.json({ error: "Greška." }, { status: 500 });
  }
}

export async function PATCH(req: Request, { params }: { params: Promise<{ customerId: string }> }) {
  const auth = await requireCustomersSession();
  if (auth.error || !auth.session) return auth.error;
  await getSession();
  const { customerId } = await params;

  const foreign = await prisma.customer.findFirst({
    where: { id: customerId },
    select: { companyId: true },
  });
  if (!foreign) return NextResponse.json({ error: "Upravitelj nije pronađen." }, { status: 404 });
  if (foreign.companyId !== auth.session.companyId) {
    return NextResponse.json({ error: "Nemate ovlasti za tog upravitelja." }, { status: 403 });
  }

  const { invoiceSuggestion, deliveryEmails } = await readSettings(req);
  try {
    const profile = await updateBuildingManagerSettings(prisma, auth.session.companyId, customerId, {
      invoiceSuggestion,
      deliveryEmails,
    });
    return NextResponse.json({
      ok: true,
      invoiceSuggestion: profile.invoiceSuggestion,
      deliveryEmails: profile.deliveryEmails,
    });
  } catch (error) {
    return buildingErrorResponse(error) ?? NextResponse.json({ error: "Greška." }, { status: 500 });
  }
}
