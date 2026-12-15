import { readFileSync } from "fs";
import path from "path";
import { describe, expect, it } from "vitest";

import {
  type FieldReport,
  auditDocuments,
  classifyShape,
  isPersonalFieldPath,
  looksPersonal,
  parseAuditArgs,
  renderMarkdown,
  escapeCell,
} from "../../scripts/bookingFieldShapes";

// Stands in for a Firestore Timestamp, which is recognised by its methods.
const timestamp = () => ({
  seconds: 1700000000,
  nanoseconds: 0,
  toDate: () => new Date(1700000000000),
  toMillis: () => 1700000000000,
});

const doc = (id: string, data: Record<string, unknown>) => ({ id, data });

const fieldOf = (fields: FieldReport[], fieldPath: string) => {
  const field = fields.find((candidate) => candidate.path === fieldPath);
  if (!field) throw new Error(`no field ${fieldPath}`);
  return field;
};

const countsOf = (field: FieldReport) =>
  Object.fromEntries(field.shapes.map(({ shape, count }) => [shape, count]));

describe("classifyShape", () => {
  it.each([
    ["hello", "string"],
    ["", "empty string"],
    ["  \t\n", "whitespace-only string"],
    ["42", "numeric string"],
    [" -3.5 ", "numeric string"],
    ["2024-03-01", "ISO date string"],
    ["2024-03-01T10:30:00.000Z", "ISO date string"],
    ["2024-13-45", "string"],
    ["March 1st", "string"],
    [42, "number"],
    [0, "number"],
    [NaN, "NaN"],
    [true, "boolean"],
    [false, "boolean"],
    [null, "null"],
    [undefined, "missing"],
    [timestamp(), "Timestamp"],
    [["a"], "array"],
    [[], "empty array"],
    [{ a: 1 }, "map"],
    [{}, "empty map"],
    [new Date(), "other"],
    [new Uint8Array(2), "other"],
  ])("classifies %j as %s", (value, shape) => {
    expect(classifyShape(value)).toBe(shape);
  });
});

