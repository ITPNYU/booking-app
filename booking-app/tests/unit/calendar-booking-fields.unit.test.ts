import { describe, expect, it } from "vitest";

import getBookingStatus from "@/components/src/client/routes/hooks/getBookingStatus";
import { Booking } from "@/components/src/types";
import { CALENDAR_BOOKING_FIELDS } from "@/lib/bookingsCache";
import {
  buildBookingMatchIndex,
  findBookingForCalendarEvent,
} from "@/lib/utils/matchCalendarEventToBooking";

/**
 * Mirrors a Firestore `select()`: keeps only the listed (dotted) field paths
 * and omits parents whose selected children are all missing.
 */
function project(
  doc: Record<string, any>,
  paths: readonly string[],
): Record<string, any> {
  const out: Record<string, any> = {};
  for (const path of paths) {
    const keys = path.split(".");
    let source: any = doc;
    for (const key of keys) {
      source = source == null ? undefined : source[key];
    }
    if (source === undefined) continue;
    let target = out;
    keys.slice(0, -1).forEach((key) => {
      target[key] ??= {};
      target = target[key];
    });
    target[keys[keys.length - 1]] = source;
  }
  return out;
}

const START = "2026-12-10T23:45:00.000Z";
const END = "2026-12-11T02:00:00.000Z";

// Everything a real booking carries that the calendar grid must not need.
const bulk = {
  title: "Rehearsal",
  description: "x".repeat(200),
  staffingServices: "AUDIO_TECH_A1",
  firstName: "Ada",
  netId: "al123",
};

const snapshotExtras = {
  status: "active",
  context: { servicesRequested: { staff: true }, declineReason: "n/a" },
  historyValue: {},
  children: {},
};

const base = {
  calendarEventId: "event-1",
  roomId: "103",
  startDate: START,
  endDate: END,
  requestNumber: 8190,
  email: "requester@nyu.edu",
  department: "ITP",
  requestedAt: START,
  ...bulk,
};

const withState = (value: unknown, extra: Record<string, unknown> = {}) => ({
  ...base,
  ...extra,
  xstateData: {
    machineId: "MC Booking Request",
    lastTransition: START,
    snapshot: { value, ...snapshotExtras },
  },
});

const bookings: Record<string, Record<string, any>> = {
  requested: withState("Requested"),
  "pre-approved": withState("Pre-approved"),
  approved: withState("Approved"),
  "checked in": withState("Checked In"),
  "checked out": withState("Checked Out"),
  closed: withState("Closed"),
  canceled: withState("Canceled"),
  declined: withState("Declined"),
  "no show": withState("No Show"),
  "services request, pending": withState({
    "Services Request": {
      "Staff Request": "Staff Requested",
      "Equipment Request": "Equipment Approved",
    },
  }),
  "services request, all approved": withState({
    "Services Request": {
      "Staff Request": "Staff Approved",
      "Equipment Request": "Equipment Approved",
    },
  }),
  "service closeout": withState({
    "Service Closeout": { "Staff Closeout": "Staff Closeout Pending" },
  }),
  "service closeout after no show": withState(
    { "Service Closeout": { "Staff Closeout": "Staff Closeout Pending" } },
    { noShowedAt: START },
  ),
  "snapshot without a value": {
    ...base,
    finalApprovedAt: START,
    xstateData: {
      machineId: "MC Booking Request",
      snapshot: { ...snapshotExtras },
    },
  },
  "legacy currentState": {
    ...base,
    xstateData: { currentState: "Approved" },
  },
  "legacy direct value": {
    ...base,
    xstateData: { value: "Declined" },
  },
  "legacy status field": { ...base, status: "APPROVED" },
  "legacy no show": { ...base, noShowedAt: START },
  "legacy checked out": { ...base, checkedOutAt: START },
  "legacy checked in": { ...base, checkedInAt: START },
  "legacy canceled": { ...base, canceledAt: START },
  "legacy declined": { ...base, declinedAt: START },
  "legacy final approved": { ...base, finalApprovedAt: START },
  "legacy first approved": { ...base, firstApprovedAt: START },
  "legacy requested only": { ...base },
  "legacy numeric roomId": { ...base, roomId: 103, finalApprovedAt: START },
};

describe("CALENDAR_BOOKING_FIELDS", () => {
  // The calendar grid reads bookings through a field projection. A field the
  // grid starts reading without being added to the projection would silently
  // change what the grid shows, so compare against the whole document.
  describe.each(Object.entries(bookings))("%s", (_name, full) => {
    const projected = project(full, CALENDAR_BOOKING_FIELDS);

    it("resolves the same status as the whole document", () => {
      expect(getBookingStatus(projected as Booking)).toBe(
        getBookingStatus(full as Booking),
      );
    });

    it("keeps the fields the grid returns", () => {
      expect(projected.requestNumber).toBe(full.requestNumber);
      expect(projected.email).toBe(full.email);
      expect(projected.department).toBe(full.department);
      expect(projected.calendarEventId).toBe(full.calendarEventId);
    });

    it("still matches a guest copy of the event by room and time", () => {
      const index = buildBookingMatchIndex([projected]);
      const guestCopy = {
        id: "guest-copy-id",
        start: { dateTime: START },
        end: { dateTime: END },
      };
      expect(findBookingForCalendarEvent(guestCopy, index, ["103"])).toBe(
        projected,
      );
    });
  });

  it("leaves the XState context and history out of the read", () => {
    const projected = project(bookings.approved, CALENDAR_BOOKING_FIELDS);
    expect(projected.xstateData.snapshot).toEqual({ value: "Approved" });
    expect(projected.title).toBeUndefined();
    expect(projected.description).toBeUndefined();
  });
});
