import React, { type ComponentProps } from "react";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { formatExtinguisherTypeParts } from "@/lib/formatExtinguisherType";
import { renderPdfToBuffer } from "@/lib/renderPdfToBuffer";
import PrimkaPdfDocument, { type PrimkaPdfData } from "@/pdf/PrimkaPdfDocument";
import RegisterPdfDocument, { type RegisterPdfData } from "@/pdf/RegisterPdfDocument";
import { customerDisplayName } from "@/lib/customerDisplay";
import { displayManufacturer } from "@/lib/manufacturerDisplay";
import { formatDateDdMmYyyy } from "@/lib/dateFormat";
import { formatValidUntilHR } from "@/lib/validity";
import { savePdf } from "@/lib/pdfStorage";
import QRCode from "qrcode";
import { APP_VERSION } from "@/lib/appVersion";
import { describeWorkOrderServiceContext } from "@/lib/workOrderDeliveryDisplay";
import {
  buildPrimkaReceiptLines,
  buildPrimkaReceiptLinesFromBatches,
} from "@/lib/primkaDeliveryLines";
import { buildWorkOrderPdfNames } from "@/lib/workOrderDocumentNames";
import {
  ensureInitialReceiptBatch,
  listReceiptBatches,
} from "@/lib/workOrderReceiptBatches";
import { WORK_ORDER_ITEM_ORDER_BY, workOrderItemRbr } from "@/lib/workOrderItemOrder";
import { isScrappedExtinguisher } from "@/lib/workOrderLockGuard";

/**
 * Zajedničko generiranje PDF-a primke i upisnika za jedan radni nalog. Koristi
 * ga i serviser (company ruta) i Korisnički portal — pozivatelj prvo provjeri
 * pristup, builder samo gradi i loggira dokument.
 */

export type BuiltPdf = { body: Buffer; filename: string; companyId: string };

