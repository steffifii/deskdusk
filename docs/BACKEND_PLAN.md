# DeskDusk backend plan

Approved by the user on 2026-12-30. Work happens on the `backend` branch.

## Working rules

- Commit locally after each stage. Never push, merge into main or deploy unless the user explicitly asks.
- Stop after each stage for review, with instructions for testing it. (2026-12-30: the user asked for stages 4 to 7 to be
  done without stopping, with a summary in `docs/MORNING_REPORT.md`.)
- Stripe test mode only. No cloud accounts, deployments or spending without asking.
- Keep the current UI and design. Don't change the data model without asking.

## Status

| Stage | What | Status |
|---|---|---|
| 0 | Commit design work, branch, project notes | Done |
| 1 | Backend skeleton and database | Done |
| 2 | Login, roles, accounts, demo data | Done |
| 3 | Wallets, rooms, bookings, pantry, cancellations | Done |
| 4 | Stripe top-ups | Done, except trying it with the user's own Stripe test keys |
| 5 | Tuition, manager and admin features | Done |
| 6 | Connect the frontend | Done |
| 7 | Deployment setup, backups, guides | Done (`docs/DEPLOY.md`). Nothing is deployed; the Dockerfiles and the APK haven't been built yet |

## Decisions

1. Design work committed first, on its own.
2. Everything on the `backend` branch.
3. Demo password `demo1234`, stored hashed, in the `demo` profile only. One-tap demo login stays.
4. Stripe's hosted Checkout page.
5. Mock mode stays, switchable.
6. A second migration makes the database refuse edits and deletes on `wallet_transactions`.
7. Setup screens are added so the app can be used without demo data (see "Accounts without demo data").
8. The platform admin creates password links and passes them on by hand. No email service for now.
9. All 14 findings of the schema review are included (below).
10. Income dated in a settled month is refused (below).
11. All 9 demo people have a one-tap button and the password `demo1234` (2026-12-30).

## Rules from the schema review (2026-12-30)

### Settled months are final

A teacher can't report income dated in a month that is already settled **for that class**. Otherwise it would be
saved but never charged. The server refuses it with status 409, code `month_settled`, and this message:

> Nov 2026 is already settled for this class. Please report this payment in the current month, using today's date.

- The check runs in the same transaction as saving the income, and locks the class row. Creating settlements
  locks the same row, so income can't slip in while a month is being settled.
- Accepted trade-off: for late reports, the recorded date is the day it was reported, not the day it was paid.
- Voiding an entry in a settled month is refused too, because the settlement was calculated from it.
- The mock already behaves this way (`reportIncome` in `src/api/teacher.ts`).

### Enforced by the database (stage 1)

- Each top-up is credited once; each booking and order is paid once and refunded once.
- Whole-room and seat bookings can't overlap. Booking times can't be empty or endless.
- Money in is positive and money out is negative. A paid top-up must have its ledger row.
- An employee's manager must be in the same company.
- One open or approved refund request per booking, never above what was requested.
- No two revenue rules for the same target on the same day.
- One student record per login at each centre.
- Ledger and audit rows can't be edited or deleted.

### Enforced by the server (later stages)

- **A class keeps its teacher and centre** once it has sessions or income. To change teacher, create a new class.
  (Stage 5)
- Switching a class off must not hide its past income from the teacher or centre. (Stage 5)
- A wrong income entry is voided (`voided_at`, `voided_by_user_id`), never edited. Voided rows don't count.
  (Stage 5)
- `students.is_active` is switched off when a student leaves. (Stage 5)
- Every change to prices, stock, rooms, roles, revenue rules and settlements, and every password link created,
  writes an `audit_log` row in the same transaction. Never passwords or link tokens. (Stages 2, 3 and 5)
- Bookings and pantry orders accept a `client_request_id`. Repeating one returns the first result instead of
  charging again (stage 3); the app sends it (stage 6).
- Password links are tied to the current email as well as the current password hash, so changing the email cancels
  old links. (Stage 2)
- Roles, classes and enrolments must belong to the right kind of organisation and the right centre. (Stage 5)
- Ledger lists are ordered by `seq`, not by time. (Stage 3)

## Main technical choices

- Java 21, Maven wrapper, latest stable Spring Boot, plain SQL through Spring JDBC (time ranges, row locks and
  exclusion constraints are simpler than with JPA).
