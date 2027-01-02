import { readFileSync } from "node:fs";
import path from "node:path";
import { PUBLIC_REGISTER_CATALOG, RKP_DOWNLOADS, isRnoSearchEnabled } from "@/lib/publicRegisters/catalog";
import { withPublicRegistersClient } from "@/lib/publicRegisters/db";
import { downloadPublicRegisterFile } from "@/lib/publicRegisters/download";
import { sha256Hex } from "@/lib/publicRegisters/normalize";
import { parseCtsCsv } from "@/lib/publicRegisters/parseCts";
import { parseRkpWorkbooks } from "@/lib/publicRegisters/parseRkp";
import { parseRnoZip } from "@/lib/publicRegisters/parseRno";
import { parseTjvCsv } from "@/lib/publicRegisters/parseTjv";
import type { ParsedRegisterDump, PublicRegisterSource } from "@/lib/publicRegisters/types";
import { PUBLIC_REGISTER_SOURCES } from "@/lib/publicRegisters/types";
import { validateParsedDump } from "@/lib/publicRegisters/validate";

export type SyncSourceFiles = {
  CTS?: string;
  RNO?: string;
  TJV?: string;
  RKP?: [string, string, string, string];
};

export type SyncOptions = {
  sources?: PublicRegisterSource[];
  files?: SyncSourceFiles;
  fromDir?: string;
  allowDisabledRno?: boolean;
  minRowsOverride?: number;
  dryRun?: boolean;
};

export type SyncSourceResult = {
  source: PublicRegisterSource;
  status: "success" | "failed" | "skipped" | "unchanged";
  rowCount: number | null;
  error: string | null;
};

function sourceLockKey(source: PublicRegisterSource): number {
  return { CTS: 81001, RNO: 81002, TJV: 81003, RKP: 81004 }[source];
}

function resolveLocalFiles(source: PublicRegisterSource, options: SyncOptions): SyncSourceFiles {
  if (options.files) return options.files;
  if (!options.fromDir) return {};
  const dir = options.fromDir;
  if (source === "CTS") return { CTS: path.join(dir, "cts.csv") };
  if (source === "RNO") return { RNO: path.join(dir, "rno.zip") };
  if (source === "TJV") return { TJV: path.join(dir, "tjv.csv") };
  return {
    RKP: [
      path.join(dir, "rkp-1.xlsx"),
      path.join(dir, "rkp-2.xlsx"),
      path.join(dir, "rkp-3.xlsx"),
      path.join(dir, "rkp-4.xlsx"),
    ],
  };
}

async function loadDump(
  source: PublicRegisterSource,
  options: SyncOptions,
): Promise<{ dump: ParsedRegisterDump; contentSha256: string; publishedAt: Date | null }> {
  const local = resolveLocalFiles(source, options);
  const catalog = PUBLIC_REGISTER_CATALOG[source];

  if (source === "CTS") {
    const downloaded = local.CTS
      ? { buffer: readFileSync(local.CTS), lastModified: null }
      : await downloadPublicRegisterFile(catalog.downloadUrl, {
          maxBytes: catalog.maxBytes,
          accept: ["text/csv", "application/csv", "text/plain"],
        });
    const dump = parseCtsCsv(downloaded.buffer);
    dump.publishedAt = downloaded.lastModified;
    return { dump, contentSha256: sha256Hex(downloaded.buffer), publishedAt: dump.publishedAt };
  }

  if (source === "RNO") {
    const downloaded = local.RNO
      ? { buffer: readFileSync(local.RNO), lastModified: null }
      : await downloadPublicRegisterFile(catalog.downloadUrl, {
          maxBytes: catalog.maxBytes,
          accept: ["application/zip", "application/x-zip-compressed", "application/octet-stream"],
        });
    const dump = parseRnoZip(downloaded.buffer);
    dump.publishedAt = downloaded.lastModified;
    return { dump, contentSha256: sha256Hex(downloaded.buffer), publishedAt: dump.publishedAt };
  }

  if (source === "TJV") {
    const downloaded = local.TJV
      ? { buffer: readFileSync(local.TJV), lastModified: null }
      : await downloadPublicRegisterFile(catalog.downloadUrl, {
          maxBytes: catalog.maxBytes,
          accept: ["text/csv", "application/csv", "text/plain"],
        });
    const dump = parseTjvCsv(downloaded.buffer);
    return { dump, contentSha256: sha256Hex(downloaded.buffer), publishedAt: dump.publishedAt };
  }

  const buffers: Buffer[] = [];
  const hashes: string[] = [];
  let lastModified: Date | null = null;
  for (const [index, part] of RKP_DOWNLOADS.entries()) {
    const localPath = local.RKP?.[index];
    const downloaded = localPath
      ? { buffer: readFileSync(localPath), lastModified: null }
      : await downloadPublicRegisterFile(part.url, {
          maxBytes: catalog.maxBytes,
          accept: [
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            "application/octet-stream",
            "application/zip",
          ],
        });
    buffers.push(downloaded.buffer);
    hashes.push(sha256Hex(downloaded.buffer));
    if (downloaded.lastModified && (!lastModified || downloaded.lastModified > lastModified)) {
      lastModified = downloaded.lastModified;
    }
  }
  const dump = parseRkpWorkbooks(buffers.map((buffer, index) => ({ part: index + 1, buffer })));
  dump.publishedAt = lastModified;
  return { dump, contentSha256: sha256Hex(hashes.join("|")), publishedAt: dump.publishedAt };
}

