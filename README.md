# DeskDusk

**Desks by day. Classes by dusk.** A shared-space app for Singapore:
companies book rooms and seats during the day, and tuition centres teach in the evening.

The app runs in two ways:

- **Prototype** (the default, and what Netlify shows): no server. All data is mock data in your browser, or in the app on
  Android. "Reset demo data" on the login screen restores it.
- **With the real server**: Spring Boot and PostgreSQL in `backend/`, card top-ups in Stripe test mode. See the next part.

No real payments in either.

## Run it

Requires Node.js 20+. The app is in `frontend/`, so run every `npm` command from there.

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173.

To try it on a phone on the same Wi-Fi: `npm run dev -- --host`, then open the "Network" address it prints.

## Run it with the real server

Two PowerShell windows. This uses a temporary database and a stand-in payment page, so it needs nothing else:

```powershell
cd backend
.\mvnw.cmd spring-boot:test-run        # wait for "Started DeskDuskApplication"
```

```powershell
cd frontend
$env:VITE_API_MODE = 'http'
npm run dev
```

Open http://localhost:5173. All 9 demo buttons work, and so does their password (see `backend/README.md`). The data is gone
when the server stops; `backend/README.md` also explains a database that keeps it. To go back to the prototype, open a
new window and run `npm run dev` without the first line.

To put it online: `docs/DEPLOY.md`.

### Commands

| Command | What it does |
|---|---|
| `npm run dev` | Start the app for development |
| `npm run build` | Type-check and build to `dist/` (includes the PWA service worker) |
| `npm run preview` | Serve the built app from `dist/` (use this to try the PWA) |
| `npm test` | Run the tests (business rules + clicking through every dashboard) |
| `npm run typecheck` | Type-check only |
| `npm run android:sync` | Build and copy the app into the Android project |
| `npm run android:open` | Open the Android project in Android Studio |
| `npm run icons` | Regenerate all app icons from `public/logo.svg` |

## Demo accounts

On the login screen, tap a person to log straight in. No password is needed.

| Account | Role | Notes |
|---|---|---|
| Ali Rahman | Employee | Acme, reports to Mei |
| Siti Nurhaliza | Employee | Acme, reports to Mei |
| Ben Lim | Employee | Beta Co, reports to Mei |
| Mei Tan | Manager | Acme **and** Beta Co (switch between them) |
| Raj Kumar | Teacher | Bright Tuition **and** Star Academy (switch between them) |
| Lina Ong | Teacher | Bright Tuition |
| Zoe Chen | Student | Bright Tuition |
| Grace Ho | Centre admin | Bright Tuition |
| Sam Lee | Platform admin | DeskDusk staff |

Test cards on the mock checkout: `4242 4242 4242 4242` succeeds and `4000 0000 0000 0002` is declined.

## Put it on Netlify (drag and drop)

1. In `frontend/`: `npm run build`
2. Drag the **`frontend/dist`** folder onto https://app.netlify.com/drop (or Sites → Add new site → Deploy manually).

`frontend/public/_redirects` (copied into `dist`) sends every path to `index.html`, so links and refreshes on pages like
`/manager/team` work. Demo data lives in each visitor's browser (localStorage), so everyone gets their own copy.

## Install on iPhone (PWA)

The app is a Progressive Web App: it has a manifest, home-screen icons and a service worker, so it opens
full-screen and keeps working offline.

iPhones only install web apps from a **secure (https) address**. Put the built app online first:

1. In `frontend/`: `npm run build`
2. Upload the `frontend/dist/` folder to any static host that serves https (for example Netlify, Vercel, Cloudflare Pages
   or GitHub Pages). Make the host send `index.html` for every path, because the app has its own pages
   (on Netlify, add a `_redirects` file with `/*  /index.html  200`).
3. On the iPhone, open the https address in **Safari**.
4. Tap **Share** (the square with an arrow), then **Add to Home Screen**, then **Add**.

DeskDusk now has its own icon and opens without the Safari address bar.

To check the PWA on a computer: `npm run build && npm run preview`, open http://localhost:4173 in Chrome,
and use the install icon in the address bar.

## Build the Android app (APK) with Capacitor

The Android project is already set up in `frontend/android/` (app id `sg.deskdusk.app`, with the DeskDusk icon).

**One-time setup on your computer**

1. Install [Android Studio](https://developer.android.com/studio). On first launch, let it install the
   Android SDK (the project targets Android SDK 37; it runs on Android 8.0 / SDK 26 and newer).
2. Android Studio includes the Java version the build needs (JDK 21).

**Build a test APK**

```bash
cd frontend
npm run android:sync     # builds the web app and copies it into android/
npm run android:open     # opens the project in Android Studio
```

In Android Studio, wait for "Gradle sync" to finish, then choose
**Build → Build App Bundle(s) / APK(s) → Build APK(s)**. When it's done, click **locate** in the pop-up.
The file is `frontend/android/app/build/outputs/apk/debug/app-debug.apk`.

Copy that file to an Android phone and open it to install. You may need to allow "Install unknown apps"
for your file manager. Or plug the phone in with USB debugging on and press the green ▶ Run button.

Without Android Studio's window, from a terminal (after `npm run android:sync`, with `ANDROID_HOME` set to the SDK folder):

```bash
cd frontend/android
./gradlew assembleDebug        # Windows: gradlew.bat assembleDebug
```

Run `npm run android:sync` again after every change to the web app. For a Play Store release you'll need a
signed release build: **Build → Generate Signed App Bundle / APK** in Android Studio.

## Project structure

```
frontend/               The app (everything below is inside it)

src/
  types/        TypeScript mirror of deskdusk_schema.sql (+ api.ts for request/response shapes)
  api/          The API layer. index.ts picks the mock or the real server (VITE_API_MODE)
    *.ts        The mock: async functions returning Promises, one file per area
    http/       The same functions, answered by the server
    mock/       In-memory DB saved to localStorage, seed data, booking + revenue-share rules
    hooks.ts    TanStack Query hooks used by the UI
  session/      Logged-in user + active role/company/centre
  components/   App shell (sidebar / bottom tabs), switcher, shared building blocks
  pages/        Screens, grouped by role: employee, manager, teacher, student, centre, admin
  lib/          Money (integer cents -> "S$12.50") and Singapore time helpers
  __tests__/    Vitest tests
android/        Capacitor Android project
public/         Icons and logo
```

Next to `frontend/`: `backend/` (the Spring Boot server, see its README), `docs/` (the backend plan),
`deskdusk_schema.sql` (readable copy of the database) and `netlify.toml` (it has to stay here).

`deploy/` has what the online server needs, with the backup, restore and check scripts in `deploy/scripts/`.

## Credits

- Animated logo shader inspired by [liquid-logo](https://github.com/collidingScopes/liquid-logo) by Alan Ang (MIT License).
- Icons: [Phosphor Icons](https://phosphoricons.com) (duotone), shapes from `@phosphor-icons/core`, MIT License, Copyright (c) 2023 Phosphor Icons.
- Liquid glass refraction model adapted from [liquid-glass-js](https://github.com/dashersw/liquid-glass-js) by Armagan Amcalar (MIT License).
- Moving gradients: [shadergradient](https://github.com/ruucm/shadergradient) by ruucm (MIT License), via `@shadergradient/react`.
- Sun and moon in the hero sky: built with [react-three-fiber](https://github.com/pmndrs/react-three-fiber) (pmndrs, MIT License) and Three.js (MIT License).
- Fonts: Bricolage Grotesque and Instrument Sans (SIL Open Font License), via Fontsource. The swashed "D" in the logo is traced from Parisienne (SIL Open Font License).
