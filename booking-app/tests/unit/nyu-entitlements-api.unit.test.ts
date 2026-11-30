import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/server/nyuIdentity", () => ({
  fetchNYUIdentity: vi.fn(),
}));

vi.mock("@/lib/utils/testEnvironment", () => ({
  shouldBypassAuth: vi.fn().mockReturnValue(true),
}));

const mockGetCachedTenantSchema = vi.fn();
vi.mock("@/lib/tenant/getCachedTenantSchema", () => ({
  getCachedTenantSchema: (...args: unknown[]) =>
    mockGetCachedTenantSchema(...args),
}));

/** ITP tenant schema program mapping, as configured in Firestore. */
const ITP_SCHEMA = {
  mappings: {
    program: {
      "ITP / IMA / Low Res": [
        "ITP",
        "I_MEDIA_ARTS_UGP",
        "I_MEDIA_ARTS_LRP",
        "TIIMA",
      ],
    },
  },
};

const mockAuth = vi.fn();
vi.mock("@/lib/auth", () => ({
  auth: (...args: unknown[]) => mockAuth(...args),
}));

import { GET } from "@/app/api/nyu/entitlements/[netId]/route";
import { fetchNYUIdentity } from "@/lib/server/nyuIdentity";
import { shouldBypassAuth } from "@/lib/utils/testEnvironment";

const mockFetchNYUIdentity = vi.mocked(fetchNYUIdentity);
const mockShouldBypassAuth = vi.mocked(shouldBypassAuth);

const createRequest = (headers: Record<string, string> = {}) =>
  ({ headers: new Headers(headers) }) as any;

const createParams = (netId: string) => Promise.resolve({ netId });

const parseJson = async (response: Response) => {
  const data = await response.json();
  return { data, status: response.status };
};

