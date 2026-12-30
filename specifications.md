# 🎈 Balloon Keep-Up! — Build Spec for Coding Agent

**Working title:** `Balloon Keep-Up!` (EN) / `Jaga Balon!` (ID)
**Audience:** kids 4–10, browser game, webcam pose detection, fully on-device.
**Languages:** English + Bahasa Indonesia (i18n architecture must allow adding more later).

> **Instructions to the coding agent:** this document is the source of truth.
> Follow the file structure, constants, formulas, and acceptance criteria exactly.
> Where a value is marked *tunable*, put it in the central config file — never hardcode it inline.
> Do not add a backend, analytics, or any network calls at runtime except loading static assets.

---

## 1. Game Summary

Balloons drift down from the top of the screen. The player's **head, both hands, and both knees**
become invisible "bumpers" tracked by the webcam. Bumping a balloon pushes it back up.
Each bump scores points; a balloon that falls past the bottom costs a heart. Lose 3 hearts → game over.

- **No pose matching needed** — only keypoint *positions* (nose, wrists, knees). This is the most
  robust use of pose detection: forgiving, fast, and works for small kids.
- Mirrored webcam feed is the game background (dimmed + cartoon overlay) so kids see themselves.
- **Zen mode** (no hearts, no game over) for the youngest players; **Challenge mode** (60 s, max score).
- All camera processing is local. Nothing is uploaded. Show this in a parent note.

---

## 2. Tech Stack (fixed decisions)

| Layer | Choice | Notes |
|---|---|---|
| Build | **Vite + TypeScript** (strict mode) | |
| Game engine | **Phaser 3** (Arcade Physics) | Balloons = arcade bodies; bumpers = kinematic circles we reposition each frame |
| Pose detection | **`@tensorflow/tfjs` + `@tensorflow-models/pose-detection`, MoveNet SinglePose Lightning** | WebGL backend. Only 5 keypoints used: `nose`, `left_wrist`, `right_wrist`, `left_knee`, `right_knee` |
| i18n | Hand-rolled tiny module + JSON locale files | No heavy i18n lib needed; see §7 |
| Audio | Phaser audio + optional `speechSynthesis` for voice prompts | Voice lang `en-US` / `id-ID`; fall back to SFX if voice unavailable |
| Persistence | `localStorage` (best scores, settings, language) | |
| Hosting | Static (Netlify/Vercel/GitHub Pages) | PWA manifest optional at the end |
| Tests | Vitest for pure logic (physics helpers, i18n, scoring) | Pose/camera verified manually |

**Performance budget:** ≥ 25 FPS on a mid-range laptop, ≥ 20 FPS on a mid-range Android tablet.
Run inference on a 192×192 input; if FPS drops, run detection every other frame and interpolate
bumper positions between detections.

---

## 3. Architecture

```mermaid
flowchart LR
  CAM["Webcam<br/>getUserMedia"] --> VID["Hidden video<br/>playsinline, muted"]
  VID --> DET["MoveNet Lightning<br/>every frame or every 2nd"]
  DET --> KP["5 keypoints + confidence"]

  subgraph PIPE["Pose pipeline (pure TS, unit-tested)"]
    KP --> F1["Confidence filter ≥ 0.3"]
    F1 --> F2["Map video → canvas coords<br/>(cover-fit + mirror)"]
    F2 --> F3["EMA smoothing α = 0.5"]
    F3 --> F4["Bumper velocity estimate<br/>(for hit impulse)"]
  end

  F4 --> BUMP["5 bumper circles<br/>head, 2 hands, 2 knees"]

  subgraph GAME["Phaser game"]
    BUMP --> COLL["Arcade overlap<br/>balloon × bumper"]
    SPAWN["Spawner<br/>difficulty curve"] --> BAL["Balloons<br/>(buoyant gravity + drift)"]
    BAL --> COLL
    COLL --> SCORE["Score / combo / hearts"]
    SCORE --> HUD["HUD + scenes"]
  end

  I18N["i18n store<br/>en.json / id.json"] --> HUD
  HUD --> OUT["Canvas: mirrored video<br/>+ balloons + effects"]
```

### Scene / state flow