/** Samo struktura PrimkaPdfData (bez rendera / loga) — za izdavanje zamrznute primke. */
export async function buildPrimkaPdfData(
  workOrderId: string,
  primkaVersion = 1,
): Promise<{ data: PrimkaPdfData; companyId: string; filename: string; fileBase: string } | null> {
  const order = await prisma.workOrder.findUnique({
    where: { id: workOrderId },
    include: {
      company: true,
      customer: true,
      department: true,
      serviceLocation: { select: { kind: true, label: true } },
      items: {
        orderBy: WORK_ORDER_ITEM_ORDER_BY,
        include: {
          extinguisher: {
            include: { manufacturer: true, type: { include: { agent: true, construction: true } } },
          },
        },
      },
    },
  });

  if (!order) return null;

  await ensureInitialReceiptBatch(prisma, {
    companyId: order.companyId,
    workOrderId: order.id,
    receivedAt: order.receivedAt,
    qty: order.receivedQty,
  });

  const pdfNames = buildWorkOrderPdfNames(
    { serviceCode: order.company.serviceCode, usernameSlug: order.company.usernameSlug },
    { orderNumber: order.orderNumber, customer: order.customer },
    "primka",
  );
  const docId = pdfNames.docId;

  const now = new Date();

  const batches = await listReceiptBatches(prisma, order.id);
  const receiptLines =
    batches.length > 0
      ? buildPrimkaReceiptLinesFromBatches(batches, order.receivedAt)
      : buildPrimkaReceiptLines(
          order.items.map((i) => ({
            fromInitialReceipt: i.fromInitialReceipt,
            createdAt: i.createdAt,
          })),
          order.receivedAt,
        );
  const unidentifiedPlaceholderCount = order.items.filter((i) => i.isPlaceholder).length;

  const rows = order.items
    .map((i, idx) => ({ item: i, rbr: workOrderItemRbr(idx) }))
    .filter(({ item }) => !item.isPlaceholder && item.extinguisher)
    .map(({ item: i, rbr }) => {
      const ex = i.extinguisher!;
      const typeParts = ex.type ? formatExtinguisherTypeParts(ex.type) : null;
      const typeLabel = typeParts
        ? typeParts.meta
          ? `${typeParts.main} (${typeParts.meta})`
          : typeParts.main
        : "—";

      return {
        rbr,
        internalCode: ex.internalCode,
        manufacturer: displayManufacturer(ex.manufacturer),
        type: typeLabel,
        serial: ex.serialNumber,
        year: String(ex.productionYear),
        note: ex.typeDescription ?? "",
      };
    });

  const dep = order.department;
  const cust = order.customer;

  const generatedAt = now;
  const hh = String(generatedAt.getHours()).padStart(2, "0");
  const mm = String(generatedAt.getMinutes()).padStart(2, "0");
  const generatedAtLabel = `${formatDateDdMmYyyy(generatedAt)} ${hh}:${mm}`;

  const qrPayload = `VATROLOG:PRIMKA:${order.orderNumber}:${order.company.oib}`;
  let qrDataUrl: string | null = null;
  try {
    qrDataUrl = await QRCode.toDataURL(qrPayload, { margin: 1, width: 180, errorCorrectionLevel: "M" });
  } catch {
    qrDataUrl = null;
  }

  const deliveryModeLabel = describeWorkOrderServiceContext({
    deliveryMode: order.deliveryMode,
    serviceLocationKind: order.serviceLocation?.kind,
  });
  const locationText = order.serviceLocation
    ? `${order.serviceLocation.kind === "STATIONARY" ? "S" : "V"} ${order.serviceLocation.label}`
    : "—";

  const data: PrimkaPdfData = {
    company: {
      name: order.company.name,
      oib: order.company.oib,
      street: order.company.street,
      city: order.company.city,
      postalCode: order.company.postalCode,
      iban: order.company.iban,
      contactName: order.company.contactName ?? null,
      phone: order.company.phone ?? null,
      email: order.company.email ?? null,
    },
    orderNumber: order.orderNumber,
    primkaVersion: primkaVersion > 0 ? primkaVersion : 1,
    customer: {
      displayName: customerDisplayName(cust),
      fullName: cust.name,
      oib: cust.oib,
      address: cust.address,
      street: cust.street,
      postalCode: cust.postalCode,
      city: cust.city,
      contactPerson: dep?.contactPerson ?? cust.contactPerson ?? null,
      phone: dep?.phone ?? cust.phone ?? null,
      email: dep?.email ?? cust.email ?? null,
      department: dep?.name ?? null,
    },
    dates: {
      receiptDate: formatDateDdMmYyyy(order.receivedAt),
      dueDate: formatDateDdMmYyyy(order.dueAt) || "—",
      printDate: formatDateDdMmYyyy(generatedAt),
    },
    deliveryModeLabel,
    serviceFooterLine: `Lokacija: ${locationText}  ·  Način servisa: ${deliveryModeLabel}`,
    status: order.status,
    docId,
    generatedAtLabel,
    appVersion: APP_VERSION,
    qrDataUrl,
    rows,
    receiptDeliveryLines: receiptLines.allLines,
    unidentifiedPlaceholderCount,
    note: order.note,
  };

  return {
    data,
    companyId: order.companyId,
    filename: pdfNames.fileName,
    fileBase: pdfNames.fileBase,
  };
}

/** Live generiranje (portal / legacy). Tenant UI koristi izdane primke preko `primkaIssue`. */
export async function buildPrimkaPdf(workOrderId: string): Promise<BuiltPdf | null> {
  const latestIssue = await prisma.workOrderPrimkaIssue.findFirst({
    where: { workOrderId },
    orderBy: { version: "desc" },
    select: { version: true },
  });
  const built = await buildPrimkaPdfData(workOrderId, latestIssue?.version ?? 1);
  if (!built) return null;

  await prisma.documentLog.create({
    data: { companyId: built.companyId, workOrderId, docType: "PRIMKA_PDF" },
  });

  const props = { data: built.data } satisfies ComponentProps<typeof PrimkaPdfDocument>;
  const element = React.createElement(PrimkaPdfDocument, props);
  const body = await renderPdfToBuffer(element);

  savePdf(built.companyId, "receipt", built.data.orderNumber, Buffer.from(body), {
    fileBase: built.fileBase,
  }).catch(() => {});

  return { body: Buffer.from(body), filename: built.filename, companyId: built.companyId };
}

export type RegisterIssueSnapshot = {
  order: {
    number: string;
    receivedAt: string;
    note: string | null;
    serviceContext: string;
  };
  company: {
    name: string;
    oib: string;
    street: string;
    postalCode: string;
    city: string;
    iban: string;
    contactName: string | null;
    phone: string | null;
    email: string | null;
  };
  customer: {
    id: string;
    displayName: string;
    fullName: string;
    oib: string | null;
    address: string | null;
    street: string | null;
    postalCode: string | null;
    city: string | null;
    contactPerson: string | null;
    phone: string | null;
    email: string | null;
  };
  department: {
    id: string;
    name: string;
    contactPerson: string | null;
    phone: string | null;
    email: string | null;
  } | null;
  items: Array<{
    rbr: number;
    manufacturer: string;
    type: string;
    internalCode: string;
    serial: string | null;
    year: number | null;
    internal: string;
    label: string;
    parts: string;
    scrapReason: string;
    nextPeriodic: string;
    nextInternal: string;
    location: string;
    servicedAt: string;
  }>;
};