describe("auditDocuments", () => {
  it("counts each shape of a field with its percentage and examples", () => {
    const report = auditDocuments([
      doc("a", { requestNumber: 1, roomId: 224 }),
      doc("b", { requestNumber: 2, roomId: "224" }),
      doc("c", { requestNumber: 3, roomId: "224" }),
      doc("d", { requestNumber: 4, roomId: null }),
    ]);

    expect(report.totalDocs).toBe(4);
    expect(fieldOf(report.fields, "roomId").shapes).toEqual([
      {
        shape: "numeric string",
        count: 2,
        percent: 50,
        examples: ["#2", "#3"],
      },
      { shape: "number", count: 1, percent: 25, examples: ["#1"] },
      { shape: "null", count: 1, percent: 25, examples: ["#4"] },
    ]);
  });

  it("uses the doc id as the example when requestNumber is absent or unusable", () => {
    const report = auditDocuments([
      doc("docA", { title: "x" }),
      doc("docB", { title: "x", requestNumber: null }),
      doc("docC", { title: "x", requestNumber: "17" }),
    ]);

    expect(fieldOf(report.fields, "title").shapes[0].examples).toEqual([
      "doc:docA",
      "doc:docB",
      "#17",
    ]);
  });

  it("keeps at most 5 examples per shape", () => {
    const docs = Array.from({ length: 12 }, (_, i) =>
      doc(`d${i}`, { requestNumber: i + 1, origin: "user" }),
    );

    const [shape] = fieldOf(auditDocuments(docs).fields, "origin").shapes;
    expect(shape.count).toBe(12);
    expect(shape.examples).toEqual(["#1", "#2", "#3", "#4", "#5"]);
  });

  it("flags fields with more than one non-missing shape, type conflicts first", () => {
    const report = auditDocuments([
      doc("a", {
        requestNumber: 1,
        roomId: 224,
        title: "Show",
        origin: "user",
      }),
      doc("b", { requestNumber: 2, roomId: "A", title: "", origin: "user" }),
      doc("c", { requestNumber: 3, origin: "user" }),
    ]);

    expect(report.mixedFields).toEqual(["roomId", "title"]);
    expect(fieldOf(report.fields, "roomId")).toMatchObject({
      mixed: true,
      types: ["string", "number"],
    });
    expect(fieldOf(report.fields, "title")).toMatchObject({
      mixed: true,
      types: ["string"],
    });
    // Missing in one booking, but only ever a string: not mixed.
    expect(fieldOf(report.fields, "origin").mixed).toBe(false);
    expect(fieldOf(report.fields, "requestNumber").mixed).toBe(false);
  });

  it("counts a field as missing in documents read before and after it was first seen", () => {
    const report = auditDocuments([
      doc("a", { requestNumber: 1 }),
      doc("b", { requestNumber: 2 }),
      doc("c", { requestNumber: 3, walkedInAt: timestamp() }),
      doc("d", { requestNumber: 4 }),
    ]);

    expect(fieldOf(report.fields, "walkedInAt").shapes).toEqual([
      { shape: "missing", count: 3, percent: 75, examples: ["#1", "#2", "#4"] },
      { shape: "Timestamp", count: 1, percent: 25, examples: ["#3"] },
    ]);
    expect(
      fieldOf(report.fields, "requestNumber").shapes.map(({ shape }) => shape),
    ).toEqual(["number"]);
  });

  it("caps the examples of a field that was missing from the start", () => {
    const docs = Array.from({ length: 8 }, (_, i) =>
      doc(`d${i}`, { requestNumber: i + 1 }),
    );
    docs.push(doc("late", { requestNumber: 9, memo: "x" }));

    const missing = fieldOf(auditDocuments(docs).fields, "memo").shapes[0];
    expect(missing).toMatchObject({ shape: "missing", count: 8 });
    expect(missing.examples).toEqual(["#1", "#2", "#3", "#4", "#5"]);
  });

  it("descends two levels into nested maps and no further", () => {
    const report = auditDocuments([
      doc("a", {
        requestNumber: 1,
        xstateData: {
          machineId: "mc",
          snapshot: { value: "Approved", context: { deep: { deeper: 1 } } },
        },
      }),
      doc("b", { requestNumber: 2, xstateData: { snapshot: { value: 7 } } }),
      doc("c", { requestNumber: 3, xstateData: {} }),
    ]);
    const paths = report.fields.map((field) => field.path);

    expect(paths).toContain("xstateData.snapshot.context");
    expect(paths).not.toContain("xstateData.snapshot.context.deep");
    expect(countsOf(fieldOf(report.fields, "xstateData"))).toEqual({
      map: 2,
      "empty map": 1,
    });
    expect(countsOf(fieldOf(report.fields, "xstateData.machineId"))).toEqual({
      string: 1,
      missing: 2,
    });
    expect(
      countsOf(fieldOf(report.fields, "xstateData.snapshot.value")),
    ).toEqual({ string: 1, number: 1, missing: 1 });
    expect(report.mixedFields).toContain("xstateData.snapshot.value");
  });

  it("honours maxDepth", () => {
    const report = auditDocuments(
      [doc("a", { outer: { inner: { leaf: 1 } } })],
      { maxDepth: 1 },
    );

    expect(report.fields.map((field) => field.path)).toEqual([
      "outer",
      "outer.inner",
    ]);
  });

  it("records an array as a shape and the shapes of its elements", () => {
    const report = auditDocuments([
      doc("a", { requestNumber: 1, rooms: [224, "230", 233] }),
      doc("b", { requestNumber: 2, rooms: [] }),
      doc("c", { requestNumber: 3, rooms: "224" }),
    ]);

    expect(countsOf(fieldOf(report.fields, "rooms"))).toEqual({
      array: 1,
      "empty array": 1,
      "numeric string": 1,
    });
    // One booking holds both element shapes and is counted once for each.
    expect(countsOf(fieldOf(report.fields, "rooms[]"))).toEqual({
      number: 1,
      "numeric string": 1,
      missing: 2,
    });
  });

  it("reports the keys of maps inside arrays, including keys only some elements have", () => {
    const report = auditDocuments([
      doc("a", {
        requestNumber: 1,
        items: [{ qty: 1, label: "x" }, { qty: "2" }],
      }),
      doc("b", { requestNumber: 2, items: [{ qty: 3, label: "y" }] }),
    ]);

    expect(countsOf(fieldOf(report.fields, "items[]"))).toEqual({ map: 2 });
    expect(countsOf(fieldOf(report.fields, "items[].qty"))).toEqual({
      number: 2,
      "numeric string": 1,
    });
    expect(countsOf(fieldOf(report.fields, "items[].label"))).toEqual({
      string: 2,
      missing: 1,
    });
  });

  it("keeps room ids and personal data in map keys out of field paths", () => {
    const report = auditDocuments([
      doc("a", {
        roomSetupByRoom: { "224": "Yes", "103GR": "", "1200L-6": "Yes" },
        approvals: { "jane.doe@nyu.edu": true, abc123: true },
      }),
    ]);

    expect(report.fields.map((field) => field.path)).toEqual([
      "approvals",
      "approvals.{key}",
      "roomSetupByRoom",
      "roomSetupByRoom.{key}",
    ]);
    expect(countsOf(fieldOf(report.fields, "roomSetupByRoom.{key}"))).toEqual({
      string: 1,
      "empty string": 1,
    });
  });
});

