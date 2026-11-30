import { describe, expect, it } from "vitest";

import { mapIdentityToDepartment } from "@/components/src/client/routes/booking/formPages/UserRolePage";
import { Department } from "@/components/src/types";
import {
  departmentsMatch,
  isItpGroupDepartment,
} from "@/components/src/utils/departmentUtils";
import {
  explainIdentityProgramMatch,
  identityDeptCodes,
  identityMatchesCodes,
  itpAccessCodes,
  programCodes,
  matchIdentityToProgram,
} from "@/components/src/utils/nyuIdentityMatch";

/** Real identity record shape for an IMA undergrad (hz3942), PII trimmed. */
const IMA_UNDERGRAD = {
  school_abbr: "TSOA",
  reporting_dept_code: "I_MEDIA_ARTS_UGP",
  reporting_dept_name: "Interactive Media Arts UG Program",
  affiliation: "student",
  affiliation_sub_type: "degree",
  dept_code: "UTIMNY",
  dept_name: null,
};

const ITP_GROUP_CODES = [
  "ITP",
  "I_MEDIA_ARTS_UGP",
  "I_MEDIA_ARTS_LRP",
  "TIIMA",
];

describe("identityMatchesCodes", () => {
  it("recognizes an IMA undergrad by reporting_dept_code", () => {
    expect(identityMatchesCodes(IMA_UNDERGRAD, ITP_GROUP_CODES)).toBe(true);
  });

  it("matches on dept_code (SYS) alone", () => {
    expect(identityMatchesCodes({ dept_code: "TIIMA" }, ITP_GROUP_CODES)).toBe(
      true,
    );
  });

  it("matches on reporting_dept_code (RPT) alone, even for an unlisted SYS code", () => {
    expect(
      identityMatchesCodes(
        { dept_code: "TS9999", reporting_dept_code: "I_MEDIA_ARTS_LRP" },
        ITP_GROUP_CODES,
      ),
    ).toBe(true);
  });

  it("matches codes from secondary identity records", () => {
    expect(
      identityMatchesCodes(
        {
          dept_code: "WS1911",
          reporting_dept_code: "NYUIT_OPERATIONS",
          dept_codes: ["WS1911", "UTIMNY"],
          reporting_dept_codes: ["NYUIT_OPERATIONS", "I_MEDIA_ARTS_UGP"],
        },
        ITP_GROUP_CODES,
      ),
    ).toBe(true);
  });

  it("is case-insensitive and ignores surrounding whitespace on both sides", () => {
    expect(
      identityMatchesCodes({ reporting_dept_code: " i_media_arts_ugp " }, [
        " I_Media_Arts_UGP",
      ]),
    ).toBe(true);
  });

  it("returns false for missing identities, codes or unknown departments", () => {
    expect(identityMatchesCodes(undefined, ITP_GROUP_CODES)).toBe(false);
    expect(identityMatchesCodes({ dept_code: null }, ITP_GROUP_CODES)).toBe(
      false,
    );
    expect(identityMatchesCodes(IMA_UNDERGRAD, [])).toBe(false);
    expect(identityMatchesCodes(IMA_UNDERGRAD, undefined)).toBe(false);
    expect(
      identityMatchesCodes(
        { dept_code: "UBFIN", reporting_dept_code: "UG_FINANCE" },
        ITP_GROUP_CODES,
      ),
    ).toBe(false);
  });

  it("ignores non-string codes in the schema list", () => {
    expect(identityMatchesCodes(IMA_UNDERGRAD, [null, 3, "UTIMNY"])).toBe(true);
  });
});

describe("identityDeptCodes", () => {
  it("dedupes and normalizes codes, primary record first", () => {
    expect(
      identityDeptCodes({
        dept_code: "utimny",
        reporting_dept_code: "I_MEDIA_ARTS_UGP",
        dept_codes: ["WS1911", "UTIMNY", ""],
        reporting_dept_codes: ["NYUIT_OPERATIONS", null],
      }),
    ).toEqual({
      sys: ["UTIMNY", "WS1911"],
      rpt: ["I_MEDIA_ARTS_UGP", "NYUIT_OPERATIONS"],
    });
  });
});

describe("matchIdentityToProgram", () => {
  it("prefers a SYS-code match over an RPT-code match regardless of key order", () => {
    const mapping = {
      MPAP: ["MUS_PERF_ARTS"],
      "Music Tech": ["ED1417"],
    };
    expect(
      matchIdentityToProgram(mapping, {
        dept_code: "ED1417",
        reporting_dept_code: "MUS_PERF_ARTS",
      }),
    ).toBe("Music Tech");
  });

  it("returns the schema key as stored, even if it differs from the Department enum", () => {
    expect(
      matchIdentityToProgram(
        { "ITP/ IMA / Low Res": ITP_GROUP_CODES },
        IMA_UNDERGRAD,
      ),
    ).toBe("ITP/ IMA / Low Res");
  });

  it("skips programs whose codes are not an array", () => {
    expect(
      matchIdentityToProgram(
        { Other: "" as any, ALT: ["ALT"] },
        {
          reporting_dept_code: "ALT",
        },
      ),
    ).toBe("ALT");
  });
});

