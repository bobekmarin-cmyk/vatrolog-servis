/**
 * Izdavanje / dohvat zamrznutih upisnika za radni nalog.
 * Upisnik nastaje automatski pri zaključavanju. Novi redni broj samo ako je
 * nalog otključan nakon zadnjeg izdanja i sadržaj (stavke, tvrtka, kupac, odjel)
 * nije isti.
 */

import React, { type ComponentProps } from "react";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { renderPdfToBuffer } from "@/lib/renderPdfToBuffer";
import RegisterPdfDocument from "@/pdf/RegisterPdfDocument";
import { buildRegisterPdfData } from "@/lib/pdf/workOrderDocumentBuilders";
import { savePdf, readPdf } from "@/lib/pdfStorage";
import { formatDateDdMmYyyy } from "@/lib/dateFormat";
import { hashDocumentContent } from "@/lib/documentContentHash";

export type RegisterIssueSummary = {
  id: string;
  version: number;
  issuedAt: Date;
  issuedAtLabel: string;
  filename: string | null;
  hasPdf: boolean;
};

export async function listRegisterIssues(workOrderId: string): Promise<RegisterIssueSummary[]> {
  const rows = await prisma.workOrderRegisterIssue.findMany({
    where: { workOrderId },
    orderBy: { version: "asc" },
    select: {
      id: true,
      version: true,
      issuedAt: true,
      filename: true,
      pdfStoragePath: true,
    },
  });
  return rows.map((r) => ({
    id: r.id,
    version: r.version,
    issuedAt: r.issuedAt,
    issuedAtLabel: formatDateDdMmYyyy(r.issuedAt),
    filename: r.filename,
    hasPdf: !!r.pdfStoragePath,
  }));
}

export async function getLatestRegisterIssue(workOrderId: string) {
  return prisma.workOrderRegisterIssue.findFirst({
    where: { workOrderId, pdfStoragePath: { not: null } },
    orderBy: { version: "desc" },
  });
}

function wasUnlockedAfterIssue(lastUnlockedAt: Date | null, issuedAt: Date): boolean {
  return !!lastUnlockedAt && lastUnlockedAt.getTime() > issuedAt.getTime();
}

async function renderAndStoreRegisterPdf(workOrderId: string, version: number, issuedAt: Date) {
  const built = await buildRegisterPdfData(workOrderId, { registerDate: issuedAt, version });
  if (!built) throw new Error("BUILD_FAILED");

  const props = { data: built.data } satisfies ComponentProps<typeof RegisterPdfDocument>;
  const element = React.createElement(RegisterPdfDocument, props);
  const bodyBuf = Buffer.from(await renderPdfToBuffer(element));

  const storagePath = await savePdf(built.companyId, "register", built.data.orderNumber, bodyBuf, {
    fileBase: `register_${randomUUID()}`,
    immutable: true,
  });

  return { built, bodyBuf, storagePath };
}

/**
 * Izdaj upisnik ako pravila to zahtijevaju. Nalog mora biti LOCKED.
 * Ako PDF padne, baca grešku — pozivatelj ostavlja nalog zaključanim.
 */
export async function ensureRegisterIssuedOnLock(workOrderId: string): Promise<{
  issueId: string;
  version: number;
  created: boolean;
} | null> {
  const order = await prisma.workOrder.findUnique({
    where: { id: workOrderId },
    select: {
      id: true,
      companyId: true,
      status: true,
      lastUnlockedAt: true,
    },
  });
  if (!order) throw new Error("ORDER_NOT_FOUND");
  if (order.status !== "LOCKED") return null;

  const latest = await prisma.workOrderRegisterIssue.findFirst({
    where: { workOrderId },
    orderBy: { version: "desc" },
  });

  const builtPreview = await buildRegisterPdfData(workOrderId, {
    version: (latest?.version ?? 0) + 1,
  });
  if (!builtPreview) throw new Error("BUILD_FAILED");
  const currentHash = hashDocumentContent(builtPreview.snapshot);

  if (latest?.pdfStoragePath) {
    const unlockedAfter = wasUnlockedAfterIssue(order.lastUnlockedAt, latest.issuedAt);
    if (!unlockedAfter || latest.contentHash === currentHash) {
      return { issueId: latest.id, version: latest.version, created: false };
    }
  }

  if (latest && !latest.pdfStoragePath) {
    const issuedAt = latest.issuedAt;
    const rendered = await renderAndStoreRegisterPdf(workOrderId, latest.version, issuedAt);
    await prisma.workOrderRegisterIssue.update({
      where: { id: latest.id },
      data: {
        pdfStoragePath: rendered.storagePath,
        filename: rendered.built.filename,
        contentHash: hashDocumentContent(rendered.built.snapshot),
        snapshot: rendered.built.snapshot,
      },
    });
    return { issueId: latest.id, version: latest.version, created: true };
  }

  const version = (latest?.version ?? 0) + 1;
  const issuedAt = new Date();
  const rendered = await renderAndStoreRegisterPdf(workOrderId, version, issuedAt);
  const contentHash = hashDocumentContent(rendered.built.snapshot);

  try {
    const issue = await prisma.workOrderRegisterIssue.create({
      data: {
        companyId: order.companyId,
        workOrderId: order.id,
        version,
        contentHash,
        snapshot: rendered.built.snapshot,
        issuedAt,
        pdfStoragePath: rendered.storagePath,
        filename: rendered.built.filename,
      },
      select: { id: true, version: true },
    });

    await prisma.documentLog.create({
      data: {
        companyId: order.companyId,
        workOrderId: order.id,
        docType: "REGISTER_ISSUED",
      },
    });

    return { issueId: issue.id, version: issue.version, created: true };
  } catch (e) {
    const raced = await prisma.workOrderRegisterIssue.findFirst({
      where: { workOrderId, version, pdfStoragePath: { not: null } },
      select: { id: true, version: true },
    });
    if (raced) return { issueId: raced.id, version: raced.version, created: false };
    throw e;
  }
}

export async function readIssuedRegisterPdf(issueId: string): Promise<Buffer> {
  const issue = await prisma.workOrderRegisterIssue.findUnique({
    where: { id: issueId },
    select: { pdfStoragePath: true },
  });
  if (!issue?.pdfStoragePath) throw new Error("PDF_MISSING");
  return readPdf(issue.pdfStoragePath);
}

export async function getRegisterIssueForOrder(workOrderId: string, issueId: string) {
  return prisma.workOrderRegisterIssue.findFirst({
    where: { id: issueId, workOrderId },
    select: { id: true, version: true, filename: true, pdfStoragePath: true },
  });
}
