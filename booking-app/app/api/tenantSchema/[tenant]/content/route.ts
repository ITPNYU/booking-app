import { NextRequest, NextResponse } from "next/server";

import { isValidTenant } from "@/components/src/constants/tenants";
import { TableNames } from "@/components/src/policy";
import { PagePermission } from "@/components/src/types";
import { resolveCallerRole } from "@/lib/api/authz";
import { requireSession } from "@/lib/api/requireSession";
import { serverGetDocumentById } from "@/lib/firebase/server/adminDb";
import {
  applyAdminSchemaContent,
  contentEditBase,
  isAdminContentFailure,
  isAdminContentRequestFailure,
  resolveAdminFields,
  splitAdminContentRequest,
} from "@/lib/tenant/adminSchemaContent";
import { coerceTenantSchema } from "@/lib/tenant/coerceTenantSchema";
import { writeTenantSchemaDocument } from "@/lib/tenant/persistTenantSchema";
import { TEMPLATE_SCHEMA_ID } from "@/lib/tenant/resourceDefault";
import { isCreatableTenantSlug } from "@/lib/tenant/tenantSlug";
import { validateTenantDocument } from "@/lib/tenant/validateTenantSchema";

function notFound(): NextResponse {
  return NextResponse.json({ error: "Not found" }, { status: 404 });
}

/**
 * Tenant admins and super admins can update booking copy. The body is an
 * allowlisted patch, merged onto the stored document. Structural fields are
 * rejected even if the client sends them.
 */
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ tenant: string }> },
) {
  try {
    const { tenant } = await params;
    if (tenant === TEMPLATE_SCHEMA_ID) return notFound();

    if (!isValidTenant(tenant) && !isCreatableTenantSlug(tenant)) {
      return NextResponse.json(
        { error: `Invalid tenant: ${tenant}` },
        { status: 400 },
      );
    }

    const session = await requireSession();
    if (!session) {
      return NextResponse.json(
        { error: "Authentication required" },
        { status: 401 },
      );
    }

    const role = await resolveCallerRole(session, tenant);
    if (role !== PagePermission.ADMIN && role !== PagePermission.SUPER_ADMIN) {
      return NextResponse.json(
        { error: "Admin permission required" },
        { status: 403 },
      );
    }

    let patch: unknown;
    try {
      patch = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
    }

    const raw = await serverGetDocumentById<Record<string, unknown>>(
      TableNames.TENANT_SCHEMA,
      tenant,
    );
    if (!raw) {
      return NextResponse.json(
        { error: `Schema not found for tenant: ${tenant}` },
        { status: 404 },
      );
    }

    let coerced: Record<string, unknown>;
    try {
      coerced = coerceTenantSchema(raw, tenant) as unknown as Record<
        string,
        unknown
      >;
    } catch (validationError) {
      return NextResponse.json(
        {
          error: `Invalid schema: ${
            validationError instanceof Error
              ? validationError.message
              : String(validationError)
          }`,
        },
        { status: 400 },
      );
    }

    const requestBody = splitAdminContentRequest(patch);
    if (isAdminContentRequestFailure(requestBody)) {
      return NextResponse.json({ error: requestBody.error }, { status: 400 });
    }
    const contentPatch = requestBody.patch;

    const base = contentEditBase(raw, coerced, contentPatch);
    const applied = applyAdminSchemaContent(
      base,
      contentPatch,
      resolveAdminFields(raw),
      { loadedResourceIds: requestBody.loadedResourceIds },
    );
    if (isAdminContentFailure(applied)) {
      return NextResponse.json({ error: applied.error }, { status: 400 });
    }

    const document = applied.document;
    document.tenantId = tenant;

    try {
      coerceTenantSchema(document, tenant);
    } catch (validationError) {
      return NextResponse.json(
        {
          error: `Invalid schema: ${
            validationError instanceof Error
              ? validationError.message
              : String(validationError)
          }`,
        },
        { status: 400 },
      );
    }

    const issues = validateTenantDocument(document);
    if (issues.length > 0) {
      const detail = issues
        .slice(0, 8)
        .map((issue) =>
          issue.path ? `${issue.path}: ${issue.message}` : issue.message,
        )
        .join("; ");
      return NextResponse.json(
        { error: `Invalid schema: ${detail}` },
        { status: 400 },
      );
    }

    const backupCreated = await writeTenantSchemaDocument(tenant, document);
    return NextResponse.json({ success: true, backupCreated });
  } catch (error) {
    console.error("Error updating tenant schema content:", error);
    return NextResponse.json(
      { error: "Failed to update tenant schema" },
      { status: 500 },
    );
  }
}
