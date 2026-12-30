import { expect, Page, Request } from "@playwright/test";
import fs from "fs";
import path from "path";

/**
 * Checks what a booking form actually sends on submit.
 *
 * Each form context (book, walk-in, VIP, edit, modification) has a recorded
 * request body in tests/e2e/submit-payloads/<name>.json. A flow spec captures
 * its submit request and compares it with that file, so a form that sends
 * different data fails even when the confirmation page still renders.
 *
 * The files are the contract for the UI rebuild: a redesigned form driven
 * with the same inputs must produce the same file.
 *
 * To re-record after an intended change to what a form sends:
 *   UPDATE_SUBMIT_PAYLOADS=1 npx playwright test <spec>
 */

const PAYLOAD_DIR = path.join(__dirname, "..", "submit-payloads");

type Method = "POST" | "PUT";

/** Resolves with the submit request. Call before clicking Submit. */
export function waitForSubmit(
  page: Page,
  endpoint: string,
  method: Method = "POST",
): Promise<Request> {
  return page.waitForRequest(
    (request) =>
      request.method() === method &&
      new URL(request.url()).pathname === endpoint,
  );
}

const ISO_DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})?$/;

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * Dates in a submit depend on the day and timezone the test runs in. Replace
 * each with the day offset from today and the local wall-clock time, e.g.
 * "@+1d 10:00", which is the same on every machine.
 */
function relativeDate(value: string, now: Date): string {
  const date = new Date(value);
  const startOfDay = (d: Date) =>
    new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((startOfDay(date) - startOfDay(now)) / 86_400_000);
  const sign = days >= 0 ? "+" : "-";
  return `@${sign}${Math.abs(days)}d ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function normalizeSubmitPayload(
  value: unknown,
  now: Date = new Date(),
): unknown {
  if (typeof value === "string") {
    return ISO_DATE_TIME.test(value) ? relativeDate(value, now) : value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => normalizeSubmitPayload(item, now));
  }
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, item]) => [key, normalizeSubmitPayload(item, now)]),
    );
  }
  return value;
}

/**
 * FullCalendar puts its own `view` and `jsEvent` objects on the selection it
 * hands the form, and they ride along in the request. No server code reads
 * them, and they describe the calendar widget, not the booking, so they are
 * left out of the comparison.
 */
function withoutCalendarInternals(body: any) {
  if (!body?.bookingCalendarInfo) return body;
  const { view, jsEvent, ...selection } = body.bookingCalendarInfo;
  return { ...body, bookingCalendarInfo: selection };
}

/**
 * Compares the request body with the recorded payload for this form context.
 */
export function expectSubmitPayload(name: string, request: Request) {
  const file = path.join(PAYLOAD_DIR, `${name}.json`);
  const actual = normalizeSubmitPayload(
    withoutCalendarInternals(request.postDataJSON()),
  );

  if (process.env.UPDATE_SUBMIT_PAYLOADS) {
    fs.mkdirSync(PAYLOAD_DIR, { recursive: true });
    fs.writeFileSync(file, `${JSON.stringify(actual, null, 2)}\n`);
    return;
  }

  expect(
    fs.existsSync(file),
    `No recorded payload at ${file}. Record it with UPDATE_SUBMIT_PAYLOADS=1.`,
  ).toBe(true);
  expect(actual).toEqual(JSON.parse(fs.readFileSync(file, "utf8")));
}
