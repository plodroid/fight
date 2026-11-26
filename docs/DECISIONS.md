# Decisions

Newest last. Format: decision, reason, date.

1. **Toolchain versions: pnpm 12, Vite 8, TypeScript 7, Vitest 5, Node 22.** Latest stable on the start date; the spec fixes the tools, not the versions. 2026-11-26.
2. **Firebase project id `plodroid-fight`, display name FIGHT.** Id can't change later and shouldn't depend on the working title. 2026-11-26.
3. **Firebase set up through the logged-in Firebase CLI** (project, web app, Firestore, default RTDB instance) because the Firebase MCP server failed to connect and Chrome wasn't reachable. Same API as the MCP tools. 2026-11-26.
4. **Firestore and Realtime Database both in `europe-west1`.** Closest to Algeria; location can't be changed later. 2026-11-26.
5. **Both databases deny all reads and writes until M6.** Nothing uses them yet; the real rules ship with emulator tests. 2026-11-26.
6. **No `storageBucket` in the client config.** Cloud Storage needs Blaze; files live on GitHub Pages. 2026-11-26.
7. **Hello screen uses Canvas 2D and a hand-drawn 5×7 font.** M0 needs a hello screen only; the WebGL batcher and OFL pixel font land in M1 and replace it. 2026-11-26.
8. **ESLint deferred to M1.** Its first real job is the `packages/sim` boundary rule (no DOM, no float `Math`), and `packages/sim` arrives in M1. `tsc --strict` covers M0. 2026-11-26.
9. **`main` is the default branch; work happens on `dev`.** Pages deploys from `main`, and the `github-pages` environment only accepts the default branch. 2026-11-26.
10. **Cloud Functions upgrade path (not taken).** Coins and purchases are guarded by Firestore rules on Spark (spec 9.5). If the game ever moves to Blaze, move coin grants into a callable function that verifies match results (both peers' reported checksums) before granting, and drop the per-write cap. 2026-11-26.
