/**
 * Pure analysis behind scripts/auditBookingFieldShapes.ts (#1734): booking
 * documents in, report data and Markdown out. Nothing here imports Firestore,
 * so it can be unit tested; the script does the reading.
 */
import { TENANTS } from "../components/src/constants/tenants";
import { DATABASES } from "../lib/firebase/server/databases";

export const SHAPES = [
  "string",
  "empty string",
  "whitespace-only string",
  "numeric string",
  "ISO date string",
  "number",
  "NaN",
  "boolean",
  "null",
  "Timestamp",
  "array",
  "empty array",
  "map",
  "empty map",
  "other",
  "missing",
] as const;
export type Shape = (typeof SHAPES)[number];

/** The underlying type of each shape. A field spanning several types is the riskiest kind of mix. */
const TYPE_OF_SHAPE: Record<Shape, string> = {
  string: "string",
  "empty string": "string",
  "whitespace-only string": "string",
  "numeric string": "string",
  "ISO date string": "string",
  number: "number",
  NaN: "number",
  boolean: "boolean",
  null: "null",
  Timestamp: "Timestamp",
  array: "array",
  "empty array": "array",
  map: "map",
  "empty map": "map",
  other: "other",
  missing: "missing",
};

const NUMERIC = /^[+-]?(\d+\.?\d*|\.\d+)$/;
const ISO_DATE =
  /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/;

// Firestore Timestamps are recognised by their methods, so this module needs no Firestore import.
const isTimestamp = (value: any): boolean =>
  typeof value?.toDate === "function" && typeof value?.toMillis === "function";

const isPlainMap = (value: unknown): value is Record<string, unknown> => {
  if (value === null || typeof value !== "object") return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
};

export function classifyShape(value: unknown): Shape {
  if (value === undefined) return "missing";
  if (value === null) return "null";
  if (typeof value === "boolean") return "boolean";
  if (typeof value === "number") return Number.isNaN(value) ? "NaN" : "number";
  if (typeof value === "string") {
    if (value === "") return "empty string";
    const trimmed = value.trim();
    if (trimmed === "") return "whitespace-only string";
    if (NUMERIC.test(trimmed)) return "numeric string";
    if (ISO_DATE.test(trimmed) && !Number.isNaN(Date.parse(trimmed))) {
      return "ISO date string";
    }
    return "string";
  }
  if (Array.isArray(value)) return value.length ? "array" : "empty array";
  if (isTimestamp(value)) return "Timestamp";
  if (isPlainMap(value)) return Object.keys(value).length ? "map" : "empty map";
  return "other";
}

/* ---------- Personal data ---------- */

// Field names whose values are personal data, identifiers or free text.
const PERSONAL_FIELD_NAME =
  /email|name|netid|nnumber|phone|user|sponsor|title|description|details|schedule|memo|note|reason|comment|message|chartfield|cart|url|other/i;
const PERSONAL_FIELD_SUFFIX = /(^id|Id|ID|By)(\[\])?$/;

export const isPersonalFieldPath = (path: string): boolean =>
  PERSONAL_FIELD_NAME.test(path) ||
  path.split(".").some((segment) => PERSONAL_FIELD_SUFFIX.test(segment));

const PERSONAL_VALUE = [
  /\S@\S/, // email address
  /^[a-z]{2,3}\d{1,5}$/i, // NetID
  /(\d\D*){7,}/, // phone number, N-number or another long id
];
const FREE_TEXT_LENGTH = 60;

export const looksPersonal = (value: string): boolean =>
  value.length > FREE_TEXT_LENGTH ||
  PERSONAL_VALUE.some((pattern) => pattern.test(value.trim()));

// Map keys can be data too (room ids, emails), so only plain field names are kept in field paths.
const pathKey = (key: string): string =>
  /^[A-Za-z_]\w*$/.test(key) && !looksPersonal(key) ? key : "{key}";

/* ---------- Analysis ---------- */

export type AuditOptions = {
  /** How many levels of nested maps to descend into. */
  maxDepth?: number;
  maxExamples?: number;
  /** String fields with more distinct values than this are not listed value by value. */
  maxDistinctValues?: number;
};

export type ShapeCount = {
  shape: Shape;
  /** Bookings in which the field takes this shape. */
  count: number;
  percent: number;
  /** "#<requestNumber>", or "doc:<id>" when the booking has no request number. */
  examples: string[];
};

export type FieldReport = {
  path: string;
  shapes: ShapeCount[];
  /** More than one shape, not counting "missing". */
  mixed: boolean;
  /** Underlying types of the non-missing shapes; more than one is a type conflict. */
  types: string[];
  distinctValues?: { value: string; count: number }[];
  /** Why a string field's values are not listed. */
  distinctValuesSkipped?: string;
};