describe("distinct values", () => {
  const bookings = [
    doc("a", {
      requestNumber: 1,
      origin: "user",
      email: "jane.doe@nyu.edu",
      firstName: "Jane",
      netId: "jd1234",
      title: "Thesis shoot",
      contact: "jane.doe@nyu.edu",
      extension: "212-555-0100",
      attendance: 12,
    }),
    doc("b", {
      requestNumber: 2,
      origin: "walk-in",
      email: "sam.lee@nyu.edu",
      firstName: "Sam",
      netId: "sl99",
      title: "Rehearsal",
      contact: "sl99",
      extension: "",
      attendance: 12,
    }),
    doc("c", { requestNumber: 3, origin: "user", email: "", firstName: "" }),
  ];

  it("lists each value of a low-cardinality string field with its count", () => {
    const origin = fieldOf(auditDocuments(bookings).fields, "origin");

    expect(origin.distinctValues).toEqual([
      { value: "user", count: 2 },
      { value: "walk-in", count: 1 },
    ]);
    expect(origin.distinctValuesSkipped).toBeUndefined();
  });

  it("includes empty strings so they stand out next to real values", () => {
    const report = auditDocuments([
      doc("a", { role: "Student" }),
      doc("b", { role: "" }),
      doc("c", { role: "Student" }),
    ]);

    expect(fieldOf(report.fields, "role").distinctValues).toEqual([
      { value: "Student", count: 2 },
      { value: "", count: 1 },
    ]);
  });

  it("skips fields whose name looks like personal data or free text", () => {
    const { fields } = auditDocuments(bookings);

    for (const name of ["email", "firstName", "netId", "title"]) {
      expect(fieldOf(fields, name).distinctValues).toBeUndefined();
      expect(fieldOf(fields, name).distinctValuesSkipped).toMatch(/field name/);
    }
  });

  it("skips fields whose values look like personal data, whatever the name", () => {
    const { fields } = auditDocuments(bookings);

    for (const name of ["contact", "extension"]) {
      expect(fieldOf(fields, name).distinctValues).toBeUndefined();
      expect(fieldOf(fields, name).distinctValuesSkipped).toMatch(
        /A value looks/,
      );
    }
  });

  it("skips fields with more distinct values than the limit", () => {
    const docs = Array.from({ length: 62 }, (_, i) =>
      doc(`d${i}`, { category: `category ${i % 31}`, status: "APPROVED" }),
    );
    const { fields } = auditDocuments(docs);

    expect(fieldOf(fields, "category").distinctValues).toBeUndefined();
    expect(fieldOf(fields, "category").distinctValuesSkipped).toMatch(
      /More than 30/,
    );
    expect(fieldOf(fields, "status").distinctValues).toEqual([
      { value: "APPROVED", count: 62 },
    ]);
  });

  it("skips fields whose values rarely repeat, which is free text rather than an enum", () => {
    const docs = [
      "Blue room",
      "Corner desk",
      "By the door",
      "Upstairs",
      "Lab",
    ].map((place, i) => doc(`d${i}`, { place }));

    const place = fieldOf(auditDocuments(docs).fields, "place");
    expect(place.distinctValues).toBeUndefined();
    expect(place.distinctValuesSkipped).toMatch(/free text/);
  });

  it("does not list values of non-string fields", () => {
    const attendance = fieldOf(auditDocuments(bookings).fields, "attendance");

    expect(attendance.distinctValues).toBeUndefined();
    expect(attendance.distinctValuesSkipped).toBeUndefined();
  });

  it("recognises personal field names and values", () => {
    for (const fieldPath of [
      "email",
      "sponsorFirstName",
      "phoneNumber",
      "nNumber",
      "walkInNetId",
      "finalApprovedBy",
      "calendarEventId",
      "description",
      "setupDetailsByRoom.{key}",
      "vipUserApiData.dept_code",
      "chartFieldForCatering",
      "xstateData.snapshot.context.email",
    ]) {
      expect(isPersonalFieldPath(fieldPath), fieldPath).toBe(true);
    }
    for (const fieldPath of ["origin", "role", "department", "bookingType"]) {
      expect(isPersonalFieldPath(fieldPath), fieldPath).toBe(false);
    }

    for (const value of [
      "jane.doe@nyu.edu",
      "jd1234",
      "N12345678",
      "(212) 555-0100",
      "x".repeat(61),
    ]) {
      expect(looksPersonal(value), value).toBe(true);
    }
    for (const value of ["APPROVED", "walk-in", "ITP / IMA / Low Res", ""]) {
      expect(looksPersonal(value), value).toBe(false);
    }
  });
});

