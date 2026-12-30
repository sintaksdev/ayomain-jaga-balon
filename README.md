# Balloon Keep-Up! / Jaga Balon!

Keep the falling balloons in the air with your head, hands, or knees. Pose detection runs on this device with WebGL; no camera frames are sent anywhere. You can also play using a mouse or touchscreen.

## Run locally

Use Node.js 20 or newer.

```sh
npm ci
npm run dev
```

Open the localhost address printed by Vite. Choose English or Bahasa Indonesia, then pick a mode and difficulty. Select **Turn On Camera**, grant access, and stand where the camera can see you in good light. The circles follow your nose, wrists, and knees. Select **Play Without Camera** to try the same balloon physics with a mouse or touchscreen. MoveNet SinglePose tracks one person at a time.

Choose **Play** for Classic (keep your hearts), **Zen Mode** for untimed Easy practice with no losing, or **60-Second Challenge** for a timed round with no hearts. Classic and Challenge use the selected Easy, Medium, or Hard difficulty. Gold balloons earn triple points. Best scores stay on this device; if the browser blocks storage, scores are kept in memory until the page is reloaded. Change language from the menu or pause screen.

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

## Model

The [Google MoveNet SinglePose Lightning TF.js v4 model](https://www.kaggle.com/models/google/movenet/tfJs/singlepose-lightning/4) (Apache 2.0) is vendored unmodified in `public/models/movenet-lightning/` with its license. The 192 × 192 model graph and both weight shards are fetched from the same static site as the app.