export type CollectionReport = {
  totalDocs: number;
  fields: FieldReport[];
  /** Paths of the mixed fields, type conflicts first. */
  mixedFields: string[];
};

type Tally = {
  shapes: Map<Shape, { count: number; examples: string[] }>;
  /** Distinct string values with their booking counts; null once they must not be listed. */
  values: Map<string, number> | null;
  skipped?: string;
};

type Seen = Map<string, { shapes: Set<Shape>; strings: Set<string> }>;

/** Every field path of one document with the shapes (and string values) it takes there. */
function collectShapes(data: Record<string, unknown>, maxDepth: number): Seen {
  const seen: Seen = new Map();
  const record = (path: string, shape: Shape, value?: unknown) => {
    let entry = seen.get(path);
    if (!entry) {
      entry = { shapes: new Set(), strings: new Set() };
      seen.set(path, entry);
    }
    entry.shapes.add(shape);
    if (typeof value === "string") entry.strings.add(value);
  };
  const walkMap = (
    map: Record<string, unknown>,
    prefix: string,
    depth: number,
  ) => {
    for (const [key, value] of Object.entries(map)) {
      walk(value, prefix + pathKey(key), depth);
    }
  };
  const walk = (value: unknown, path: string, depth: number) => {
    record(path, classifyShape(value), value);
    if (Array.isArray(value)) {
      const elementPath = `${path}[]`;
      value.forEach((element) => walk(element, elementPath, depth));
      if (depth >= maxDepth) return;
      // A key that only some of the map elements have is missing in this booking.
      const maps = value.filter(isPlainMap);
      const keys = new Set(maps.flatMap((element) => Object.keys(element)));
      for (const element of maps) {
        for (const key of keys) {
          if (!(key in element)) {
            record(`${elementPath}.${pathKey(key)}`, "missing");
          }
        }
      }
    } else if (isPlainMap(value) && depth < maxDepth) {
      walkMap(value, `${path}.`, depth + 1);
    }
  };
  walkMap(data, "", 0);
  return seen;
}

function exampleLabel(id: string, data: Record<string, unknown>): string {
  const { requestNumber } = data;
  const usable =
    (typeof requestNumber === "number" && Number.isFinite(requestNumber)) ||
    (typeof requestNumber === "string" && NUMERIC.test(requestNumber.trim()));
  return usable ? `#${String(requestNumber).trim()}` : `doc:${id}`;
}

/** Feed documents in one at a time (so a collection can be read page by page), then ask for the report. */
export function createShapeAudit(options: AuditOptions = {}) {
  const { maxDepth = 2, maxExamples = 5, maxDistinctValues = 30 } = options;
  const fields = new Map<string, Tally>();
  // Enough labels to give examples for a field first seen after these documents.
  const firstLabels: string[] = [];
  let totalDocs = 0;

  const bump = (tally: Tally, shape: Shape, label: string) => {
    const entry = tally.shapes.get(shape) ?? { count: 0, examples: [] };
    entry.count += 1;
    if (entry.examples.length < maxExamples) entry.examples.push(label);
    tally.shapes.set(shape, entry);
  };

  const trackValues = (tally: Tally, strings: Set<string>) => {
    if (!tally.values) return;
    for (const value of strings) {
      if (looksPersonal(value)) {
        tally.values = null;
        tally.skipped = "A value looks like personal data or free text";
        return;
      }
      tally.values.set(value, (tally.values.get(value) ?? 0) + 1);
    }
    if (tally.values.size > maxDistinctValues) {
      tally.values = null;
      tally.skipped = `More than ${maxDistinctValues} distinct values`;
    }
  };

  const record = (id: string, data: Record<string, unknown>) => {
    const label = exampleLabel(id, data);
    const seen = collectShapes(data, maxDepth);
    for (const [path, { shapes, strings }] of seen) {
      let tally = fields.get(path);
      if (!tally) {
        const personal = isPersonalFieldPath(path);
        tally = {
          shapes: new Map(),
          values: personal ? null : new Map(),
          skipped: personal
            ? "The field name looks like personal data or free text"
            : undefined,
        };
        // Every document read so far lacked this field.
        if (totalDocs > 0) {
          tally.shapes.set("missing", {
            count: totalDocs,
            examples: [...firstLabels],
          });
        }
        fields.set(path, tally);
      }
      for (const shape of shapes) bump(tally, shape, label);
      trackValues(tally, strings);
    }
    for (const [path, tally] of fields) {
      if (!seen.has(path)) bump(tally, "missing", label);
    }
    if (firstLabels.length < maxExamples) firstLabels.push(label);
    totalDocs += 1;
  };

  const report = (): CollectionReport => {
    const fieldReports = [...fields.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([path, tally]) => toFieldReport(path, tally, totalDocs));
    const mixedFields = fieldReports
      .filter((field) => field.mixed)
      .sort(
        (a, b) =>
          b.types.length - a.types.length ||
          b.shapes.length - a.shapes.length ||
          a.path.localeCompare(b.path),
      )
      .map((field) => field.path);
    return { totalDocs, fields: fieldReports, mixedFields };
  };

  return { record, report };
}

