/**
 * Čitanje javnih registara iz odvojene baze. Nikad ne preuzima izvore u zahtjevu
 * i nikad ne piše privatne kupce.
 */
import {
  unavailablePublicRegisterResponse,
  type PublicRegisterHit,
  type PublicRegisterSearchQuery,
  type PublicRegisterSearchResponse,
  type PublicRegisterSource,
  type PublicRegisterSourceState,
} from "@/lib/publicRegisterContract";
import { PUBLIC_REGISTER_STALE_AFTER_MS, isRnoSearchEnabled } from "@/lib/publicRegisters/catalog";
import { publicRegistersDatabaseUrl, queryPublicRegisters } from "@/lib/publicRegisters/db";
import { normalizeSearchText } from "@/lib/publicRegisters/normalize";
import { isPublicRegisterSource, PUBLIC_REGISTER_SOURCES } from "@/lib/publicRegisterContract";

export type {
  PublicRegisterHit,
  PublicRegisterSearchQuery,
  PublicRegisterSearchResponse,
  PublicRegisterSource,
};

const SEARCH_LIMIT = 50;

type SourceRow = {
  source: PublicRegisterSource;
  catalog_url: string;
  enabled: boolean;
  published_version_id: string | null;
  last_success_at: Date | null;
  last_error: string | null;
  published_at: Date | null;
  imported_at: Date | null;
};

type RecordRow = {
  source: PublicRegisterSource;
  record_key: string;
  name: string;
  short_name: string | null;
  oib: string | null;
  address: string | null;
  postal_code: string | null;
  city: string | null;
  legal_form: string | null;
};

function toIso(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function mapRecord(row: RecordRow): PublicRegisterHit {
  return {
    source: row.source,
    key: row.record_key,
    name: row.name,
    shortName: row.short_name,
    oib: row.oib,
    address: row.address,
    postalCode: row.postal_code,
    city: row.city,
    legalForm: row.legal_form,
  };
}

function sourceEnabled(row: SourceRow): boolean {
  if (row.source === "RNO") return isRnoSearchEnabled();
  return row.enabled;
}

function sourceStatus(row: SourceRow | undefined, source: PublicRegisterSource): PublicRegisterSourceState {
  const fallback = unavailablePublicRegisterResponse().sources.find((item) => item.source === source)!;
  if (!row) return fallback;
  if (!sourceEnabled(row)) {
    return {
      source,
      status: "disabled",
      publishedAt: toIso(row.published_at),
      importedAt: toIso(row.last_success_at ?? row.imported_at),
      url: row.catalog_url || fallback.url,
    };
  }
  if (!row.published_version_id) {
    return {
      source,
      status: "unavailable",
      publishedAt: toIso(row.published_at),
      importedAt: toIso(row.last_success_at ?? row.imported_at),
      url: row.catalog_url || fallback.url,
    };
  }
  const lastSuccess = row.last_success_at ? new Date(row.last_success_at).getTime() : 0;
  const stale = Boolean(row.last_error) || !lastSuccess || Date.now() - lastSuccess > PUBLIC_REGISTER_STALE_AFTER_MS;
  return {
    source,
    status: stale ? "stale" : "ready",
    publishedAt: toIso(row.published_at),
    importedAt: toIso(row.last_success_at ?? row.imported_at),
    url: row.catalog_url || fallback.url,
  };
}

async function loadSourceRows(): Promise<SourceRow[]> {
  return queryPublicRegisters<SourceRow>(
    `SELECT s.source, s.catalog_url, s.enabled, s.published_version_id, s.last_success_at, s.last_error, s.published_at,
            v.imported_at
     FROM register_source s
     LEFT JOIN register_version v ON v.id = s.published_version_id
     ORDER BY s.source`,
  );
}

export async function listPublicRegisterSources(): Promise<PublicRegisterSourceState[]> {
  if (!publicRegistersDatabaseUrl()) return unavailablePublicRegisterResponse().sources;
  try {
    const rows = await loadSourceRows();
    return PUBLIC_REGISTER_SOURCES.map((source) => sourceStatus(rows.find((row) => row.source === source), source));
  } catch {
    return unavailablePublicRegisterResponse().sources;
  }
}

async function searchByQuery(q: string): Promise<PublicRegisterSearchResponse> {
  const sources = await listPublicRegisterSources();
  if (!publicRegistersDatabaseUrl() || q.trim().length < 2) {
    return { results: [], sources };
  }

  try {
    const rows = await loadSourceRows();
    const searchable = rows.filter((row) => sourceEnabled(row) && row.published_version_id);
    if (searchable.length === 0) return { results: [], sources };

    const versionIds = searchable.map((row) => Number(row.published_version_id));
    const trimmed = q.trim();
    const digits = trimmed.replace(/\D/g, "");
    const oibQuery = digits.length === 11 && digits === trimmed.replace(/\s/g, "") ? digits : null;
    const normalized = normalizeSearchText(trimmed);

    const records = oibQuery
      ? await queryPublicRegisters<RecordRow>(
          `SELECT source, record_key, name, short_name, oib, address, postal_code, city, legal_form
           FROM register_record
           WHERE version_id = ANY($1::bigint[]) AND oib = $2
           ORDER BY name ASC
           LIMIT $3`,
          [versionIds, oibQuery, SEARCH_LIMIT],
        )
      : await queryPublicRegisters<RecordRow>(
          `SELECT source, record_key, name, short_name, oib, address, postal_code, city, legal_form
           FROM register_record
           WHERE version_id = ANY($1::bigint[])
             AND (
               name_normalized = $2
               OR short_name_normalized = $2
               OR name_normalized LIKE $3
               OR short_name_normalized LIKE $3
             )
           ORDER BY
             CASE WHEN name_normalized = $2 OR short_name_normalized = $2 THEN 0 ELSE 1 END,
             name ASC
           LIMIT $4`,
          [versionIds, normalized, `%${normalized}%`, SEARCH_LIMIT],
        );

    return { results: records.map(mapRecord), sources };
  } catch {
    return unavailablePublicRegisterResponse();
  }
}

export async function getPublicRegisterRecord(
  source: PublicRegisterSource,
  key: string,
): Promise<PublicRegisterHit | null> {
  if (!isPublicRegisterSource(source) || !key.trim() || !publicRegistersDatabaseUrl()) return null;
  if (source === "RNO" && !isRnoSearchEnabled()) return null;

  try {
    const rows = await queryPublicRegisters<RecordRow>(
      `SELECT r.source, r.record_key, r.name, r.short_name, r.oib, r.address, r.postal_code, r.city, r.legal_form
       FROM register_source s
       JOIN register_record r ON r.version_id = s.published_version_id
       WHERE s.source = $1 AND r.record_key = $2
       LIMIT 1`,
      [source, key.trim()],
    );
    return rows[0] ? mapRecord(rows[0]) : null;
  } catch {
    return null;
  }
}

export async function searchPublicRegisters(
  query: PublicRegisterSearchQuery,
): Promise<PublicRegisterSearchResponse> {
  if (query.source || query.key) {
    const sources = await listPublicRegisterSources();
    if (!query.source || !query.key?.trim() || !isPublicRegisterSource(query.source)) {
      return { results: [], sources };
    }
    const record = await getPublicRegisterRecord(query.source, query.key);
    return { results: record ? [record] : [], sources };
  }
  return searchByQuery(query.q ?? "");
}
