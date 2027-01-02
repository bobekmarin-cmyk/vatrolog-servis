ALTER TABLE "ExtinguisherType"
  ADD COLUMN "favorite" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "sortOrder" SERIAL NOT NULL;

-- Keep the previous code order for existing types. SERIAL already advanced
-- the sequence by the number of rows, so new types append after these.
WITH ranked AS (
  SELECT id, row_number() OVER (ORDER BY code, id) AS position
  FROM "ExtinguisherType"
)
UPDATE "ExtinguisherType" AS t
SET "sortOrder" = ranked.position
FROM ranked
WHERE t.id = ranked.id;
