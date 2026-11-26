// Bots are input devices (spec 6.6): they read the state and write the same 16-bit mask a
// player would. Utility AI; difficulty sets reaction delay, accuracy and aggression.
// Seeded and integer-only, so replays and tests are stable.
import { NSLOTS, S_AD, S_AN, S_AS, S_GD, S_GN, S_GS, S_HD, S_HN, S_HS, S_REC, T } from '@fight/content';
import {
  D_ACTIVE, D_X, D_Y, dro, F_ACTIVE, F_DMG, F_DODGECD, F_FACE, F_GP, F_GROUND, F_JUMPS, F_MOVE, F_ON, F_REC, F_SF,
  F_ST, F_TEAM, F_VX, F_VY, F_WEAPON, F_X, F_Y, fo, H_NF, H_PHASE, H_TEAMS, IN_DODGE, IN_DOWN, IN_HEAVY, IN_JUMP,
  IN_LEFT, IN_LIGHT, IN_RIGHT, IN_UP, MAX_DROPS, PH_PLAY, ST_ATTACK, ST_DEAD, ST_OUT, ST_RESPAWN, ST_STUN,
} from './layout';
import { CMOVES, type Sim } from './sim';

export interface BotLevel { name: string; react: number; acc: number; aggr: number; dodge: number }
// acc / aggr / dodge are chances out of 256.
export const BOT_LEVELS: BotLevel[] = [
  { name: 'Easy', react: 24, acc: 120, aggr: 70, dodge: 10 },
  { name: 'Normal', react: 16, acc: 170, aggr: 120, dodge: 45 },
  { name: 'Hard', react: 10, acc: 215, aggr: 170, dodge: 90 },
  { name: 'Brutal', react: 6, acc: 245, aggr: 215, dodge: 140 },
];

const HIST = 32, FIELDS = 8; // per fighter per frame: x y st vx vy dmg face sf
const P = T.P;

export class Bot {
  private seed: number;
  private readonly hist = new Int32Array(HIST * 4 * FIELDS);
  private frame = 0;
  private prev = 0;
  private holdDir = 0;
  private holdT = 0;
  private stageX0 = 0; private stageX1 = 0; private stageTop = 0;
  readonly level: BotLevel;

  constructor(readonly idx: number, level: number, seed: number, sim: Sim) {
    this.level = BOT_LEVELS[Math.max(0, Math.min(3, level))]!;
    this.seed = (seed | 0) || 0x1234567;
    // Main stage = widest solid.
    const sol = sim.map.solids;
    let best = -1, bw = -1;
    for (let k = 0; k < sim.map.nSolids; k++) { const w = sol[k * 4 + 2]! - sol[k * 4]!; if (w > bw) { bw = w; best = k; } }
    if (best >= 0) { this.stageX0 = sol[best * 4]!; this.stageX1 = sol[best * 4 + 2]!; this.stageTop = sol[best * 4 + 1]!; }
    else { this.stageX0 = sim.map.cam[0]!; this.stageX1 = sim.map.cam[2]!; this.stageTop = sim.map.cam[3]!; }
  }

  private rand(n: number): number {
    let x = this.seed;
    x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
    this.seed = x;
    return (x >>> 0) % n;
  }

  private roll(chance256: number) { return this.rand(256) < chance256; }

  /** Observed (delayed) value of fighter j. */
  private seen(j: number, field: number): number {
    const f = (this.frame - this.level.react + HIST * 4) % HIST;
    return this.hist[(f * 4 + j) * FIELDS + field]!;
  }

