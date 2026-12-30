# E2E audit: readiness for a full UI rebuild

Dec 1, 2026 · @Mumu

The Playwright e2e suite will not survive the UI rebuild, and most of it should not be ported as it is. Of 40 specs, 5 are unaffected, 8 need new selectors only, 22 need their flow rewritten, and 5 are obsolete or unclear. The suite also protects less than its size suggests: nothing in it exercises real server behaviour.

The audit read all 49 files in `booking-app/tests/e2e` (about 16,500 lines), the Playwright config, the CI workflow, and the redesign proposal in `booking-ux-redesign`. Claims marked ✓ were re-checked by hand; CI statistics and selector counts were not. No code was changed.

## What breaks

Thirty-five of the 40 specs need work when the UI is rebuilt, and 22 of those need their flow rewritten, not just new selectors.

| Group | Specs | Why |
| --- | --- | --- |
| Unaffected | 5 | The 3 cron specs, `api-call-budget` and `approve-decline-pages`. They use little or no UI; the call budgets need re-measuring. |
| Selectors only | 8 | Mostly staff-action specs. The row action becomes a button instead of dropdown, option, confirm. |
| Flow rewrite | 22 | Every requester flow. The policy and role pages disappear, services merge into Details, and a Review step is added. |
| Obsolete or unclear | 5 | `services-step` and the edit landing page are removed. The ITP tenant is not in the redesign at all. |

- **Coupling is almost all inline.** About 93% of UI selectors are written in the specs, not in helpers.
- **The staff row action is pasted 26 times in 12 files** ✓. It finds a DataGrid row, opens an MUI Select, then clicks MUI's auto-generated `CheckIcon` test id.
- **One helper carries the booking flows.** `selectTimeSlot` in `helpers/test-utils.ts` uses MUI date-picker classes and drives FullCalendar through React internals. It has 31 call sites.
- **The mock layer is wired into UI code.** Staff specs feed data through a `window.__bookingE2EMocks` hook in `Provider.tsx` ✓ and fetcher overrides in `lib/firebase/firebase.ts`. A rebuilt UI that fetches differently gets no mock data.
- **Some checks will pass without testing anything after the rebuild.** They assert an element is absent, which stays true once the selector stops matching (for example in `itp-admin-ui-visibility`).

## What the suite does not protect today

The suite checks that the current UI sends requests to faked endpoints; it does not check what the server does with them or what a booking submission contains.

- **No real server behaviour.** Every data-changing endpoint is faked with `page.route`, and status changes are simulated by the tests' own handlers. State machine rules, persistence, email and calendar are covered only by unit tests, which this audit did not review.
- **Booking submissions are never checked** ✓. No flow spec asserts on the request body, so a rebuilt form could send wrong data and every test would pass.
- **Surfaces with no e2e at all:** My Bookings, the Modification flow, edit submit (`test.fixme` ✓), all admin Settings pages, Super admin, the equipment cart, and sign-in.
- **Three specs never run in CI** ✓: `services-approve` (commented out since February), `automatic-approval` and `auto-cancel-unapproved`.
- **Several tests cannot fail as written.** The two auto-approval tests assert the same heading for approved and requested, and `toContainText("Approved")` also matches "Pre-Approved" ✓.

## Health

The suite looks green in CI, but retries hide flakiness and a large share of the code is dead or duplicated.

- **Flakiness is hidden by retries.** CI retries 3 times. Six of the last 30 green runs needed a retry, mostly `form-validation`. The e2e check also appears not to be required for merging.
- **Timing hacks.** There are 61 `waitForTimeout` calls ✓. Helpers fill fields only "if visible", which silently skips a step when an element renders late.
- **Dead weight.**
  - Two helper files (1,353 lines) are imported by nothing ✓.
  - Eight specs still carry webpack patching that does nothing under Turbopack.
  - In the 13 large staff specs, about 78% of the lines are setup, much of it copy-pasted.
- **The 1920px viewport hides a real bug.** At 1280px the DataGrid drops the Action column, and the tests cannot see it.

## Redesign risks to settle before writing tests

Three things in the redesign proposal decide how the tests must be rewritten, and none is settled yet.

- **No feature flag or parallel old and new UI is planned.** Slices replace screens in place, so tests break slice by slice: Space & time first, then Details and Review, then My Bookings, then staff views.
- **Possible scope loss.** The prototype does not model bans, request limits, blackout blocking, the ITP tenant, or the email-link approve pages. The report says the blocking rules stay, so the prototype may just be incomplete.
- **Behaviour changes, not only layout.**
  - Continue is always enabled; errors show only after pressing it.
  - Walk-in now requires consent.
  - No-show gains a confirmation dialog.
  - Admins decide services in a side panel instead of the table row.

## Recommendation

Do not port the specs one for one. Before the first slice ships:

1. Delete the dead helpers and the webpack patching.
2. Move the mock feed into one shared fixture at the network level.
3. Put the booking-flow and row-action steps behind a small driver layer, so each slice changes one place.
4. Add payload assertions on submit.