- Money is whole cents in a `long`. Percentages are basis points. Times go out as `+08:00`.
- Login token: signed JWT in the `Authorization` header, valid 8 hours. Roles are read from the database on
  every request. The token also carries a fingerprint of the password hash, so changing or resetting a
  password ends every existing login at once. No `token_version` or `password_changed_at` column is needed: BCrypt
  salts every hash, so even resetting to the same password changes the fingerprint. (Asked 2026-12-30; tested in
  `AccountsTest`.)
- Logging out means the app forgets its token. The server keeps no list of logins, so a copied token works until it
  expires (8 hours) or the password changes.
- After 5 wrong passwords in a row, an account has to wait: 30 seconds, doubling up to 15 minutes. Kept in memory,
  so it is per running server.
- Errors: `{ "message", "code", "status" }`, with the mock's codes and messages.
- Lock order is always room, booking, then wallet; for the pantry, items (by id), then wallet.
- Changing rooms, prices and stock is an admin feature, so it comes in stage 5. Stage 3 audits refund decisions.

## Accounts without demo data

With the `demo` profile off, the database starts with the five roles and nothing else. There are no demo users,
no demo password, no one-tap login and no reset endpoint.

### First admin

A one-off command, run by the owner on their own computer against the chosen database:

    ./mvnw spring-boot:run -Dspring-boot.run.arguments="admin create"