describe("renderMarkdown", () => {
  const personal = {
    email: "jane.doe@nyu.edu",
    firstName: "Zebediah",
    lastName: "Quartermaine",
    netId: "zq4321",
    nNumber: "N12345678",
    phoneNumber: "212-555-0100",
    title: "Midnight puppet rehearsal",
    description: "Bring the fog machine",
    sponsorEmail: "prof.plum@nyu.edu",
  };
  const report = {
    generatedAt: "2026-01-02T03:04:05.000Z",
    environment: "development",
    databaseId: "(default)",
    collections: [
      {
        tenant: "mc",
        collection: "mc-bookings",
        ...auditDocuments([
          doc("a", {
            ...personal,
            requestNumber: 101,
            origin: "user",
            roomId: 224,
          }),
          doc("b", {
            ...personal,
            requestNumber: 102,
            origin: "pre|game",
            roomId: "224",
          }),
          doc("c", { origin: "user" }),
        ]),
      },
    ],
  };
  const markdown = renderMarkdown(report);

  it("contains no values from personal fields", () => {
    for (const value of Object.values(personal)) {
      expect(markdown).not.toContain(value);
    }
    expect(JSON.stringify(report)).not.toContain("Zebediah");
    expect(JSON.stringify(report)).not.toContain("jane.doe@nyu.edu");
  });

  it("names the environment, database and collection", () => {
    expect(markdown).toContain("**development** database (`(default)`)");
    expect(markdown).toContain("## mc: `mc-bookings` (3 bookings)");
  });

  it("puts the mixed-shape fields before the full field list", () => {
    const mixedAt = markdown.indexOf("### Fields with more than one shape (1)");
    const allAt = markdown.indexOf("### All fields");

    expect(mixedAt).toBeGreaterThan(-1);
    expect(allAt).toBeGreaterThan(mixedAt);
    expect(markdown).toContain(
      "| `roomId` | **string, number** | numeric string 1 (33.3%), number 1 (33.3%), missing 1 (33.3%) |",
    );
  });

  it("lists every field shape with its count, percentage and examples", () => {
    expect(markdown).toContain(
      "| `origin` | string | 3 | 100% | #101, #102, doc:c |",
    );
    expect(markdown).toContain("| `email` | missing | 1 | 33.3% | doc:c |");
  });

  it("escapes a backslash before a table separator", () => {
    // Backslash first, then the pipe: the pipe keeps an odd number of
    // backslashes in front of it and cannot close the cell.
    expect(escapeCell("a|b")).toBe("a\\|b");
    expect(escapeCell("a\\|b")).toBe("a\\\\\\|b");
    expect(escapeCell("a\\b")).toBe("a\\\\b");
  });

  it("lists distinct values, escaping table separators, and says what it left out", () => {
    expect(markdown).toContain('| `"user"` | 2 |');
    expect(markdown).toContain('| `"pre\\|game"` | 1 |');
    expect(markdown).toContain(
      "- The field name looks like personal data or free text: `description`, `email`, `firstName`,",
    );
  });
});

