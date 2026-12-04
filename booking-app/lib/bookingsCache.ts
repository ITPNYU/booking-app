import { TableNames } from "@/components/src/policy";
import { Booking } from "@/components/src/types";
import { serverFetchAllDataFromCollection } from "@/lib/firebase/server/adminDb";

// ── Bookings cache with request coalescing ──
// When multiple rooms fire concurrent requests, bookings (identical for all rooms)
// are fetched from Firestore only ONCE and shared across all concurrent requests.
const BOOKINGS_CACHE_TTL = 30_000; // 30 seconds

// The calendar grid only matches events to bookings and labels them, so the
// scan reads just these fields. Whole documents made each refresh pull the full
// XState snapshot (context, history, children) of every booking in the tenant,
// which held the single production instance for ~20 seconds per refresh and
// queued every other request behind it.
export const CALENDAR_BOOKING_FIELDS = [
  // matchCalendarEventToBooking
  "calendarEventId",
  "roomId",
  "startDate",
  "endDate",
  // Returned to the grid
  "requestNumber",
  "email",
  "department",
  // getStatusFromXState: the state value in each format it understands.
  // machineId keeps xstateData present on documents that have one, so a
  // snapshot without a value still resolves the way it does on a full read.
  "xstateData.machineId",
  "xstateData.snapshot.value",
  "xstateData.currentState",
  "xstateData.value",
  // getStatusFromXState: legacy fallbacks
  "status",
  "noShowedAt",
  "checkedOutAt",
  "checkedInAt",
  "canceledAt",
  "declinedAt",
  "finalApprovedAt",
  "firstApprovedAt",
  "requestedAt",
] as const;
let bookingsCacheData: {
  data: Booking[];
  timestamp: number;
  tenant: string;
} | null = null;
let bookingsInflightPromise: Promise<Booking[]> | null = null;

/** @internal – exposed only for unit tests to reset module-level cache between runs */
export function _resetBookingsCacheForTesting() {
  bookingsCacheData = null;
  bookingsInflightPromise = null;
}

export async function getCachedBookings(tenant: string): Promise<Booking[]> {
  const now = Date.now();

  // Return cached data if still fresh and for the same tenant
  if (
    bookingsCacheData &&
    bookingsCacheData.tenant === tenant &&
    now - bookingsCacheData.timestamp < BOOKINGS_CACHE_TTL
  ) {
    return bookingsCacheData.data;
  }

  // Coalesce concurrent requests – only the first caller fetches
  if (!bookingsInflightPromise) {
    bookingsInflightPromise = serverFetchAllDataFromCollection<Booking>(
      TableNames.BOOKING,
      [],
      tenant,
      undefined,
      CALENDAR_BOOKING_FIELDS,
    )
      .then((data) => {
        bookingsCacheData = { data, timestamp: Date.now(), tenant };
        bookingsInflightPromise = null;
        return data;
      })
      .catch((err) => {
        bookingsInflightPromise = null;
        throw err;
      });
  }

  return bookingsInflightPromise;
}
