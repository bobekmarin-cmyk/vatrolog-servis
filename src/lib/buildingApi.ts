import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { FEATURE_KEYS, getCompanyFeatures, isFeatureEnabledForRole } from "@/lib/companyFeatures";
import { isBuildingError } from "@/lib/buildingErrors";

export async function requireCustomersSession() {
  const session = await getSession();
  if (!session) {
    return { session: null, error: NextResponse.json({ error: "Niste prijavljeni." }, { status: 401 }) };
  }
  const features = await getCompanyFeatures(session.companyId);
  if (!isFeatureEnabledForRole(session.role, features, FEATURE_KEYS.CUSTOMERS)) {
    return { session: null, error: NextResponse.json({ error: "Nemate ovlasti." }, { status: 403 }) };
  }
  return { session, error: null };
}

export function buildingErrorResponse(error: unknown) {
  if (isBuildingError(error)) {
    return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
  }
  return null;
}
