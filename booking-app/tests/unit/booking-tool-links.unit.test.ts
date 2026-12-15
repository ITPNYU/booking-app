import { afterEach, describe, expect, it, vi } from "vitest";

import {
  absolutizeBookingToolLinks,
  relativizeBookingToolLinks,
  relativizeSchemaBookingLinks,
} from "@/lib/tenant/bookingToolLinks";

const DEV =
  "https://development-dot-flowing-mantis-389917.uc.r.appspot.com";
const STAGING = "https://staging-dot-flowing-mantis-389917.uc.r.appspot.com";
const PRODUCTION = "https://flowing-mantis-389917.uc.r.appspot.com";

describe("booking tool links in synced schema HTML", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("drops development, staging, and production hosts from in-app links", () => {
    for (const host of [DEV, STAGING, PRODUCTION]) {
      const html = `Open <a href="${host}/mc/my-bookings">dashboard</a> or <a href="${host}/itp/admin">admin</a>.`;
      expect(relativizeBookingToolLinks(html)).toBe(
        'Open <a href="/mc/my-bookings">dashboard</a> or <a href="/itp/admin">admin</a>.',
      );
    }
  });

  it("leaves policy, mailto, and already-relative links alone", () => {
    const html =
      'See <a href="/mc/my-bookings">dashboard</a>, <a href="mailto:mediacommons.reservations@nyu.edu">email</a>, and <a href="https://sites.google.com/nyu.edu/370jmediacommons/about/our-policy">policy</a>.';
    expect(relativizeBookingToolLinks(html)).toBe(html);
  });

  it("fills in the sending environment for a relative or foreign host", () => {
    vi.stubEnv("NEXT_PUBLIC_BASE_URL", "https://staging.example.com/");
    const relative = 'Open <a href="/mc/my-bookings">dashboard</a>.';
    const fromDev = `Open <a href="${DEV}/mc/my-bookings">dashboard</a>.`;
    const expected = 'Open <a href="https://staging.example.com/mc/my-bookings">dashboard</a>.';

    expect(absolutizeBookingToolLinks(relative)).toBe(expected);
    expect(absolutizeBookingToolLinks(fromDev)).toBe(expected);
    expect(absolutizeBookingToolLinks(expected)).toBe(expected);
  });

  it("uses the branch deploy URL when no public base URL is set", () => {
    vi.stubEnv("NEXT_PUBLIC_BASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_BRANCH_NAME", "staging");

    expect(absolutizeBookingToolLinks('Go to <a href="/mc/my-bookings">dashboard</a>.')).toBe(
      `Go to <a href="${STAGING}/mc/my-bookings">dashboard</a>.`,
    );
  });

  it("rewrites only email notification links on a schema document", () => {
    const schema = {
      policy: `Read <a href="${DEV}/mc/my-bookings">this</a>.`,
      emailNotifications: {
        requestedUser: `Open <a href="${DEV}/mc/my-bookings">dashboard</a>.`,
        declined: "Sorry.",
      },
    };

    const next = relativizeSchemaBookingLinks(schema);

    expect(next.policy).toBe(schema.policy);
    expect(next.emailNotifications.requestedUser).toBe(
      'Open <a href="/mc/my-bookings">dashboard</a>.',
    );
    expect(next.emailNotifications.declined).toBe("Sorry.");
    expect(schema.emailNotifications.requestedUser).toContain(DEV);
  });
});
