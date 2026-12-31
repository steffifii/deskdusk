# Morning report, 30 December 2026

Stages 4 to 7 are finished and saved as local commits on the `backend` branch. **Nothing was pushed, merged or deployed,
no accounts were made and no money was spent.** All 9 demo accounts and their buttons are still there.

## See it for yourself (5 minutes)

Two PowerShell windows, from the project folder:

    cd backend
    .\mvnw.cmd spring-boot:test-run

Wait for "Started DeskDuskApplication" (1 to 2 minutes). Then in the second window:

    cd frontend
    $env:VITE_API_MODE = 'http'
    npm run dev

Open http://localhost:5173 and tap any person. This is the real server with a real, temporary database. Good things to try:

- **Ali**: Wallet, Top up, pay on the stand-in page, then book a room and ask to cancel it.
- **Sam**: Refunds, approve it. Then Organisations and People: add a company, add a person, copy their password link.
- **Grace**: Students and Classes now have Add and Edit.
- **Raj**: Income, report an amount, then Remove it.

Netlify, and `npm run dev` without the first line, still show the prototype with mock data.

## What is done

| Stage | What | Commit |
|---|---|---|
| 4 | Stripe top-ups, test keys only | `7b8dc88` |
| 5 | Classes, income, revenue share, settlements, team pages, rooms, prices, stock, organisations, people | `2c7ad15` |
| 6 | The app talks to the server; new screens for organisations, people, passwords, students and classes | `2fc399c` |
| 7 | Server container file, web app settings, backup and restore scripts, `docs/DEPLOY.md` | the newest commit |

## What was tested

| Check | Result |
|---|---|
| Backend tests (real PostgreSQL, real requests) | 178 of 178 pass |
| Frontend tests, type check and build | 68 of 68 pass |
| Mock and server give the same answers for all 9 accounts (names, prices, bookings, totals) | 9 of 9 match |
| Chrome on the real server: all 9 buttons, all 50 menu pages | No errors |
| Chrome: top-up paid, declined and cancelled | Money added once, only when paid |
| Chrome: pantry, booking, cancellation, full refund | Balance right at every step |
| Chrome: teacher books a class, reports and removes income | Works |
| Chrome: centre admin adds a student and a class | Works |
| Chrome: new company, new person, password link, first login, password change | Works; the old login ends at once |
| "Reset demo data" on the server | Works |
| Packaged server without demo data | No demo people, buttons, password or reset |
| Server with a live Stripe key, or without its secret | Refuses to start |
| Backup, restore, and compare every table | Identical; it also notices a wrong balance |

## Problems found and fixed

- Chrome couldn't reach the server because one setting had the wrong name. Only the Chrome test showed it; there is now an
  automated test for it.
- Two database queries were missing a space. The tests caught them.

No known failures are left.

## Not tested, because it needs you

- **Real Stripe page.** I have no test keys. I used a stand-in page that sends the same kind of signed messages.
- **Docker.** It isn't installed, so `backend/Dockerfile`, `scripts/Dockerfile` and `docker-compose.yml` have never been run.
- **Neon, Google Cloud, Cloudflare.** The steps in `docs/DEPLOY.md` come from their documentation and haven't been tried.
- **APK.** Your computer has Android SDK 34 and the project needs 37. Installing it means accepting Google's licence.
- **Real phones.** Phone and tablet sizes were checked in Chrome on this laptop (31 December, below), not on a real iPhone or Android.

## Second round, 31 December 2026

New look: offices blue, tuition purple, admins orange, a gold wallet card with a passing shine, and a slowly moving sidebar.

Checked in Chrome on the real server: every menu page of all 9 people at phone, tablet and laptop size, in light and dark mode, and the main
pop-up forms at phone and laptop size.

| Mistake tried | What happened |
|---|---|
| Wrong password | Refused, not logged in |
| Double tap on Pay (room, pantry, top-up) | Charged or credited once |
| Room or snacks cost more than the balance | Pay is off, and it says how much more is needed |
| Two people pay for the same room and time | The first gets it. The second is told, and pays nothing |
| `admin create`: normal, passwords that differ, an email already used | Works, refused, refused. The password never shows |
| `admin reset-password` | Works |

Fixed: white-on-white "Try again" button on the login page, seat numbers and "View cart" that couldn't be read in dark mode, pale grey text,
buttons touching the bottom edge of pop-ups, names and phone numbers cut off on phones, small links, old colours in the Android icon.

## Good to know

- The new screens only show with the real server, so the prototype looks as before.
- A database without demo data has **no rooms or pantry items**. Sam's Rooms and Pantry pages add them.
- There is no email service: the admin copies the password link and sends it.
- `gcloud` on this computer is broken ("Python was not found"). `docs/DEPLOY.md` says how to fix it.

## What you need to do, step by step

Only step 1 matters now. The rest is for when you want it online.

1. **Look at it** with the steps at the top, and tell me what you want changed.
2. **Try real Stripe test cards** (free, about 15 minutes): `backend/README.md`, "Card top-ups".
3. **A database that keeps its data** on this computer: `backend/README.md`, "Run it with a database that keeps its data".
   You already have PostgreSQL 17, so Docker isn't needed.
4. **Put it online**: follow `docs/DEPLOY.md` in order: Neon, Stripe, Google Cloud Run, Cloudflare Pages. Google Cloud asks for
   a card, so set the budget alert first. Decide before you start: demo, or real use.
5. **First admin**, for real use only: `docs/DEPLOY.md`, part 1.
6. **Android app**: `docs/DEPLOY.md`, part 5.
7. **Daily backup**: `docs/DEPLOY.md`, part 6, before anyone real uses it.
8. **Merge into `main`** when you are happy. Pushing `main` makes Netlify rebuild and uses a deploy: stop Netlify's automatic
   builds first if you want to save them. Tell me when, and I'll do it.