describe("GET /api/nyu/entitlements/[netId]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Most tests run with auth bypassed (mirrors NODE_ENV=test behaviour)
    mockShouldBypassAuth.mockReturnValue(true);
    mockGetCachedTenantSchema.mockResolvedValue(ITP_SCHEMA);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  describe("authorization checks (bypass disabled)", () => {
    beforeEach(() => {
      mockShouldBypassAuth.mockReturnValue(false);
    });

    it("returns 401 when no session exists", async () => {
      mockAuth.mockResolvedValue(null);

      const response = await GET(createRequest(), {
        params: createParams("hz1234"),
      });
      const result = await parseJson(response);

      expect(result.status).toBe(401);
      expect(result.data).toEqual({ error: "Unauthorized" });
    });

    it("returns 401 when session has no email", async () => {
      mockAuth.mockResolvedValue({ user: { email: null } });

      const response = await GET(createRequest(), {
        params: createParams("hz1234"),
      });
      const result = await parseJson(response);

      expect(result.status).toBe(401);
      expect(result.data).toEqual({ error: "Unauthorized" });
    });

    it("returns 401 when the session email is not an @nyu.edu address", async () => {
      mockAuth.mockResolvedValue({ user: { email: "intruder@example.com" } });

      const response = await GET(createRequest(), {
        params: createParams("hz1234"),
      });
      const result = await parseJson(response);

      expect(result.status).toBe(401);
      expect(result.data).toEqual({ error: "Unauthorized" });
    });

    it("returns 403 when the session belongs to a different user", async () => {
      mockAuth.mockResolvedValue({ user: { email: "other@nyu.edu" } });

      const response = await GET(createRequest(), {
        params: createParams("hz1234"),
      });
      const result = await parseJson(response);

      expect(result.status).toBe(403);
      expect(result.data).toEqual({ error: "Forbidden" });
    });

    it("proceeds normally when the session matches the requested netId", async () => {
      mockAuth.mockResolvedValue({ user: { email: "hz1234@nyu.edu" } });
      mockFetchNYUIdentity.mockResolvedValue({
        reporting_dept_code: "I_MEDIA_ARTS_UGP",
      });

      const response = await GET(createRequest(), {
        params: createParams("hz1234"),
      });
      const result = await parseJson(response);

      expect(result.status).toBe(200);
      expect(result.data.entitledTenants).toContain("itp");
    });
  });

  describe("NYU Identity API failures", () => {
    it("falls back to mc-only when fetchNYUIdentity returns null", async () => {
      mockFetchNYUIdentity.mockResolvedValue(null);

      const response = await GET(createRequest(), {
        params: createParams("hz1234"),
      });
      const result = await parseJson(response);

      expect(result.status).toBe(200);
      expect(result.data.entitledTenants).toEqual(["mc"]);
    });

    it("falls back to mc-only when fetchNYUIdentity throws an unexpected error", async () => {
      mockFetchNYUIdentity.mockRejectedValue(new Error("network error"));

      const response = await GET(createRequest(), {
        params: createParams("hz1234"),
      });
      const result = await parseJson(response);

      expect(result.status).toBe(200);
      expect(result.data.entitledTenants).toEqual(["mc"]);
    });
  });

  describe("ITP affiliation detection via the ITP tenant schema", () => {
    it("reads the codes from the ITP tenant schema", async () => {
      mockFetchNYUIdentity.mockResolvedValue({ reporting_dept_code: "ITP" });

      await GET(createRequest(), { params: createParams("ab1234") });

      expect(mockGetCachedTenantSchema).toHaveBeenCalledWith("itp");
    });

    it("grants itp for an ITP user (reporting_dept_code: ITP)", async () => {
      mockFetchNYUIdentity.mockResolvedValue({
        dept_code: "GTITPG",
        reporting_dept_code: "ITP",
      });

      const result = await parseJson(
        await GET(createRequest(), { params: createParams("ab1234") }),
      );

      expect(result.data.entitledTenants).toContain("mc");
      expect(result.data.entitledTenants).toContain("itp");
    });

    it("grants itp for an IMA user (reporting_dept_code: I_MEDIA_ARTS_UGP)", async () => {
      mockFetchNYUIdentity.mockResolvedValue({
        dept_code: "UTIMNY",
        reporting_dept_code: "I_MEDIA_ARTS_UGP",
      });

      const result = await parseJson(
        await GET(createRequest(), { params: createParams("hz3942") }),
      );

      expect(result.data.entitledTenants).toContain("mc");
      expect(result.data.entitledTenants).toContain("itp");
    });

    it("grants itp for a Low Res user (dept_code: TIIMA)", async () => {
      mockFetchNYUIdentity.mockResolvedValue({ dept_code: "TIIMA" });

      const result = await parseJson(
        await GET(createRequest(), { params: createParams("cd5678") }),
      );

      expect(result.data.entitledTenants).toContain("mc");
      expect(result.data.entitledTenants).toContain("itp");
    });

    it("grants itp when only a secondary identity record is ITP / IMA", async () => {
      mockFetchNYUIdentity.mockResolvedValue({
        dept_code: "WS1911",
        reporting_dept_code: "NYUIT_OPERATIONS",
        dept_codes: ["WS1911", "TS3388"],
        reporting_dept_codes: ["NYUIT_OPERATIONS", "I_MEDIA_ARTS_UGP"],
      });

      const result = await parseJson(
        await GET(createRequest(), { params: createParams("hz3942") }),
      );

      expect(result.data.entitledTenants).toContain("itp");
    });

    it("grants itp regardless of code casing", async () => {
      mockFetchNYUIdentity.mockResolvedValue({
        reporting_dept_code: "i_media_arts_lrp",
      });

      const result = await parseJson(
        await GET(createRequest(), { params: createParams("hz3942") }),
      );

      expect(result.data.entitledTenants).toContain("itp");
    });

    it("returns only mc when dept_code is absent", async () => {
      mockFetchNYUIdentity.mockResolvedValue({ dept_code: null });

      const result = await parseJson(
        await GET(createRequest(), { params: createParams("mn5678") }),
      );

      expect(result.data.entitledTenants).toEqual(["mc"]);
    });

    it("does not grant itp for codes the ITP schema does not list", async () => {
      mockFetchNYUIdentity.mockResolvedValue({ dept_code: "UTIMNY" });

      const result = await parseJson(
        await GET(createRequest(), { params: createParams("hz3942") }),
      );

      expect(result.data.entitledTenants).toEqual(["mc"]);
    });

    it("returns mc only, uncached, when the ITP schema is unavailable", async () => {
      mockGetCachedTenantSchema.mockResolvedValue(null);
      mockFetchNYUIdentity.mockResolvedValue({ reporting_dept_code: "ITP" });

      const response = await GET(createRequest(), {
        params: createParams("ab1234"),
      });
      const result = await parseJson(response);

      expect(result.data.entitledTenants).toEqual(["mc"]);
      expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    });

    it.each([
      ["empty", { mappings: { program: {} } }],
      ["missing", { mappings: {} }],
      ["code-less", { mappings: { program: { "ITP / IMA / Low Res": [] } } }],
      [
        "missing the ITP program but listing others",
        { mappings: { program: { ALT: ["ALT"] } } },
      ],
      [
        "empty for the ITP program but listing others",
        {
          mappings: {
            program: { "ITP / IMA / Low Res": [], ALT: ["ALT"] },
          },
        },
      ],
    ])(
      "returns mc only, uncached, when the ITP program mapping is %s",
      async (_label, schema) => {
        mockGetCachedTenantSchema.mockResolvedValue(schema);
        mockFetchNYUIdentity.mockResolvedValue({ reporting_dept_code: "ITP" });

        const response = await GET(createRequest(), {
          params: createParams("ab1234"),
        });
        const result = await parseJson(response);

        expect(result.data.entitledTenants).toEqual(["mc"]);
        expect(response.headers.get("Cache-Control")).toBe("private, no-store");
      },
    );

    it("does not grant itp from other programs in the ITP schema", async () => {
      mockGetCachedTenantSchema.mockResolvedValue({
        mappings: {
          program: {
            "ITP / IMA / Low Res": ["ITP"],
            ALT: ["ALT"],
          },
        },
      });
      mockFetchNYUIdentity.mockResolvedValue({ reporting_dept_code: "ALT" });

      const result = await parseJson(
        await GET(createRequest(), { params: createParams("al1234") }),
      );

      expect(result.data.entitledTenants).toEqual(["mc"]);
    });

    it("finds the ITP program despite spacing differences in its key", async () => {
      mockGetCachedTenantSchema.mockResolvedValue({
        mappings: { program: { "ITP/ IMA / Low Res": ["I_MEDIA_ARTS_UGP"] } },
      });
      mockFetchNYUIdentity.mockResolvedValue({
        reporting_dept_code: "I_MEDIA_ARTS_UGP",
      });

      const result = await parseJson(
        await GET(createRequest(), { params: createParams("hz3942") }),
      );

      expect(result.data.entitledTenants).toContain("itp");
    });

    it("caches a real denial when the ITP mapping is configured", async () => {
      mockFetchNYUIdentity.mockResolvedValue({ dept_code: "UBFIN" });

      const response = await GET(createRequest(), {
        params: createParams("kl1234"),
      });

      expect(response.headers.get("Cache-Control")).toContain("max-age=604800");
    });

    it("returns only mc when dept_code does not match a known ITP code", async () => {
      mockFetchNYUIdentity.mockResolvedValue({ dept_code: "STERN_FINANCE" });

      const result = await parseJson(
        await GET(createRequest(), { params: createParams("kl1234") }),
      );

      expect(result.data.entitledTenants).toEqual(["mc"]);
    });
  });

  describe("non-ITP users", () => {
    it("returns only mc for a Stern business student", async () => {
      mockFetchNYUIdentity.mockResolvedValue({
        reporting_dept_name: "Undergraduate Finance",
        school_abbr: "STERN",
      });

      const result = await parseJson(
        await GET(createRequest(), { params: createParams("kl1234") }),
      );

      expect(result.data.entitledTenants).toEqual(["mc"]);
    });

    it("returns only mc when dept names are null/missing", async () => {
      mockFetchNYUIdentity.mockResolvedValue({
        reporting_dept_name: null,
        dept_name: null,
      });

      const result = await parseJson(
        await GET(createRequest(), { params: createParams("mn5678") }),
      );

      expect(result.data.entitledTenants).toEqual(["mc"]);
    });

    it("returns only mc for a Tandon engineering student", async () => {
      mockFetchNYUIdentity.mockResolvedValue({
        reporting_dept_name: "Computer Science and Engineering",
        school_abbr: "TANDON",
      });

      const result = await parseJson(
        await GET(createRequest(), { params: createParams("op9012") }),
      );

      expect(result.data.entitledTenants).toEqual(["mc"]);
    });
  });

  describe("response structure", () => {
    it("always includes mc as the first entitled tenant", async () => {
      mockFetchNYUIdentity.mockResolvedValue({
        reporting_dept_code: "I_MEDIA_ARTS_UGP",
      });

      const result = await parseJson(
        await GET(createRequest(), { params: createParams("hz3942") }),
      );

      expect(result.data.entitledTenants[0]).toBe("mc");
    });

    it("passes the netId to fetchNYUIdentity", async () => {
      mockFetchNYUIdentity.mockResolvedValue({ reporting_dept_name: "" });

      await GET(createRequest(), { params: createParams("abc123") });

      expect(mockFetchNYUIdentity).toHaveBeenCalledWith("abc123");
    });
  });
});
