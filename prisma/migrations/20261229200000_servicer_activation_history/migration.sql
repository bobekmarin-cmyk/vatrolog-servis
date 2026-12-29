-- CreateTable
CREATE TABLE "ServicerActivation" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "servicerId" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "endedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ServicerActivation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ServicerActivation_companyId_startedAt_idx" ON "ServicerActivation"("companyId", "startedAt");

-- CreateIndex
CREATE INDEX "ServicerActivation_companyId_endedAt_idx" ON "ServicerActivation"("companyId", "endedAt");

-- CreateIndex
CREATE INDEX "ServicerActivation_servicerId_endedAt_idx" ON "ServicerActivation"("servicerId", "endedAt");

-- AddForeignKey
ALTER TABLE "ServicerActivation" ADD CONSTRAINT "ServicerActivation_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServicerActivation" ADD CONSTRAINT "ServicerActivation_servicerId_fkey" FOREIGN KEY ("servicerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill trenutno aktiviranih servisera kao otvoreni interval.
INSERT INTO "ServicerActivation" ("id", "companyId", "servicerId", "startedAt", "endedAt", "createdAt")
SELECT 'bf' || u."id", u."companyId", u."id", u."activatedAt", NULL, CURRENT_TIMESTAMP
FROM "User" u
WHERE u."activatedAt" IS NOT NULL
  AND u."companyId" IS NOT NULL;
