# Architecture

FIGHT is one TypeScript web build shipped four ways (website, Android TV APK, Android mobile APK, Windows EXE) with peer-to-peer crossplay. The primary target is a 2 GB TCL Android TV, so every choice is judged there first. Full spec: `FIGHT_BUILD_PROMPT.md` (kept by plodroid).

## Shape

```text
            apps/game (Vite + TS, canvas only)
           /        |         |          \
   GitHub Pages   Capacitor  Capacitor   Tauri v2
   (web + PWA)    tv flavor  mobile      (Windows EXE)
           \        |         |          /
            WebRTC data channels (rollback, P2P mesh)
                         |
         Firebase Spark: Auth, Firestore, Realtime DB
         (accounts, coins, matchmaking, signaling only)
```

- **Simulation** (`packages/sim`, M1): fixed 60 Hz, integer fixed-point (1 px = 256), whole state in one `Int32Array`, seeded xorshift32, no DOM, no `Math.*` floats. Same on every device, which is what makes rollback and crossplay work.
- **Render** (`apps/game/src/render`, M1): WebGL 1 sprite batcher into a low-res target, sharp-bilinear upscale. UI is a 480×270 target widened up to 21:9 (`src/view.ts`).
- **Net** (`packages/net`, M6): rollback over WebRTC, signaling through Realtime Database.
- **Content** (`packages/content`): palette, cosmetics, weapons, moves, maps as data.
- **Updates**: everything except the native shells ships as OTA bundles from Pages (Capgo on Android, Tauri updater, service worker on web).

## What exists now (M0)

| Path | What |
| --- | --- |
| `apps/game` | Vite app, hello screen (Canvas 2D, will be replaced by the M1 renderer) |
| `apps/game/src/config.ts` | `GAME_NAME` constant and the public Firebase web config |
| `apps/game/src/view.ts` | UI target size + whole-number display scale |
| `firebase/` | `firebase.json`, deny-all Firestore and RTDB rules (deployed) |
| `version.json` | web `version`, shell `nativeVersion`, `netVersion` |
| `.github/workflows/ci.yml` | typecheck, unit tests, build on every push |
| `.github/workflows/web.yml` | deploy `apps/game/dist` to Pages on push to `main` |

Packages under `packages/` are added in the milestone that first needs them, not before.

## Services

| Service | Value |
| --- | --- |
| Website | https://plodroid.github.io/fight/ |
| Firebase project | `plodroid-fight` (Spark plan, no billing) |
| Firestore | `(default)`, europe-west1 |
| Realtime Database | `plodroid-fight-default-rtdb`, europe-west1 |

## Run

```sh
pnpm install
pnpm dev          # http://localhost:5173/fight/
pnpm typecheck && pnpm test && pnpm build
```

Deploy Firebase rules (needs `firebase login`): `cd firebase && npx firebase-tools deploy --only firestore:rules,database`.
