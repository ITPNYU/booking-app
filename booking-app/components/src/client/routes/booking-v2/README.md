# booking-v2

Redesigned screens live here, next to the switch that picks the current or the
new screen per tenant. The tenant schema field `newUi` decides what people see:

- `"off"`: the current UI everywhere. A missing or unknown value reads as `"off"`.
- `"requester"`: the new UI on requester screens only.
- `"all"`: the new UI on requester and staff screens.

A route chooses in one line. Until `v2` is passed, `current` always renders:

```tsx
<UiSwitch surface="requester" current={<BookingForm />} v2={<BookingFormV2 />} />
```

`useUiVersion(surface)` gives `"current"` or `"v2"` to code that is not a whole
screen. `resolveUiVersion(newUi, surface)` is the same rule without React.

Rule: a v2 screen sends exactly the same requests as the screen it replaces
(same API routes, payloads, XState events), so a tenant can switch UIs any time.
