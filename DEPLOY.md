# Deploying Tanafos (تَنَافُسْ)

## Production: one Coolify service for the API **and** the web app

The root [`Dockerfile`](Dockerfile) builds a single image that contains the
NestJS API and the built web app. The API serves the web app from the same port,
so one Coolify application and one domain carry everything:

| URL | What answers |
|---|---|
| `https://tahkeem-api.barakode.org/` | the web app (organisers **and** judges) |
| `https://tahkeem-api.barakode.org/api` | the API (`/api/docs` for Swagger) |
| `https://tahkeem-api.barakode.org/j#<token>` | the link inside a judge's QR code |

Nothing has to be created in Coolify for the web app: it ships inside the
existing API service.

### Deploy

1. **Back up the database first.** This release adds a migration
   (`20261226120000_organizations`) that runs automatically when the container
   starts. It only adds tables/columns and attaches existing competitions,
   judges and admins to a default association «جمعية عمر بن الخطاب» — but take
   a Coolify backup of the Postgres resource before the first deploy anyway.
2. Push the branch Coolify builds from (`git push origin main`). If automatic
   deployment is off, press **Deploy** on the application in Coolify.
3. The container runs `prisma migrate deploy`, then starts. In the logs you
   should see `Web app served from /app/apps/web/dist` followed by
   `API on http://localhost:3001/api`.
4. Open `https://tahkeem-api.barakode.org/` and sign in with the existing admin
   account. It owns the default association; its competitions, judges and
   results are unchanged.

### Coolify settings to check

- **Build pack:** Dockerfile, base directory `/`, Dockerfile location `/Dockerfile`.
- **Port exposed:** `3001`.
- **Domain:** `https://tahkeem-api.barakode.org` on that port. To give the web
  app a nicer address (e.g. `https://tanafos.barakode.org`), add it as a second
  domain on the *same* application — both then serve the app and the API.
- **Environment variables** (unchanged): `DATABASE_URL`, `JWT_SECRET`,
  `JWT_ADMIN_TTL`, `JWT_JUDGE_TTL`. Optional additions:
  - `PUBLIC_WEB_URL=https://tahkeem-api.barakode.org` — pins the address written
    into judges' QR codes. Without it, the address of the dashboard that issued
    the card is used, which is normally the same thing.
  - `CORS_ORIGINS` is only needed for clients on *another* origin (a web app
    hosted elsewhere). The bundled web app is same-origin and needs none; the
    mobile app is not a browser and is not subject to CORS.
  - `TRUST_PROXY` (default `1`) — number of reverse proxies in front of the
    container, so sign-in throttling sees the real client address.

### Judges on the web

A judge's card now works three ways, all with the same card:

- **Phone camera → browser.** The QR is a link to `/j#<token>`; opening it signs
  the judge in and lands them in their competition. Nothing to install.
- **Typed code.** On the sign-in page, tab «محكّم», enter the `ABCD-EFGH` code —
  or press «مسح رمز QR» to scan from inside the page.
- **The mobile app**, unchanged: it scans the same QR (the API extracts the
  token from the link, so already-installed builds keep working).

Cards printed *before* this release carry the bare token: they still work in the
mobile app and through the in-page scanner, but a phone's own camera will not
recognise them as a link. Re-issue a card to get the link form.

---

## Running the web app locally against the deployed API + database

No local API or database needed — the Vite dev server proxies `/api` to the
deployed server, so there is no CORS configuration to touch:

```powershell
pnpm install
pnpm shared:build
$env:API_PROXY_TARGET="https://tahkeem-api.barakode.org"; pnpm web:dev
```

Then open <http://localhost:5173>. To make it permanent, put
`API_PROXY_TARGET=https://tahkeem-api.barakode.org` in `apps/web/.env.local`
(git-ignored) and just run `pnpm web:dev`.

> You are then working on **production data**. Also, the web app in this
> repository needs the API of the same release: deploy first, then run locally.

---

# Alternative: free demo deployment (Render + Vercel + Expo Go)

The original three-service demo setup, kept for reference.

