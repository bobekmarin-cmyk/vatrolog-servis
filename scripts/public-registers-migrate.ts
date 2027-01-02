import { migratePublicRegisters } from "../src/lib/publicRegisters/migrate";
import { closePublicRegistersPool } from "../src/lib/publicRegisters/db";

async function main() {
  const applied = await migratePublicRegisters();
  if (applied.length === 0) {
    console.log("Javna baza registara već ima aktualnu shemu.");
  } else {
    console.log(`Primijenjene migracije: ${applied.join(", ")}`);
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