async function insertRecords(
  client: { query: (sql: string, values?: unknown[]) => Promise<unknown> },
  versionId: number,
  dump: ParsedRegisterDump,
): Promise<void> {
  const chunkSize = 250;
  for (let offset = 0; offset < dump.records.length; offset += chunkSize) {
    const chunk = dump.records.slice(offset, offset + chunkSize);
    const values: unknown[] = [];
    const placeholders = chunk.map((record, index) => {
      const base = index * 12;
      values.push(
        versionId,
        record.source,
        record.key,
        record.name,
        record.shortName,
        record.oib,
        record.address,
        record.postalCode,
        record.city,
        record.legalForm,
        record.nameNormalized,
        record.shortNameNormalized,
      );
      return `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, $${base + 6}, $${base + 7}, $${base + 8}, $${base + 9}, $${base + 10}, $${base + 11}, $${base + 12})`;
    });
    await client.query(
      `INSERT INTO register_record (
        version_id, source, record_key, name, short_name, oib, address, postal_code, city, legal_form, name_normalized, short_name_normalized
      ) VALUES ${placeholders.join(", ")}`,
      values,
    );
  }
}

export async function syncPublicRegisterSource(
  source: PublicRegisterSource,
  options: SyncOptions = {},
): Promise<SyncSourceResult> {
  const catalog = PUBLIC_REGISTER_CATALOG[source];
  const rnoAllowed = options.allowDisabledRno || isRnoSearchEnabled();
  if (source === "RNO" && !rnoAllowed) {
    await withPublicRegistersClient(async (client) => {
      await client.query(
        `INSERT INTO register_import_attempt (source, finished_at, status, error)
         VALUES ($1, now(), 'skipped', $2)`,
        [source, "RNO je isključen dok uvjeti uporabe i svježina nisu potvrđeni."],
      );
      await client.query(
        `UPDATE register_source SET last_attempt_at = now(), last_error = $2 WHERE source = $1`,
        [source, "RNO je isključen dok uvjeti uporabe i svježina nisu potvrđeni."],
      );
    });
    return { source, status: "skipped", rowCount: null, error: null };
  }

  return withPublicRegistersClient(async (client) => {
    const lock = await client.query<{ locked: boolean }>("SELECT pg_try_advisory_lock($1) AS locked", [
      sourceLockKey(source),
    ]);
    if (!lock.rows[0]?.locked) {
      return { source, status: "failed", rowCount: null, error: "Uvoz istog izvora već traje." };
    }

    const attempt = await client.query<{ id: string }>(
      `INSERT INTO register_import_attempt (source, status) VALUES ($1, 'running') RETURNING id`,
      [source],
    );
    const attemptId = attempt.rows[0]?.id;
    await client.query(`UPDATE register_source SET last_attempt_at = now() WHERE source = $1`, [source]);

    try {
      const current = await client.query<{
        last_row_count: number | null;
        last_content_sha256: string | null;
        published_version_id: string | null;
      }>(`SELECT last_row_count, last_content_sha256, published_version_id FROM register_source WHERE source = $1`, [
        source,
      ]);
      const previousRowCount = current.rows[0]?.last_row_count ?? null;
      const previousHash = current.rows[0]?.last_content_sha256 ?? null;

      const loaded = await loadDump(source, options);
      const minRows = options.minRowsOverride ?? catalog.minRows;
      validateParsedDump(loaded.dump, { minRows, previousRowCount });

      if (previousHash && previousHash === loaded.contentSha256 && current.rows[0]?.published_version_id) {
        await client.query(
          `UPDATE register_import_attempt
           SET finished_at = now(), status = 'unchanged', row_count = $2, content_sha256 = $3
           WHERE id = $1`,
          [attemptId, loaded.dump.records.length, loaded.contentSha256],
        );
        await client.query(
          `UPDATE register_source
           SET last_success_at = now(), last_error = NULL, last_row_count = $2
           WHERE source = $1`,
          [source, loaded.dump.records.length],
        );
        return { source, status: "unchanged", rowCount: loaded.dump.records.length, error: null };
      }

      if (options.dryRun) {
        await client.query(
          `UPDATE register_import_attempt
           SET finished_at = now(), status = 'success', row_count = $2, content_sha256 = $3, error = 'dry-run'
           WHERE id = $1`,
          [attemptId, loaded.dump.records.length, loaded.contentSha256],
        );
        return { source, status: "success", rowCount: loaded.dump.records.length, error: null };
      }

      const version = await client.query<{ id: string }>(
        `INSERT INTO register_version (source, content_sha256, row_count, status, published_at)
         VALUES ($1, $2, $3, 'staging', $4)
         RETURNING id`,
        [source, loaded.contentSha256, loaded.dump.records.length, loaded.publishedAt],
      );
      const versionId = Number(version.rows[0]?.id);
      await insertRecords(client, versionId, loaded.dump);

      const inserted = await client.query<{ count: string }>(
        `SELECT count(*)::text AS count FROM register_record WHERE version_id = $1`,
        [versionId],
      );
      if (Number(inserted.rows[0]?.count) !== loaded.dump.records.length) {
        throw new Error(`${source}: broj upisanih redaka ne odgovara provjerenom skupu.`);
      }

      await client.query("BEGIN");
      try {
        const published = await client.query<{ published_version_id: string | null; previous_version_id: string | null }>(
          `SELECT published_version_id, previous_version_id FROM register_source WHERE source = $1 FOR UPDATE`,
          [source],
        );
        const oldPublished = published.rows[0]?.published_version_id ?? null;
        const oldPrevious = published.rows[0]?.previous_version_id ?? null;

        await client.query(`UPDATE register_version SET status = 'published' WHERE id = $1`, [versionId]);
        if (oldPublished) {
          await client.query(`UPDATE register_version SET status = 'previous' WHERE id = $1`, [oldPublished]);
        }
        if (oldPrevious && oldPrevious !== oldPublished) {
          await client.query(`DELETE FROM register_version WHERE id = $1`, [oldPrevious]);
        }
        await client.query(
          `UPDATE register_source
           SET published_version_id = $2,
               previous_version_id = $3,
               last_success_at = now(),
               last_error = NULL,
               last_row_count = $4,
               last_content_sha256 = $5,
               published_at = $6
           WHERE source = $1`,
          [source, versionId, oldPublished, loaded.dump.records.length, loaded.contentSha256, loaded.publishedAt],
        );
        await client.query(
          `UPDATE register_import_attempt
           SET finished_at = now(), status = 'success', row_count = $2, content_sha256 = $3, published_at = $4, version_id = $5
           WHERE id = $1`,
          [attemptId, loaded.dump.records.length, loaded.contentSha256, loaded.publishedAt, versionId],
        );
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      }

      return { source, status: "success", rowCount: loaded.dump.records.length, error: null };
    } catch (error) {
      const message = error instanceof Error ? error.message : "Nepoznata greška uvoza.";
      await client.query(
        `UPDATE register_version SET status = 'rejected' WHERE source = $1 AND status = 'staging'`,
        [source],
      );
      await client.query(`DELETE FROM register_version WHERE source = $1 AND status = 'rejected'`, [source]);
      await client.query(
        `UPDATE register_import_attempt SET finished_at = now(), status = 'failed', error = $2 WHERE id = $1`,
        [attemptId, message],
      );
      await client.query(`UPDATE register_source SET last_error = $2 WHERE source = $1`, [source, message]);
      return { source, status: "failed", rowCount: null, error: message };
    } finally {
      await client.query("SELECT pg_advisory_unlock($1)", [sourceLockKey(source)]);
    }
  });
}

export async function syncPublicRegisters(options: SyncOptions = {}): Promise<SyncSourceResult[]> {
  const sources = options.sources ?? [...PUBLIC_REGISTER_SOURCES];
  const results: SyncSourceResult[] = [];
  for (const source of sources) {
    results.push(await syncPublicRegisterSource(source, options));
  }
  return results;
}
