import type { Prisma } from "@prisma/client";
import {
  formatMergedVariantName,
  serviceKindLabel,
  type ServiceKindValue,
} from "@/lib/formatServiceItem";
import { buildVariantSnapshot, type VariantSnapshot } from "@/lib/serviceVariant";
import { renderPdfToBuffer } from "@/lib/renderPdfToBuffer";
import DeliveryNotePdfDocument, {
  type DeliveryNotePdfData,
  type DeliveryNoteServiceRow,
  type DeliveryNotePartAggregated,
  type DeliveryNoteLabelRow,
} from "@/pdf/DeliveryNotePdfDocument";
import { collectLabelRowsForDeliveryNote } from "@/lib/serviceLabels";
import { formatPartUnit } from "@/lib/partsCatalog";
import { PartUnit } from "@prisma/client";
import React, { type ComponentProps } from "react";
import { customerDisplayName } from "@/lib/customerDisplay";
import { formatDateDdMmYyyy, formatDateTimeHr } from "@/lib/dateFormat";
import QRCode from "qrcode";
import { APP_VERSION } from "@/lib/appVersion";
import { describeWorkOrderServiceContext } from "@/lib/workOrderDeliveryDisplay";
import { WORK_ORDER_ITEM_ORDER_BY } from "@/lib/workOrderItemOrder";
import { isScrappedExtinguisher } from "@/lib/workOrderLockGuard";
import { overlayPartyDisplay, parsePartySnapshot } from "@/lib/partySnapshot";

type AgentLite = { code: string; label: string; symbol: string | null } | null;
type ConstructionLite = {
  code: string;
  label: string;
  prefix: string | null;
  sortOrder: number;
} | null;

type ServiceBucketKey = string;

type ServiceBucket = {
  variantKey: string;
  snap: VariantSnapshot;
  kind: ServiceKindValue;
  count: number;
  agent: AgentLite;
  construction: ConstructionLite;
  sortCapacity: number;
  sortConstruction: number;
  sortAgent: number;
  sortFallback: string;
};

type MergedRow = {
  kind: ServiceKindValue;
  code: string | null;
  count: number;
  agent: AgentLite;
  construction: ConstructionLite;
  capacity: number | null;
  fallbackLabel: string | null;
  sortConstruction: number;
  sortAgent: number;
  sortCapacity: number;
  sortFallback: string;
};

export type RenderDeliveryNotePdfParams = {
  /** Službeni broj otpremnice (npr. 10-260001). */
  docId: string;
  /** Datum ispisan u PDF-u kao „datum otpremnice“. */
  deliveryNoteAt: Date;
  /** Trenutak za „generirano“ u podnožju. */
  generatedAt: Date;
  /** Službeni broj otpremnice koju ova zamjenjuje. */
  replacesNumber?: string | null;
  snapshotOnly?: boolean;
};

export type DeliveryNoteContentSnapshot = {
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
    displayName: string;
    oib: string | null;
    address: string | null;
    street: string | null;
    postalCode: string | null;
    city: string | null;
    department: string | null;
    contactPerson: string | null;
    phone: string | null;
    email: string | null;
  };
  orderNumber: string;
  receiptDate: string;
  orderNote: string | null;
  location: string;
  serviceMode: string;
  contractNumber: string | null;
  contractDate: string | null;
  purchaseOrderNumber: string | null;
  services: Array<{ code: string | null; kindLabel: string; itemLabel: string; quantity: number }>;
  parts: Array<{
    code: string;
    name: string;
    manufacturerCode: string | null;
    quantity: number | null;
    unit: string | null;
  }>;
  labels: Array<{ code: string | null; name: string; quantity: number }>;
};

