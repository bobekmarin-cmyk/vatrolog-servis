import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { assertIsolatedPublicRegistersUrl, withPublicRegistersClient } from "@/lib/publicRegisters/db";

export function publicRegistersMigrationsDir(): string {
  return path.resolve(process.cwd(), "public-registers/migrations");
}

export async function migratePublicRegisters(databaseUrl = process.env.PUBLIC_REGISTERS_DATABASE_URL): Promise<string[]> {
  if (!databaseUrl?.trim()) {
    throw new Error("PUBLIC_REGISTERS_DATABASE_URL nije postavljen.");
  }
  assertIsolatedPublicRegistersUrl(databaseUrl);
  process.env.PUBLIC_REGISTERS_DATABASE_URL = databaseUrl;

  const dir = publicRegistersMigrationsDir();
  const files = readdirSync(dir)
    .filter((name) => name.endsWith(".sql"))
    .sort();

  return withPublicRegistersClient(async (client) => {
    await client.query(`
      CREATE TABLE IF NOT EXISTS register_schema_migration (
        id TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);
    const applied: string[] = [];
    for (const file of files) {
      const existing = await client.query("SELECT 1 FROM register_schema_migration WHERE id = $1", [file]);
      if ((existing.rowCount ?? 0) > 0) continue;
      const sql = readFileSync(path.join(dir, file), "utf8");
      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query("INSERT INTO register_schema_migration (id) VALUES ($1)", [file]);
        await client.query("COMMIT");
        applied.push(file);
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      }
    }
    return applied;
  });
}
