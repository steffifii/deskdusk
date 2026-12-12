# DeskDusk

**Desks by day. Classes by dusk.** A clickable prototype of a shared-space app for Singapore:
companies book rooms and seats during the day, and tuition centres teach in the evening.

> Prototype only: no real backend, no real payments. All data is mock data stored in your browser.

## Run it

Requires Node.js 20+.

```bash
npm install
npm run dev
```

Then open http://localhost:5173.

To try it on your phone on the same Wi-Fi network, run `npm run dev -- --host` and open the "Network" URL it prints.

## Demo accounts

On the login screen, tap any account. Any password works if you type an email instead.

| Account | Role | Notes |
|---|---|---|
| Ali Rahman | Employee | Acme, reports to Mei |
| Mei Tan | Manager | Acme **and** Beta Co (has a switcher) |
| Raj Kumar | Teacher | Bright Tuition **and** Star Academy (has a switcher) |
| Lina Ong | Teacher | Bright Tuition |
| Zoe Chen | Student | Bright Tuition |
| Grace Ho | Centre admin | Bright Tuition |
| Sam Lee | Platform admin | DeskDusk staff |

**Reset demo data** (at the bottom of the login screen) restores the original data.

Test cards on the mock checkout: `4242 4242 4242 4242` succeeds, and `4000 0000 0000 0002` is declined.

## Project structure

```
src/
  types/        TypeScript mirror of deskdusk_schema.sql (+ api.ts for request/response shapes)
  api/          The fake API layer: async functions returning Promises
    mock/       In-memory DB persisted to localStorage, seed data, booking rules
    hooks.ts    TanStack Query hooks used by the UI
  session/      Logged-in user + active role/company/centre
  components/   App shell (sidebar / bottom tabs), switcher, UI building blocks
  pages/        Screens, grouped by role
  lib/          Money (integer cents -> "S$12.50") and Singapore time helpers
```

To connect a real Spring Boot + PostgreSQL backend later, replace the bodies of the functions in `src/api/*.ts`
with HTTP calls that return the same types. The UI doesn't need to change.

## Status

- **Stage 1 (done):** project setup, types, mock API + seed data, login, role/company/centre switcher,
  full Employee dashboard.
- **Stage 2 (next):** Manager, Teacher, Student, Centre admin and Platform admin dashboards; PWA install;
  Capacitor Android build. Instructions for installing as a PWA and building the APK will be added here.