It asks for name, email and password in the terminal (the password isn't shown), saves the BCrypt hash, creates
the admin's wallet and exits. No default password exists and nothing secret is put in settings or logs.
It isn't reachable over the internet. The same tool has `admin reset-password` for an admin who is locked out.

### Real users

No public sign-up. The platform admin:

1. creates the company or tuition centre (its wallet is created with it);
2. adds a person: name, email, role, organisation, and manager for employees;
3. gets a one-time "set your password" link to send to that person.

If the email already has an account, the person only gets the extra role, so one login can cover several centres.
Removing someone sets their membership inactive; their history stays.

### Password links and resets

- `password_hash` is empty until the person opens the link and chooses a password (at least 10 characters).
- Invitation links last 72 hours, reset links 1 hour.
- A link is a signed token tied to the current password hash and email, so it stops working as soon as it is used.
  No new table is needed.
- The token sits after `#` in the address, so it never reaches server logs.
- Forgotten password: the person asks the platform admin, who creates a reset link. There is no email service
  yet; self-service "Forgot password?" can be added later with one.
- Logged-in users can change their password by giving the current one.
- Resetting a password logs that person out everywhere. Changing it does too, except on the device they change it on.

### Gap found in the current app

Companies, centres, users, memberships, students, classes and enrolments are only created by the demo seed. No
screen creates them. Without demo data the admin could log in but nobody could use the app. So (decision 7):

- **Stage 5** adds admin endpoints for organisations and people, and centre-admin endpoints for students,
  classes and enrolments.
- **Stage 6** adds screens in the existing design: "Organisations" and "People" for the platform admin;
  add/edit student and class for the centre admin; "Set password" and "Change password" pages.

The tables already exist, so this needs no data model change.

### Safeguards around the demo profile

- Seeding only happens in an empty database.
- "Reset demo data" refuses to run if any user has an email outside the demo `.test` addresses, so turning the
  demo profile on by mistake can't wipe real data.
- The reset rebuilds the schema through Flyway, because decision 6 blocks deleting ledger rows.

## Backup and restore

Three situations, three tools:

| Problem | Tool | Data lost |
|---|---|---|
| Recent mistake or bad release | Neon point-in-time restore | Close to none, inside Neon's history window |
| Neon project or account lost, or the mistake is older | Daily `pg_dump` file kept outside Neon | Up to one day |
| Local Docker database | The same scripts, or just reseed | Not important |

### Neon

- Free plan: up to 6 hours of history (capped at 1 GB of changes) and one manual snapshot. Enough for the demo.
- Before real customers: the Launch plan allows up to 7 days (the default is 1 day, so it must be raised) and
  scheduled snapshots. It costs money, so it is the user's decision.

### Daily copy outside Neon

- `scripts/db-backup.sh` runs `pg_dump` (custom format) over Neon's direct, not pooled, connection, and checks that
  the file can be read.
- Stage 7 documents a daily Cloud Run job writing to a private Google Cloud Storage bucket in Singapore, keeping
  30 days, with an alert if a run fails. The user sets it up. Expected cost at this size: cents a month.
- Until then the script can be run by hand.
- Backups contain personal data: never in Git, and never in a public place.

### Restoring

1. Stop the API, so nothing is written during the restore.
2. Restore into a **new** Neon branch or database. Never overwrite the damaged one.
3. Run `scripts/db-verify.sh`: migrations are complete, every wallet balance equals its ledger total, no overlapping
   bookings, and row counts look right.
4. Reconcile Stripe (below).
5. Point `DATABASE_URL` at the restored database, start the API, and keep the old database until all is well.

### Payments made after the restore point

A restored database can miss top-ups that Stripe already charged. A `topups reconcile` command lists paid
Checkout sessions since a given time and credits only the missing ones, using the same code and never-credit-twice
checks as the webhook. Each Checkout session therefore stores the top-up id, wallet id and payer id as metadata, so
a lost top-up row can be rebuilt. (Resending events from Stripe alone isn't enough: the row may be gone, and
resending is time-limited.) Bookings and pantry orders made in the gap can't be recovered this way.

### Proof it works

An automated test dumps a seeded database, restores it elsewhere and runs the verify checks. After launch, do a
real practice restore every three months.

The app is in `frontend/` since 2026-12-30: paths such as `src/api/` in this plan are inside it.

## Stages

### Stage 1: skeleton and database

- `/backend` Spring Boot project, `GET /api/health`.
- `V1__schema.sql` = the reviewed schema. `V2` = the append-only rule on `wallet_transactions` and `audit_log`.
  `deskdusk_schema.sql` stays as the readable copy; a test checks it builds the same database.
- `docker-compose.yml` with PostgreSQL 17 and `backend/.env.example`. Settings come from environment variables, so
  no `local` profile is needed. The `demo` profile arrives in stage 2 and frontend settings in stage 6.
- `spring-boot:test-run` starts the server with a temporary database, without Docker.
- A frontend test loads the mock's demo data into the real schema, on several dates.
- Tests on a real embedded PostgreSQL, without Docker.
- Tests: migrations run on an empty database; double bookings are refused by the database; ledger rows can't be
  edited or deleted; health check.

### Stage 2: login, roles, accounts, demo data

- Login, logout, `/api/me`, role/company/centre switcher, BCrypt, slowed-down failed logins.
- Server-side permission checks: logged in, member of this organisation in this role, platform admin.
- `admin create` and `admin reset-password` commands; password links; change password.
- Demo seed (a port of `seed.ts`), one-tap login and reset, `demo` profile only. Seeded money goes through the
  real ledger code.
- Tests: good and bad logins, expired and forged tokens, links that are used, expired or altered, logins ending
  after a password change, demo endpoints missing without the profile, reset refused when real users exist.

### Stage 3: wallets, rooms, bookings, pantry, cancellations

- One ledger service is the only code that moves money.
- Booking transaction: lock the room, check every rule, price it, pay, save.
- Cancellation requests; the admin approves in full, in part, or rejects.
- Pantry orders with stock locks and saved prices.
- Tests: every rule; simultaneous bookings of one seat; simultaneous payments from one wallet; the last pantry
  item; refunds; permissions; ledger total always equals the balance.

### Stage 4: Stripe top-ups

- Checkout sessions in SGD, S$5 to S$1,000. The server refuses to start with a live key.
- The webhook checks the signature, stores the event id once, locks the top-up, checks amount and currency, and
  credits only a pending top-up, all in one transaction.
- `topups reconcile` command.
- Tests (Stripe is never called): duplicate events, two events for one session, bad signature, wrong amount,
  failed and expired payments, reconciling twice.

### Stage 5: tuition, manager and admin

- Teacher, student, centre admin, manager and platform admin endpoints matching `src/api/`.
- Revenue share: class > teacher > centre, effective-from dates, settlements keep their saved %.
- Organisations, people, students, classes and enrolments.
- Tests: rule order, dates, mid-month changes, settlements, centre isolation, team spending.

### Stage 6: connect the frontend

- `src/api/http/` with the same functions as the mock; `VITE_API_MODE` picks one.
- Stripe redirect and return screen. Password pages and the setup screens.
- The demo login list and "Reset demo data" only show when the server has the demo profile on.
- Existing UI tests keep running on the mock; new tests cover the server client.

### Stage 7: deployment setup (nothing is deployed)

- Dockerfile for Cloud Run, Cloudflare Pages settings, CORS, Neon connections, Android build.
- Backup, restore and verify scripts, the restore test, and the daily backup job instructions.
- README guides for everything the user does: Docker, Stripe, Neon, Google Cloud, Cloudflare, APK, first admin,
  backup and restore.
