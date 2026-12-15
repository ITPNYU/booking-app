import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { getApprovalUrl } from "../../app/lib/sendHTMLEmail";
import { DEFAULT_TENANT } from "../../components/src/constants/tenants";
import { ApproverType } from "../../components/src/types";

describe("getApprovalUrl – tenant-aware URL generation", () => {
  const originalBaseUrl = process.env.NEXT_PUBLIC_BASE_URL;
  const originalBranch = process.env.NEXT_PUBLIC_BRANCH_NAME;

  beforeEach(() => {
    process.env.NEXT_PUBLIC_BASE_URL = "https://example.com";
  });

  afterEach(() => {
    if (originalBaseUrl === undefined) {
      delete process.env.NEXT_PUBLIC_BASE_URL;
    } else {
      process.env.NEXT_PUBLIC_BASE_URL = originalBaseUrl;
    }
    if (originalBranch === undefined) {
      delete process.env.NEXT_PUBLIC_BRANCH_NAME;
    } else {
      process.env.NEXT_PUBLIC_BRANCH_NAME = originalBranch;
    }
  });

  it("liaison URL includes tenant prefix when tenant is provided", () => {
    const url = getApprovalUrl("evt-123", ApproverType.LIAISON, "media-commons");
    expect(url).toBe(
      "https://example.com/media-commons/liaison?calendarEventId=evt-123",
    );
  });

  it("final approver URL opens the tenant's approve page", () => {
    const url = getApprovalUrl("evt-123", ApproverType.FINAL_APPROVER, "itp");
    expect(url).toBe(
      "https://example.com/itp/approve?calendarEventId=evt-123",
    );
  });

  it("falls back to DEFAULT_TENANT when tenant is undefined", () => {
    const url = getApprovalUrl("evt-123", ApproverType.LIAISON);
    expect(url).toBe(
      `https://example.com/${DEFAULT_TENANT}/liaison?calendarEventId=evt-123`,
    );
  });

  it("falls back to DEFAULT_TENANT for the final approver when tenant is undefined", () => {
    const url = getApprovalUrl("evt-123", ApproverType.FINAL_APPROVER);
    expect(url).toBe(
      `https://example.com/${DEFAULT_TENANT}/approve?calendarEventId=evt-123`,
    );
  });

  it("defaults to root path when approverType is not recognized", () => {
    const url = getApprovalUrl("evt-123", undefined, "media-commons");
    expect(url).toBe("https://example.com/?calendarEventId=evt-123");
  });

  it("strips a trailing slash so the path is not doubled", () => {
    process.env.NEXT_PUBLIC_BASE_URL = "https://example.com/";
    const url = getApprovalUrl("evt-123", ApproverType.FINAL_APPROVER, "mc");
    expect(url).toBe("https://example.com/mc/approve?calendarEventId=evt-123");
  });

  it("uses the branch deploy URL when no public base URL is set", () => {
    process.env.NEXT_PUBLIC_BASE_URL = "";
    process.env.NEXT_PUBLIC_BRANCH_NAME = "staging";

    const url = getApprovalUrl("evt-123", ApproverType.LIAISON, "mc");
    expect(url).toBe(
      "https://staging-dot-flowing-mantis-389917.uc.r.appspot.com/mc/liaison?calendarEventId=evt-123",
    );
  });
});
