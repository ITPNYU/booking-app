/**
 * Single place that decides whether an NYU Identity record belongs to a
 * department, given a list of NYU department codes (from a tenant schema's
 * `mappings.program`). Used for both ITP tenant access and the booking form's
 * department pre-fill, so the two can never disagree.
 *
 * NYU identity records carry two department codes:
 *  - `dept_code`: the SYS_DEPT_CODE, e.g. "UTIMNY", "TS3388" (specific)
 *  - `reporting_dept_code`: the RPT_DEPT_CODE, e.g. "I_MEDIA_ARTS_UGP" (a
 *    grouping of many SYS codes)
 * Matching either one is enough. Schema code lists can mix both kinds.
 *
 * A person can have several identity records (one per affiliation). The
 * server collects the codes from all of them into `dept_codes` /
 * `reporting_dept_codes`, so a student who also works elsewhere at NYU is
 * still recognized by their program.
 */

import { Department } from "../types";

export type IdentityDeptFields = {
  dept_code?: string | null;
  reporting_dept_code?: string | null;
  /** SYS codes from every identity record (added by the server). */
  dept_codes?: (string | null | undefined)[] | null;
  /** RPT codes from every identity record (added by the server). */
  reporting_dept_codes?: (string | null | undefined)[] | null;
};

export const normalizeDeptCode = (code: unknown): string =>
  typeof code === "string" ? code.trim().toUpperCase() : "";

const uniqueCodes = (codes: unknown[]): string[] => [
  ...new Set(codes.map(normalizeDeptCode).filter(Boolean)),
];

/** Normalized SYS and RPT codes for an identity, primary record first. */
export function identityDeptCodes(identity?: IdentityDeptFields | null): {
  sys: string[];
  rpt: string[];
} {
  if (!identity) return { sys: [], rpt: [] };
  return {
    sys: uniqueCodes([identity.dept_code, ...(identity.dept_codes ?? [])]),
    rpt: uniqueCodes([
      identity.reporting_dept_code,
      ...(identity.reporting_dept_codes ?? []),
    ]),
  };
}

/** True when any of the identity's SYS or RPT codes is in `codes`. */
export function identityMatchesCodes(
  identity: IdentityDeptFields | null | undefined,
  codes: readonly unknown[] | null | undefined,
): boolean {
  if (!codes?.length) return false;
  const wanted = new Set(uniqueCodes([...codes]));
  const { sys, rpt } = identityDeptCodes(identity);
  return [...sys, ...rpt].some((code) => wanted.has(code));
}

export type ProgramMatch = {
  /** The program key exactly as stored in the schema. */
  program: string;
  /** The normalized identity code that matched. */
  code: string;
  /** Which identity field the code came from. */
  kind: "sys" | "rpt";
};

/**
 * The program (department) whose codes match the identity, with the code that
 * matched, or undefined.
 *
 * SYS-code matches win over RPT-code matches across all programs, so a more
 * specific mapping (e.g. Music Tech on "ED1417") beats a broader one (MPAP on
 * "MUS_PERF_ARTS") no matter what order the keys are stored in.
 */
export function explainIdentityProgramMatch(
  programMapping: Record<string, unknown> | null | undefined,
  identity: IdentityDeptFields | null | undefined,
): ProgramMatch | undefined {
  if (!programMapping || !identity) return undefined;
  const { sys, rpt } = identityDeptCodes(identity);
  const programs = Object.entries(programMapping).map(
    ([program, codes]) =>
      [
        program,
        new Set(uniqueCodes(Array.isArray(codes) ? codes : [])),
      ] as const,
  );

  for (const [kind, identityCodes] of [
    ["sys", sys],
    ["rpt", rpt],
  ] as const) {
    for (const [program, codes] of programs) {
      const code = identityCodes.find((c) => codes.has(c));
      if (code) return { program, code, kind };
    }
  }
  return undefined;
}

/** The program key whose codes match the identity, or undefined. */
export const matchIdentityToProgram = (
  programMapping: Record<string, unknown> | null | undefined,
  identity: IdentityDeptFields | null | undefined,
): string | undefined =>
  explainIdentityProgramMatch(programMapping, identity)?.program;

/**
 * Program names compare without case or whitespace, so a schema key saved as
 * "ITP/ IMA / Low Res" still counts as "ITP / IMA / Low Res".
 */
const programNameKey = (name: string) => name.toLowerCase().replace(/\s+/g, "");

/**
 * Normalized codes of one program in a mapping (matched by name as above), or
 * an empty list when the program is missing or lists no codes.
 */
export function programCodes(
  programMapping: Record<string, unknown> | null | undefined,
  programName: string,
): string[] {
  const entry = Object.entries(programMapping ?? {}).find(
    ([name]) => programNameKey(name) === programNameKey(programName),
  );
  return entry && Array.isArray(entry[1]) ? uniqueCodes(entry[1]) : [];
}

/** The program in the ITP tenant schema whose codes grant ITP tenant access. */
export const ITP_ACCESS_PROGRAM: string = Department.ITP;

/**
 * Codes that grant ITP tenant access: only the ITP / IMA / Low Res program of
 * the ITP tenant schema, never other programs listed there. An empty result
 * means ITP access is not configured (callers must not treat it as a denial).
 */
export const itpAccessCodes = (
  programMapping: Record<string, unknown> | null | undefined,
): string[] => programCodes(programMapping, ITP_ACCESS_PROGRAM);
