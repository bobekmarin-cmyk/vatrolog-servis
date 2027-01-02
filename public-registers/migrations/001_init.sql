-- Isolated public-registers schema. Never apply this to the private vatrolog_db.

CREATE TABLE IF NOT EXISTS register_schema_migration (
  id TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS register_source (
  source TEXT PRIMARY KEY CHECK (source IN ('CTS', 'RNO', 'TJV', 'RKP')),
  catalog_url TEXT NOT NULL,
  download_url TEXT NOT NULL,
  license TEXT,
  enabled BOOLEAN NOT NULL,
  published_version_id BIGINT,
  previous_version_id BIGINT,
  last_attempt_at TIMESTAMPTZ,
  last_success_at TIMESTAMPTZ,
  last_error TEXT,
  last_row_count INTEGER,
  last_content_sha256 TEXT,
  published_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS register_version (
  id BIGSERIAL PRIMARY KEY,
  source TEXT NOT NULL REFERENCES register_source(source),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  imported_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  published_at TIMESTAMPTZ,
  content_sha256 TEXT NOT NULL,
  row_count INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('staging', 'published', 'previous', 'rejected'))
);

CREATE TABLE IF NOT EXISTS register_import_attempt (
  id BIGSERIAL PRIMARY KEY,
  source TEXT NOT NULL REFERENCES register_source(source),
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at TIMESTAMPTZ,
  status TEXT NOT NULL CHECK (status IN ('running', 'success', 'failed', 'skipped', 'unchanged')),
  error TEXT,
  row_count INTEGER,
  content_sha256 TEXT,
  published_at TIMESTAMPTZ,
  version_id BIGINT REFERENCES register_version(id)
);

CREATE TABLE IF NOT EXISTS register_record (
  version_id BIGINT NOT NULL REFERENCES register_version(id) ON DELETE CASCADE,
  source TEXT NOT NULL CHECK (source IN ('CTS', 'RNO', 'TJV', 'RKP')),
  record_key TEXT NOT NULL,
  name TEXT NOT NULL,
  short_name TEXT,
  oib TEXT,
  address TEXT,
  postal_code TEXT,
  city TEXT,
  legal_form TEXT,
  name_normalized TEXT NOT NULL,
  short_name_normalized TEXT,
  PRIMARY KEY (version_id, record_key)
);

CREATE INDEX IF NOT EXISTS register_record_oib_idx
  ON register_record (version_id, oib);

CREATE INDEX IF NOT EXISTS register_record_name_idx
  ON register_record (version_id, name_normalized);

CREATE INDEX IF NOT EXISTS register_version_source_status_idx
  ON register_version (source, status);

INSERT INTO register_source (source, catalog_url, download_url, license, enabled)
VALUES
  (
    'CTS',
    'https://data.gov.hr/ckan/hr/dataset/registar-udruga',
    'https://data.gov.hr/ckan/dataset/b04f3da4-d2b6-4789-9e5f-dc4cc18ae6fe/resource/535a5b96-9f28-409a-ae99-e245964c16c9/download/data.csv',
    'Otvorena dozvola (OD)',
    TRUE
  ),
  (
    'RNO',
    'https://mfin.gov.hr/istaknute-teme/neprofitne-organizacije/registar-neprofitnih-organizacija/118',
    'https://mfin.gov.hr/UserDocsImages/dokumenti/neprofitne-organizacije/CSV.zip',
    NULL,
    FALSE
  ),
  (
    'TJV',
    'https://tjv.pristupinfo.hr/',
    'https://tjv.pristupinfo.hr/?download=&page=1&sort=1',
    'Otvorena dozvola (OD)',
    TRUE
  ),
  (
    'RKP',
    'https://data.gov.hr/ckan/hr/dataset/registar-proracunskih-i-izvanproracunskih-korisnika',
    'https://data.gov.hr/ckan/hr/dataset/registar-proracunskih-i-izvanproracunskih-korisnika',
    'Otvorena dozvola (OD)',
    TRUE
  )
ON CONFLICT (source) DO NOTHING;
