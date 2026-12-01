import { TableNames } from "@/components/src/policy";
import {
  serverGetDocumentById,
  serverSaveDataToFirestoreWithId,
} from "@/lib/firebase/server/adminDb";
import admin from "@/lib/firebase/server/firebaseAdmin";

/**
 * Copies the current schema document into `tenantSchemaBackup` before a
 * full replace or a delete. Shared by the super-admin editor and the
 * admin content form.
 */
export async function backupTenantSchemaDocument(
  tenant: string,
  existingSchema: Record<string, unknown>,
  reason: "edit" | "delete",
): Promise<void> {
  const db = admin.firestore();
  const timestamp = new Date()
    .toISOString()
    .replace(/[:.]/g, "-")
    .replace("T", "_")
    .replace("Z", "");
  const backupDocId = `${tenant}-backup-ui-${reason}-${timestamp}`;
  await db
    .collection("tenantSchemaBackup")
    .doc(backupDocId)
    .set(existingSchema as FirebaseFirestore.DocumentData, { merge: false });
}

/** Backup the stored document when one exists, then replace it. */
export async function writeTenantSchemaDocument(
  tenant: string,
  document: Record<string, unknown>,
): Promise<boolean> {
  const existingSchema = await serverGetDocumentById(
    TableNames.TENANT_SCHEMA,
    tenant,
  );

  let backupCreated = false;
  if (existingSchema) {
    await backupTenantSchemaDocument(tenant, existingSchema, "edit");
    backupCreated = true;
  }

  await serverSaveDataToFirestoreWithId(
    TableNames.TENANT_SCHEMA,
    tenant,
    document,
  );

  return backupCreated;
}
