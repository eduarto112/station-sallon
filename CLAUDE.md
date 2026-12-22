# Station Sallon

A calendar PWA for one barber, used on one iPhone. All data stays on the device. No server, no login, no backup.

## Stack

- React + TypeScript + Vite, `vite-plugin-pwa` (offline + install)
- IndexedDB through Dexie
- Vitest + Testing Library + `fake-indexeddb`
- Hosted on GitHub Pages (static, HTTPS). Vite `base` must be relative (`./`) so it works under a repo sub-path.

## Commands

- `npm run dev` — dev server
- `npm test` — run all tests once
- `npm run build` — type-check and build to `dist/`

## Product rules (agreed with the owner — do not change without asking)

- **Language:** all interface text is Albanian, kept in one file (`src/texts.ts`). The one exception is the notification text, which starts with the English word `Next:`.
- **Slots:** 30 minutes each, 08:00 to 24:00 (first slot 08:00, last slot 23:30 — 32 slots), all 7 days, 24-hour format, week starts Monday.
- **Appointment:** a customer name on one date + one slot. Nothing else (no phone, note, service, price, length). A longer job is several appointments, one per slot.
- **Slot count on booking:** the booking sheet (not the edit sheet) has a number field `Numri i orareve`, default 1, minimum 1, maximum = the slots left from the selected one until 24:00. Saving with N books N consecutive slots, starting at the selected one, each as its own appointment with the same name. All or nothing: if any of those slots is taken, nothing is booked and `Ky orar është i zënë.` is shown. Afterwards each slot is renamed or deleted on its own.
- **No double booking:** one appointment per slot; a second booking for the same slot is refused.
- **Main view:** the day view is the home screen: the list of slots. Tap an empty slot to book; tap a booked slot to change the name or delete (with confirmation). No moving, no drag and drop. A week strip on top jumps between days; arrows/swipe change the day. No month grid.
- **Week strip:** 7 day buttons starting at today (agreed with the owner; it is not a Monday-to-Sunday row). Beyond those, it shows the 7-day block that holds the selected day, blocks counted from today.
- **Past:** the earliest day you can open is today. A slot is *finished* when its 30 minutes are over (the 10:00 slot at 10:30; 23:30 at midnight). Today's finished slots stay visible, dimmed, and are locked: no booking, rename or delete. A slot that is still running can be booked and edited (a walk-in at 10:05 goes in the 10:00 slot). When the app opens, every appointment dated before today is deleted.
- **Customer names:** remembered in their own list; they stay after their appointments are deleted. Autocomplete starts at 3 typed letters, matches the start of any word in the name, ignores capitals and accents (ë = e, ç = c), shows at most 5 suggestions.
- **Notification:** when the app opens and after each change, it posts one notification that replaces the previous one (fixed `tag`), so Notification Center holds at most one.
  - Before 20:00: the next appointment still to come today. If none: no notification (and the old one is closed).
  - From 20:00: the next appointment still to come today; if none is left, the first one of tomorrow.
  - Text: `Next: Eduarto, 14:30`, or `Next: Eduarto, nesër 09:00` for tomorrow.
  - "Still to come" means the slot has not started yet.
  - Works on iPhone only after Add to Home Screen + permission. Must go through `ServiceWorkerRegistration.showNotification`. Real-device test is done by the owner.
- **Icon badge:** updated together with the notification (and every minute while open): the number of today's appointments that have not started; no badge at 0. One customer on consecutive slots counts once, by the first slot. Goes through `navigator.setAppBadge` in the notifier adapter.
- **Storage:** `src/main.tsx` requests persistent storage (`navigator.storage.persist()`) at start, so iOS does not evict the data under storage pressure. No backup or export (the owner declined it twice).
- **Name and look:** app name `Station Sallon`, short name `Station`, scissors icon, dark theme, phone-first layout.

## Code layout

- `src/schedule/` — pure functions, no I/O: slot list, next-appointment rule, notification text, name matching. Takes `now` as an argument; never reads the clock.
- `src/book/` — the appointment book: the only module that touches Dexie. Book, rename, delete, list a day, purge past days, suggest names.
- `src/notify/` — thin adapter over the service worker notification API.
- `src/ui/` — React components. They talk to the book and the notifier through props/context, so tests can pass fakes for the clock and the notifier.
- `src/texts.ts` — every Albanian string.

## Testing (TDD, red → green, one vertical slice at a time)

Tests go only at these seams:

1. **Schedule** — call the pure functions with literal inputs and literal expected values.
2. **Appointment book** — through its public functions, against `fake-indexeddb`. Never query Dexie tables directly in a test.
3. **App UI** — render `<App>` with Testing Library, a fake clock and a fake notifier; act as the user does (tap, type) and assert on what is on screen and on what the fake notifier received.

Not covered by tests: the real service worker, real notifications, install on iOS. Those are checked by hand.

Rules: failing test first, then the least code that passes it. No test of private functions, no mocks of our own modules. Expected values are literals, never recomputed with the code's own logic.

## Dates

Dates are local-time strings `YYYY-MM-DD`; slots are `HH:MM` strings. Never use `toISOString()` for a date (it converts to UTC and shifts the day).