function toFieldReport(
  path: string,
  tally: Tally,
  totalDocs: number,
): FieldReport {
  const shapes = [...tally.shapes.entries()]
    .map(([shape, { count, examples }]) => ({
      shape,
      count,
      percent: Math.round((count / totalDocs) * 1000) / 10,
      examples,
    }))
    .sort(
      (a, b) =>
        b.count - a.count || SHAPES.indexOf(a.shape) - SHAPES.indexOf(b.shape),
    );
  const present = shapes.filter(({ shape }) => shape !== "missing");
  const types = [...new Set(present.map(({ shape }) => TYPE_OF_SHAPE[shape]))];
  const field: FieldReport = {
    path,
    shapes,
    mixed: present.length > 1,
    types,
  };
  if (!types.includes("string")) return field;

  if (!tally.values) {
    field.distinctValuesSkipped = tally.skipped;
    return field;
  }
  const values = [...tally.values.entries()]
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
  // Values that rarely repeat are free text (or names), not an enum.
  const filled = values.filter(({ value }) => value.trim() !== "");
  const filledDocs = filled.reduce((sum, { count }) => sum + count, 0);
  if (filled.length > 3 && filled.length * 2 > filledDocs) {
    field.distinctValuesSkipped =
      "Values rarely repeat, so it looks like free text";
  } else {
    field.distinctValues = values;
  }
  return field;
}

export function auditDocuments(
  docs: { id: string; data: Record<string, unknown> }[],
  options?: AuditOptions,
): CollectionReport {
  const audit = createShapeAudit(options);
  docs.forEach((doc) => audit.record(doc.id, doc.data));
  return audit.report();
}

/* ---------- Markdown ---------- */

export type TenantReport = CollectionReport & {
  tenant: string;
  collection: string;
};

export type AuditReport = {
  generatedAt: string;
  environment: string;
  databaseId: string;
  collections: TenantReport[];
};

// Escapes backslashes before pipes, so a value that already contains "\|"
// cannot end a table cell early.
export const escapeCell = (text: string): string =>
  text.replace(/\\/g, "\\\\").replace(/\|/g, "\\|");

const code = (text: string): string => {
  const fence = text.includes("`") ? "``" : "`";
  const pad = text.includes("`") ? " " : "";
  return `${fence}${pad}${escapeCell(text)}${pad}${fence}`;
};

const table = (header: string[], rows: string[][]): string[] => [
  `| ${header.join(" | ")} |`,
  `| ${header.map(() => "---").join(" | ")} |`,
  ...rows.map((row) => `| ${row.join(" | ")} |`),
  "",
];

const hasTypeConflict = (field: FieldReport) => field.types.length > 1;

function renderCollection(report: TenantReport): string[] {
  const byPath = new Map(report.fields.map((field) => [field.path, field]));
  const mixed = report.mixedFields.map((path) => byPath.get(path)!);
  const listed = report.fields.filter((field) => field.distinctValues);
  const skipped = report.fields.filter((field) => field.distinctValuesSkipped);

  const lines = [
    `## ${report.tenant}: ${code(report.collection)} (${report.totalDocs} bookings)`,
    "",
    `### Fields with more than one shape (${mixed.length})`,
    "",
  ];
  if (mixed.length === 0) {
    lines.push("None.", "");
  } else {
    lines.push(
      "Fields that mix types come first.",
      "",
      ...table(
        ["Field", "Types", "Shapes"],
        mixed.map((field) => [
          code(field.path),
          hasTypeConflict(field)
            ? `**${field.types.join(", ")}**`
            : field.types.join(", "),
          field.shapes
            .map(
              ({ shape, count, percent }) => `${shape} ${count} (${percent}%)`,
            )
            .join(", "),
        ]),
      ),
    );
  }

  lines.push("### Distinct values of low-cardinality string fields", "");
  for (const field of listed) {
    lines.push(
      `#### ${code(field.path)}`,
      "",
      ...table(
        ["Value", "Bookings"],
        field.distinctValues!.map(({ value, count }) => [
          code(JSON.stringify(value)),
          String(count),
        ]),
      ),
    );
  }
  if (skipped.length > 0) {
    const reasons = [
      ...new Set(skipped.map((field) => field.distinctValuesSkipped!)),
    ];
    lines.push(
      "String fields whose values are not listed:",
      "",
      ...reasons.map((reason) => {
        const paths = skipped
          .filter((field) => field.distinctValuesSkipped === reason)
          .map((field) => code(field.path));
        return `- ${reason}: ${paths.join(", ")}`;
      }),
      "",
    );
  }

  lines.push(
    `### All fields (${report.fields.length})`,
    "",
    ...table(
      ["Field", "Shape", "Bookings", "%", "Examples"],
      report.fields.flatMap((field) =>
        field.shapes.map(({ shape, count, percent, examples }) => [
          code(field.path),
          shape,
          String(count),
          `${percent}%`,
          examples.join(", "),
        ]),
      ),
    ),
  );
  return lines;
}

