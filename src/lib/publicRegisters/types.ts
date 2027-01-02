export {
  PUBLIC_REGISTER_SOURCES,
  isPublicRegisterSource,
  type PublicRegisterHit,
  type PublicRegisterSearchQuery,
  type PublicRegisterSearchResponse,
  type PublicRegisterSource,
  type PublicRegisterSourceState,
  type PublicRegisterStatus,
} from "@/lib/publicRegisterContract";

import type {
  PublicRegisterHit,
  PublicRegisterSearchResponse,
  PublicRegisterSource,
  PublicRegisterSourceState,
} from "@/lib/publicRegisterContract";

/** Alias kept for internal parsers; JSON contract uses PublicRegisterHit. */
export type PublicRegisterRecord = PublicRegisterHit;
export type PublicRegisterSourceStatus = PublicRegisterSourceState;
export type PublicRegistersResponse = PublicRegisterSearchResponse;

export type ParsedRegisterRecord = PublicRegisterHit & {
  nameNormalized: string;
  shortNameNormalized: string | null;
};

export type ParsedRegisterDump = {
  source: PublicRegisterSource;
  records: ParsedRegisterRecord[];
  publishedAt: Date | null;
  skippedPersonalRows: number;
  skippedInactiveRows: number;
  invalidOibCount: number;
};
