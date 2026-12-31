# DeskDusk — project memory

Tagline: **"Desks by day. Classes by dusk."** One shared space in Singapore.
The app is called **DeskDusk** (a brief rename to "Workspace App" was reverted by the user on 2026-12-26 — don't rename it).

Full brief: `DeskDusk Build Brief.pdf`. Data model: `deskdusk_schema.sql` (readable copy) and the migrations in
`backend/src/main/resources/db/migration` (what runs). Change both, plus `frontend/src/types/index.ts`; tests compare them.

The web app moved into `frontend/` (user, 2026-12-30). Paths below such as `src/`, `public/`, `android/` and `dist/` are
inside `frontend/`, unless they start with `backend/` or `docs/`. `netlify.toml` stays in the main folder (`base = "frontend"`).

## What we're building
The frontend started as a clickable prototype on mock data. Since 2026-12-30 the user has approved a real backend:
Spring Boot in `backend/`, PostgreSQL (Docker locally, Neon hosted), Stripe in **TEST mode only** (never live keys),
an Oracle Cloud free server (deploy/compose.yaml, Caddy) + Cloudflare Pages. The full plan is `docs/BACKEND_PLAN.md`: read it before backend work.
- Commit locally on the `backend` branch after each stage. **Never push, merge into main or deploy unless the user
  explicitly asks** (Netlify rebuilds when main is pushed and deploys are nearly used up).
- Test each stage yourself and tell the user what you tested, what passed and what you couldn't (user, 2026-12-30).
  Stages 1 to 7 are done: `docs/MORNING_REPORT.md`, `docs/DEPLOY.md`.
- Don't create cloud accounts or spend money; give step-by-step instructions instead.
- No secrets in code or Git: environment variables only, documented in `.env.example`.
- Keep the current UI. Mock mode stays, switchable with `VITE_API_MODE=mock|http`.
- Demo accounts and the demo password exist only in the backend's `demo` profile. Don't use Supabase or Firebase.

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
- `src/api/index.ts` picks the mock (`src/api/*.ts` + `src/api/mock/`, in localStorage) or the server (`src/api/http/`) by
  `VITE_API_MODE`; both have the same functions. `SERVER` (`src/api/mode.ts`) hides screens the mock doesn't have:
  Organisations, People, passwords, add/edit student and class, removing income (functions in `setup`). UI code calls `src/api/*` (usually via the TanStack Query hooks in `src/api/hooks.ts`),
  never the mock DB directly. The "logged-in user" is read from the mock session, like a backend reading a token.
- **Money is always integer cents** (`priceCents`, `balanceCents`...). Display as SGD with `formatCents`:
  `1250` -> `"S$12.50"`. Never use floats for stored money. Percentages are basis points (`shareBps`: 2000 = 20%).
- Times: Asia/Singapore. Timestamps are ISO strings with `+08:00`; a TSTZRANGE is `{ start, end }` (end exclusive).
- `wallet_transactions` is append-only; `wallets.balanceCents` is a cached total updated alongside each txn.

## Roles & login
Roles table: employee `/employee/home`, manager `/manager/home`, teacher `/teacher/home`,
student `/student/home`, centre_admin `/centre/home`; `users.isPlatformAdmin` -> `/admin/home`.
- Login screen with a one-tap button for all 9 demo people (user, 2026-12-30: Siti and Ben too). The list is also in the
  backend's DemoController; the seed is ported in DemoSeed.java. Change both sides together; DemoTest compares them.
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
- Income dated in a month already settled for that class is refused; the message asks the teacher to report it in the
  current month (user, 2026-12-30).
- Top-ups: mock Stripe Checkout clearly labelled TEST MODE; S$10 / S$20 / S$50 / custom; choose whose wallet
  (own, your manager's for employees, a team member's for managers). Show pending -> success -> new balance.

## Design (golden hour to violet hour, chosen by the user 2026-12-26)
The colour follows the ACCOUNT, the same in light and dark (user, 2026-12-31): offices **blue** ("like the Facebook blue": brand-600 #1565D8),
tuition **purple** ("royally professional": #5B2FB0), every admin **orange** (platform admin and centre admin: #B94708).
`data-accent="blue|purple|orange"` from accentFor(ctx) in AppShell; dark mode's page sky takes the colour too (NIGHT in MovingGradient.tsx).
`data-side="day|dusk"` (from sideFor() in AppShell) picks the side; colours are registered @property values in
src/index.css, so a change crossfades. Rejected looks: glassy "AI slop" (round 1), concrete/blue, opaque white cards.
Don't use: gradient text, emoji, ALL-CAPS labels, rules under headings, one word accented in italic or colour, "→" on buttons.
- The whole app sits on the sky: AppShell (and the login and choose pages) render one fixed `<MovingGradient side>`
  (src/brand/: @shadergradient/react + our own react-three-fiber sun/moon, drawn with a custom shader because Three's
  sprite shader was noisy on iPhone). Keep three at 0.182. Reduced motion stills it.
- In the app the sky is `calm` (slower, softer, no sun/moon). The hero card has its own sky: by day the account's sky (no sun,
  so no glare); in dark mode the night sky with the moon on the right (`moonRight`, bigger, clear of the balance). Day (user, 2026-12-26: "brown is ugly, keep it white based")
  = a white veil over it, frosted white glass cards, plum ink; the day hero card carries the colour with its own vivid
  sky. Dusk = a dark veil, violet glass, white text. Never a dark wash by day.
- After login (user, 2026-12-26: "more professional"): near-white wash, white cards with a hairline edge and a short
  neutral shadow by day, smaller page titles, rounded-xl buttons on the hero, quiet outlined step numbers.
  Light mode is white based (user, 2026-12-26): neutral slate greys, a near-opaque white veil, white glass; the accent
  only on actions, links, icons, active nav and the hero card. Don't bring back peach-tinted greys or fills. Not pure white either ("glaring") or pink:
  a neutral moving gradient, not a flat grey (user: "too solid"; "let the gradient be a neutral colour"): the `pearl` shadergradient sky (silver #a9b1bd, white, greige #cbbfb3; faster drift) under a thin veil (#f7f6f6/.3). EVERY component after login is liquid glass
  (user, 2026-12-26), light mode too: translucent white, blur, bright rim, top highlight (`.surface`/`.tile`, inputs,
  `.glass-item` for the sidebar's options, account, profile and log out; `.glass-side` for the sidebar itself). The laptop sidebar is a dark graphite panel in BOTH modes (user, 2026-12-26: "darker", "not enough
  contrast"): the aside has `sky-theme side-dark` + `data-side="dusk"` so its contents use the white-text styles (day rules exclude
  `.side-dark`). The sidebar is `.side-drift` (index.css): the account's colour in three
  shades drifting slowly (24 s, plain CSS). Its lightest shade must keep white text at 4.5:1. No sun or moon in it (user, 2026-12-31: only the login page
  has them). The wallet card (`<HeroCard gold>`, `.gold-card`) is a STILL gold gradient with dark ink for every account, and a soft light sweeps across it
  on arrival and every 6.5 s. Both animations are off with reduced motion. The student's next-class card keeps the dark moving purple.
- `.sky-theme` (on the AppShell root and <body>, for portalled sheets) makes `.surface`/`.tile` liquid glass (blur, rim,
  a light that follows the mouse via --mx/--my); at dusk it also remaps slate-*/brand-*/status colours for white text.
  Primary buttons at dusk are solid white (`--btn`/`--btn-ink`). `.force-light` keeps the mock Stripe checkout light.
  Don't add bg-white/bg-slate-900 surfaces; use the classes. Elements with their own data-side inside the shell also
  need `sky-theme` (see ContextList).
- Liquid glass (useLiquidGlass, after liquid-glass-js, refraction on Chromium only): floating sidebar, phone header and
  tab bar, sheets, `<HeroCard>` (`.glass-hero`), login card and panes (`.on-sky`, `.glass-pane`), `.glass-sky` buttons,
  and `NavLens`: the glass lens that slides (with overshoot) to the current tab / sidebar item.
- Phone side menu (user, 2027-01-01; components/PhoneMenu.tsx, below 1024 px): menu button in the phone header, all of navFor(), frosted panel in
  the sidebar's colours (still gradient); only the panel is blurred, the page behind is dimmed and `inert`. Open = `location.state.menu`, so Back closes
  it first. Android's Back button (user, 2027-01-01; lib/androidBack.tsx, called from MainActivity.java): closes the menu or a sheet, else the previous
  page; on Home and the login page it closes the app. It keeps its own page list, cleared when the account or role changes. New overlays: `useBackCloses`.
- Icons: Phosphor duotone (user, 2026-12-26), shapes copied into components/icons.tsx (MIT, credited there and in the
  README); small symbols (plus, minus, check, x, arrows, carets) without the tint. No icon dependency.
- Reduced transparency (user, 2027-01-01): the block with that name in index.css makes every glass surface solid. New glass must work with it.
- Fonts: Bricolage Grotesque (`font-display`: titles, big figures) + Instrument Sans (everything else).
- Motion: pages ease in once (`.page-enter`, keyed by path), press feedback, sliding nav lens, pointer light.
- Phone tab bar (user, 2027-01-01; components/tabBarMotion.tsx): it bends to 0.96 around the tap and springs back, its highlight stretches towards the
  new tab (transform only), plus a light haptic in the Android app (lib/haptics.ts). The sidebar keeps `NavLens`. Reduced motion: a fade.
- Wordmark: the logo is the first letter, followed by "eskDusk" on the same bottom line (`.wordmark-rest`, logo
  nudged down 3px; screen readers get "DeskDusk"). Light/dark switch top right (`ModeToggle`, src/components/theme.tsx):
  defaults to the account side, remembered in localStorage `deskdusk.mode`; `useSide()` gives the shown side.
  No pink at night, no pale whitish blue by day.
- Logo: `<LiquidLogo tint>` (polished-metal WebGL shader in liquidLogoShader.ts: smooth top-to-bottom metal, a slightly deeper
  engraved edge along the D, a quick eased glint every 3 s (user wanted a "fast metallic gloss"), the mask's own anti-aliased edge; no swirls, grain or horizon bands: the
  user found those "glittery" and "not clean") with a plain glass rim (no refraction, it warped the D): blue by day, violet by
  dusk, with a swashed script "D" traced from Parisienne (OFL) in src/brand/mark.ts (GLYPH_PATH + GLYPH_STROKE).
  Favicon/app icons: the tile all blue (user, 2026-12-30: "the same logo in blue" in the browser tab) (public/favicon.svg, public/logo.svg -> `npm run icons`).

## Build stages (user reviews after each stage — don't build ahead)
1. ✅ Project setup, types, mock API + seed data, login, role/company/centre switcher, Employee dashboard.
2. ✅ Manager, teacher, student, centre admin, platform admin dashboards; PWA; Capacitor Android; README.
   Then: managers can pay from "my wallet / company wallet" (bookings + pantry; components/PayFrom.tsx);
   the revenue rule form starts at the centre's current %. Netlify deploy = upload dist/ (public/_redirects).
3. ✅ Spring Boot + PostgreSQL backend on the `backend` branch, not merged or deployed. Status: `docs/BACKEND_PLAN.md`.

## Where things live
- One API module per area: src/api/{auth,wallets,rooms,bookings,pantry,manager,teacher,student,centre,admin}.ts
- Shared mock logic: mock/rules.ts (booking rules + pricing), mock/bookingTx.ts (the booking transaction),
  mock/revenue.ts (rule resolution by income date, monthly rows, settlement snapshots), mock/views.ts (joins).
- Employee pages are reused by managers (/manager/*) and teachers (/teacher/*); BookRoomPage has a forClass mode.
- Nav per role: navFor() in components/AppShell.tsx (mobile tab bar shows items without mobile:false, max 5).

## Commands
Run `npm` commands in `frontend/`.
- `npm install` · `npm run dev` (http://localhost:5173) · `npm run build` · `npm run typecheck`
- `npm test` — Vitest + jsdom UI tests that render the real app and click through it (`src/__tests__/`).
  Test UI flows this way, not just the API functions.
- Session cache: never call `queryClient.clear()` on login/logout — it detaches the `['me']` observer and the
  UI only updates after a refresh. Use `applySession` in `src/session/sessionCache.ts`.
- With the server: `$env:VITE_API_MODE='http'; npm run dev` (PowerShell). `LIVE_SERVER=1 npx vitest run liveServer` compares it with the mock.
- Backend (run in `backend/`): `./mvnw test`; `./mvnw spring-boot:test-run` starts it with a temporary database, no Docker.
- Demo data lives in localStorage; "Reset demo data" on the login screen restores the seed.