/** Samo struktura RegisterPdfData + snimka za izdavanje zamrznutog upisnika. */
export async function buildRegisterPdfData(
  workOrderId: string,
  opts?: { registerDate?: Date; version?: number; snapshotOnly?: boolean },
  db: Prisma.TransactionClient = prisma,
): Promise<{
  data: RegisterPdfData;
  companyId: string;
  filename: string;
  fileBase: string;
  snapshot: RegisterIssueSnapshot;
} | null> {
  const order = await db.workOrder.findUnique({
    where: { id: workOrderId },
    include: {
      company: true,
      customer: true,
      department: true,
      serviceLocation: { select: { kind: true, label: true } },
      items: {
        orderBy: WORK_ORDER_ITEM_ORDER_BY,
        include: {
          parts: { include: { part: { select: { code: true, name: true, manufacturerCode: true } } } },
          extinguisher: {
            include: { manufacturer: true, type: { include: { agent: true, construction: true } } },
          },
        },
      },
    },
  });

  if (!order) return null;

  const pdfNames = buildWorkOrderPdfNames(
    { serviceCode: order.company.serviceCode, usernameSlug: order.company.usernameSlug },
    { orderNumber: order.orderNumber, customer: order.customer },
    "upisnik",
  );
  const version = opts?.version && opts.version > 0 ? opts.version : 1;
  const fileBase = `${pdfNames.fileBase}_v${version}`;
  const filename = `${fileBase}.pdf`;
  const docId = pdfNames.docId;

  const now = new Date();
  const registerDate = opts?.registerDate ?? now;

  // Isti redoslijed i R.br. kao na radnom nalogu (bez sortiranja po lokaciji).
  const rows = order.items
    .map((i, idx) => ({ item: i, rbr: workOrderItemRbr(idx) }))
    .filter(({ item }) => !item.isPlaceholder && item.extinguisher)
    .map(({ item: i, rbr }) => {
      const ex = i.extinguisher!;
      const typeParts = ex.type ? formatExtinguisherTypeParts(ex.type) : null;
      const typeLabel = typeParts
        ? typeParts.meta
          ? `${typeParts.main} (${typeParts.meta})`
          : typeParts.main
        : "-";

      const scrapped = isScrappedExtinguisher(ex);
      const internalDone = !scrapped && !!i.internalDone;

      const structuredParts = (i.parts ?? [])
        .map((p) => (p.snapshotName ?? p.part?.name ?? "").trim())
        .filter((s) => s.length > 0);
      const uniqueNames = Array.from(new Set(structuredParts));
      const partsLabel = uniqueNames.length > 0 ? uniqueNames.join(", ") : (i.partsText ?? "").trim();

      return {
        rbr,
        manufacturer: displayManufacturer(ex.manufacturer),
        type: typeLabel,
        internalCode: (ex.internalCode ?? "").trim() || "-",
        serial: ex.serialNumber,
        year: ex.productionYear,
        internal: scrapped ? "-" : internalDone ? "DA" : "NE",
        internalDone,
        parts: scrapped ? "Rashodovan" : partsLabel,
        nextPeriodic: scrapped ? "-" : formatValidUntilHR(i.nextPeriodicDue),
        nextInternal: scrapped ? "-" : formatValidUntilHR(i.nextInternalDue),
        location: i.serviceLocationText ?? "-",
        label: scrapped ? "-" : (i.labelNumber ?? "-"),
        servicedAt: formatDateDdMmYyyy(scrapped ? ex.scrappedAt ?? i.servicedAt : i.servicedAt),
        scrapped,
        scrapReason: (ex.scrapReason ?? "").trim(),
      };
    });

  const dep = order.department;
  const cust = order.customer;

  const generatedAt = now;
  const hh = String(generatedAt.getHours()).padStart(2, "0");
  const mm = String(generatedAt.getMinutes()).padStart(2, "0");
  const generatedAtLabel = `${formatDateDdMmYyyy(generatedAt)} ${hh}:${mm}`;

  const qrPayload = `VATROLOG:UPISNIK:${order.orderNumber}:${order.company.oib}`;
  let qrDataUrl: string | null = null;
  try {
    if (!opts?.snapshotOnly) qrDataUrl = await QRCode.toDataURL(qrPayload, { margin: 1, width: 180, errorCorrectionLevel: "M" });
  } catch {
    qrDataUrl = null;
  }

  const serviceContextLabel = describeWorkOrderServiceContext({
    deliveryMode: order.deliveryMode,
    serviceLocationKind: order.serviceLocation?.kind,
  });
  const locationText = order.serviceLocation
    ? `${order.serviceLocation.kind === "STATIONARY" ? "S" : "V"} ${order.serviceLocation.label}`
    : "—";

  const company = {
    name: order.company.name,
    oib: order.company.oib,
    street: order.company.street,
    city: order.company.city,
    postalCode: order.company.postalCode,
    iban: order.company.iban,
    contactName: order.company.contactName ?? null,
    phone: order.company.phone ?? null,
    email: order.company.email ?? null,
  };
  const customer = {
    displayName: customerDisplayName(cust),
    fullName: cust.name,
    oib: cust.oib,
    address: cust.address,
    street: cust.street,
    postalCode: cust.postalCode,
    city: cust.city,
    contactPerson: dep?.contactPerson ?? cust.contactPerson ?? null,
    phone: dep?.phone ?? cust.phone ?? null,
    email: dep?.email ?? cust.email ?? null,
    department: dep?.name ?? null,
  };

  const data: RegisterPdfData = {
    company,
    orderNumber: order.orderNumber,
    customer,
    dates: {
      receiptDate: formatDateDdMmYyyy(order.receivedAt ?? null),
      orderDate: formatDateDdMmYyyy(order.receivedAt ?? order.createdAt),
      registerDate: formatDateDdMmYyyy(registerDate),
    },
    orderNote: order.note?.trim() || null,
    serviceContextLabel,
    serviceFooterLine: `Lokacija: ${locationText}  ·  Način servisa: ${serviceContextLabel}`,
    status: order.status,
    docId,
    generatedAtLabel,
    appVersion: APP_VERSION,
    qrDataUrl,
    rows,
  };

  const snapshot: RegisterIssueSnapshot = {
    order: {
      number: order.orderNumber,
      receivedAt: data.dates.receiptDate,
      note: data.orderNote ?? null,
      serviceContext: data.serviceFooterLine ?? "",
    },
    company,
    customer: {
      id: cust.id,
      displayName: customer.displayName,
      fullName: customer.fullName,
      oib: customer.oib,
      address: customer.address,
      street: customer.street,
      postalCode: customer.postalCode,
      city: customer.city,
      contactPerson: cust.contactPerson ?? null,
      phone: cust.phone ?? null,
      email: cust.email ?? null,
    },
    department: dep
      ? {
          id: dep.id,
          name: dep.name,
          contactPerson: dep.contactPerson ?? null,
          phone: dep.phone ?? null,
          email: dep.email ?? null,
        }
      : null,
    items: rows.map((r) => ({
      rbr: r.rbr,
      manufacturer: r.manufacturer,
      type: r.type,
      internalCode: r.internalCode,
      serial: r.serial,
      year: r.year,
      internal: r.internal,
      label: r.label,
      parts: r.parts,
      scrapReason: r.scrapReason,
      nextPeriodic: r.nextPeriodic,
      nextInternal: r.nextInternal,
      location: r.location,
      servicedAt: r.servicedAt,
    })),
  };

  return {
    data,
    companyId: order.companyId,
    filename,
    fileBase,
    snapshot,
  };
}

/** Živi PDF — samo interni HTML/legacy. Tvrtka i portal koriste izdane upisnike. */
export async function buildRegisterPdf(workOrderId: string): Promise<BuiltPdf | null> {
  const built = await buildRegisterPdfData(workOrderId);
  if (!built) return null;

  await prisma.documentLog.create({
    data: { companyId: built.companyId, workOrderId, docType: "REGISTER_PDF" },
  });

  const props = { data: built.data } satisfies ComponentProps<typeof RegisterPdfDocument>;
  const element = React.createElement(RegisterPdfDocument, props);
  const body = await renderPdfToBuffer(element);

  savePdf(built.companyId, "register", built.data.orderNumber, Buffer.from(body), {
    fileBase: built.fileBase,
  }).catch(() => {});

  return { body: Buffer.from(body), filename: built.filename, companyId: built.companyId };
}
