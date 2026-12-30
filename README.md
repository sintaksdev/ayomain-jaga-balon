# Balloon Keep-Up! / Jaga Balon!

Keep the falling balloons in the air with your hands. Pose detection runs on this device with WebGL; no camera frames are sent anywhere. You can also play using a mouse or touchscreen.

## Run locally

Use Node.js 20 or newer.

```sh
npm ci
npm run dev
```

Open the localhost address printed by Vite. On the permission screen, select **Turn On Camera** and grant access, or choose **Play Without Camera** for mouse or touch. With the camera on, move either hand to steer the ring and hold it over a mode card until it fills. Classic and Challenge then show a difficulty screen with a separate best score for each tier; Zen skips that step. Move your hand away after each selection. The camera stays on between rounds so you can select menus by hand. Choose **Switch to Mouse** in the menu or **Play Without Camera** from Pause to turn it off.

You can play seated at a desk or standing. Each round begins with **3–2–1–Go!**, without calibration. Only your hands can bump balloons, and one visible hand is enough to play or resume. If neither hand is visible for three seconds, the game pauses until a hand returns. The menu cursor adjusts its reach so you do not have to stretch across the camera image. MoveNet SinglePose tracks one person at a time.

Choose **Play** for Classic (keep your hearts), **Zen Mode** for untimed Easy practice with no losing, or **60-Second Challenge** for a timed round with no hearts. Classic and Challenge use the selected Easy, Medium, or Hard difficulty. Gold balloons earn triple points. Best scores stay on this device; if the browser blocks storage, scores are kept in memory until the page is reloaded. Change language from the menu or pause screen.

**Settings** in the menu and pause screen lets you turn music and sound effects on or off independently. The illustrations, music, and sound effects are original static assets hosted with the game. The soundtrack starts after the first permission-screen interaction, as required by browser autoplay policies.

Use `localhost` or HTTPS for camera access; `file://` is not a supported way to run the app.

## Test and build

```sh
npm test
npm run build
npm run preview
```

The build includes TypeScript checking and emits the static site in `dist/`. To build for a subpath, run `VITE_BASE=/your-repository/ npm run build`.

## Deploy to GitHub Pages

In **Settings → Pages**, select **GitHub Actions** as the source. The workflow in `.github/workflows/deploy.yml` installs dependencies with `npm ci`, tests and builds on pushes to `main`, sets `VITE_BASE` to `/<repository-name>/`, and publishes `dist/`. Open the HTTPS Pages URL (`https://<user>.github.io/<repository-name>/`) to test camera access. Scene navigation keeps the same URL and needs no router rewrites or backend.

To preview the same subpath locally:

```sh
VITE_BASE=/ayomain-jaga-balon/ npm run build
VITE_BASE=/ayomain-jaga-balon/ npm run preview
```

## Deploy to play.sintaks.dev (IDCloudHost S3)

`scripts/deploy.mjs` publishes `dist/` to the `play.sintaks.dev` bucket on the IDCloudHost S3-compatible endpoint (`is3.cloudhost.id`), reusing the `sintaks` AWS CLI profile.

```bash
npm run deploy       # production build + upload
npm run deploy:dry   # build and print the upload plan without touching the bucket
```

The script mirrors `dist/` exactly (`s3 sync --delete`), then re-uploads `index.html` with `no-cache` and every content-hashed asset with `public, max-age=31536000, immutable`, with bounded concurrency, timeouts, and backoff retries (is3 throttles under load). It refuses to deploy a GitHub Pages build: production deploys must use the default `/` base because the game is served from the domain root.

Environment overrides: `S3_ENDPOINT`, `S3_REGION`, `S3_PROFILE`, `S3_BUCKET`, `S3_UPLOAD_CONCURRENCY`, `S3_UPLOAD_TIMEOUT_MS`, `S3_UPLOAD_RETRIES`, `DEPLOY_DRY_RUN`.

## Model

The [Google MoveNet MultiPose Lightning TF.js model](https://www.kaggle.com/models/google/movenet/tfJs/multipose-lightning/1) (Apache 2.0) is vendored unmodified in `public/models/movenet-multipose/` with its license. The model graph and all weight shards are fetched from the same static site as the app. MultiPose is used so the game can lock onto a single player when several people are in frame.
