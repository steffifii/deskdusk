# DeskDusk — project memory

Tagline: **"Desks by day. Classes by dusk."** One shared space in Singapore.
User-facing name is **"DeskDusk"** (was "Workspace App" from 2026-12-13, renamed back 2026-12-17). Internal ids keep "deskdusk"
(package name, Android app id sg.deskdusk.app, localStorage keys, schema file). Never show "Workspace App" to users.

Full brief: `DeskDusk Build Brief.pdf`. Data model source of truth: `deskdusk_schema.sql`.

## What we're building
A clickable **prototype**. NO real backend, NO real payments, NO real Stripe keys.
Never use Supabase, Firebase or any other hosted backend.

- **Day:** company employees and managers book meeting rooms or seats and buy from the pantry,
  paying from an in-app wallet topped up via (mock) Stripe.
- **Night:** tuition-centre teachers book rooms for classes. Students pay teachers OUTSIDE the app.
  Teachers report class income; DeskDusk takes a revenue share (admin-editable %, starts at 20%).

## Tech stack
- React + TypeScript + Vite, Tailwind CSS (v4, `@tailwindcss/vite`)
- React Router (v7, imported from `react-router`) + TanStack Query (v5)
- PWA (vite-plugin-pwa, manifest, icons in public/, iOS meta tags in index.html) for iPhone "Add to Home Screen"
- Capacitor 9 Android project in android/ (app id sg.deskdusk.app). After web changes: npm run android:sync
- Mobile-first, works well on laptop. Bottom tab bar on mobile, sidebar on laptop. Big tap targets.
- Package manager: **npm**

## Architecture rules
- `src/types/` mirrors the SQL schema exactly, same names in camelCase (`org_memberships.role_id` -> `OrgMembership.roleId`).
  **Don't change the data model without asking the user.** View/DTO types live separately in `src/types/api.ts`.
- `src/api/` is a fake API layer: async functions returning Promises, backed by an in-memory mock DB
  persisted to localStorage (`src/api/mock/`). It must be swappable for a real Spring Boot + PostgreSQL backend
  without rewriting the UI — UI code calls `src/api/*` (usually via the TanStack Query hooks in `src/api/hooks.ts`),
  never the mock DB directly. The "logged-in user" is read from the mock session, like a backend reading a token.
- **Money is always integer cents** (`priceCents`, `balanceCents`...). Display as SGD with `formatCents`:
  `1250` -> `"S$12.50"`. Never use floats for stored money. Percentages are basis points (`shareBps`: 2000 = 20%).
- Times: Asia/Singapore. Timestamps are ISO strings with `+08:00`; a TSTZRANGE is `{ start, end }` (end exclusive).
- `wallet_transactions` is append-only; `wallets.balanceCents` is a cached total updated alongside each txn.

## Roles & login
Roles table: employee `/employee/home`, manager `/manager/home`, teacher `/teacher/home`,
student `/student/home`, centre_admin `/centre/home`; `users.isPlatformAdmin` -> `/admin/home`.
- Login screen with one demo account per role.
- One `org_memberships` row = user + role + org. A user may have several (Mei = manager at Acme AND Beta Co).
  Show a switcher and remember the last one used (`users.lastActiveMembershipId`).
- **Teachers can teach at several tuition centres** (Raj teaches at Bright Tuition AND Star Academy).
  The switcher picks the centre; classes, room bookings, income and revenue share are ALWAYS shown and
  calculated per centre (each class belongs to one centre).

## Business rules (simulated in the mock API)
- No overlapping whole-room bookings; whole-room and seat bookings can't overlap each other.
- A chosen seat can't be double-booked. Free sitting (seat count) can't exceed room capacity.
- Company bookings use day rates; tuition bookings use night rates. Show the price before confirming; pay from wallet.
- Cancellation never refunds automatically: user submits a request + reason; platform admin approves full / partial / rejects.
- Revenue share rule precedence: class > teacher > centre, each with an "effective from" date.
  Changing % only affects income from that date; past settlements keep their snapshotted %.
- Top-ups: mock Stripe Checkout clearly labelled TEST MODE; S$10 / S$20 / S$50 / custom; choose whose wallet
  (own, your manager's for employees, a team member's for managers). Show pending -> success -> new balance.

