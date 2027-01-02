/**
 * Initial fill, single-source retry, and weekly public-register sync.
 *
 *   PUBLIC_REGISTERS_DATABASE_URL=postgresql://... npm run registries:migrate
 *   PUBLIC_REGISTERS_DATABASE_URL=postgresql://... npm run registries:sync -- --source=all
 *
 * Documented weekly schedule (NOT activated by this change):
 *   Sunday 03:00 Europe/Zagreb
 *   0 3 * * 0
 *
 * Never download during a user HTTP request. Never write private customers.
 */
import { closePublicRegistersPool } from "../src/lib/publicRegisters/db";
import { migratePublicRegisters } from "../src/lib/publicRegisters/migrate";
import { syncPublicRegisters, type SyncSourceFiles } from "../src/lib/publicRegisters/sync";
import { isPublicRegisterSource, PUBLIC_REGISTER_SOURCES, type PublicRegisterSource } from "../src/lib/publicRegisters/types";

function argValue(name: string): string | null {
  const prefix = `--${name}=`;
  const match = process.argv.find((item) => item.startsWith(prefix));
  return match ? match.slice(prefix.length) : null;
}

function hasFlag(name: string): boolean {
  return process.argv.includes(`--${name}`);
}

async function main() {
  const sourceArg = argValue("source") ?? "all";
  const sources: PublicRegisterSource[] =
    sourceArg === "all"
      ? [...PUBLIC_REGISTER_SOURCES]
      : isPublicRegisterSource(sourceArg)
        ? [sourceArg]
        : [];
  if (sources.length === 0) {
    throw new Error("Koristite --source=all|CTS|RNO|TJV|RKP.");
  }

  await migratePublicRegisters();

  const files: SyncSourceFiles = {};
  const file = argValue("file");
  if (file && sources.length === 1) {
    if (sources[0] === "RKP") {
      throw new Error("Za RKP koristite --from-dir s rkp-1.xlsx … rkp-4.xlsx.");
    }
    files[sources[0]] = file;
  }

  const results = await syncPublicRegisters({
    sources,
    files: Object.keys(files).length > 0 ? files : undefined,
    fromDir: argValue("from-dir") ?? undefined,
    allowDisabledRno: hasFlag("prepare-rno"),
    dryRun: hasFlag("dry-run"),
    minRowsOverride: argValue("min-rows") ? Number(argValue("min-rows")) : undefined,
  });

  for (const result of results) {
    const detail = result.error ? ` (${result.error})` : result.rowCount != null ? ` (${result.rowCount} redaka)` : "";
    console.log(`${result.source}: ${result.status}${detail}`);
  }

  if (results.some((result) => result.status === "failed")) {
    process.exitCode = 1;
  }
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closePublicRegistersPool();
  });
