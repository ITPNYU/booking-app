/**
 * Plain CommonJS so both the app and `scripts/copyCollection.js` share one
 * pattern. `node scripts/copyCollection.js` cannot import the TypeScript module.
 */

const inAppHref = () =>
  /href=(["'])(?:https:\/\/(?:development-dot-|staging-dot-)?flowing-mantis-389917\.uc\.r\.appspot\.com)?(\/[a-z][a-z0-9-]{0,30}\/(?:my-bookings|admin))\1/gi;

const relativizeBookingToolLinks = (html) =>
  html.replace(
    inAppHref(),
    (_match, quote, path) => `href=${quote}${path}${quote}`,
  );

const relativizeSchemaBookingLinks = (schema) => {
  if (!schema || typeof schema !== "object") return schema;
  const emails = schema.emailNotifications;
  if (!emails || typeof emails !== "object" || Array.isArray(emails)) {
    return schema;
  }

  const nextEmails = { ...emails };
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
  return { ...schema, emailNotifications: nextEmails };
};

module.exports = {
  inAppHref,
  relativizeBookingToolLinks,
  relativizeSchemaBookingLinks,
};
