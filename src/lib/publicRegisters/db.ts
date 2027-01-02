import { Pool, type PoolClient, type QueryResultRow } from "pg";

const globalForPublicRegisters = globalThis as unknown as { publicRegistersPool?: Pool };

export function publicRegistersDatabaseUrl(): string | null {
  const url = process.env.PUBLIC_REGISTERS_DATABASE_URL?.trim();
  return url ? url : null;
}

export function assertIsolatedPublicRegistersUrl(url: string): void {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error("PUBLIC_REGISTERS_DATABASE_URL nije valjan.");
  }
  const database = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
  if (!database) {
    throw new Error("PUBLIC_REGISTERS_DATABASE_URL mora sadržavati ime baze.");
  }
  if (database === "vatrolog_db") {
    throw new Error("Javni registri ne smiju koristiti zajedničku bazu vatrolog_db.");
  }
  const privateUrl = process.env.DATABASE_URL?.trim();
  if (privateUrl && privateUrl === url) {
    throw new Error("PUBLIC_REGISTERS_DATABASE_URL mora biti odvojen od DATABASE_URL.");
  }
}

export function getPublicRegistersPool(): Pool {
  const url = publicRegistersDatabaseUrl();
  if (!url) {
    throw new Error("PUBLIC_REGISTERS_DATABASE_URL nije postavljen.");
  }
  assertIsolatedPublicRegistersUrl(url);
  if (!globalForPublicRegisters.publicRegistersPool) {
    globalForPublicRegisters.publicRegistersPool = new Pool({
      connectionString: url,
      max: 4,
      idleTimeoutMillis: 10_000,
    });
  }
  return globalForPublicRegisters.publicRegistersPool;
}

export async function withPublicRegistersClient<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await getPublicRegistersPool().connect();
  try {
    return await fn(client);
  } finally {
    client.release();
  }
}

export async function queryPublicRegisters<T extends QueryResultRow>(
  text: string,
  values: unknown[] = [],
): Promise<T[]> {
  const result = await getPublicRegistersPool().query<T>(text, values);
  return result.rows;
}

export async function closePublicRegistersPool(): Promise<void> {
  const pool = globalForPublicRegisters.publicRegistersPool;
  if (!pool) return;
  globalForPublicRegisters.publicRegistersPool = undefined;
  await pool.end();
}
