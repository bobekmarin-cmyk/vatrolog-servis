import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { formatEmailList, mailRecipientList } from "@/lib/emailAddresses";
import { deliverySendStatuses, pageSize, registryMidnight, type registryFilters } from "./registry";

type RegistryRow = {
  id: string;
  number: string;
  issuedAt: Date;
  issuedBy: string | null;
  signedAt: Date | null;
  supersededAt: Date | null;
  workOrderId: string;
  orderNumber: string;
  customerName: string | null;
  customerEmail: string | null;
  departmentEmail?: string | null;
  locked: boolean;
  ready: boolean;
  sameRecipient: boolean;
  hasSnapshot: boolean;
  registerReady: boolean;
};

async function mailStatuses(companyId: string, notes: RegistryRow[]) {
  const scope = {
    companyId, documentKind: "delivery-note",
    workOrderId: { in: [...new Set(notes.map((n) => n.workOrderId))] },
    documentId: { in: notes.map((n) => n.id) },
  };
  const [jobs, manual] = await Promise.all([
    prisma.documentMailJob.findMany({
      where: { ...scope, deliveryNoteId: scope.documentId },
      select: { documentId: true, status: true, updatedAt: true },
    }),
    prisma.emailLog.groupBy({
      by: ["documentId", "status"],
      where: { ...scope, documentMailJobId: null, status: { in: ["SENT", "FAILED"] } },
      _max: { sentAt: true },
    }),
  ]);
  return deliverySendStatuses([
    ...jobs.map((job) => ({ ...job, at: job.updatedAt })),
    ...manual.map((log) => ({ ...log, at: log._max.sentAt })),
  ]);
}

export async function loadRegistry(companyId: string, { filters, page }: ReturnType<typeof registryFilters>) {
  const { q, from, to, status, signed } = filters;
  const conditions = [Prisma.sql`n."companyId" = ${companyId}`];
  if (from) conditions.push(Prisma.sql`n."issuedAt" >= ${registryMidnight(from)}`);
  if (to) conditions.push(Prisma.sql`n."issuedAt" < ${registryMidnight(to, true)}`);
  if (status === "active") conditions.push(Prisma.sql`n."supersededAt" IS NULL AND n."pdfStoragePath" IS NOT NULL`);
  if (status === "processing") conditions.push(Prisma.sql`n."supersededAt" IS NULL AND n."pdfStoragePath" IS NULL`);
  if (status === "replaced") conditions.push(Prisma.sql`n."supersededAt" IS NOT NULL`);
  if (signed === "yes") conditions.push(Prisma.sql`n."signedAt" IS NOT NULL`);
  if (signed === "no") conditions.push(Prisma.sql`n."signedAt" IS NULL`);

  // Isti zamrznuti kupac za prikaz i pretragu. Za staro izdanje bez snimke
  // koristimo samo vezu s izdanja, nikad današnjeg kupca s promijenjenog naloga.
  const name = Prisma.sql`COALESCE(NULLIF(n."contentSnapshot" #>> '{customer,displayName}', ''),
    NULLIF(r.snapshot #>> '{customer,displayName}', ''), NULLIF(trim(c."shortName"), ''), c.name)`;
  if (q) {
    const pattern = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
    conditions.push(Prisma.sql`(n.number ILIKE ${pattern} OR w."orderNumber" ILIKE ${pattern}
      OR ${name} ILIKE ${pattern} OR c.name ILIKE ${pattern} OR c."shortName" ILIKE ${pattern})`);
  }
  const source = Prisma.sql`
    FROM "DeliveryNote" n
    JOIN "WorkOrder" w ON w.id = n."workOrderId" AND w."companyId" = n."companyId"
    LEFT JOIN "Customer" c ON c.id = n."customerId" AND c."companyId" = n."companyId"
    LEFT JOIN "CustomerDepartment" d ON d.id = n."departmentId" AND d."companyId" = n."companyId"
    LEFT JOIN "BuildingManager" bm ON bm."customerId" = c.id AND bm."companyId" = n."companyId"
    LEFT JOIN "WorkOrderRegisterIssue" r ON r.id = n."registerIssueId"
      AND r."companyId" = n."companyId" AND r."workOrderId" = w.id
      AND r.snapshot #>> '{customer,id}' = n."customerId"
    WHERE ${Prisma.join(conditions, " AND ")}`;

  const [{ total }] = await prisma.$queryRaw<{ total: number }[]>`SELECT count(*)::int AS total ${source}`;
  const current = Math.min(page, Math.max(1, Math.ceil(total / pageSize)));
  // Najprije ograniči izdanja na stranicu; ne prenosi cijele snimke, PDF putanje ili potpise.
  const notes = await prisma.$queryRaw<RegistryRow[]>`
    WITH page AS (
      SELECT n.id, n.number, n."issuedAt", n."signedAt", n."supersededAt", n."workOrderId",
        n."issuedByAccountUserId", n."companyId", w."orderNumber", ${name} AS "customerName",
        CASE WHEN w."buildingId" IS NOT NULL THEN COALESCE(bm."deliveryEmails", c.email) ELSE c.email END AS "customerEmail",
        CASE WHEN w."buildingId" IS NOT NULL THEN NULL ELSE d.email END AS "departmentEmail",
        w.status = 'LOCKED' AS locked, n."pdfStoragePath" IS NOT NULL AS ready,
        n."contentHash" IS NOT NULL AND n."contentSnapshot" IS NOT NULL AS "hasSnapshot",
        c.id IS NOT NULL AND c."deletedAt" IS NULL AND c.id = w."customerId"
          AND n."departmentId" IS NOT DISTINCT FROM w."departmentId"
          AND (w."departmentId" IS NULL OR EXISTS (
            SELECT 1 FROM "CustomerDepartment" d WHERE d.id = w."departmentId"
              AND d."companyId" = n."companyId" AND d."customerId" = c.id
          )) AS "sameRecipient"
      ${source}
      ORDER BY n."issuedAt" DESC, n.id DESC LIMIT ${pageSize} OFFSET ${(current - 1) * pageSize}
    )
    SELECT p.*, u.username AS "issuedBy",
      COALESCE((SELECT i."pdfStoragePath" IS NOT NULL FROM "WorkOrderRegisterIssue" i
        WHERE i."companyId" = p."companyId" AND i."workOrderId" = p."workOrderId"
        ORDER BY i.version DESC LIMIT 1), false) AS "registerReady"
    FROM page p
    LEFT JOIN "AccountUser" u ON u.id = p."issuedByAccountUserId" AND u."companyId" = p."companyId"
    ORDER BY p."issuedAt" DESC, p.id DESC`;
  for (const note of notes) {
    note.customerEmail = formatEmailList(mailRecipientList(note.customerEmail, note.departmentEmail)) || null;
  }
  const statuses = await mailStatuses(companyId, notes);
  return { total, current, notes, statuses };
}