export function deliveryNoteContentSnapshotFromPdfData(
  data: DeliveryNotePdfData,
  extras: { location: string; serviceMode: string },
): DeliveryNoteContentSnapshot {
  return {
    company: {
      name: data.company.name,
      oib: data.company.oib,
      street: data.company.street,
      postalCode: data.company.postalCode,
      city: data.company.city,
      iban: data.company.iban,
      contactName: data.company.contactName ?? null,
      phone: data.company.phone ?? null,
      email: data.company.email ?? null,
    },
    customer: {
      displayName: data.customer.displayName,
      oib: data.customer.oib,
      address: data.customer.address,
      street: data.customer.street,
      postalCode: data.customer.postalCode,
      city: data.customer.city,
      department: data.customer.department,
      contactPerson: data.customer.contactPerson,
      phone: data.customer.phone,
      email: data.customer.email,
    },
    orderNumber: data.orderNumber,
    receiptDate: data.dates.receiptDate,
    orderNote: data.orderNote?.trim() || null,
    location: extras.location,
    serviceMode: extras.serviceMode,
    contractNumber: data.contractNumber?.trim() || null,
    contractDate: data.contractDate?.trim() || null,
    purchaseOrderNumber: data.purchaseOrderNumber?.trim() || null,
    services: data.services.map((s) => ({
      code: s.code,
      kindLabel: s.kindLabel,
      itemLabel: s.itemLabel,
      quantity: s.quantity,
    })),
    parts: data.partsAggregated.map((p) => ({
      code: p.code,
      name: p.name,
      manufacturerCode: p.manufacturerCode ?? null,
      quantity: p.quantity,
      unit: p.unit ?? null,
    })),
    labels: data.labels.map((l) => ({
      code: l.code,
      name: l.name,
      quantity: l.quantity,
    })),
  };
}

