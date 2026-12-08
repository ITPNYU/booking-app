import { getBookingToolDeployUrl } from "@/components/src/server/ui";
import {
  inAppHref,
  relativizeBookingToolLinks as relativizeHtml,
  relativizeSchemaBookingLinks as relativizeSchema,
} from "./bookingToolLinksCore";

/**
 * Root-relative My Bookings page for the person who submitted a request.
 * `/mc/admin` tells a regular user they do not have permission.
 *
 * The host is intentionally not stored. Tenant schemas are copied between
 * development, staging, and production, and an absolute host from the source
 * environment would keep sending people there.
 */
export const REQUEST_DASHBOARD_PATH = "/mc/my-bookings";

/** Host of the deployment that is sending mail. */
export const currentBookingToolOrigin = (): string => {
  const configured = process.env.NEXT_PUBLIC_BASE_URL?.trim();
  if (configured) return configured.replace(/\/$/, "");
  return getBookingToolDeployUrl().replace(/\/$/, "");
};

/**
 * Drop booking-tool hosts from in-app links so schema HTML can be copied
 * between environments. Other links, including mailto and Google Sites, stay
 * as they are.
 */
export const relativizeBookingToolLinks = (html: string): string =>
  relativizeHtml(html);

/** Point in-app links at the environment that is sending the email. */
export const absolutizeBookingToolLinks = (
  html: string,
  origin = currentBookingToolOrigin(),
): string => {
  const base = origin.replace(/\/$/, "");
  return html.replace(
    inAppHref(),
    (_match, quote: string, path: string) =>
      `href=${quote}${base}${path}${quote}`,
  );
};

export const relativizeSchemaBookingLinks = <T>(schema: T): T =>
  relativizeSchema(schema);

/**
 * Rewrite string fields in an email-notification object.
 *
 * The argument is `object`, not `Record<string, string>`. On main the
 * notifications schema is a Zod object with `.loose()`, so its type has an
 * index signature of `unknown` beside the required string fields. That shape
 * is not a `Record<string, string>`, and returning one drops those fields.
 */
export const absolutizeEmailNotifications = <T extends object>(
  notifications: T,
  origin?: string,
): T => {
  const next: Record<string, unknown> = {
    ...(notifications as Record<string, unknown>),
  };
  for (const [key, value] of Object.entries(next)) {
    if (typeof value === "string") {
      next[key] = absolutizeBookingToolLinks(value, origin);
    }
  }
  return next as T;
};

type LooseEmailNotifications = {
  [key: string]: unknown;
  requestedUser: string;
  reassignedPreviousUser: string;
};

type AcceptsLooseEmailNotifications =
  typeof absolutizeEmailNotifications<LooseEmailNotifications> extends (
    notifications: LooseEmailNotifications,
    origin?: string,
  ) => LooseEmailNotifications
    ? true
    : never;

const _acceptsLooseEmailNotifications: AcceptsLooseEmailNotifications = true;
void _acceptsLooseEmailNotifications;