export function renderMarkdown(report: AuditReport): string {
  const lines = [
    "# Booking field shape audit",
    "",
    `Generated ${report.generatedAt} by ${code("scripts/auditBookingFieldShapes.ts")} (read-only) ` +
      `from the **${report.environment}** database (${code(report.databaseId)}).`,
    "",
    "How to read this report:",
    "",
    "- Counts are bookings. A field is `missing` in a booking that does not have it.",
    "- `field.key` is a key of a nested map and `field[]` the elements of an array. " +
      "A booking counts once for each shape its array elements take, so those percentages can add up to more than 100%.",
    "- Map keys that are data rather than field names (room ids, for example) are shown as `{key}`.",
    "- Examples are request numbers (`#123`), or `doc:<id>` for a booking without one.",
    "- The only field values shown are the distinct values of low-cardinality string fields. " +
      "Fields whose name or values look like personal data or free text are left out of that list.",
    "",
    "## Summary",
    "",
    ...table(
      [
        "Tenant",
        "Collection",
        "Bookings",
        "Field paths",
        "Mixed shapes",
        "Mixed types",
      ],
      report.collections.map((collection) => [
        collection.tenant,
        code(collection.collection),
        String(collection.totalDocs),
        String(collection.fields.length),
        String(collection.mixedFields.length),
        String(collection.fields.filter(hasTypeConflict).length),
      ]),
    ),
    ...report.collections.flatMap(renderCollection),
  ];
  return `${lines.join("\n").trimEnd()}\n`;
}

/* ---------- Command line ---------- */

export type Environment = keyof typeof DATABASES;

export type AuditCliOptions = {
  database: Environment;
  tenants: string[];
  allowProduction: boolean;
  pageSize: number;
  maxDepth: number;
  help: boolean;
};

// Only the ids that name a bookings collection. The legacy alias
// "mediaCommons" would resolve to a collection that does not exist and
// produce an empty report.
const AUDIT_TENANTS: string[] = [TENANTS.MC, TENANTS.ITP];

/** Throws on anything it does not understand, and on production without --allow-production. */
export function parseAuditArgs(argv: string[]): AuditCliOptions {
  const options: AuditCliOptions = {
    database: "development",
    tenants: [],
    allowProduction: false,
    pageSize: 500,
    maxDepth: 2,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    switch (argv[i]) {
      case "--database":
        options.database = argv[++i] as Environment;
        break;
      case "--tenant":
        options.tenants.push(argv[++i]);
        break;
      case "--allow-production":
        options.allowProduction = true;
        break;
      case "--page-size":
        options.pageSize = Number(argv[++i]);
        break;
      case "--max-depth":
        options.maxDepth = Number(argv[++i]);
        break;
      case "--help":
        options.help = true;
        break;
      default:
        throw new Error(`Unknown argument: ${argv[i]}`);
    }
  }
  if (!Object.keys(DATABASES).includes(options.database)) {
    throw new Error(
      `--database must be one of: ${Object.keys(DATABASES).join(", ")}`,
    );
  }
  if (options.database === "production" && !options.allowProduction) {
    throw new Error(
      "Refusing to read the production database without --allow-production",
    );
  }
  if (options.tenants.length === 0) {
    options.tenants = [...AUDIT_TENANTS];
  }
  const unknownTenants = options.tenants.filter(
    (tenant) => !AUDIT_TENANTS.includes(tenant),
  );
  if (unknownTenants.length > 0) {
    throw new Error(
      `Unknown --tenant ${unknownTenants.join(", ")}. Use one of: ${AUDIT_TENANTS.join(", ")}`,
    );
  }
  if (!Number.isInteger(options.pageSize) || options.pageSize < 1) {
    throw new Error("--page-size must be a positive integer");
  }
  if (!Number.isInteger(options.maxDepth) || options.maxDepth < 0) {
    throw new Error("--max-depth must be a non-negative integer");
  }
  return options;
}
