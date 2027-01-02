/**
 * Privremeni stub dok tim javnih registara ne isporuči pravu implementaciju.
 * Aplikacija samo čita. Kad baza nije konfigurirana, izvori su nedostupni.
 */
import {
  unavailablePublicRegisterResponse,
  type PublicRegisterHit,
  type PublicRegisterSearchResponse,
  type PublicRegisterSource,
} from "@/lib/publicRegisterContract";

export async function searchPublicRegisters(_query: {
  q?: string;
  source?: PublicRegisterSource;
  key?: string;
}): Promise<PublicRegisterSearchResponse> {
  if (!process.env.PUBLIC_REGISTERS_DATABASE_URL?.trim()) {
    return unavailablePublicRegisterResponse();
  }
  return unavailablePublicRegisterResponse();
}

export async function getPublicRegisterRecord(
  _source: PublicRegisterSource,
  _key: string,
): Promise<PublicRegisterHit | null> {
  return null;
}
