import { NextResponse } from "next/server";
import { AppAuthError, hasRole, requireActiveSession } from "@/lib/auth";
import { FEATURE_KEYS, getCompanyFeatures, isFeatureEnabledForRole } from "@/lib/companyFeatures";

/** Route handlers do not run the work-orders layout's feature guard. */
export async function workshopDeliverySession() {
  try {
    const session = await requireActiveSession();
    if (!hasRole(session, ["ADMIN", "WORKSHOP"]) ||
        !isFeatureEnabledForRole(session.role, await getCompanyFeatures(session.companyId), FEATURE_KEYS.WORK_ORDERS)) {
      return NextResponse.json({ error: "Nemate pristup radnim nalozima." }, { status: 403 });
    }
    return session;
  } catch (error) {
    if (error instanceof AppAuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    throw error;
  }
}
