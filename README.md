# ClinicFlow: clinic booking prototype

**Live demo:** [patient page](https://mostafa00zedan.github.io/clinicflow/) · [staff dashboard](https://mostafa00zedan.github.io/clinicflow/staff.html)

An interactive **demo** for a small clinic. It has two pages: a patient booking page and a staff dashboard.
It runs on sample data and keeps everything in the visitor's own browser (`localStorage`).
Plain HTML, CSS and JavaScript: no framework, no build step, no dependencies, and 16 tests for the booking logic.

> **This is not a medical product.** Don't use it for real patient data. It sends no messages and has no backend.

## Quick start

```bash
npm start      # serves the app at http://localhost:4321 (Node 21+, no install needed)
npm test       # runs the booking-logic tests (Node's built-in test runner)
```

- Patient page: `http://localhost:4321/`
- Staff dashboard: `http://localhost:4321/staff.html`

You can also open `index.html` directly from disk.

## Publishing

The app is a static site: just HTML, CSS and JavaScript, with no build step. Upload these files to any static host
(GitHub Pages, Netlify, Cloudflare Pages, Vercel, S3):

```
index.html  staff.html  css/  js/
```

`server.js`, `package.json` and `tests/` are for local development only and don't need uploading.

Before publishing:

- Both pages include `<meta name="robots" content="noindex">`, so a public demo isn't mistaken for a real clinic in search results.
  Remove it only if you want the demo indexed.
- A Content-Security-Policy `<meta>` tag allows only the app's own files and Google Fonts, and sets `connect-src 'none'`.
  The browser itself blocks every network request from the app's code.

## What's inside

| Path | Purpose |
| --- | --- |
| `index.html`, `js/booking.js` | Patient page: hero with "next available" card, 5-step booking, confirmation ticket, manage booking (`#manage/CF-XXXXXX`), help dialog |
| `staff.html`, `js/staff.js` | Staff dashboard: summary, filters, appointment actions, schedule board, demo reminder queue, settings |
| `js/config.js` | **Timezone (`Africa/Cairo`)**, locale and direction, booking window, minimum lead time |
| `js/slots.js` | Slot generation: doctor hours within clinic hours, stepping by service length, no past times, no overlaps |
| `js/store.js` | localStorage store; booking, reschedule and cancel; the demo reminder queue |
| `js/data.js` | Fictional sample clinic. Appointments are generated relative to today |
| `js/ui.js` | Shared UI: icons, badges, toasts, dialogs, countdown, `.ics` calendar file |
| `js/motion.js` | Decorative motion: confetti, count-up numbers, scroll reveal, flip-in reference |
| `js/strings.js`, `js/time.js` | UI strings and `t()` (ready for Arabic); clinic-timezone date helpers |
| `css/styles.css` | Design tokens, components, motion. Uses logical CSS properties so RTL works by switching `dir` |
| `tests/` | Booking-logic tests, run in a sandbox with a fake `localStorage` |

## Product rules the code enforces

- **No double booking.** Every booking or reschedule re-reads storage and re-checks the slot before saving, which also covers two open tabs.
  Pending and confirmed appointments block their time; cancelled ones free it.
- **Booking mode:** automatic confirmation, or staff approval (bookings start as *Pending approval*). Set it in Staff → Settings.
- **Timezone:** "now", "today" and available times all use the clinic timezone, whatever the visitor's device is set to.
- **Minimal data:** name, phone number and a consent timestamp. There are no free-text fields, so no clinical details can be entered.
  Reminder messages and calendar files never include the service name or phone number.
- **Reminder queue:** a simulated outbox, labelled "Not connected". Nothing is ever sent.

## Design notes

- Plum-to-magenta brand gradient, soft lilac neutrals, pill buttons and the Cairo typeface (Latin and Arabic).
  Without a network connection, system fonts are used instead.
- Motion is decorative and short: steps slide in, choices stagger in, the confirmation "prints" with confetti,
  and staff lists and numbers animate on entry. Looping effects pause off-screen,
  and **all motion turns off when the visitor's system asks for reduced motion**.
- Accessibility: native `<dialog>`, real radio inputs behind the custom cards, visible focus rings,
  `aria-live` status updates, and errors shown next to their fields.

## Adding Arabic

1. Add an `ar` dictionary in `js/strings.js`, covering the JS strings plus the `data-i18n` keys used in the HTML.
2. In `js/config.js`, set `LANG: 'ar'`, `DIR: 'rtl'` and `LOCALE: 'ar-EG'`.

---

Built by [Mostafa Zedan](https://github.com/mostafa00zedan).