```mermaid
stateDiagram-v2
  [*] --> Boot: load assets + locale
  Boot --> Language: first run only (auto-detect preselected)
  Boot --> Menu: returning player
  Language --> Menu
  Menu --> Permission: Play / Main
  Permission --> Calibration: camera granted
  Permission --> DemoMode: denied or unavailable
  DemoMode --> Play: mouse/touch moves a virtual hand bumper
  Calibration --> Play: nose + ≥1 wrist visible for 2 s
  Calibration --> Calibration: framing coach hints
  Play --> Pause: pause button / player lost > 3 s
  Pause --> Play
  Pause --> Menu
  Play --> GameOver: hearts = 0 (Classic) or time = 0 (Challenge)
  GameOver --> Play: play again
  GameOver --> Menu
```

**Player-lost rule:** if fewer than 2 of the 5 keypoints have confidence ≥ 0.3 for 3 continuous
seconds, auto-pause with a friendly full-screen hint (localized). Never punish the player while lost.

---

## 4. Core Mechanics & Formulas

### 4.1 Video → canvas coordinate mapping (cover-fit, mirrored)

Canvas size `W × H`, video size `v_w × v_h`. Keypoints arrive in video pixel coords `(p_x, p_y)`:

$$
s = \max\!\left(\frac{W}{v_w}, \frac{H}{v_h}\right), \quad
o_x = \frac{W - v_w s}{2}, \quad
o_y = \frac{H - v_h s}{2}
$$

$$
x_{\text{canvas}} = W - \left(o_x + p_x \, s\right), \qquad
y_{\text{canvas}} = o_y + p_y \, s
$$

The `W - …` mirrors the point to match the mirrored video background. Draw the video with the
same `s, o_x, o_y` so bumpers align with the body on screen. **Unit-test this function** with
known inputs (center point maps to center; left video edge maps to right canvas edge).

### 4.2 Smoothing and bumper velocity

$$
\tilde{p}_t = \alpha \hat{p}_t + (1-\alpha)\tilde{p}_{t-1}, \quad \alpha = 0.5
\qquad
v_t = \frac{\tilde{p}_t - \tilde{p}_{t-1}}{\Delta t}
$$

Clamp bumper speed used in impulses to ±600 px/s (tunable) so detection spikes don't launch
balloons off-screen.

### 4.3 Bumper sizes (scale-invariant)