  /** Returns this frame's input mask. Call once per simulation step, before sim.step(). */
  think(sim: Sim): number {
    const s = sim.s, nf = s[H_NF]!, me = fo(this.idx);
    // Record history.
    const slot = this.frame % HIST;
    for (let j = 0; j < nf; j++) {
      const q = fo(j), h = (slot * 4 + j) * FIELDS;
      this.hist[h] = s[q + F_X]!; this.hist[h + 1] = s[q + F_Y]!; this.hist[h + 2] = s[q + F_ST]!; this.hist[h + 3] = s[q + F_VX]!;
      this.hist[h + 4] = s[q + F_VY]!; this.hist[h + 5] = s[q + F_DMG]!; this.hist[h + 6] = s[q + F_FACE]!; this.hist[h + 7] = s[q + F_MOVE]! * 128 + s[q + F_SF]!;
    }
    this.frame++;
    const st = s[me + F_ST]!;
    if (s[H_PHASE] !== PH_PLAY || this.frame <= this.level.react || st === ST_DEAD || st === ST_OUT) return this.out(0);
    if (st === ST_RESPAWN) return this.out(this.frame % 40 === 0 ? IN_DOWN : 0);

    const x = s[me + F_X]!, y = s[me + F_Y]!, grounded = s[me + F_GROUND]!;
    const myMid = (this.stageX0 + this.stageX1) >> 1;

    // 1. Recover when off stage.
    const off = x < this.stageX0 - P(4) || x > this.stageX1 + P(4) || y > this.stageTop + P(8);
    if (!grounded && off && st !== ST_STUN) return this.out(this.recover(sim, me, x, y, myMid));
    if (st === ST_STUN) {
      // Directional influence toward the stage.
      const dir = x < myMid ? IN_RIGHT : IN_LEFT;
      return this.out(dir | IN_UP);
    }

    // 2. Pick the nearest opponent (as seen with delay).
    let tgt = -1, bestD = 0x7fffffff;
    for (let j = 0; j < nf; j++) {
      if (j === this.idx) continue;
      const q = fo(j);
      if (!s[q + F_ACTIVE]) continue;
      const tst = this.seen(j, 2);
      if (tst === ST_DEAD || tst === ST_OUT || tst === ST_RESPAWN || s[q + F_ST] === ST_OUT) continue;
      if (s[H_TEAMS] && s[q + F_TEAM] === s[me + F_TEAM]) continue;
      const dx = this.seen(j, 0) - x, dy = this.seen(j, 1) - y;
      const d = (dx < 0 ? -dx : dx) + (dy < 0 ? -dy : dy);
      if (d < bestD) { bestD = d; tgt = j; }
    }

    // 3. Weapon pickup when unarmed and nobody is right on top of us.
    if (!s[me + F_WEAPON] && bestD > P(70)) {
      let dk = -1, dd = 0x7fffffff;
      for (let k = 0; k < MAX_DROPS; k++) {
        const d = dro(k);
        if (!s[d + D_ACTIVE]) continue;
        const ddx = s[d + D_X]! - x, ad = (ddx < 0 ? -ddx : ddx) + ((s[d + D_Y]! - y) < 0 ? y - s[d + D_Y]! : s[d + D_Y]! - y);
        if (ad < dd) { dd = ad; dk = k; }
      }
      if (dk >= 0 && dd < P(400)) return this.out(this.goto(sim, me, s[dro(dk) + D_X]!, s[dro(dk) + D_Y]!));
    }
    if (tgt < 0) return this.out(this.goto(sim, me, myMid, this.stageTop));

    const tx = this.seen(tgt, 0), ty = this.seen(tgt, 1), tst = this.seen(tgt, 2), tdmg = this.seen(tgt, 5);
    const dx = tx - x, dy = ty - y, adx = dx < 0 ? -dx : dx;

    // 4. Dodge on reads: a nearby opponent is winding up an attack facing us.
    if (tst === ST_ATTACK && adx < P(48) && dy > -P(40) && dy < P(40) && s[me + F_DODGECD] === 0) {
      const tface = this.seen(tgt, 6);
      if ((tface > 0) === (dx < 0) && this.roll(this.level.dodge >> 2)) return this.out(IN_DODGE | (grounded ? 0 : dx < 0 ? IN_RIGHT : IN_LEFT));
    }

    // 5. Attack if a move would connect.
    if (st !== ST_ATTACK && this.roll(this.level.aggr)) {
      const mask = this.chooseAttack(sim, me, dx, dy, tdmg, grounded);
      if (mask) return this.out(mask);
    }

    // 6. Edge-guard: opponent off stage, wait near the edge on their side.
    const toff = tx < this.stageX0 || tx > this.stageX1 || ty > this.stageTop + P(8);
    if (toff && grounded) {
      const edge = tx < myMid ? this.stageX0 + P(18) : this.stageX1 - P(18);
      return this.out(this.goto(sim, me, edge, this.stageTop));
    }

    // 7. Approach to a comfortable spacing (closer when aggressive).
    const want = P(16 + ((256 - this.level.aggr) >> 4));
    let mask = 0;
    if (adx > want) mask |= dx > 0 ? IN_RIGHT : IN_LEFT;
    else if (adx < P(8) && this.roll(40)) mask |= dx > 0 ? IN_LEFT : IN_RIGHT;
    if (dy < -P(36) && grounded && this.roll(60)) mask |= IN_JUMP;
    else if (dy > P(30) && grounded && s[me + F_ON] !== 0 && this.roll(40)) mask |= IN_DOWN;
    else if (!grounded && dy < -P(30) && s[me + F_VY]! > 0 && s[me + F_JUMPS]! > 0 && this.roll(30)) mask |= IN_JUMP;
    if (grounded && this.roll(4)) mask |= IN_JUMP; // keep it lively
    return this.out(mask);
  }

