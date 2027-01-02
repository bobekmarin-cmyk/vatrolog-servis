import { prisma } from "@/lib/prisma";

type Db = { $queryRaw: typeof prisma.$queryRaw };

/** Jedinstveni indeks ostaje dok druga migracija nije primijenjena. */
export async function customerOibUniquenessActive(db: Db = prisma): Promise<boolean> {
  const rows = await db.$queryRaw<Array<{ exists: boolean }>>`
    SELECT EXISTS (
      SELECT 1 FROM pg_indexes
      WHERE tablename = 'Customer' AND indexname = 'Customer_companyId_oib_key'
    ) AS exists
  `;
  return Boolean(rows[0]?.exists);
}

export async function customerOibDuplicatesEnabled(db: Db = prisma): Promise<boolean> {
  return !(await customerOibUniquenessActive(db));
}
