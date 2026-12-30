# Balloon Keep-Up! / Jaga Balon!

Keep the falling balloons in the air with your head, hands, or knees. Pose detection runs on this device with WebGL; no camera frames are sent anywhere. You can also play using a mouse or touchscreen.

## Run locally

Use Node.js 20 or newer.

```sh
npm ci
npm run dev
```

Open the localhost address printed by Vite. Select **Turn On Camera**, grant access, and stand where the camera can see you in good light. The circles follow your nose, wrists, and knees. Select **Play Without Camera** to try the same balloon physics with one circle following your pointer or touch. MoveNet SinglePose tracks one person at a time.

M2 uses Easy physics for a continuous practice round. Difficulty selection, scoring, and the full round flow come in M3.

Use `localhost` or HTTPS for camera access; `file://` is not a supported way to run the app.

## Test and build

```sh
npm test
npm run build
npm run preview
```

The build includes TypeScript checking and emits the static site in `dist/`. To build for a subpath, run `VITE_BASE=/your-repository/ npm run build`.

## Deploy to GitHub Pages

In **Settings → Pages**, select **GitHub Actions** as the source. The workflow in `.github/workflows/deploy.yml` tests and builds on pushes to `main`, sets `VITE_BASE` to the repository subpath, and publishes `dist/`. Open the HTTPS Pages URL to test camera access.

## Model

The [Google MoveNet SinglePose Lightning TF.js v4 model](https://www.kaggle.com/models/google/movenet/tfJs/singlepose-lightning/4) (Apache 2.0) is vendored unmodified in `public/models/movenet-lightning/` with its license. The 192 × 192 model graph and both weight shards are fetched from the same static site as the app.
