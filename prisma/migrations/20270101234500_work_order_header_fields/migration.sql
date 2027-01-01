-- AlterTable
ALTER TABLE "WorkOrder" ADD COLUMN "contractNumber" TEXT,
ADD COLUMN "contractDate" TIMESTAMP(3),
ADD COLUMN "purchaseOrderNumber" TEXT;
