/**
 * READ-ONLY audit of the bookings collections (#1734).
 *
 * Walks the bookings of each tenant and reports every shape each field takes
 * (string, number, missing, empty, Timestamp, ...), with counts and example
 * request numbers, so new screens can handle or flag all of them. The analysis
 * lives in ./bookingFieldShapes.ts; this file only reads Firestore and writes
 * the report to scripts/output/ (git-ignored).
 *
 * This script never writes to Firestore: the only Firestore call is a
 * paginated query `.get()`.
 *
 * Usage:
 *   npm run audit:booking-field-shapes
 *   npm run audit:booking-field-shapes -- --database staging
 *   npm run audit:booking-field-shapes -- --database production --allow-production
 *
 * Options:
 *   --database <env>     development | staging | production (default: development)
 *   --allow-production   Required to read the production database
 *   --tenant <id>        Only this tenant; repeat for several (default: mc and itp)
 *   --page-size <n>      Bookings per read (default: 500)
 *   --max-depth <n>      Levels of nested maps to descend into (default: 2)
 *   --help
 */
require("dotenv").config({ path: ".env.local" });
import * as admin from "firebase-admin";
import * as fs from "fs";
import * as path from "path";
import { DATABASES } from "../lib/firebase/server/databases";
import {
  type TenantReport,
  createShapeAudit,
  parseAuditArgs,
  renderMarkdown,
} from "./bookingFieldShapes";

const HELP = `
Read-only audit of every shape of every booking field, per tenant.

Usage: npm run audit:booking-field-shapes -- [options]

Options:
  --database <env>     development | staging | production (default: development)
  --allow-production   Required to read the production database
  --tenant <id>        Only this tenant; repeat for several (default: mc and itp)
  --page-size <n>      Bookings per read (default: 500)
  --max-depth <n>      Levels of nested maps to descend into (default: 2)
  --help               Show this message
`;

function initializeDb(databaseId: string): admin.firestore.Firestore {
  const { FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY } =
    process.env;
  if (!FIREBASE_PROJECT_ID || !FIREBASE_CLIENT_EMAIL || !FIREBASE_PRIVATE_KEY) {
    throw new Error(
      "Missing FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL or FIREBASE_PRIVATE_KEY (expected in .env.local)",
    );
  }
  admin.initializeApp({
    credential: admin.credential.cert({
      projectId: FIREBASE_PROJECT_ID,
      clientEmail: FIREBASE_CLIENT_EMAIL,
      privateKey: FIREBASE_PRIVATE_KEY.replace(/\\n/g, "\n"),
    }),
  });
  const db = admin.firestore();
  if (databaseId !== DATABASES.development) {
    db.settings({ databaseId });
  }
  if (db.databaseId !== databaseId) {
    throw new Error(
      `Connected to database ${db.databaseId}, expected ${databaseId}`,
    );
  }
  return db;
}

/** Reads a collection one page at a time, ordered by document id. */
async function* readPages(
  db: admin.firestore.Firestore,
  collection: string,
  pageSize: number,
) {
  const query = db
    .collection(collection)
    .orderBy(admin.firestore.FieldPath.documentId())
    .limit(pageSize);
  let last: admin.firestore.QueryDocumentSnapshot | undefined;
  while (true) {
    const page = await (last ? query.startAfter(last) : query).get();
    if (page.empty) return;
    yield page.docs;
    if (page.size < pageSize) return;
    last = page.docs[page.size - 1];
  }
}

async function main() {
  const options = parseAuditArgs(process.argv.slice(2));
  if (options.help) {
    console.log(HELP);
    return;
  }

  // Imported here, not at the top, because it pulls in the app's client code.
  const { getTenantCollectionName, TableNames } =
    await import("../components/src/policy");
  const databaseId = DATABASES[options.database];
  const db = initializeDb(databaseId);

  console.log(
    `Read-only audit: environment=${options.database} database=${db.databaseId} tenants=${options.tenants.join(",")}`,
  );

  const collections: TenantReport[] = [];
  for (const tenant of options.tenants) {
    const collection = getTenantCollectionName(TableNames.BOOKING, tenant);
    const audit = createShapeAudit({ maxDepth: options.maxDepth });
    let read = 0;
    for await (const docs of readPages(db, collection, options.pageSize)) {
      docs.forEach((doc) => audit.record(doc.id, doc.data()));
      read += docs.length;
      console.log(`  ${collection}: read ${read} bookings`);
    }
    collections.push({ tenant, collection, ...audit.report() });
  }

  const generatedAt = new Date().toISOString();
  const report = {
    generatedAt,
    environment: options.database,
    databaseId,
    collections,
  };
  const outputDir = path.join(__dirname, "output");
  fs.mkdirSync(outputDir, { recursive: true });
  const baseName = `booking-field-shapes-${options.database}-${generatedAt.replace(/[:.]/g, "-")}`;
  const markdownPath = path.join(outputDir, `${baseName}.md`);
  const jsonPath = path.join(outputDir, `${baseName}.json`);
  fs.writeFileSync(markdownPath, renderMarkdown(report));
  fs.writeFileSync(jsonPath, `${JSON.stringify(report, null, 2)}\n`);

  console.log("\nSummary");
  for (const { collection, totalDocs, fields, mixedFields } of collections) {
    const typeConflicts = fields.filter((field) => field.types.length > 1);
    console.log(
      `  ${collection}: ${totalDocs} bookings, ${fields.length} field paths, ` +
        `${mixedFields.length} with more than one shape (${typeConflicts.length} mixing types)`,
    );
    for (const fieldPath of mixedFields.slice(0, 10)) {
      const field = fields.find((candidate) => candidate.path === fieldPath)!;
      const shapes = field.shapes
        .filter(({ shape }) => shape !== "missing")
        .map(({ shape, count }) => `${shape} ${count}`);
      console.log(`    ${fieldPath}: ${shapes.join(", ")}`);
    }
  }
  console.log(`\nReport: ${markdownPath}\nData:   ${jsonPath}`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
