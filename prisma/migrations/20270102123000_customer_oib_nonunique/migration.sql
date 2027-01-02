-- After readers no longer assume one customer per OIB.
-- Keep a search index. Do not restore uniqueness after the first justified duplicate.

DROP INDEX IF EXISTS "Customer_companyId_oib_key";
CREATE INDEX IF NOT EXISTS "Customer_companyId_oib_idx" ON "Customer"("companyId", "oib");
