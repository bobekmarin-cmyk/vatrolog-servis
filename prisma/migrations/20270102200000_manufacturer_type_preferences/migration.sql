BEGIN;

ALTER TABLE "ManufacturerExtinguisherType"
  ADD COLUMN "favorite" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "sortOrder" SERIAL NOT NULL;

-- Preserve the global ordering, including ties, on each manufacturer's links.
-- SERIAL has already advanced past the largest possible per-manufacturer rank.
WITH ranked AS (
  SELECT m."manufacturerId", t.id, t.favorite,
    row_number() OVER (PARTITION BY m."manufacturerId" ORDER BY t."sortOrder", t.code, t.id) AS position
  FROM "ManufacturerExtinguisherType" m
  JOIN "ExtinguisherType" t ON t.id = m."extinguisherTypeId"
)
UPDATE "ManufacturerExtinguisherType" m
SET favorite = ranked.favorite, "sortOrder" = ranked.position
FROM ranked
WHERE m."manufacturerId" = ranked."manufacturerId" AND m."extinguisherTypeId" = ranked.id;

COMMIT;
