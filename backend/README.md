# DeskDusk backend

Spring Boot (Java 21) and PostgreSQL 17. The plan and progress are in `../docs/BACKEND_PLAN.md`.

Run these from the `backend` folder. In Windows PowerShell use `.\mvnw.cmd` instead of `./mvnw`.
Maven downloads itself the first time.

## Run the tests

    ./mvnw test

They use a real, temporary PostgreSQL. Docker isn't needed. Expect 3 to 5 minutes on Windows.

## Try the server without Docker

This starts it with a temporary database and the demo data:

    ./mvnw spring-boot:test-run

Wait for "Started DeskDuskApplication" (1 to 2 minutes), then open http://localhost:8080/api/health.
The database is temporary: its data is gone when you press Ctrl+C.

Log in from a second PowerShell window (any demo email works, the password is `demo1234`):

    $body = @{ email = 'siti@acme.test'; password = 'demo1234' } | ConvertTo-Json
    $login = Invoke-RestMethod http://localhost:8080/api/auth/login -Method Post -ContentType 'application/json' -Body $body
    $login.me.user
    Invoke-RestMethod http://localhost:8080/api/me -Headers @{ Authorization = "Bearer $($login.token)" }

## Run it with a database that keeps its data

Pick **one** of these for the database.

### With Docker

1. Install and start [Docker Desktop](https://www.docker.com/products/docker-desktop/).
2. Copy `.env.example` to `.env`, choose a database password and fill in `JWT_SECRET` (the file says how).
3. `docker compose up -d`
4. `./mvnw spring-boot:run`

To look inside the database: `docker compose exec db psql -U deskdusk`

`docker compose down` stops the database and keeps the data. `docker compose down -v` **deletes** the data.

If you change the password in `.env` later, the existing database keeps its old one.

### With PostgreSQL 17 already installed on this computer

1. In pgAdmin, open the Query Tool as the `postgres` user and run these two lines one at a time, with your own
   password:

       CREATE ROLE deskdusk LOGIN PASSWORD 'choose-a-local-password';
       CREATE DATABASE deskdusk OWNER deskdusk;

2. Copy `.env.example` to `.env`, enter the same password, fill in `JWT_SECRET`, and change the port in `DATABASE_URL` if yours
   isn't 5432.
3. `./mvnw spring-boot:run`

Either way, Flyway creates or updates the tables when the server starts.

If the server stops with `'url' must start with "jdbc"`, it can't find your settings: check that `backend/.env`
exists and that you started the server from the `backend` folder.

### Demo data

It is off unless you ask for it. In PowerShell, keep the quotes:

    ./mvnw spring-boot:run "-Dspring-boot.run.profiles=demo"

This fills an **empty** database with the demo people and turns on one-tap login and "Reset demo data". Leave it off
for real use: then there are no demo people, no demo password and none of those addresses.

### The first admin, without demo data

    ./mvnw spring-boot:run "-Dspring-boot.run.arguments=admin create"

It asks for a name, email and password in the terminal, saves them and stops. If an admin is locked out, use
`admin reset-password` instead. Everyone else gets a password link from the platform admin.

## Card top-ups

Top-ups use Stripe's own payment page, in **test mode only**: the server refuses to start with a live key. Without
keys everything else works, and starting a top-up answers "Card top-ups aren't set up on this server yet."

`spring-boot:test-run` needs no Stripe account: it shows a stand-in payment page on port 8099 instead.

To try the real Stripe test page:

1. Make a free account at [stripe.com](https://stripe.com) and stay in test mode (a "sandbox"). Don't activate payments.
2. In the Stripe dashboard, open Developers, then API keys, and copy the **secret** key. It starts with `sk_test_`.
   Put it in `backend/.env` as `STRIPE_SECRET_KEY`.
3. Install the [Stripe CLI](https://docs.stripe.com/stripe-cli), then run:

       stripe login
       stripe listen --forward-to localhost:8080/api/stripe/webhook

   It prints a secret that starts with `whsec_`. Put it in `backend/.env` as `STRIPE_WEBHOOK_SECRET`.
   Keep this window open: it passes Stripe's messages to your computer.
4. Start the server and top up. Card `4242 4242 4242 4242` with any future date and any CVC succeeds.
   `4000 0000 0000 0002` is declined.

Only Stripe's signed message adds money to a wallet, never the page people return to.

If messages were missed (the server was down, or a backup was restored), this asks Stripe for every payment since a
day and credits only the missing ones. It is safe to run twice:

    ./mvnw spring-boot:run "-Dspring-boot.run.arguments=topups reconcile 2026-12-29"

## Seeing it in the web app

Start the server, then in a second window in `frontend`: `$env:VITE_API_MODE = 'http'` and `npm run dev`.
The server only accepts the web app at `WEB_URL` (default http://localhost:5173) and the Android app.

To check that the server still answers like the mock, start a fresh `spring-boot:test-run` and run in `frontend`:

    $env:LIVE_SERVER = '1'; npx vitest run liveServer

## Putting it online, backups

See `../docs/DEPLOY.md`. `BackupTest` backs up, restores and compares the demo database with the real scripts. It is
skipped on computers without PostgreSQL 17's tools.

## Changing the database

- Migrations are in `src/main/resources/db/migration`. Never edit one that has been committed; add the next number.
- Update `../deskdusk_schema.sql` (the readable copy) and `../frontend/src/types/index.ts` as well. Tests fail if the
  copy and the migrations differ, or if the demo data no longer loads.
