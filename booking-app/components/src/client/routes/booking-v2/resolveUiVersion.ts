// Decides which UI a screen shows from the tenant's `newUi` flag (#1738).
// Pure, so server code and tests can call it without React.

/** Who the screen is for: the person booking, or staff working on bookings. */
export type UiSurface = "requester" | "staff";

export type UiVersion = "current" | "v2";

/**
 * `"requester"` turns on requester screens only and `"all"` turns on both.
 * `"off"`, a missing flag, and any value this code does not know are the
 * current UI.
 */
export function resolveUiVersion(
  newUi: unknown,
  surface: UiSurface,
): UiVersion {
  if (newUi === "all") return "v2";
  if (newUi === "requester" && surface === "requester") return "v2";
  return "current";
}
