// Shared fixtures for sim tests and tools (no DOM).
import { NSLOTS, type MapData } from '@fight/content';
import { F_DMG, F_FACE, F_GROUND, F_KOS, F_ST, F_VX, F_VY, F_WEAPON, F_X, F_Y, fo, H_PHASE, IN_HEAVY, IN_LIGHT, IN_DOWN, IN_LEFT, IN_RIGHT, MODE_STOCK, MODE_TRAINING, PH_PLAY, ST_DEAD, ST_IDLE, ST_OUT, F_STOCKS } from './layout';
import { Sim, type MatchConfig } from './sim';
import { Bot } from './bot';

export const TEST_MAP: MapData = {
  id: 'test_steps', name: 'Test Steps', biome: 'firefly_glade', competitive: true,
  size: [720, 400], camera: [40, 20, 640, 340], blast: [-180, -220, 1080, 840],
  solids: [[200, 300, 320, 60]],
  soft: [[230, 230, 80], [410, 230, 80], [320, 170, 80]],
  spawns: [[260, 300], [460, 300], [300, 230], [420, 230]],
  weaponSpawns: [[360, 170], [270, 230], [450, 230]],
  hazards: [], decor: 'glade_set_b', music: 'battle_glade',
};

export function cfg(n: number, seed = 7, mode = MODE_STOCK): MatchConfig {
  return {
    mode, stocks: 3, timeFrames: 8 * 60 * 60, teams: false, seed,
    players: Array.from({ length: n }, (_, i) => ({ team: i, pair: [1 + (i % 5), 1 + ((i + 2) % 5)] as [number, number], autoFace: true })),
  };
}

/** Runs a bot match and returns per-frame checksums. */
export function botMatch(frames: number, seed: number, levels = [3, 2, 1, 3], map: MapData = TEST_MAP): { sim: Sim; sums: Uint32Array } {
  const sim = new Sim(map, cfg(levels.length, seed));
  const bots = levels.map((l, i) => new Bot(i, l, seed * 31 + i, sim));
  const inputs = new Uint16Array(4);
  const sums = new Uint32Array(frames);
  for (let f = 0; f < frames; f++) {
    for (let i = 0; i < bots.length; i++) inputs[i] = bots[i]!.think(sim);
    sim.step(inputs);
    sums[f] = sim.checksum();
  }
  return { sim, sums };
}

/** Lowest damage (step 5) at which `weapon`'s `slot` KOs a target from mid-stage, or -1 up to 400. */
export function koThreshold(weapon: number, slot: number, map: MapData = TEST_MAP): number {
  const stageMid = 360 * 256, inputs = new Uint16Array(2);
  for (let dmg = 0; dmg <= 400; dmg += 5) {
    const sim = new Sim(map, { ...cfg(2), mode: MODE_TRAINING });
    const s = sim.s, a = fo(0), t = fo(1);
    s[H_PHASE] = PH_PLAY;
    for (const [o, x] of [[a, stageMid - 8 * 256], [t, stageMid + 8 * 256]] as const) {
      s[o + F_X] = x; s[o + F_Y] = 300 * 256; s[o + F_GROUND] = 1; s[o + F_ST] = ST_IDLE; s[o + F_VX] = 0; s[o + F_VY] = 0;
    }
    s[a + F_FACE] = 1; s[a + F_WEAPON] = weapon; s[t + F_DMG] = dmg;
    const heavy = slot >= 6, dirBits = slot % 3 === 1 ? IN_RIGHT : slot % 3 === 2 ? IN_DOWN : 0;
    const air = slot >= 3 && slot < 6;
    if (air) { s[a + F_Y] = 280 * 256; s[a + F_GROUND] = 0; s[a + F_ST] = 1; s[t + F_Y] = 280 * 256; s[t + F_GROUND] = 0; s[t + F_ST] = 1; }
    let ko = false, hit = false;
    for (let f = 0; f < 400; f++) {
      inputs[0] = f === 0 ? (heavy ? IN_HEAVY : IN_LIGHT) | dirBits : 0;
      inputs[1] = 0;
      sim.step(inputs);
      if (air && !hit) { s[t + F_VY] = 0; s[t + F_Y] = 280 * 256; s[t + F_VX] = 0; }
      if (s[t + F_DMG] !== dmg) hit = true;
      if (s[t + F_ST] === ST_DEAD || s[t + F_ST] === ST_OUT) { ko = true; break; }
    }
    if (ko) return dmg;
  }
  return -1;
}

export { NSLOTS, F_KOS, F_STOCKS, IN_LEFT };
