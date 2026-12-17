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
Clean, modern, friendly **liquid glass** in **sky blue** (2026-12-17). No pink or purple anywhere.
- Main: sky #38BDF8 → #0EA5E9 (`bg-brand-gradient`). White text FAILS on sky (2.1 / 2.8:1): sky fills use `text-on-brand`
  (navy on the company side, white on the tuition side). Deep sky #0369A1 (`brand-700` / `deep-sky`) for text and links.
- Company side `data-side="day"` = sky; tuition side `data-side="dusk"` = deep evening blue #1E3A8A with sky highlights.
- Accent: scarlet #E11D2A (`accent`, `btn-gloss` primary buttons, active-nav marker, key badges) — sparingly.
- Errors: darker red #B91C1C (`text-error`) with the `alert` icon, so they never look like the accent. Danger buttons are outlined.
- Canvas: cloud white #F8FBFF with faint sky/white blobs (body::before/::after in index.css; slow drift, off for reduced motion).
- Surfaces: `glass` (cards), `glass-chrome` (top bar, tab bar, sidebar), `glass-sheet` (sheets); edge =
  `ring-1 ring-sky-200/70 shadow-glass inset-shadow-glass`. Solid fallback when backdrop-filter is unsupported.
- Login: full-bleed sky panel (#0284C7 → #0369A1 → #1E3A8A, kept dark enough for white text) with a wave edge.
- Every text/background pair must meet WCAG AA; never #38BDF8 for text on white.
- `Sheet` renders in a portal (a blurred ancestor would trap its fixed overlay) and copies data-side.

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
