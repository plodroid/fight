# Progress

One checklist per milestone. A box is ticked only with evidence: a passing test, a screenshot that was looked at, or a measured number.

## M0: Repo, CI, Firebase, Pages, docs

- [x] pnpm workspace, `apps/game` Vite + strict TS, `version.json`, `.env.example`
- [x] Hello screen in the Lost Woods palette (parallax woods, fireflies, pixel title), whole-number scaling, reduce-motion respected
- [x] Unit test for the UI target / scale math
- [x] Firebase project `plodroid-fight`: web app, Firestore + RTDB in europe-west1, deny-all rules deployed
- [x] Firebase config in code (`apps/game/src/config.ts`)
- [x] `ci.yml`: typecheck, unit tests, build
- [x] `web.yml`: Pages deploy from `main`
- [x] Living docs: ARCHITECTURE, PROGRESS, DECISIONS
- [x] Exit check: hello screen live at https://plodroid.github.io/fight/ (build 49fd986, checked at 1920×1080); CI green on `dev` and `main`

Deferred from the full `ci.yml` list (spec 16.5), each added with the milestone that gives it something to check: lint (M1), determinism (M2), fit (M3), maps (M5), rules (M6), Playwright smoke (M1).

## M1: Engine core

- [ ] Fixed 60 Hz accumulator loop, interpolated render, 4-step catch-up cap, pause on hidden
- [ ] `packages/sim`: fixed-point, LUT trig, isqrt, xorshift32 in state, one `Int32Array`, 16-snapshot ring, per-frame checksum
- [ ] ESLint with the sim boundary rule
- [ ] WebGL 1 sprite batcher, indexed `LUMINANCE_ALPHA` sprites + palette texture, sharp-bilinear upscale, context-loss recovery
- [ ] OFL pixel font baked into the UI atlas
- [ ] Input: keyboard, Gamepad API, remote mode, `NativeInput` Kotlin bridge, 16-bit action mask
- [ ] Audio buses (master, music, effects, UI), streamed music element, sfx sprite
- [ ] Debug overlay (F3 / DS4 / remote code)
- [ ] Playwright smoke in CI
- [ ] Exit: placeholder fighter runs and jumps at 60 fps on the API 30 TV emulator

## M2: Combat

- [ ] Moves as data, 5 weapons + unarmed, knockback, hitstun, hitstop, DI, dodge, KOs, respawn
- [ ] Camera, HUD cards, bots (4 difficulties), 4 local players
- [ ] Determinism tests (Node + 3 browsers)
- [ ] Exit: a fun 4-bot match; determinism green

## M3: Rig and cosmetics

- [ ] 13-bone puppet, slots and draw order, fit contract, sprite compiler, OKLCH dye ramps, locker
- [ ] Exit: fit tests green on the starter kit; plodroid approves 10 sample items

## M4: Menus, motion, music, shop UI

- [ ] All screens in spec 11.4, focus spring, dither wipes, music system with crossfades
- [ ] Exit: full menu flow on the TV with the remote only

## M5: Maps

- [ ] 10 biomes, tilesets, 100 maps, validator, thumbnails, map select
- [ ] Exit: all 100 maps pass validation

## M6: Online

- [ ] Auth, account linking, profiles, economy, rules + emulator tests, matchmaking, rooms, rollback
- [ ] Exit: two browsers and the TV emulator finish an online match; rules tests green

## M7: Shells and updates

- [ ] Capacitor tv/mobile, Tauri EXE, PWA, OTA (Capgo, Tauri updater, service worker), release pipeline
- [ ] Exit: a tag produces all 4 outputs; an OTA update applies on the TV

## M8: Content, polish, real-TV performance

- [ ] Exit: section 3 budgets met on plodroid's TCL; QA checklist passed

## Session log 2026-11-26 (paused mid-M1)

- [x] `packages/content`: Lost Woods palette, `tuning.json`, 6 weapons × 11 moves as data, map format types
- [x] `packages/sim`: fixed-point sim (one Int32Array, 528 ints), xorshift32, sin LUT, swept collision, jumps/coyote/buffers/short hop, wall cling, dodge/dash/gravity cancel, attacks with charge, knockback + DI + hitstun + hitstop + KO prediction, projectiles, weapon drops/throw, hazards, KOs/respawn, stock/timed end, checksum
- [x] Bots (4 levels, delayed observation)
- [ ] Knockback calibration (`calibrate.test.ts` skipped until tuned)
- [ ] Next: determinism tests, then the WebGL renderer + input + audio in `apps/game`
