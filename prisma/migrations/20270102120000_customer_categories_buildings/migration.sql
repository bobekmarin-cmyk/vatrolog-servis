-- Compatible customer categories, sources, buildings and snapshots.
-- Does not drop Customer_companyId_oib_key; that happens in the next migration
-- after readers stop assuming a single OIB match.

CREATE TYPE "CustomerCategory" AS ENUM ('COMPANY', 'CRAFT', 'PUBLIC', 'ASSOCIATION', 'PERSON', 'OTHER', 'MANAGER');
CREATE TYPE "CustomerDataSource" AS ENUM ('UNKNOWN', 'MANUAL', 'COURT', 'CTS', 'RNO', 'TJV', 'RKP');
CREATE TYPE "InvoiceTo" AS ENUM ('BUILDING', 'MANAGER');
CREATE TYPE "ManagerInvoiceSuggestion" AS ENUM ('ALWAYS_BUILDING', 'ALWAYS_MANAGER', 'BUILDING_IF_OIB_ELSE_MANAGER');

ALTER TABLE "Customer"
  ADD COLUMN "category" "CustomerCategory",
  ADD COLUMN "categoryReviewRequired" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "categoryManuallySet" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "dataSource" "CustomerDataSource" NOT NULL DEFAULT 'UNKNOWN',
  ADD COLUMN "sourceRecordKey" TEXT,
  ADD COLUMN "lastVerifiedAt" TIMESTAMP(3);

-- Reliable mappings only. LEGAL stays uncategorized and marked for review.
UPDATE "Customer" SET "category" = 'PERSON' WHERE "type" = 'PERSON';
UPDATE "Customer" SET "category" = 'CRAFT' WHERE "type" = 'CRAFT';
UPDATE "Customer" SET "categoryReviewRequired" = true WHERE "type" = 'LEGAL';

CREATE UNIQUE INDEX "Customer_id_companyId_key" ON "Customer"("id", "companyId");
CREATE INDEX "Customer_companyId_oib_idx" ON "Customer"("companyId", "oib");
CREATE INDEX "Customer_companyId_category_idx" ON "Customer"("companyId", "category");