  private recover(sim: Sim, me: number, x: number, y: number, mid: number): number {
    const s = sim.s;
    const toward = x < mid ? IN_RIGHT : IN_LEFT;
    let mask = toward;
    const below = y > this.stageTop - P(10);
    const vy = s[me + F_VY]!;
    if (below && vy > -P(1)) {
      if (s[me + F_JUMPS]! > 0) mask |= IN_JUMP;
      else if (!s[me + F_REC]) mask |= IN_HEAVY;
      else if (s[me + F_DODGECD] === 0 && y > this.stageTop + P(20)) mask |= IN_DODGE | IN_UP;
    }
    return mask;
  }

  private goto(sim: Sim, me: number, gx: number, gy: number): number {
    const s = sim.s, x = s[me + F_X]!, y = s[me + F_Y]!, grounded = s[me + F_GROUND]!;
    const dx = gx - x;
    let mask = 0;
    if (dx > P(6)) mask |= IN_RIGHT; else if (dx < -P(6)) mask |= IN_LEFT;
    if (gy < y - P(28) && (grounded || (s[me + F_VY]! > 0 && s[me + F_JUMPS]! > 0))) mask |= IN_JUMP;
    else if (gy > y + P(20) && grounded && s[me + F_ON] !== 0) mask |= IN_DOWN;
    return mask;
  }

  /** Finds a move whose hitbox would cover the (delayed) target; returns the input to start it. */
  private chooseAttack(sim: Sim, me: number, dx: number, dy: number, tdmg: number, grounded: number): number {
    const s = sim.s, w = s[me + F_WEAPON]!;
    const heavyWanted = tdmg >= 90 || this.roll(50);
    const slots = grounded ? (heavyWanted ? HEAVY_G : LIGHT_G) : (heavyWanted ? HEAVY_A : LIGHT_A);
    const face = dx >= 0 ? 1 : -1;
    for (let n = 0; n < slots.length; n++) {
      const slot = slots[n]!;
      if (!grounded && slot === S_REC && s[me + F_REC]) continue;
      const mv = CMOVES[w * NSLOTS + slot]!;
      let hit = false;
      // Projectile moves: in line horizontally.
      if (mv.shot) hit = (dy > -P(30) && dy < P(12)) && (dx < 0 ? -dx : dx) < P(200);
      for (let h = 0; h < mv.hits.length && !hit; h++) {
        const hd = mv.hits[h]!;
        const travel = mv.velF.length ? mv.velX[0]! * 6 : 0;
        const bx0 = hd.x - P(4), bx1 = hd.x + hd.w + P(4) + (travel > 0 ? travel : 0);
        const fx = dx * face;
        if (fx + P(7) > bx0 && fx - P(7) < bx1 && dy > hd.y - P(2) && dy - P(30) < hd.y + hd.h + P(2)) hit = true;
      }
      if (!hit) continue;
      if (!this.roll(this.level.acc)) return 0; // misjudged
      const btn = slot >= S_HN ? IN_HEAVY : IN_LIGHT;
      const dir = slot === S_GS || slot === S_AS || slot === S_HS ? (face > 0 ? IN_RIGHT : IN_LEFT)
        : slot === S_GD || slot === S_AD || slot === S_HD ? IN_DOWN : 0;
      return btn | dir;
    }
    return 0;
  }

  /** Buttons must be pressed, not held: release before pressing again. */
  private out(mask: number): number {
    const btn = IN_JUMP | IN_LIGHT | IN_HEAVY | IN_DODGE;
    let m = mask;
    if (m & this.prev & btn) m &= ~(this.prev & btn);
    // Hold a movement choice for a few frames to avoid jitter.
    const dir = m & (IN_LEFT | IN_RIGHT);
    if (dir) { this.holdDir = dir; this.holdT = 3; } else if (this.holdT > 0) { this.holdT--; m |= this.holdDir; }
    this.prev = m;
    return m;
  }
}

const LIGHT_G = [S_GS, S_GN, S_GD];
const HEAVY_G = [S_HS, S_HN, S_HD, S_GS, S_GN];
const LIGHT_A = [S_AS, S_AN, S_AD];
const HEAVY_A = [S_REC, S_AS, S_AN];
