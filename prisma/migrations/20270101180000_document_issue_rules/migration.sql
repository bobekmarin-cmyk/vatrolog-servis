-- AlterTable
ALTER TABLE "WorkOrder" ADD COLUMN "lastUnlockedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "WorkOrderRegisterIssue" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "workOrderId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "contentHash" TEXT NOT NULL,
    "snapshot" JSONB NOT NULL,
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "pdfStoragePath" TEXT,
    "filename" TEXT,

    CONSTRAINT "WorkOrderRegisterIssue_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "DeliveryNote" ADD COLUMN "contentHash" TEXT;
ALTER TABLE "DeliveryNote" ADD COLUMN "contentSnapshot" JSONB;
ALTER TABLE "DeliveryNote" ADD COLUMN "replacesNumber" TEXT;

-- CreateIndex
CREATE INDEX "WorkOrderRegisterIssue_workOrderId_issuedAt_idx" ON "WorkOrderRegisterIssue"("workOrderId", "issuedAt");

-- CreateIndex
CREATE INDEX "WorkOrderRegisterIssue_companyId_idx" ON "WorkOrderRegisterIssue"("companyId");

-- CreateIndex
CREATE UNIQUE INDEX "WorkOrderRegisterIssue_workOrderId_version_key" ON "WorkOrderRegisterIssue"("workOrderId", "version");

-- AddForeignKey
ALTER TABLE "WorkOrderRegisterIssue" ADD CONSTRAINT "WorkOrderRegisterIssue_workOrderId_fkey" FOREIGN KEY ("workOrderId") REFERENCES "WorkOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;