CREATE TABLE "BuildingManager" (
  "id" TEXT NOT NULL,
  "companyId" TEXT NOT NULL,
  "customerId" TEXT NOT NULL,
  "deliveryEmails" TEXT,
  "invoiceSuggestion" "ManagerInvoiceSuggestion",
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "BuildingManager_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "BuildingManager_companyId_customerId_key" ON "BuildingManager"("companyId", "customerId");
CREATE UNIQUE INDEX "BuildingManager_customerId_companyId_key" ON "BuildingManager"("customerId", "companyId");
CREATE UNIQUE INDEX "BuildingManager_id_companyId_key" ON "BuildingManager"("id", "companyId");
CREATE INDEX "BuildingManager_companyId_idx" ON "BuildingManager"("companyId");

CREATE TABLE "Building" (
  "id" TEXT NOT NULL,
  "companyId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "street" TEXT,
  "postalCode" TEXT,
  "city" TEXT,
  "address" TEXT,
  "oib" TEXT,
  "representativeName" TEXT,
  "representativePhone" TEXT,
  "representativeEmail" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "deletedAt" TIMESTAMP(3),
  CONSTRAINT "Building_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Building_id_companyId_key" ON "Building"("id", "companyId");
CREATE INDEX "Building_companyId_idx" ON "Building"("companyId");
CREATE INDEX "Building_companyId_oib_idx" ON "Building"("companyId", "oib");
CREATE INDEX "Building_deletedAt_idx" ON "Building"("deletedAt");

CREATE TABLE "BuildingManagement" (
  "id" TEXT NOT NULL,
  "companyId" TEXT NOT NULL,
  "buildingId" TEXT NOT NULL,
  "managerCustomerId" TEXT NOT NULL,
  "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "endedAt" TIMESTAMP(3),
  CONSTRAINT "BuildingManagement_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "BuildingManagement_id_companyId_key" ON "BuildingManagement"("id", "companyId");
CREATE INDEX "BuildingManagement_companyId_managerCustomerId_idx" ON "BuildingManagement"("companyId", "managerCustomerId");
CREATE INDEX "BuildingManagement_companyId_buildingId_endedAt_idx" ON "BuildingManagement"("companyId", "buildingId", "endedAt");
CREATE INDEX "BuildingManagement_buildingId_idx" ON "BuildingManagement"("buildingId");
CREATE UNIQUE INDEX "BuildingManagement_one_active_per_building" ON "BuildingManagement"("buildingId") WHERE "endedAt" IS NULL;

CREATE TABLE "CustomerWriteRequest" (
  "id" TEXT NOT NULL,
  "companyId" TEXT NOT NULL,
  "operation" TEXT NOT NULL,
  "requestKey" TEXT NOT NULL,
  "payloadHash" TEXT NOT NULL,
  "resultJson" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CustomerWriteRequest_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CustomerWriteRequest_companyId_operation_requestKey_key" ON "CustomerWriteRequest"("companyId", "operation", "requestKey");
CREATE INDEX "CustomerWriteRequest_companyId_createdAt_idx" ON "CustomerWriteRequest"("companyId", "createdAt");

CREATE TABLE "CustomerDecision" (
  "id" TEXT NOT NULL,
  "companyId" TEXT NOT NULL,
  "customerId" TEXT,
  "workOrderId" TEXT,
  "kind" TEXT NOT NULL,
  "actorAccountUserId" TEXT,
  "payload" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CustomerDecision_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "CustomerDecision_companyId_createdAt_idx" ON "CustomerDecision"("companyId", "createdAt");
CREATE INDEX "CustomerDecision_customerId_idx" ON "CustomerDecision"("customerId");
CREATE INDEX "CustomerDecision_workOrderId_idx" ON "CustomerDecision"("workOrderId");

ALTER TABLE "WorkOrder"
  ADD COLUMN "buildingId" TEXT,
  ADD COLUMN "managementId" TEXT,
  ADD COLUMN "invoiceTo" "InvoiceTo",
  ADD COLUMN "partySnapshot" JSONB,
  ADD COLUMN "partySnapshotVersion" INTEGER;

CREATE INDEX "WorkOrder_companyId_buildingId_idx" ON "WorkOrder"("companyId", "buildingId");
CREATE INDEX "WorkOrder_buildingId_idx" ON "WorkOrder"("buildingId");
CREATE INDEX "WorkOrder_managementId_idx" ON "WorkOrder"("managementId");

ALTER TABLE "WorkOrderPrimkaIssue"
  ADD COLUMN "partySnapshot" JSONB,
  ADD COLUMN "partySnapshotVersion" INTEGER;

ALTER TABLE "DeliveryNote"
  ADD COLUMN "partySnapshot" JSONB,
  ADD COLUMN "partySnapshotVersion" INTEGER;

ALTER TABLE "DocumentMailJob"
  ADD COLUMN "managerCustomerId" TEXT,
  ADD COLUMN "awaitingConfirmation" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "confirmedAt" TIMESTAMP(3),
  ADD COLUMN "confirmedByAccountUserId" TEXT;

ALTER TABLE "WorkOrderInvoice"
  ADD COLUMN "invoicePartySnapshot" JSONB,
  ADD COLUMN "invoiceTo" "InvoiceTo";

ALTER TABLE "BuildingManager"
  ADD CONSTRAINT "BuildingManager_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BuildingManager"
  ADD CONSTRAINT "BuildingManager_customerId_companyId_fkey" FOREIGN KEY ("customerId", "companyId") REFERENCES "Customer"("id", "companyId") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Building"
  ADD CONSTRAINT "Building_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "BuildingManagement"
  ADD CONSTRAINT "BuildingManagement_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BuildingManagement"
  ADD CONSTRAINT "BuildingManagement_buildingId_companyId_fkey" FOREIGN KEY ("buildingId", "companyId") REFERENCES "Building"("id", "companyId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "BuildingManagement"
  ADD CONSTRAINT "BuildingManagement_managerCustomerId_companyId_fkey" FOREIGN KEY ("managerCustomerId", "companyId") REFERENCES "Customer"("id", "companyId") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "CustomerWriteRequest"
  ADD CONSTRAINT "CustomerWriteRequest_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CustomerDecision"
  ADD CONSTRAINT "CustomerDecision_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CustomerDecision"
  ADD CONSTRAINT "CustomerDecision_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "WorkOrder"
  ADD CONSTRAINT "WorkOrder_buildingId_companyId_fkey" FOREIGN KEY ("buildingId", "companyId") REFERENCES "Building"("id", "companyId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "WorkOrder"
  ADD CONSTRAINT "WorkOrder_managementId_companyId_fkey" FOREIGN KEY ("managementId", "companyId") REFERENCES "BuildingManagement"("id", "companyId") ON DELETE RESTRICT ON UPDATE CASCADE;