describe("parseAuditArgs", () => {
  it("defaults to development and both tenants", () => {
    expect(parseAuditArgs([])).toEqual({
      database: "development",
      tenants: ["mc", "itp"],
      allowProduction: false,
      pageSize: 500,
      maxDepth: 2,
      help: false,
    });
  });

  it("refuses production without --allow-production", () => {
    expect(() => parseAuditArgs(["--database", "production"])).toThrow(
      /--allow-production/,
    );
    expect(
      parseAuditArgs(["--database", "production", "--allow-production"])
        .database,
    ).toBe("production");
  });

  it("accepts staging and a single tenant", () => {
    expect(
      parseAuditArgs(["--database", "staging", "--tenant", "itp"]),
    ).toMatchObject({ database: "staging", tenants: ["itp"] });
  });

  it("rejects anything it does not understand", () => {
    expect(() => parseAuditArgs(["--database", "prod"])).toThrow(/--database/);
    expect(() => parseAuditArgs(["--database"])).toThrow(/--database/);
    expect(() => parseAuditArgs(["--tenant", "nope"])).toThrow(/--tenant/);
    // The legacy alias has no bookings collection of its own.
    expect(() => parseAuditArgs(["--tenant", "mediaCommons"])).toThrow(
      /--tenant/,
    );
    expect(() => parseAuditArgs(["--tenant"])).toThrow(/--tenant/);
    expect(() => parseAuditArgs(["--page-size", "0"])).toThrow(/--page-size/);
    expect(() => parseAuditArgs(["--dry-run"])).toThrow(/Unknown argument/);
  });
});

describe("auditBookingFieldShapes.ts", () => {
  const source = readFileSync(
    path.resolve(__dirname, "../../scripts/auditBookingFieldShapes.ts"),
    "utf8",
  );

  it("calls no Firestore write method", () => {
    const writes = source.match(
      /\.(set|add|update|create|delete|batch|bulkWriter|runTransaction|recursiveDelete)\s*\(|FieldValue|WriteBatch/g,
    );
    expect(writes).toBeNull();
  });

  it("keeps Firestore out of the analysis module", () => {
    const analysis = readFileSync(
      path.resolve(__dirname, "../../scripts/bookingFieldShapes.ts"),
      "utf8",
    );
    expect(analysis).not.toMatch(/from "firebase|require\("firebase/);
  });
});
