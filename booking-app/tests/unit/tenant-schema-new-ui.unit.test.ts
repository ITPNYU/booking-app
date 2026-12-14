import { describe, expect, it } from "vitest";
import {
  defaultScheme,
  generateDefaultSchema,
  tenantSchema,
} from "../../components/src/client/routes/components/schemaTypes";
import { coerceTenantSchema } from "../../lib/tenant/coerceTenantSchema";
import {
  validateSchemaSlice,
  validateTenantDocument,
} from "../../lib/tenant/validateTenantSchema";

describe("tenant schema newUi flag", () => {
  const { newUi: _newUi, ...withoutFlag } = generateDefaultSchema("itp");

  it.each(["off", "requester", "all"])("accepts %s", (value) => {
    expect(validateTenantDocument({ ...withoutFlag, newUi: value })).toEqual(
      [],
    );
    expect(
      validateSchemaSlice({ kind: "section", key: "newUi" }, value),
    ).toEqual([]);
  });

  it("accepts a schema without the field and reads it as off", () => {
    expect(withoutFlag).not.toHaveProperty("newUi");
    expect(validateTenantDocument(withoutFlag)).toEqual([]);
    expect(tenantSchema.parse(withoutFlag).newUi).toBe("off");
  });

  it.each([["v2"], ["ALL"], [""], [true], [null]])(
    "rejects the unknown value %j with the field path",
    (value) => {
      const issues = validateTenantDocument({ ...withoutFlag, newUi: value });
      expect(issues.map((issue) => issue.path)).toEqual(["newUi"]);
      expect(
        validateSchemaSlice({ kind: "section", key: "newUi" }, value),
      ).toHaveLength(1);
    },
  );

  it("defaults to off for every tenant", () => {
    expect(defaultScheme.newUi).toBe("off");
    expect(generateDefaultSchema("mc").newUi).toBe("off");
    expect(generateDefaultSchema("itp").newUi).toBe("off");
  });

  it("a stored document without the field is coerced to off", () => {
    expect(coerceTenantSchema({ tenantId: "mc" }, "mc").newUi).toBe("off");
    expect(coerceTenantSchema(null, "itp").newUi).toBe("off");
  });

  it("a stored value survives coercion", () => {
    expect(
      coerceTenantSchema({ tenantId: "itp", newUi: "requester" }, "itp").newUi,
    ).toBe("requester");
  });
});
