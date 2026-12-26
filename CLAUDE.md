# DeskDusk — project memory

Tagline: **"Desks by day. Classes by dusk."** One shared space in Singapore.
The app is called **DeskDusk** (a brief rename to "Workspace App" was reverted by the user on 2026-12-26 — don't rename it).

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

## Design (golden hour to violet hour, chosen by the user 2026-12-26)
One room whose light changes. Day (companies) = warm peach, coral, soft pink, bright. Dusk (tuition) = deep purple/violet,
calm. `data-side="day|dusk"` (from sideFor() in AppShell) switches every colour; the colours are registered @property
values in src/index.css, so a change crossfades (~0.9s). Earlier rejected looks: glassy "AI slop", concrete/blue.
Don't use: gradient text, emoji, ALL-CAPS labels, rules under headings, one word accented in italic or colour, "→" on buttons.
- Fonts: Bricolage Grotesque (`font-display`: page titles, big figures) + Instrument Sans (everything else).
- Tailwind `slate-*` is the app's neutral scale and flips per side (plum ink on peach / lavender on violet), and so do
  `brand-*` (coral #d9442f / violet #7c55f0) and the status colours. So don't use bg-white/bg-slate-900 for surfaces:
  use `.surface` (white card on a coral shadow by day, frosted violet glass by dusk), `.surface-inset`, `.tile`,
  `bg-[var(--surface)]`. On the hero sky use fixed colours (white button, text-[#2a1640]). `.force-light` keeps the mock
  Stripe checkout light. Hover on filled buttons = hover:brightness-110 (brand-700 is a light text colour at dusk).
- Sky: `<MovingGradient side>` / `<HeroCard>` (src/brand/): @shadergradient/react plus our own react-three-fiber
  sun/moon in the same canvas; changing side tweens the colours and sets the sun as the moon rises. Lazy-loaded with
  Three.js. Only the login panel (cycles day/dusk every 7s) and one hero card per page. Keep three at 0.182.
- Motion: pages ease in once (`.page-enter`, keyed by path in AppShell), `.press` tap feedback, link cards lift on
  hover. prefers-reduced-motion turns it all off (and stills the sky).
- Liquid glass (`.glass-strong` + `useLiquidGlass()`, after liquid-glass-js) on things floating over the page:
  phone header, tab bar, sheets, laptop sidebar, the login sign-in card (over a full-screen sky) and `.glass-sky`
  buttons on hero cards. Sheets portal to <body>, which AppShell gives `data-side`.
- Logo: `<LiquidLogo tint>` (liquid-metal WebGL "D" mark, after liquid-logo) under a liquid-glass lens (useLiquidGlass +
  highlight): coral metal by day, violet by dusk, frosted light "D"
  (colours in MARK, src/brand/mark.ts; the tint eases between sides). Static fallback `StaticMark`. Shapes in
  src/brand/mark.ts; icons from public/logo.svg via `npm run icons` (assets/*.png feed the Android icons).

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