export async function buildDeliveryNotePdfData(
  prisma: Prisma.TransactionClient,
  companyId: string,
  workOrderId: string,
  params: RenderDeliveryNotePdfParams,
): Promise<{ data: DeliveryNotePdfData; snapshot: DeliveryNoteContentSnapshot }> {
  const order = await prisma.workOrder.findFirst({
    where: { id: workOrderId, companyId },
    include: {
      company: true,
      customer: true,
      department: true,
      building: true,
      serviceLocation: { select: { kind: true, label: true } },
      items: {
        orderBy: WORK_ORDER_ITEM_ORDER_BY,
        include: {
          parts: { include: { part: true } },
          customServices: { include: { customService: true } },
          extinguisher: {
            include: { type: { include: { agent: true, construction: true } }, manufacturer: true },
          },
        },
      },
    },
  });
  if (!order) {
    throw new Error("WORK_ORDER_NOT_FOUND");
  }
  if (order.status !== "LOCKED") {
    throw new Error("WORK_ORDER_NOT_LOCKED");
  }

  const { docId, deliveryNoteAt, generatedAt, replacesNumber } = params;

  const realItems = order.items.filter(
    (i) => !i.isPlaceholder && i.extinguisher && !isScrappedExtinguisher(i.extinguisher),
  );

  const buckets = new Map<ServiceBucketKey, ServiceBucket>();
  const variantKeysNeedingCodes = new Set<string>();

  for (const it of realItems) {
    const type = it.extinguisher?.type;
    if (!type) continue;

    const snap = buildVariantSnapshot({
      code: type.code,
      agentId: type.agentId,
      constructionId: type.constructionId,
      capacity: type.capacity,
      capacityUnit: type.capacityUnit,
      construction: type.construction,
    });

    variantKeysNeedingCodes.add(snap.variantKey);

    const agent: AgentLite = type.agent
      ? { code: type.agent.code, label: type.agent.label, symbol: type.agent.symbol }
      : null;
    const construction: ConstructionLite = type.construction
      ? {
          code: type.construction.code,
          label: type.construction.label,
          prefix: type.construction.prefix,
          sortOrder: type.construction.sortOrder ?? 999,
        }
      : null;

    const commonSort = {
      sortCapacity: type.capacity ?? 0,
      sortConstruction: type.construction?.sortOrder ?? 999,
      sortAgent: type.agent?.sortOrder ?? 999,
      sortFallback: snap.fallbackLabel ?? type.code,
    };

    const kinds: ServiceKindValue[] = ["PERIODIC"];
    if (it.internalDone) kinds.push("INTERNAL");

    for (const kind of kinds) {
      const key = `${snap.variantKey}|${kind}`;
      const existing = buckets.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        buckets.set(key, {
          variantKey: snap.variantKey,
          snap,
          kind,
          count: 1,
          agent,
          construction,
          ...commonSort,
        });
      }
    }
  }

  // Reading/validating a frozen note must not mutate the service catalog.
  const catalogRows =
    variantKeysNeedingCodes.size === 0
      ? []
      : await prisma.companyServiceCatalog.findMany({
          where: {
            companyId,
            variantKey: { in: Array.from(variantKeysNeedingCodes) },
          },
          select: { variantKey: true, kind: true, code: true },
        });
  const codeMap = new Map<string, string | null>();
  for (const r of catalogRows) {
    codeMap.set(`${r.variantKey}|${r.kind}`, r.code);
  }

  const merged = new Map<string, MergedRow>();
  for (const b of buckets.values()) {
    const code = codeMap.get(`${b.variantKey}|${b.kind}`) ?? null;
    const mergeKey = code
      ? `coded|${code}|${b.kind}|${b.snap.constructionId ?? ""}|${b.snap.capacity ?? ""}|${b.snap.capacityUnit ?? ""}|${b.snap.fallbackLabel ?? ""}`
      : `single|${b.variantKey}|${b.kind}`;

    const existing = merged.get(mergeKey);
    if (existing) {
      existing.count += b.count;
      existing.agent = null;
      existing.sortAgent = -1;
    } else {
      merged.set(mergeKey, {
        kind: b.kind,
        code,
        count: b.count,
        agent: b.agent,
        construction: b.construction,
        capacity: b.snap.capacity,
        fallbackLabel: b.snap.fallbackLabel,
        sortConstruction: b.sortConstruction,
        sortAgent: b.sortAgent,
        sortCapacity: b.sortCapacity,
        sortFallback: b.sortFallback,
      });
    }
  }

  const services: DeliveryNoteServiceRow[] = Array.from(merged.values())
    .sort((a, b) => {
      const ak = a.kind === "PERIODIC" ? 0 : 1;
      const bk = b.kind === "PERIODIC" ? 0 : 1;
      if (ak !== bk) return ak - bk;
      if (a.sortConstruction !== b.sortConstruction) return a.sortConstruction - b.sortConstruction;
      if (a.sortCapacity !== b.sortCapacity) return a.sortCapacity - b.sortCapacity;
      if (a.sortAgent !== b.sortAgent) return a.sortAgent - b.sortAgent;
      return a.sortFallback.localeCompare(b.sortFallback, "hr");
    })
    .map((m) => ({
      kindLabel: serviceKindLabel(m.kind),
      itemLabel: formatMergedVariantName({
        agent: m.agent,
        construction: m.construction,
        capacity: m.capacity,
        fallbackLabel: m.fallbackLabel,
      }),
      code: m.code,
      quantity: m.count,
    }));

  type CustomAgg = { id: string; name: string; code: string | null; quantity: number };
  const customByName = new Map<string, CustomAgg>();
  for (const it of realItems) {
    for (const cs of it.customServices ?? []) {
      const csv = cs.customService;
      if (!csv) continue;
      const existing = customByName.get(csv.id);
      if (existing) {
        existing.quantity += 1;
      } else {
        customByName.set(csv.id, {
          id: csv.id,
          name: csv.name,
          code: csv.code ?? null,
          quantity: 1,
        });
      }
    }
  }
  for (const c of [...customByName.values()].sort((a, b) => a.name.localeCompare(b.name, "hr"))) {
    services.push({
      kindLabel: "Dodatna usluga",
      itemLabel: c.name,
      code: c.code,
      quantity: c.quantity,
    });
  }

  type PartAgg = {
    code: string;
    name: string;
    manufacturerCode: string | null;
    quantity: number;
    unit: PartUnit;
  };
  const partsByKey = new Map<string, PartAgg>();
  for (const it of realItems) {
    for (const p of it.parts ?? []) {
      const isCustom = p.snapshotIsCustom ?? !!p.part.companyId;
      const name = (p.snapshotName ?? p.part.name).trim();
      const manuCode = isCustom
        ? null
        : ((p.snapshotManufacturerCode ?? p.part.manufacturerCode ?? "").trim() || null);
      const display = (p.snapshotCode ?? p.part.code).trim();
      let accountingCode = "—";
      if (isCustom) {
        accountingCode = display || "—";
      } else if (display && display !== manuCode) {
        accountingCode = display;
      }
      const unit: PartUnit = p.snapshotUnit ?? p.part.unit ?? PartUnit.KOM;
      const key = `${p.partId}|${accountingCode}|${manuCode ?? ""}|${name}|${unit}`;
      const existing = partsByKey.get(key);
      if (existing) {
        existing.quantity += p.quantity;
      } else {
        partsByKey.set(key, {
          code: accountingCode,
          name,
          manufacturerCode: manuCode,
          quantity: p.quantity,
          unit,
        });
      }
    }
  }
  const partsAggregated: DeliveryNotePartAggregated[] = [
    ...[...partsByKey.values()]
      .sort(
        (a, b) =>
          (a.manufacturerCode ?? "").localeCompare(b.manufacturerCode ?? "", "hr") ||
          a.code.localeCompare(b.code, "hr") ||
          a.name.localeCompare(b.name, "hr"),
      )
      .map((v) => ({
        code: v.code,
        name: v.name,
        manufacturerCode: v.manufacturerCode,
        quantity: v.quantity,
        unit: formatPartUnit(v.unit),
      })),
    ...realItems
      .filter((i) => (i.partsText ?? "").trim().length > 0 && (i.parts ?? []).length === 0)
      .map((i) => ({
        code: "—",
        name: i.partsText!.trim(),
        manufacturerCode: null as string | null,
        quantity: null as number | null,
        unit: null as string | null,
      })),
  ];

  const labelDeliveryRows = await collectLabelRowsForDeliveryNote(prisma, {
    companyId,
    workOrderId: order.id,
    locked: order.status === "LOCKED",
  });
  const labels: DeliveryNoteLabelRow[] = labelDeliveryRows.map((r) => ({
    code: r.code,
    name: r.kindLabel,
    quantity: r.quantity,
  }));

  const generatedAtLabel = formatDateTimeHr(generatedAt);
  const qrPayload = `VATROLOG:OTPREMNICA:${order.orderNumber}:${order.company.oib}`;
  let qrDataUrl: string | null = null;
  try {
    if (!params.snapshotOnly) qrDataUrl = await QRCode.toDataURL(qrPayload, {
      margin: 1,
      width: 180,
      errorCorrectionLevel: "M",
    });
  } catch {
    qrDataUrl = null;
  }

  const dep = order.department;
  const cust = order.customer;
  const locationText = order.serviceLocation
    ? `${order.serviceLocation.kind === "STATIONARY" ? "S" : "V"} ${order.serviceLocation.label}`
    : "—";
  const serviceModeText = describeWorkOrderServiceContext({
    deliveryMode: order.deliveryMode,
    serviceLocationKind: order.serviceLocation?.kind,
  });

  const data: DeliveryNotePdfData = {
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
    customer: overlayPartyDisplay(
      {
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
      parsePartySnapshot(order.partySnapshot),
    ),
    dates: {
      receiptDate: formatDateDdMmYyyy(order.receivedAt ?? null),
      orderDate: formatDateDdMmYyyy(order.receivedAt ?? order.createdAt),
      deliveryNoteDate: formatDateDdMmYyyy(deliveryNoteAt),
    },
    orderNote: order.note?.trim() || null,
    contractNumber: order.contractNumber?.trim() || null,
    contractDate: order.contractDate ? formatDateDdMmYyyy(order.contractDate) : null,
    purchaseOrderNumber: order.purchaseOrderNumber?.trim() || null,
    serviceFooterLine: `Način isporuke: ${serviceModeText}`,
    status: order.status,
    docId,
    generatedAtLabel,
    appVersion: APP_VERSION,
    qrDataUrl,
    services,
    partsAggregated,
    labels,
    replacesNumber: replacesNumber ?? null,
  };

  const snapshot = deliveryNoteContentSnapshotFromPdfData(data, {
    location: locationText,
    serviceMode: serviceModeText,
  });

  return { data, snapshot };
}

export async function renderDeliveryNotePdfBuffer(data: DeliveryNotePdfData): Promise<Buffer> {
  const props = { data } satisfies ComponentProps<typeof DeliveryNotePdfDocument>;
  const element = React.createElement(DeliveryNotePdfDocument, props);
  return await renderPdfToBuffer(element);
}

export async function buildCurrentDeliveryNoteSnapshot(
  prisma: Prisma.TransactionClient,
  companyId: string,
  workOrderId: string,
): Promise<DeliveryNoteContentSnapshot> {
  const now = new Date();
  const { snapshot } = await buildDeliveryNotePdfData(prisma, companyId, workOrderId, {
    docId: "snapshot",
    snapshotOnly: true,
    deliveryNoteAt: now,
    generatedAt: now,
  });
  return snapshot;
}
