# Balloon Keep-Up! / Jaga Balon!

The M1 skeleton shows a mirrored camera feed and marks the nose, wrists, and knees with dots. Pose detection runs on this device with WebGL. No camera frames are sent anywhere. Without a camera, you can preview a dot controlled by your mouse or touch; balloon gameplay is not part of M1.

## Run locally

Use Node.js 20 or newer.

```sh
npm ci
npm run dev
```

Open the localhost address printed by Vite. Select **Turn On Camera**, grant access, and move your head, hands, and knees to check that the dots follow them. Resize the window to check that the dots stay aligned. Stand where the camera can see you in good light. MoveNet SinglePose tracks one person at a time.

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