describe("explainIdentityProgramMatch", () => {
  it("reports the program, the matching code and which field it came from", () => {
    const mapping = { MPAP: ["MUS_PERF_ARTS"], "Music Tech": ["ED1417"] };
    expect(
      explainIdentityProgramMatch(mapping, {
        dept_code: "ed1417",
        reporting_dept_code: "MUS_PERF_ARTS",
      }),
    ).toEqual({ program: "Music Tech", code: "ED1417", kind: "sys" });
    expect(
      explainIdentityProgramMatch(mapping, {
        dept_code: "GEMUSP",
        reporting_dept_code: "MUS_PERF_ARTS",
      }),
    ).toEqual({ program: "MPAP", code: "MUS_PERF_ARTS", kind: "rpt" });
  });

  it("returns undefined when nothing matches", () => {
    expect(
      explainIdentityProgramMatch({ ALT: ["ALT"] }, { dept_code: "UBFIN" }),
    ).toBeUndefined();
  });
});

describe("programCodes", () => {
  it("finds a program by name ignoring case and whitespace", () => {
    expect(
      programCodes(
        { "ITP/ IMA / Low Res": ["itp", " TIIMA "] },
        "ITP / IMA / Low Res",
      ),
    ).toEqual(["ITP", "TIIMA"]);
  });

  it("returns an empty list for a missing or code-less program", () => {
    expect(programCodes({ ALT: ["ALT"] }, "MPAP")).toEqual([]);
    expect(programCodes({ MPAP: [] }, "MPAP")).toEqual([]);
    expect(programCodes({ MPAP: "" as any }, "MPAP")).toEqual([]);
    expect(programCodes(undefined, "MPAP")).toEqual([]);
  });
});

describe("itpAccessCodes", () => {
  it("uses only the ITP / IMA / Low Res program", () => {
    expect(
      itpAccessCodes({
        "ITP / IMA / Low Res": ITP_GROUP_CODES,
        ALT: ["ALT"],
      }),
    ).toEqual(ITP_GROUP_CODES);
  });

  it("is empty when the ITP program is missing, even if others have codes", () => {
    expect(itpAccessCodes({ ALT: ["ALT"], Provost: ["PROVOST"] })).toEqual([]);
  });
});

describe("mapIdentityToDepartment", () => {
  const mcProgramMapping = {
    [Department.ITP]: ITP_GROUP_CODES,
    [Department.CDI]: ["CDI_CODE"],
    [Department.MARL]: ["MARL_REPORTING"],
  };

  it("maps an IMA undergrad to ITP / IMA / Low Res", () => {
    expect(mapIdentityToDepartment(mcProgramMapping, IMA_UNDERGRAD)).toBe(
      Department.ITP,
    );
  });

  it("does not map an IMA undergrad when the mapping lacks their codes", () => {
    expect(
      mapIdentityToDepartment({ [Department.ITP]: ["ITP"] }, IMA_UNDERGRAD),
    ).toBeUndefined();
  });

  it("does not pick ITP / IMA / Low Res when the tenant does not offer it", () => {
    expect(
      mapIdentityToDepartment(
        { [Department.CDI]: ["CDI_CODE"] },
        IMA_UNDERGRAD,
      ),
    ).toBeUndefined();
  });

  it("matches the program mapping on dept_code", () => {
    expect(
      mapIdentityToDepartment(mcProgramMapping, { dept_code: "cdi_code" }),
    ).toBe(Department.CDI);
  });

  it("matches the program mapping on reporting_dept_code", () => {
    expect(
      mapIdentityToDepartment(mcProgramMapping, {
        dept_code: "UNMAPPED",
        reporting_dept_code: "MARL_REPORTING",
      }),
    ).toBe(Department.MARL);
  });

  it("returns undefined instead of Other when nothing matches", () => {
    expect(
      mapIdentityToDepartment(mcProgramMapping, {
        dept_code: "STERN_FINANCE",
        reporting_dept_code: "UG_FINANCE",
      }),
    ).toBeUndefined();
  });

  it("returns undefined for a missing identity or missing codes", () => {
    expect(
      mapIdentityToDepartment(mcProgramMapping, undefined),
    ).toBeUndefined();
    expect(mapIdentityToDepartment(mcProgramMapping, {})).toBeUndefined();
  });

  it("returns undefined for an empty program mapping", () => {
    expect(
      mapIdentityToDepartment({}, { dept_code: "CDI_CODE" }),
    ).toBeUndefined();
  });
});

describe("isItpGroupDepartment", () => {
  it.each([
    "ITP",
    "ima",
    "Low Res",
    "low-res",
    "ITP / IMA / Low Res",
    "Interactive Media Arts UG Program",
  ])("treats %s as ITP group", (dept) => {
    expect(isItpGroupDepartment(dept)).toBe(true);
  });

  it.each(["CDI", "Imaging Sciences", "Other", "", null, undefined])(
    "does not treat %s as ITP group",
    (dept) => {
      expect(isItpGroupDepartment(dept)).toBe(false);
    },
  );
});

describe("departmentsMatch", () => {
  it("matches ITP group labels with each other", () => {
    expect(departmentsMatch("IMA", "ITP / IMA / Low Res")).toBe(true);
    expect(departmentsMatch("Low Res", "ITP")).toBe(true);
  });

  it("matches other departments exactly, ignoring case and spaces", () => {
    expect(departmentsMatch("Music Tech", "music tech")).toBe(true);
    expect(departmentsMatch("Game Center", "GameCenter")).toBe(true);
    expect(departmentsMatch("CDI", "ALT")).toBe(false);
  });

  it("does not match an ITP group label with a non-ITP department", () => {
    expect(departmentsMatch("IMA", "CDI")).toBe(false);
    expect(departmentsMatch("ITP / IMA / Low Res", "Other")).toBe(false);
  });

  it("never matches empty departments", () => {
    expect(departmentsMatch("", "")).toBe(false);
    expect(departmentsMatch(null, undefined)).toBe(false);
  });
});
