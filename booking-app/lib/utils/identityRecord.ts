function isRecord(x: unknown): x is Record<string, unknown> {
  return typeof x === "object" && x !== null && !Array.isArray(x);
}

export function selectIdentityRecord(
  data: unknown,
): Record<string, unknown> | null {
  if (!Array.isArray(data)) return isRecord(data) ? data : null;
  const records = data.filter(isRecord);
  return (
    records.find((r) => String(r.affiliation_number) === "1") ??
    records.find((r) => String(r.affiliation).toLowerCase() === "employee") ??
    records[0] ??
    null
  );
}

const collectField = (records: Record<string, unknown>[], field: string) => [
  ...new Set(
    records
      .map((r) => r[field])
      .filter((v): v is string => typeof v === "string" && v.trim() !== "")
      .map((v) => v.trim()),
  ),
];

/**
 * The selected identity record, plus the department codes from every record
 * the person has (`dept_codes` / `reporting_dept_codes`). A person with
 * several affiliations (e.g. an IMA student who also works in another
 * department) is matched on all of them, not only the selected one.
 */
export function buildIdentityRecord(
  data: unknown,
): Record<string, unknown> | null {
  const selected = selectIdentityRecord(data);
  if (!selected) return null;
  const records = Array.isArray(data) ? data.filter(isRecord) : [selected];
  return {
    ...selected,
    dept_codes: collectField(records, "dept_code"),
    reporting_dept_codes: collectField(records, "reporting_dept_code"),
  };
}