## Design
Restrained, real-product look (Linear / Stripe / Apple) with a **day and dusk sky** palette (2026-12-17). Inter font,
tight heading letter-spacing, generous white space. No blobs, wave edges or illustrations. Colour tokens: src/index.css.
- Three sides via `data-side` on `.app-shell` (`sideFor()` in AppShell): `day` = company (employee, manager),
  `dusk` = tuition (teacher, student, centre admin), `admin` = platform admin. `brand-*`, `--brand-gradient` and the canvas follow it.
- Day: peach #FF9A62 → coral #FF6B6B → pink #F25C9A, main colour coral, canvas #FFF5F0. Soft and warm, never deep red.
  White text FAILS on coral (2.8:1), so white-text fills use darkened hues #B9541A → #C23D4B → #C92E76; solid day colour #C23D4B.
- Dusk: magenta #C026D3 → violet #7C3AED → indigo #4338CA, main colour violet, canvas #F7F5FF.
- Admin: neutral canvas #FAF9FF; company items in day colours (`bg-day`, `bg-day-soft`), tuition items in dusk (`bg-dusk`).
- Gradients ONLY on: the main button (`Button variant="cta"` / `btn-gloss`, one per screen), active nav pill, avatars
  (`bg-brand-fill`) and the logo (sunset → dusk). Everything else is solid colour and white (wallet cards = `bg-brand-50` tint).
- Login only: "Desks by day." in the day gradient, "Classes by dusk." in the dusk gradient; avatars/glow per person's side.
- Headings #1E1B4B (`slate-900` is remapped to it), body #475569. Errors #B91C1C (`text-error`) + `alert` icon; danger buttons outlined.
- Glass only on the top bar, bottom tab bar (`glass-chrome`) and sheets (`glass-sheet`). Cards: plain white, `ring-1 ring-slate-200`.
- Every text/background pair must meet WCAG AA (check numerically when changing colours).
- Motion (`motion` library, helpers in components/motion.tsx): page fade/slide, staggered login entrance, spring sheets,
  count-up money (`<Money countUp>`), gliding nav pill. Transform + opacity only. `MotionRoot` makes everything instant
  for prefers-reduced-motion; index.css kills CSS transitions too.
- `Sheet` renders in a portal (a blurred ancestor would trap its fixed overlay) and copies data-side.
- Login photos: public/hero-day-1400.jpg and hero-dusk-1400.jpg are resized copies of hero.jpg / hero-dusk.jpg.

## Build stages (user reviews after each stage — don't build ahead)
1. ✅ Project setup, types, mock API + seed data, login, role/company/centre switcher, Employee dashboard.
2. ✅ Manager, teacher, student, centre admin, platform admin dashboards; PWA; Capacitor Android; README.
   Then: managers can pay from "my wallet / company wallet" (bookings + pantry; components/PayFrom.tsx);
   the revenue rule form starts at the centre's current %. Netlify deploy = upload dist/ (public/_redirects).
3. ⏸ Spring Boot + PostgreSQL backend — postponed by the user (2026-12-13). Don't start it until asked.

## Where things live
- One API module per area: src/api/{auth,wallets,rooms,bookings,pantry,manager,teacher,student,centre,admin}.ts
- Shared mock logic: mock/rules.ts (booking rules + pricing), mock/bookingTx.ts (the booking transaction),
  mock/revenue.ts (rule resolution by income date, monthly rows, settlement snapshots), mock/views.ts (joins).
- Employee pages are reused by managers (/manager/*) and teachers (/teacher/*); BookRoomPage has a forClass mode.
- Nav per role: navFor() in components/AppShell.tsx (mobile tab bar shows items without mobile:false, max 5).

## Commands
- `npm install` · `npm run dev` (http://localhost:5173) · `npm run build` · `npm run typecheck`
- `npm test` — Vitest + jsdom UI tests that render the real app and click through it (`src/__tests__/`).
  Test UI flows this way, not just the API functions.
- Session cache: never call `queryClient.clear()` on login/logout — it detaches the `['me']` observer and the
  UI only updates after a refresh. Use `applySession` in `src/session/sessionCache.ts`.
- Demo data lives in localStorage; "Reset demo data" on the login screen restores the seed.
