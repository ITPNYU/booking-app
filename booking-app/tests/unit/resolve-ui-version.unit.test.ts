import { describe, expect, it } from "vitest";
import { resolveUiVersion } from "../../components/src/client/routes/booking-v2/resolveUiVersion";

describe("resolveUiVersion", () => {
  it.each([
    ["off", "requester", "current"],
    ["off", "staff", "current"],
    ["requester", "requester", "v2"],
    ["requester", "staff", "current"],
    ["all", "requester", "v2"],
    ["all", "staff", "v2"],
  ] as const)(
    "newUi %s on the %s surface is %s",
    (newUi, surface, expected) => {
      expect(resolveUiVersion(newUi, surface)).toBe(expected);
    },
  );

  it.each([
    ["a missing flag", undefined],
    ["null", null],
    ["an empty string", ""],
    ["an unknown value", "staff"],
    ["different casing", "ALL"],
    ["a boolean", true],
    ["a number", 1],
    ["an object", { requester: true }],
  ])("falls back to current for %s", (_label, newUi) => {
    expect(resolveUiVersion(newUi, "requester")).toBe("current");
    expect(resolveUiVersion(newUi, "staff")).toBe("current");
  });
});
