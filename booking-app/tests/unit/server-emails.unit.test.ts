import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/firebase/server/adminDb", () => ({
  serverGetDocumentById: vi.fn(),
}));

import { getEmailBranchTag, getTenantEmailConfig } from "@/components/src/server/emails";
import { serverGetDocumentById } from "@/lib/firebase/server/adminDb";

describe("server/emails", () => {
  it("returns dev prefix when branch is development", () => {
    vi.stubEnv("NEXT_PUBLIC_BRANCH_NAME", "development");

    expect(getEmailBranchTag()).toBe("[DEV] ");
  });

  it("returns staging prefix when branch is staging", () => {
    vi.stubEnv("NEXT_PUBLIC_BRANCH_NAME", "staging");

    expect(getEmailBranchTag()).toBe("[STAGING] ");
  });

  it("returns empty string for other branches", () => {
    vi.stubEnv("NEXT_PUBLIC_BRANCH_NAME", "production");

    expect(getEmailBranchTag()).toBe("");
  });

  it("points a synced dashboard link at the environment sending the email", async () => {
    vi.stubEnv("NEXT_PUBLIC_BASE_URL", "https://staging.example.com/");
    vi.mocked(serverGetDocumentById).mockResolvedValue({
      tenant: { name: "Media Commons" },
      emailNotifications: {
        requestedUser:
          'View your <a href="https://development-dot-flowing-mantis-389917.uc.r.appspot.com/mc/my-bookings">dashboard</a> and read <a href="https://sites.google.com/nyu.edu/370jmediacommons/about/our-policy">policy</a>.',
      },
    });

    const config = await getTenantEmailConfig("mc");

    expect(config.schemaName).toBe("Media Commons");
    expect(config.emailNotifications.requestedUser).toContain(
      'href="https://staging.example.com/mc/my-bookings"',
    );
    expect(config.emailNotifications.requestedUser).not.toContain(
      "development-dot-",
    );
    expect(config.emailNotifications.requestedUser).toContain(
      "https://sites.google.com/nyu.edu/370jmediacommons/about/our-policy",
    );
  });
});