| Piece | Service | Config file |
|---|---|---|
| `apps/api` + Postgres | [Render](https://render.com) free tier | [`render.yaml`](render.yaml) |
| `apps/web` | [Vercel](https://vercel.com) free tier | [`vercel.json`](vercel.json) |
| `apps/mobile` | Expo Go + EAS Update (free) | [`apps/mobile/eas.json`](apps/mobile/eas.json) |

When the web app is hosted apart from the API like this, it must be told where
the API is (`VITE_API_URL`) and the API must allow its origin (`CORS_ORIGINS`).

---

## 1. API + Postgres on Render

1. Sign up at render.com (free, no card required for the free tier) and connect your GitHub account.
2. **New → Blueprint**, pick this repo. Render reads [`render.yaml`](render.yaml) and proposes a free Postgres database (`tahkeem-db`) and a free web service (`tahkeem-api`). Click **Apply**.
3. First deploy takes a few minutes (installs, builds `packages/shared`, builds the API, runs `prisma migrate deploy`). Watch the logs for `API on http://localhost:.../api`.
4. Seed the database **once**. The free plan has no Shell/one-off jobs (that needs the paid Starter tier), so run the seed from your own machine against Render's database instead:
   - Render dashboard → `tahkeem-db` → **Connect** → copy the **External Database URL**.
   - Locally, from the repo root (PowerShell):
     ```powershell
     $env:DATABASE_URL="<the external URL you copied>"
     pnpm --filter @tahkeem/api prisma:seed
     ```
     (bash: `DATABASE_URL="<url>" pnpm --filter @tahkeem/api prisma:seed`)
   - This talks to the same Postgres your Render API uses, it just runs the script locally. The seed script is re-runnable if you need to redo it later — just don't put it in the API's start command, since that would rerun it on every restart/wake.
5. Note the service URL Render gives you, e.g. `https://tahkeem-api.onrender.com`. The API lives at `https://tahkeem-api.onrender.com/api`, docs at `/api/docs`.
6. Grab the generated `SEED_ADMIN_PASSWORD` from the service's **Environment** tab — that's the demo admin login (email `admin@omar-quran.tn`).

**Free-tier caveats to set expectations with your client:**
- The web service spins down after 15 minutes idle; the first request after that takes ~30–60s to wake up. Warn the client, or open the dashboard yourself a minute before the call.
- The free Postgres database expires after 30 days — fine for a demo, but don't leave a client relying on it long-term without upgrading.

---

## 2. Web dashboard on Vercel

1. Sign up at vercel.com, connect GitHub, **Add New → Project**, pick this repo.
2. Vercel auto-detects the pnpm workspace and reads [`vercel.json`](vercel.json) for the build command (`pnpm shared:build && pnpm --filter @tahkeem/web build`) and output dir (`apps/web/dist`). Leave "Root Directory" as the repo root.
3. Before the first deploy, add an environment variable:
   - `VITE_API_URL` = `https://tahkeem-api.onrender.com/api` (the Render URL from step 1, with `/api`).
4. Deploy. Vercel gives you a URL like `https://tahkeem-web.vercel.app`.
5. Back on Render, update the API's `CORS_ORIGINS` env var to include that Vercel URL (comma-separated, no trailing slash), e.g.:
   ```
   CORS_ORIGINS=https://tahkeem-web.vercel.app
   ```
   Save — Render redeploys automatically. Without this the dashboard's requests will be blocked by CORS.

---

## 3. Mobile app via Expo Go

The judge's app can be shared as a link the client opens in the **Expo Go** app — no App/Play Store submission, no APK build.

1. `npm install -g eas-cli` (once), then from `apps/mobile`: `eas login` (free Expo account).
2. `eas init` — links this project to your Expo account and writes a project ID into `app.json`.
3. `eas update:configure` — wires up `expo-updates` (adds a `runtimeVersion`/`updates` block to `app.json`).
4. Point the published build at the live API — add to `apps/mobile/.env` (create it) or export before publishing:
   ```
   EXPO_PUBLIC_API_URL=https://tahkeem-api.onrender.com/api
   ```
   This overrides the "read the Metro dev-server host" logic in `src/lib/api.ts`, which only makes sense for local dev.
5. Publish: `eas update --branch demo --message "client demo"`.
6. The command prints a link (`https://expo.dev/accounts/<you>/projects/tahkeem/updates/...`) and a QR code. Your client:
   - Installs **Expo Go** from the Play Store / App Store.
   - Scans the QR code (or opens the link on the phone) — Expo Go downloads and runs the app.

Re-publish (`eas update --branch demo ...`) any time you change mobile code; the client re-opens the same link and gets the new version, no reinstall.

**Caveat:** Expo Go can only run apps built entirely from packages it ships with — no custom native modules outside the Expo SDK. This app only uses standard Expo packages (camera, secure-store, gesture-handler, reanimated, bottom-sheet), so it should work, but if Expo Go rejects it with a native-module mismatch, the fallback is `eas build --profile preview --platform android` (already scaffolded in `eas.json`) to produce an installable `.apk` instead — still free, just slower (EAS's free build queue).

---

## Order of operations

Deploy API first (you need its URL for both web and mobile), then web (you need its URL to lock down CORS), then mobile.
