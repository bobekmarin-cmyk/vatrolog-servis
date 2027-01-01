-- AlterTable
ALTER TABLE "DeliveryNote" ADD COLUMN     "acceptanceText" TEXT,
ADD COLUMN     "customerId" TEXT,
ADD COLUMN     "departmentId" TEXT,
ADD COLUMN     "originalPdfHash" TEXT,
ADD COLUMN     "registerIssueId" TEXT,
ADD COLUMN     "signatureActorId" TEXT,
ADD COLUMN     "signatureChannel" TEXT,
ADD COLUMN     "signatureRequestHash" TEXT,
ADD COLUMN     "signedAt" TIMESTAMP(3),
ADD COLUMN     "signedByName" TEXT,
ADD COLUMN     "signedPdfHash" TEXT,
ADD COLUMN     "signedPdfStoragePath" TEXT,
ADD COLUMN     "signedRegisterIssueId" TEXT;

-- Legacy: recover the identities from the register already issued at that time,
-- never from an order reassigned after the delivery note was created.
WITH binding AS (
  SELECT d.id, r.id AS register_id, r.snapshot
  FROM "DeliveryNote" d
  CROSS JOIN LATERAL (
    SELECT id, snapshot FROM "WorkOrderRegisterIssue"
    WHERE "workOrderId" = d."workOrderId" AND "companyId" = d."companyId"
      AND "issuedAt" <= d."issuedAt" AND "pdfStoragePath" IS NOT NULL
    ORDER BY version DESC LIMIT 1
  ) r
)
UPDATE "DeliveryNote" d
SET "customerId" = b.snapshot #>> '{customer,id}',
    "departmentId" = b.snapshot #>> '{department,id}',
    "registerIssueId" = b.register_id
FROM binding b WHERE b.id = d.id AND b.snapshot #>> '{customer,id}' IS NOT NULL;

-- Before registers existed, an uninterrupted lock can still prove ownership.
UPDATE "DeliveryNote" d
SET "customerId" = w."customerId", "departmentId" = w."departmentId"
FROM "WorkOrder" w
WHERE d."customerId" IS NULL AND w.id = d."workOrderId" AND w."companyId" = d."companyId"
  AND w.status = 'LOCKED' AND w."lockedAt" <= d."issuedAt"
  AND (w."lastUnlockedAt" IS NULL OR w."lastUnlockedAt" < w."lockedAt");

-- AlterTable
ALTER TABLE "EmailLog" ADD COLUMN     "documentId" TEXT,
ADD COLUMN     "documentKind" TEXT,
ADD COLUMN     "documentMailJobId" TEXT,
ADD COLUMN     "workOrderId" TEXT;

-- CreateTable
CREATE TABLE "MobileDeliveryAccount" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MobileDeliveryAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MobileDeliverySession" (
    "tokenHash" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "lockedNoteId" TEXT,
    "lockedVersion" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MobileDeliverySession_pkey" PRIMARY KEY ("tokenHash")
);

-- CreateTable
CREATE TABLE "DocumentMailJob" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "workOrderId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "departmentId" TEXT,
    "deliveryNoteId" TEXT NOT NULL,
    "documentKind" TEXT NOT NULL,
    "documentId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "recipients" TEXT NOT NULL DEFAULT '',
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DocumentMailJob_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MobileDeliveryAccount_companyId_key" ON "MobileDeliveryAccount"("companyId");

-- CreateIndex
CREATE UNIQUE INDEX "MobileDeliveryAccount_username_key" ON "MobileDeliveryAccount"("username");

-- CreateIndex
CREATE INDEX "MobileDeliverySession_accountId_idx" ON "MobileDeliverySession"("accountId");

-- CreateIndex
CREATE INDEX "MobileDeliverySession_expiresAt_idx" ON "MobileDeliverySession"("expiresAt");

-- CreateIndex
CREATE INDEX "DocumentMailJob_status_updatedAt_idx" ON "DocumentMailJob"("status", "updatedAt");

-- CreateIndex
CREATE INDEX "DocumentMailJob_companyId_workOrderId_idx" ON "DocumentMailJob"("companyId", "workOrderId");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentMailJob_deliveryNoteId_documentKind_key" ON "DocumentMailJob"("deliveryNoteId", "documentKind");

-- CreateIndex
CREATE INDEX "EmailLog_companyId_workOrderId_sentAt_idx" ON "EmailLog"("companyId", "workOrderId", "sentAt");

-- AddForeignKey
ALTER TABLE "MobileDeliveryAccount" ADD CONSTRAINT "MobileDeliveryAccount_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MobileDeliverySession" ADD CONSTRAINT "MobileDeliverySession_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "MobileDeliveryAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentMailJob" ADD CONSTRAINT "DocumentMailJob_workOrderId_fkey" FOREIGN KEY ("workOrderId") REFERENCES "WorkOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;