Torso length `L = ‖shoulder_mid − hip_mid‖` (use shoulders/hips even though they aren't bumpers).
If hips are not visible, fall back to `L = 0.25 × canvas height`.

| Bumper | Radius |
|---|---|
| Head (nose) | `0.45 × L` (tunable) |
| Each hand (wrist) | `0.40 × L` (tunable) |
| Each knee | `0.35 × L` (tunable) |

Minimum radius 28 px so far-away players still connect. Easy difficulty multiplies all radii ×1.3.

### 4.4 Balloon physics

- Buoyant gravity: `g = 60 px/s²` downward (tunable per difficulty).
- Horizontal drift: `x(t) += A·sin(ωt + φ)` with `A ∈ [10, 30] px`, `ω ∈ [0.5, 1.5] rad/s`, random phase.
- Radius: 34–46 px (tunable). Max linear speed 700 px/s.
- Walls: bounce off left/right/top with restitution 0.8. Bottom = miss.

**Bump impulse** — on overlap with bumper having velocity `(bvx, bvy)`, and `d` = horizontal
offset balloon-center minus bumper-center, normalized by combined radii:

$$
v'_x = \operatorname{clamp}(0.6\,bvx,\ \pm 300) + 150\,d, \qquad
v'_y = -\max\!\left(400,\ 0.8\,|bvy| + 350\right)
$$

Per-balloon hit cooldown **250 ms** so one contact scores once. On hit: squash-and-stretch tween,
pop particle burst (balloon does **not** pop — it's keep-up), "+10" floating text, boing sound.

### 4.5 Spawning & difficulty curve

Spawn interval shrinks with elapsed time `t` (seconds), clamped:

$$
I(t) = \max\!\left(I_{\min},\ I_0 - k\,t\right)
$$

| Difficulty | `I₀` | `I_min` | `k` | Max on screen | Gravity | Bumper ×| Hearts |
|---|---|---|---|---|---|---|---|
| Easy | 3.0 s | 1.8 s | 0.010 | 3 | 45 | 1.3 | 5 |
| Medium | 2.5 s | 1.2 s | 0.015 | 5 | 60 | 1.0 | 3 |
| Hard | 2.0 s | 0.8 s | 0.020 | 7 | 80 | 0.9 | 3 |

Zen mode = Easy physics, infinite hearts, no game-over screen (exit via pause).
Challenge mode = chosen difficulty, fixed 60 s, hearts ignored, final score screen.

### 4.6 Scoring

- Base **+10** per bump. Combo: consecutive bumps without a miss → multiplier
  `m = 1 + floor(combo / 5)`, capped ×5. Miss resets combo.
- **Golden balloon** (5% spawn chance, gold sprite): worth ×3, sparkles.
- Balloon missed: −1 heart (Classic), combo reset, gentle "aww" sound — **never harsh/frightening**.
- Best score per mode+difficulty in `localStorage`. Stars at game over: ★ ≥ 100, ★★ ≥ 300, ★★★ ≥ 600 (tunable).

---

## 5. Project Structure (create exactly this)

```
balloon-keep-up/
├── index.html
├── vite.config.ts
├── tsconfig.json
├── package.json
├── public/
│   ├── assets/            # sprites, sfx (CC0: kenney.nl, freesound)
│   └── manifest.webmanifest
├── src/
│   ├── main.ts            # boot Phaser, wire pose loop
│   ├── config.ts          # ALL tunable constants from §4, typed
│   ├── pose/
│   │   ├── detector.ts    # MoveNet init + estimatePoses loop, FPS adaptive
│   │   ├── mapping.ts     # cover-fit mirror mapping (§4.1) — pure, tested
│   │   ├── smoothing.ts   # EMA + velocity (§4.2) — pure, tested
│   │   └── bumpers.ts     # keypoint → 5 bumper circles, torso scale, lost-player timer
│   ├── game/
│   │   ├── scenes/Boot.ts
│   │   ├── scenes/Language.ts
│   │   ├── scenes/Menu.ts
│   │   ├── scenes/Permission.ts
│   │   ├── scenes/Calibration.ts
│   │   ├── scenes/Play.ts
│   │   ├── scenes/Pause.ts
│   │   ├── scenes/GameOver.ts
│   │   ├── Balloon.ts     # arcade body, drift, golden flag
│   │   ├── Spawner.ts     # §4.5 curve
│   │   └── Scoring.ts     # pure, tested
│   ├── i18n/
│   │   ├── index.ts       # t(), setLocale(), locale store, interpolation
│   │   ├── en.json
│   │   └── id.json
│   ├── ui/                # HUD components, big touch-friendly buttons
│   └── storage.ts         # typed localStorage wrapper
└── tests/
    ├── mapping.test.ts
    ├── smoothing.test.ts
    ├── scoring.test.ts
    └── i18n.test.ts
```

---

## 6. UX Requirements

- **Mirrored, dimmed video background** (dark overlay ~35%) so balloons stay readable.
- Bumpers visualized as soft glowing circles (hands = mittens 👐, head = halo, knees = pads)
  with a toggle to hide them (default: visible).
- Buttons ≥ 64 px tall, icon + label, work with touch and mouse.
- No reading required to play: icons + voice prompts for pre-readers.
- **Calibration:** outline silhouette; live check "I can see your head ✓ / hands ✓";
  hints for too close / too far / off-center. Knees optional (head + hands alone are playable).
- **Demo mode** when camera denied: pointer/touch controls one virtual hand bumper; banner
  explains camera is optional. Game must be fully playable this way (also used for automated tests).
- Colorblind-safe balloon palette; golden balloon also has a star icon, not color-only.
- Reduced-motion setting: disables confetti/particles.
- Sound + voice + music toggles, persisted.

---

## 7. Internationalization (EN + ID)

### 7.1 Architecture

- `src/i18n/index.ts` exposes:
  ```ts
  type Locale = 'en' | 'id';
  function detectLocale(): Locale;              // localStorage → navigator.language ('id*' → id) → 'en'
  function setLocale(l: Locale): void;          // persists, emits event, updates <html lang>
  function t(key: string, params?: Record<string, string | number>): string; // {name} interpolation
  ```
- **Zero hardcoded user-facing strings** in scenes/components — everything via `t()`.
  Add an ESLint rule or a test that greps scenes for suspicious string literals.
- Language switcher (🇬🇧 English / 🇮🇩 Indonesia) on Menu **and** Pause; switching mid-game
  re-renders HUD instantly without restarting the round.
- First run: Language scene with two big flag buttons, auto-detected locale preselected.
- Voice prompts: `speechSynthesis` with `lang: 'en-US' | 'id-ID'`; if no voice for the locale,
  skip voice silently (SFX still play). Never block gameplay on voice.
- Numbers via `Intl.NumberFormat(locale)` (ID uses `.` thousands separator).
- Avoid plural-dependent strings (Indonesian has no plural inflection). Use "Balloons: {n}" style.
- Locale JSONs must have **identical key sets** — enforced by `i18n.test.ts`.

### 7.2 Complete string table (implement both JSON files from this)

| Key | English (`en.json`) | Indonesian (`id.json`) |
|---|---|---|
| `game.title` | Balloon Keep-Up! | Jaga Balon! |
| `game.tagline` | Don't let the balloons touch the ground! | Jangan biarkan balon menyentuh tanah! |
| `menu.play` | Play | Main |
| `menu.zen` | Zen Mode (no losing) | Mode Santai (tanpa kalah) |
| `menu.challenge` | 60-Second Challenge | Tantangan 60 Detik |
| `menu.howTo` | How to Play | Cara Bermain |
| `menu.settings` | Settings | Pengaturan |
| `menu.parents` | For Parents | Untuk Orang Tua |
| `menu.best` | Best: {n} | Terbaik: {n} |
| `difficulty.easy` | Easy | Mudah |
| `difficulty.medium` | Medium | Sedang |
| `difficulty.hard` | Hard | Sulit |
| `language.title` | Choose your language | Pilih bahasamu |
| `permission.title` | Camera needed to see your moves | Kamera diperlukan untuk melihat gerakanmu |
| `permission.body` | The camera picture stays on this device. Nothing is sent anywhere. | Gambar kamera tetap di perangkat ini. Tidak ada yang dikirim ke mana pun. |
| `permission.allow` | Turn On Camera | Nyalakan Kamera |
| `permission.skip` | Play Without Camera | Main Tanpa Kamera |
| `calibration.title` | Stand where I can see you! | Berdirilah agar kamu terlihat! |
| `calibration.head` | I can see your head | Kepalamu terlihat |
| `calibration.hands` | I can see your hands | Tanganmu terlihat |
| `calibration.tooClose` | Take two steps back! | Mundur dua langkah! |
| `calibration.tooFar` | Come a little closer! | Maju sedikit! |
| `calibration.center` | Stand in the middle! | Berdiri di tengah! |
| `calibration.ready` | Ready? Let's go! | Siap? Ayo mulai! |
| `play.score` | Score | Skor |
| `play.time` | Time | Waktu |
| `play.combo` | Combo ×{n} | Kombo ×{n} |
| `play.hearts` | Hearts | Nyawa |
| `play.paused` | Paused | Jeda |
| `play.playerLost` | I can't see you! Come back to the camera. | Kamu tidak terlihat! Kembali ke depan kamera. |
| `play.resume` | Keep Playing | Lanjut Main |
| `play.quit` | Back to Menu | Kembali ke Menu |
| `play.demoBanner` | Camera off — use your finger or mouse! | Kamera mati — gunakan jari atau mouse! |
| `countdown.three` | 3 | 3 |
| `countdown.two` | 2 | 2 |
| `countdown.one` | 1 | 1 |
| `countdown.go` | Go! | Mulai! |
| `gameover.title` | Great job! | Hebat sekali! |
| `gameover.score` | You scored {n} points! | Kamu mendapat {n} poin! |
| `gameover.newBest` | New best score! | Skor terbaik baru! |
| `gameover.again` | Play Again | Main Lagi |
| `gameover.menu` | Menu | Menu |
| `howto.line1` | Balloons fall from the sky. | Balon jatuh dari langit. |
| `howto.line2` | Bump them with your hands, head, or knees! | Sentuh balon dengan tangan, kepala, atau lututmu! |
| `howto.line3` | Don't let them touch the ground. | Jangan biarkan balon menyentuh tanah. |
| `howto.line4` | Gold balloons are worth triple! | Balon emas nilainya tiga kali lipat! |
| `settings.sound` | Sound Effects | Efek Suara |
| `settings.music` | Music | Musik |
| `settings.voice` | Voice | Suara Panduan |
| `settings.showBumpers` | Show glowing circles | Tampilkan lingkaran bercahaya |
| `settings.reducedMotion` | Calm visuals (less confetti) | Tampilan tenang (lebih sedikit konfeti) |
| `settings.language` | Language | Bahasa |
| `parents.title` | For Parents | Untuk Orang Tua |
| `parents.privacy` | All camera processing happens on this device. No images, video, or personal data ever leave the browser. Nothing is uploaded. | Semua pemrosesan kamera terjadi di perangkat ini. Tidak ada gambar, video, atau data pribadi yang keluar dari peramban. Tidak ada yang diunggah. |
| `parents.tip` | Play in a bright room, 1.5–2 meters from the camera. | Bermain di ruangan terang, 1,5–2 meter dari kamera. |
| `voice.go` | Go! | Ayo! |
| `voice.golden` | Golden balloon! | Balon emas! |
| `voice.miss` | Oh no! Try again! | Yah! Coba lagi! |
| `voice.great` | Great job! | Hebat! |

> ID copy above is natural, kid-friendly Bahasa Indonesia. A native-speaker review pass is a
> Phase 3 task, but ship with these strings — do not machine-translate at runtime.

---

## 8. Milestones & Acceptance Criteria

```mermaid
gantt
  title Balloon Keep-Up! — build order
  dateFormat YYYY-MM-DD
  axisFormat %b %d
  section M1 Skeleton
  Vite+TS+Phaser, webcam bg, MoveNet dots        :m1, 2027-01-04, 2d
  section M2 Core play
  Bumpers, balloon physics, impulse, demo mode   :m2, after m1, 3d
  section M3 Game loop
  Scenes, modes, scoring, hearts, difficulty     :m3, after m2, 3d
  section M4 i18n
  Locale module, both JSONs, switcher, voice     :m4, after m3, 2d
  section M5 Polish
  Calibration, lost-player, art, sfx, settings   :m5, after m4, 3d
  section M6 Ship
  Kid testing, perf pass, deploy, parent note    :m6, after m5, 2d
```

**M1 — Skeleton.** Vite+TS+Phaser boots; mirrored video background; MoveNet running; 5 keypoints
drawn as dots aligned with the body. *Accept:* mapping unit tests pass; ≥ 25 FPS laptop; dots
stick to hands/head when moving.

**M2 — Core play.** Bumper circles with torso scaling + smoothing; balloons spawn, drift, bump
with §4.4 impulse; demo mode via pointer. *Accept:* a player can keep 3 balloons up for 30 s;
no balloon tunnels through a fast-moving hand (use Phaser overlap on enlarged bodies or substeps);
250 ms cooldown verified.

**M3 — Game loop.** All scenes from §3; Classic/Zen/Challenge; difficulty table §4.5; scoring,
combos, golden balloons, hearts, best scores. *Accept:* full round each mode start→finish; state
transitions match the diagram incl. auto-pause on player lost; best scores persist.

**M4 — i18n.** Locale module + both JSON files from §7.2; first-run language scene; switcher on
Menu+Pause; voice prompts; `Intl` numbers. *Accept:* key-set equality test passes; switching
language mid-round updates all visible text without restart; `navigator.language = 'id-ID'`
preselects Indonesian; no hardcoded strings found by the grep test.

**M5 — Polish.** Calibration coach, framing hints, settings toggles, real sprites/SFX (CC0),
confetti (respect reduced-motion), golden balloon sparkle. *Accept:* camera-denied path fully
playable; lost-player pause kind and localized; colorblind check on palette.

**M6 — Ship.** Test with ≥ 2 real kids (one Indonesian-speaking if possible); tune constants from
observation; FPS pass on a tablet; deploy static build; parent privacy note visible from menu.
*Accept:* 20 FPS on mid-range tablet; Safari iOS works (user-gesture camera start, `playsinline`);
Lighthouse performance ≥ 85.

---

## 9. Edge Cases Checklist (implement all)

- [ ] Camera permission denied → demo mode, no dead end
- [ ] No camera hardware → demo mode
- [ ] Camera in use by another app → localized error + demo mode offer
- [ ] Player leaves frame → 3 s grace → kind auto-pause (balloons freeze)
- [ ] Player returns → resume with 3-2-1 countdown
- [ ] Only upper body visible → head+hands playable; knee bumpers just inactive
- [ ] Two people in frame → MoveNet SinglePose picks one; document as known v1 limit
- [ ] Tab hidden (`visibilitychange`) → auto-pause, suspend audio, stop detector loop
- [ ] Window resize / orientation change → recompute mapping (§4.1), rescale balloons proportionally
- [ ] Very low FPS (< 15 for 5 s) → halve inference rate, show subtle "performance mode" note
- [ ] `localStorage` unavailable (private mode) → in-memory fallback, no crash
- [ ] `speechSynthesis` missing/no locale voice → silent skip
- [ ] Rapid language switching → no duplicated HUD text or stale strings

## 10. Deployment — GitHub Pages (fully static)

The entire game is a static build. No backend, no server-side code, no runtime API calls.

### Requirements the agent must implement

1. **Vite base path.** Read from env so local dev and Pages both work:
   ```ts
   // vite.config.ts
   export default defineConfig({
     base: process.env.VITE_BASE ?? '/',
   });
   ```
   The deploy workflow sets `VITE_BASE=/<repo-name>/`. All asset URLs (sprites, audio,
   models, locale JSONs) must be referenced via Vite-imported URLs or `import.meta.env.BASE_URL`
   — never absolute `/assets/...` paths.
2. **Self-host the MoveNet model.** Download MoveNet SinglePose Lightning weights into
   `public/models/movenet-lightning/` and pass `modelUrl` pointing at
   `${import.meta.env.BASE_URL}models/movenet-lightning/model.json`.
   Result: **zero external network requests at runtime** (also enables offline PWA later).
3. **tfjs WebGL backend only.** Do not use the WASM-threads backend — it needs COOP/COEP
   headers that GitHub Pages cannot set. WebGL works on Pages as-is.
4. **Camera works on Pages** because Pages serves HTTPS (secure context). Never rely on
   `file://` for testing; use `vite dev` / `vite preview`.
5. **No client-side router paths.** All navigation is Phaser scenes in one `index.html`,
   so Pages' lack of SPA rewrite rules is a non-issue. Do not add path-based routing.

### GitHub Actions workflow (`.github/workflows/deploy.yml`)

```yaml
name: Deploy to GitHub Pages
on:
  push:
    branches: [main]
permissions:
  contents: read
  pages: write
  id-token: write
concurrency:
  group: pages
  cancel-in-progress: true
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 20, cache: npm }
      - run: npm ci
      - run: npm test
      - run: npm run build
        env:
          VITE_BASE: /${{ github.event.repository.name }}/
      - uses: actions/upload-pages-artifact@v3
        with: { path: dist }
  deploy:
    needs: build
    runs-on: ubuntu-latest
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    steps:
      - id: deployment
        uses: actions/deploy-pages@v4
```

*Accept:* push to `main` → game live at `https://<user>.github.io/<repo>/`; camera prompt
appears and works; Network tab shows **no third-party requests** after load.

---

## 11. Out of Scope for v1 (do NOT build)

Two-player mode, online leaderboards/accounts, ads, analytics, native apps, additional languages
(but keep i18n ready), pose *matching* mini-games, hazard objects (bombs/spikes).

---

## Rendering notes

Mermaid diagrams render on GitHub/Obsidian/VitePress. KaTeX math (`$$…$$`) renders on GitHub,
Obsidian, and Docusaurus; elsewhere use `pandoc --katex`.
