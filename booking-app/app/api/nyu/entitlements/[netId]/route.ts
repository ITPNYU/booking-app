import { UserApiData } from "@/components/src/types";
import { TENANTS, TenantValue } from "@/components/src/constants/tenants";
import {
  ITP_ACCESS_PROGRAM,
  identityMatchesCodes,
  itpAccessCodes,
} from "@/components/src/utils/nyuIdentityMatch";
import { getCachedTenantSchema } from "@/lib/tenant/getCachedTenantSchema";
import { shouldBypassAuth } from "@/lib/utils/testEnvironment";
import { auth } from "@/lib/auth";
import { fetchNYUIdentity } from "@/lib/server/nyuIdentity";
import { NextRequest, NextResponse } from "next/server";

/**
 * ITP tenant access is granted when the identity matches a code in the ITP
 * tenant schema's "ITP / IMA / Low Res" program (`mappings.program`). Other
 * programs in that schema never grant access. `complete` is false when the
 * schema could not be loaded or that program lists no codes, so the caller
 * does not cache a denial caused by missing configuration.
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

  const itpCodes = itpAccessCodes(itpSchema.mappings?.program);
  if (itpCodes.length === 0) {
    console.error(
      `Entitlements: ITP tenant schema has no codes for the "${ITP_ACCESS_PROGRAM}" ` +
        "program in mappings.program; nobody can be granted ITP access until it is configured",
    );
    return { tenants, complete: false };
  }

  if (identityMatchesCodes(userData, itpCodes)) {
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
