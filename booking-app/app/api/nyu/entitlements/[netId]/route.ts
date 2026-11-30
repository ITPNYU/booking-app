import { UserApiData } from "@/components/src/types";
import { TENANTS, TenantValue } from "@/components/src/constants/tenants";
import {
  allProgramCodes,
  identityMatchesProgramMapping,
} from "@/components/src/utils/nyuIdentityMatch";
import { getCachedTenantSchema } from "@/lib/tenant/getCachedTenantSchema";
import { shouldBypassAuth } from "@/lib/utils/testEnvironment";
import { auth } from "@/lib/auth";
import { fetchNYUIdentity } from "@/lib/server/nyuIdentity";
import { NextRequest, NextResponse } from "next/server";

/**
 * ITP tenant access is granted when the identity matches any department code
 * in the ITP tenant schema's `mappings.program` (the same codes the booking
 * form uses to pre-fill the department). `complete` is false when the ITP
 * schema could not be loaded or lists no codes, so the caller does not cache
 * a denial caused by missing configuration.
 */
async function getEntitledTenants(
  userData: UserApiData,
): Promise<{ tenants: TenantValue[]; complete: boolean }> {
  const tenants: TenantValue[] = [TENANTS.MC];

  const itpSchema = await getCachedTenantSchema(TENANTS.ITP);
  if (!itpSchema) {
    console.error("Entitlements: ITP tenant schema unavailable");
    return { tenants, complete: false };
  }

  const itpPrograms = itpSchema.mappings?.program;
  if (allProgramCodes(itpPrograms).length === 0) {
    console.error(
      "Entitlements: ITP tenant schema has no mappings.program codes; " +
        "nobody can be granted ITP access until it is configured",
    );
    return { tenants, complete: false };
  }

  if (identityMatchesProgramMapping(userData, itpPrograms)) {
    tenants.push(TENANTS.ITP);
  }

  return { tenants, complete: true };
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ netId: string }> },
) {
  try {
    const { netId } = await params;

    // Verify the caller is authenticated and requesting their own entitlements.
    // Skipped in test environments (BYPASS_AUTH / E2E_TESTING / NODE_ENV=test).
    if (!shouldBypassAuth()) {
      const session = await auth();
      const email = session?.user?.email?.trim().toLowerCase();
      if (!email || !email.endsWith("@nyu.edu")) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
      const callerNetId = email.split("@")[0];
      if (callerNetId !== netId) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
    }

    const userData = await fetchNYUIdentity(netId);

    if (!userData) {
      console.error(`NYU Identity API error for netId ${netId}`);
      const fallback = NextResponse.json({ entitledTenants: [TENANTS.MC] });
      fallback.headers.set("Cache-Control", "private, no-store");
      return fallback;
    }

    const { tenants: entitledTenants, complete } = await getEntitledTenants(
      userData as UserApiData,
    );

    const res = NextResponse.json({ entitledTenants });
    res.headers.set(
      "Cache-Control",
      complete
        ? "private, max-age=604800, stale-while-revalidate=604800"
        : "private, no-store",
    );
    return res;
  } catch (error) {
    console.error("Entitlements API error:", error);
    const fallback = NextResponse.json({ entitledTenants: [TENANTS.MC] });
    fallback.headers.set("Cache-Control", "private, no-store");
    return fallback;
  }
}
