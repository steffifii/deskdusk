# Putting DeskDusk online

Nothing here has been done yet. Do the parts in order; each one works on its own.
Everything stays in Stripe **test mode**, so no real money moves.

| Part | What it is for | Cost |
|---|---|---|
| 1. Neon | the database | Free plan |
| 2. Stripe | card top-ups (test cards) | Free |
| 3. Google Cloud Run | the server | Needs a billing account (a card). Small use is normally within the free allowance; check the current prices |
| 4. Cloudflare Pages | the web app | Free plan |
| 5. Android app | APK for phones | Free |
| 6. Daily backup | a copy outside Neon | Cents a month |

Never put a password or key in Git, in a chat or in a screenshot.

## Before you start

- The code must be on GitHub for Cloudflare. **Pushing `main` makes Netlify rebuild.** Push only the `backend` branch, or
  switch off Netlify's automatic builds first (Netlify: Project configuration, Build & deploy, Stop builds).
- Choose: **demo** (the 9 demo people, one-tap login) or **real use** (empty, you add everyone). Don't mix them. For both,
  make two databases and two servers.

## 1. Database: Neon

1. Sign up at [neon.com](https://neon.com). Create a project with **Postgres 17** and the region **Singapore**
   (if Singapore isn't offered, pick the closest).
2. Press **Connect**, switch **Connection pooling off**, and copy the address. It looks like
   `postgresql://USER:PASSWORD@ep-something.REGION.aws.neon.tech/neondb?sslmode=require`.
3. The server wants the same thing in three pieces:

   | Setting | Value |
   |---|---|
   | `DATABASE_URL` | `jdbc:postgresql://ep-something.REGION.aws.neon.tech/neondb?sslmode=require` (no user or password in it) |
   | `DATABASE_USERNAME` | `USER` |
   | `DATABASE_PASSWORD` | `PASSWORD` |

The server creates the tables the first time it starts. Use the address **without** `-pooler`: the server keeps its own
small pool.

### The first admin (real use only)

On your own computer, put those three values and a `JWT_SECRET` in `backend/.env` (see `backend/.env.example`), then in
PowerShell:

    cd backend
    .\mvnw.cmd spring-boot:run "-Dspring-boot.run.arguments=admin create"

It asks for a name, email and password. Put your local values back in `.env` afterwards.

## 2. Card top-ups: Stripe test mode

1. In the Stripe dashboard, stay in test mode (a sandbox) and copy the **secret** key (`sk_test_...`).
2. After part 3, when the server has an address: Developers, Webhooks, add an endpoint
   `https://YOUR-SERVER/api/stripe/webhook` with these events:
   `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`,
   `checkout.session.expired`.
3. Copy its signing secret (`whsec_...`).

The server refuses live keys. To try Stripe on your own computer first, see "Card top-ups" in `backend/README.md`.

## 3. Server: Google Cloud Run

One-time setup:

1. Make a project at [console.cloud.google.com](https://console.cloud.google.com) and turn on billing.
   Set a budget alert (Billing, Budgets & alerts), for example S$5.
2. `gcloud` is already on this computer but stopped with "Python was not found". Reinstall it from
   [cloud.google.com/sdk](https://cloud.google.com/sdk/docs/install) with "bundled Python" ticked.
3. In PowerShell, from the main folder:

       gcloud auth login
       gcloud config set project YOUR-PROJECT-ID
       gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com secretmanager.googleapis.com

4. In the console, open **Secret Manager** and create four secrets, pasting each value:
   `database-password`, `jwt-secret` (a new long random value: `.env.example` shows how to make one),
   `stripe-secret-key`, `stripe-webhook-secret` (put `whsec_later` for now).
5. Still there, give the account `PROJECT-NUMBER-compute@developer.gserviceaccount.com` the role
   **Secret Manager Secret Accessor** on each of them.

Deploy (one line; replace the capital words):

    gcloud run deploy deskdusk-api --source backend --region asia-southeast1 --allow-unauthenticated --memory 1Gi --max-instances 1 "--set-env-vars=^;^DATABASE_URL=JDBC-ADDRESS;DATABASE_USERNAME=USER;WEB_URL=https://YOUR-APP.pages.dev" "--set-secrets=DATABASE_PASSWORD=database-password:latest,JWT_SECRET=jwt-secret:latest,STRIPE_SECRET_KEY=stripe-secret-key:latest,STRIPE_WEBHOOK_SECRET=stripe-webhook-secret:latest"

- For the **demo**, add `;SPRING_PROFILES_ACTIVE=demo` after the `WEB_URL` value. Never do that for real use.
- `--max-instances 1` is on purpose: the count of wrong passwords is kept in the server's memory.
- `--allow-unauthenticated` lets the web app reach it. The server still checks every login itself.
- `WEB_URL` must be exactly the web app's address, with no `/` at the end. Other websites are refused.

Check: open `https://YOUR-SERVER/api/health`. It should say `"database":"ok"`. After a quiet time the first visit takes
10 to 30 seconds, because the server was asleep.

When you have the Stripe signing secret, add a new version of `stripe-webhook-secret` and run the same deploy line again.

## 4. Web app: Cloudflare Pages

1. Sign up at [cloudflare.com](https://www.cloudflare.com), then Workers & Pages, create a **Pages** project from your GitHub
   repository.
2. Settings:

   | Setting | Value |
   |---|---|
   | Production branch | `backend` (or `main` after you merge) |
   | Build command | `npm run build` |
   | Build output directory | `dist` |
   | Root directory | `frontend` |
   | Variable `VITE_API_MODE` | `http` |
   | Variable `VITE_API_URL` | `https://YOUR-SERVER` (no `/api`, no `/` at the end) |
   | Variable `NODE_VERSION` | `22` |

3. Deploy. If the address isn't the one you gave as `WEB_URL`, run the deploy line in part 3 again with the right one.

These values are built into the app: after changing one, deploy again. Cloudflare's preview addresses can't log in, because
the server only accepts `WEB_URL`.

Netlify keeps showing the prototype with mock data, because it doesn't set `VITE_API_MODE`.

## 5. Android app (APK)

1. Install or update Android Studio and let it install **Android SDK 37** (this computer has 34).
2. Copy `frontend/.env.example` to `frontend/.env.production.local` and set `VITE_API_MODE=http` and
   `VITE_API_URL=https://YOUR-SERVER`. Without this the APK is the prototype with mock data.
3. Follow "Build the Android app" in the main `README.md`.

Card payments open in the phone's browser. Afterwards, go back to the app: it shows the result.

Delete `.env.production.local` when you want prototype builds again.

## 6. Backups

### By hand, any time

Needs PostgreSQL 17's tools (already on this computer) and Git Bash. In **Git Bash**, from the main folder:

    export BACKUP_DATABASE_URL='postgresql://USER:PASSWORD@ep-something.REGION.aws.neon.tech/neondb?sslmode=require'
    bash scripts/db-backup.sh

The file goes to `backups/`, which Git ignores. This project folder is in OneDrive, so the file is copied there too: move
it somewhere private, or set `BACKUP_DIR` to a folder outside OneDrive.

### Daily, by itself

1. In the console, create a **Cloud Storage** bucket in `asia-southeast1` with public access prevention **on**. Add a
   lifecycle rule: delete objects older than 30 days.
2. In Secret Manager, create `backup-database-url` with the same address as above, and give the compute account the
   **Secret Accessor** role on it and **Storage Object User** on the bucket.
3. Create the job:

       gcloud run jobs deploy deskdusk-backup --source scripts --region asia-southeast1 --max-retries 1 "--set-secrets=BACKUP_DATABASE_URL=backup-database-url:latest" "--set-env-vars=BACKUP_DIR=/backups" "--add-volume=mount-path=/backups,type=cloud-storage,bucket=YOUR-BUCKET"
       gcloud run jobs execute deskdusk-backup --region asia-southeast1 --wait

   Look in the bucket: there should be one `.dump` file.
4. In the console, open the job, then **Triggers**, and add a schedule: `0 3 * * *`, time zone Asia/Singapore.
5. In **Monitoring, Alerting**, add an alert on failed executions of the job, to your email.

### Getting back to a backup

1. Stop changes: in the Cloud Run console, open the service, then Networking, and set **ingress** to **Internal**.
   Nobody can reach the server until you set it back.
2. For a mistake in the last hours, use Neon's own restore to a new branch (free plan: about 6 hours back). Otherwise
   create a new, empty database in Neon and run, in Git Bash:

       export RESTORE_DATABASE_URL='postgresql://...address of the NEW database...'
       bash scripts/db-restore.sh backups/deskdusk-....dump

   It refuses a database that already has tables, and checks that every wallet matches its ledger.
   After a Neon restore, run the check yourself: `DATABASE_URL_TO_CHECK='postgresql://...' bash scripts/db-verify.sh`.
3. Point `backend/.env` at the new database and ask Stripe for payments made after the backup:

       .\mvnw.cmd spring-boot:run "-Dspring-boot.run.arguments=topups reconcile 2026-12-29"

   Bookings and pantry orders made after the backup are lost.
4. Run the deploy line of part 3 with the new `DATABASE_URL`, then set ingress back to **All**. Keep the old database for a
   while.

Practise this every three months.

## Before real customers

- Read the terms of each service, and check what Singapore's PDPA asks of you: the app stores names, phone numbers and
  guardians' details.
- Neon's free plan keeps about 6 hours of history. A paid plan keeps up to 7 days.
- Stripe live mode is blocked in the code on purpose. Turning it on is a separate decision and a separate review.
