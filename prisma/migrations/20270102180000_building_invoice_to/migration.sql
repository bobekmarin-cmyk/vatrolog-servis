-- Trajni izbor kupca računa na zgradi. Null ostaje za postojeće zgrade:
-- ništa se ne dodjeljuje tiho; prijedlog i dalje dolazi iz postavke upravitelja.
ALTER TABLE "Building" ADD COLUMN "invoiceTo" "InvoiceTo";
