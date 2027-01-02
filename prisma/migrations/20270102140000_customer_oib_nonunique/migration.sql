-- Phase 2: drop OIB uniqueness after readers, portal links and e-invoice partner
-- resolution use Customer.id. Keep a non-unique search index.
-- Do not run this on production from this change set; npm start applies migrate deploy.

DROP INDEX IF EXISTS "Customer_companyId_oib_key";

CREATE INDEX IF NOT EXISTS "Customer_companyId_oib_idx" ON "Customer"("companyId", "oib");
