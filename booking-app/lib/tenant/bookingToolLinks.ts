import { getBookingToolDeployUrl } from "@/components/src/server/ui";

/**
 * Root-relative My Bookings page for the person who submitted a request.
 * `/mc/admin` tells a regular user they do not have permission.
 *
 * The host is intentionally not stored. Tenant schemas are copied between
 * development, staging, and production, and an absolute host from the source
 * environment would keep sending people there.
 */
export const REQUEST_DASHBOARD_PATH = "/mc/my-bookings";

const inAppHref = () =>
  /href=(["'])(?:https:\/\/(?:development-dot-|staging-dot-)?flowing-mantis-389917\.uc\.r\.appspot\.com)?(\/[a-z][a-z0-9-]{0,30}\/(?:my-bookings|admin))\1/gi;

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
  html.replace(
    inAppHref(),
    (_match, quote: string, path: string) => `href=${quote}${path}${quote}`,
  );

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

export const relativizeSchemaBookingLinks = <T>(schema: T): T => {
  if (!schema || typeof schema !== "object") return schema;
  const record = schema as Record<string, unknown>;
  const emails = record.emailNotifications;
  if (!emails || typeof emails !== "object" || Array.isArray(emails)) {
    return schema;
  }

  const nextEmails: Record<string, unknown> = {
    ...(emails as Record<string, unknown>),
  };
  let changed = false;
  for (const [key, value] of Object.entries(nextEmails)) {
    if (typeof value !== "string") continue;
    const next = relativizeBookingToolLinks(value);
    if (next !== value) {
      nextEmails[key] = next;
      changed = true;
    }
  }
  if (!changed) return schema;
  return { ...record, emailNotifications: nextEmails } as T;
};

export const absolutizeEmailNotifications = <T extends Record<string, string>>(
  notifications: T,
  origin?: string,
): T => {
  const next = { ...notifications };
  for (const key of Object.keys(next) as Array<keyof T>) {
    const value = next[key];
    if (typeof value === "string") {
      next[key] = absolutizeBookingToolLinks(value, origin) as T[keyof T];
    }
  }
  return next;
};
