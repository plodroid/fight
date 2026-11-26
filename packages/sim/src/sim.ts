// Deterministic fixed-step simulation (spec 5.2, 6). Integers only: subpixels (1 px = 256),
// angles in 1/256 turns via SIN lookup, xorshift32 RNG stored in the state.
// Never allocates inside step().
import { MOVES, NSLOTS, S_AD, S_AN, S_AS, S_GD, S_GN, S_GP, S_GS, S_HD, S_HN, S_HS, S_REC, T, THROW, type MapData } from '@fight/content';
import {
  D_ACTIVE, D_AGE, D_GROUND, D_VY, D_X, D_Y, DODGE_AIR, DODGE_NEUTRAL, DODGE_SPOT, dro, EV_BOUNCE, EV_COUNT,
  EV_DASH, EV_DODGE, EV_DROP, EV_EMOTE, EV_END, EV_FIGHT, EV_HIT, EV_JUMP, EV_KO, EV_LAND, EV_PICKUP, EV_RESPAWN,
  EV_ROCK, EV_SHOT, EV_SWING, EV_THROW, EV_WALLJUMP, EVSIZE, F_ABTN, F_ABUF, F_ACTIVE, F_AUTOFACE, F_CHARGE,
  F_COYOTE, F_DBUF, F_DMG, F_DODGECD, F_DODGEKIND, F_DROP, F_EMOTE, F_FACE, F_FALLS, F_FASTFALL, F_GCANCEL, F_GP,
  F_GROUND, F_HIT_MOVE, F_HITMASK, F_HITT, F_IDLE, F_INPUT, F_INVULN, F_JBUF, F_JHELD, F_JUMPS, F_KOS, F_KOT,
  F_LANDT, F_LASTHIT, F_LASTHITT, F_MFRAME, F_MOVE, F_NEXTW, F_ON, F_PAIR_A, F_PAIR_B, F_PREVIN, F_REC, F_RESPAWN,
  F_RESPY, F_SCORE, F_SF, F_ST, F_STOCKS, F_STOP, F_STUN, F_TBUF, F_TEAM, F_TOUCHW, F_TURN, F_VX, F_VY, F_WALL,
  F_WALLJ, F_WEAPON, F_X, F_Y, fo, H_CLOCK, H_DROP_T, H_ENDT, H_FRAME, H_MODE, H_NF, H_PHASE, H_RNG, H_TEAMS,
  H_TIMER, H_WINNER, IN_DODGE, IN_DOWN, IN_EMOTE, IN_HEAVY, IN_JUMP, IN_LEFT, IN_LIGHT, IN_RIGHT, IN_THROW, IN_UP,
  MAX_DROPS, MAX_EVENTS, MAX_FIGHTERS, MAX_HAZARDS, MAX_PROJ, MODE_STOCK, MODE_TIMED, MODE_TRAINING, P_ACTIVE,
  P_AGE, P_ANG, P_BASE, P_DMG, P_GRAV, P_GROW, P_KIND, P_LIFE, P_OWNER, P_VX, P_VY, P_WEAPON, P_X, P_Y, PH_COUNTDOWN,
  PH_END, PH_PLAY, PK_ARROW, PK_ROCK, PK_WEAPON, po, ST_AIR, ST_ATTACK, ST_DASH, ST_DEAD, ST_DODGE, ST_EMOTE,
  ST_IDLE, ST_LAND, ST_OUT, ST_RESPAWN, ST_STUN, ST_THROW, ST_WALL, STATE_SIZE, ZBASE, ZSIZE,
} from './layout';
import { SIN } from './lut';

const P = T.P;
const NONE = -2147483648;
const HW = T.hurtHW, HH = T.hurtH;
const KO_CREDIT_FRAMES = 360;

export const sin256 = (a: number) => SIN[a & 255];
export const cos256 = (a: number) => SIN[(a + 64) & 255];
const mulDiv = (a: number, b: number, c: number) => ((a * b) / c) | 0; // truncates toward zero, symmetric

/** Integer square root (floor). */
export function isqrt(n: number): number {
  if (n <= 0) return 0;
  let x = n, y = (x + 1) >> 1;
  while (y < x) { x = y; y = ((x + ((n / x) | 0)) / 2) | 0; }
  return x;
}

// ---------- compiled data (sim units) ----------

interface CHit { f0: number; f1: number; x: number; y: number; w: number; h: number; dmg: number; base: number; growth: number; ang: number }
interface CShot { f: number; x: number; y: number; vx: number; vy: number; grav: number; dmg: number; base: number; growth: number; ang: number; life: number }
export interface CMove {
  frames: number; cancel: number; grav: number; air: boolean; endOnLand: boolean; landLag: number; charge: number;
  hits: CHit[]; velF: Int32Array; velX: Int32Array; velY: Int32Array; shot: CShot | null; slot: number;
}

export const CMOVES: CMove[] = [];
for (let w = 0; w < MOVES.length; w++) {
  for (let sl = 0; sl < NSLOTS; sl++) {
    const m = MOVES[w]![sl]!;
    CMOVES.push({
      frames: m.frames, cancel: m.cancel, grav: m.grav, air: m.air, endOnLand: m.endOnLand, landLag: m.landLag,
      charge: m.charge, slot: sl,
      hits: m.hits.map((h) => ({ f0: h.f0, f1: h.f1, x: P(h.box[0]), y: P(h.box[1]), w: P(h.box[2]), h: P(h.box[3]), dmg: h.dmg, base: P(h.base), growth: P(h.growth), ang: h.ang & 255 })),
      velF: Int32Array.from(m.vel.map((v) => v[0])),
      velX: Int32Array.from(m.vel.map((v) => (v[1] === null ? NONE : P(v[1])))),
      velY: Int32Array.from(m.vel.map((v) => (v[2] === null ? NONE : P(v[2])))),
      shot: m.shot ? { ...m.shot, x: P(m.shot.x), y: P(m.shot.y), vx: P(m.shot.vx), vy: P(m.shot.vy), grav: P(m.shot.grav), base: P(m.shot.base), growth: P(m.shot.growth), ang: m.shot.ang & 255 } : null,
    });
  }
}

// Hazard kinds compiled to ints.
const HZ_LIFT = 1, HZ_ORBIT = 2, HZ_CRUMBLE = 3, HZ_SINK = 4, HZ_BOUNCE = 5, HZ_PUSH = 6, HZ_ROCKS = 7;

export interface CompiledMap {
  data: MapData;
  solids: Int32Array; nSolids: number;   // x0 y0 x1 y1
  soft: Int32Array; nSoft: number;       // x0 x1 y
  blast: Int32Array;                     // x0 y0 x1 y1
  spawns: Int32Array; wspawns: Int32Array; nWs: number;
  hz: Int32Array; nHz: number;           // per hazard 10 ints: kind, p0..p8
  dynIdx: Int32Array;                    // hazard → dynamic platform slot or -1
  nDyn: number;
  cam: Int32Array;                       // x0 y0 x1 y1
}

export function compileMap(m: MapData): CompiledMap {
  const solids = new Int32Array(m.solids.length * 4);
  m.solids.forEach((r, i) => solids.set([P(r[0]), P(r[1]), P(r[0] + r[2]), P(r[1] + r[3])], i * 4));
  const soft = new Int32Array(m.soft.length * 3);
  m.soft.forEach((p, i) => soft.set([P(p[0]), P(p[0] + p[2]), P(p[1])], i * 3));
  const hz = new Int32Array(MAX_HAZARDS * 10);
  const dynIdx = new Int32Array(MAX_HAZARDS).fill(-1);
  let nDyn = 0;
  const hs = m.hazards.slice(0, MAX_HAZARDS);
  hs.forEach((h, i) => {
    const o = i * 10;
    switch (h.kind) {
      case 'lift': hz.set([HZ_LIFT, P(h.w), P(h.a[0]), P(h.a[1]), P(h.b[0]), P(h.b[1]), Math.max(2, h.period)], o); dynIdx[i] = nDyn++; break;
      case 'orbit': hz.set([HZ_ORBIT, P(h.w), P(h.c[0]), P(h.c[1]), P(h.r), Math.max(2, h.period)], o); dynIdx[i] = nDyn++; break;
      case 'crumble': hz.set([HZ_CRUMBLE, P(h.plat[2]), P(h.plat[0]), P(h.plat[1]), h.delay, h.respawn], o); dynIdx[i] = nDyn++; break;
      case 'sink': hz.set([HZ_SINK, P(h.plat[2]), P(h.plat[0]), P(h.plat[1]), P(h.depth), Math.max(1, P(h.speed))], o); dynIdx[i] = nDyn++; break;
      case 'bounce': hz.set([HZ_BOUNCE, P(h.rect[0]), P(h.rect[1]), P(h.rect[0] + h.rect[2]), P(h.rect[1] + h.rect[3]), P(h.power)], o); break;
      case 'push': hz.set([HZ_PUSH, P(h.rect[0]), P(h.rect[1]), P(h.rect[0] + h.rect[2]), P(h.rect[1] + h.rect[3]), P(h.force), Math.max(1, h.period), h.on], o); break;
      case 'rocks': hz.set([HZ_ROCKS, P(h.x0), P(h.x1), P(h.y), Math.max(30, h.interval)], o); break;
    }
  });
  const b = m.blast, c = m.camera;
  return {
    data: m, solids, nSolids: m.solids.length, soft, nSoft: m.soft.length,
    blast: Int32Array.from([P(b[0]), P(b[1]), P(b[0] + b[2]), P(b[1] + b[3])]),
    spawns: pts(m.spawns),
    wspawns: pts(m.weaponSpawns), nWs: m.weaponSpawns.length,
    hz, nHz: hs.length, dynIdx, nDyn,
    cam: Int32Array.from([P(c[0]), P(c[1]), P(c[0] + c[2]), P(c[1] + c[3])]),
  };
}

export interface PlayerConfig { team: number; pair: [number, number]; autoFace: boolean }
export interface MatchConfig {
  mode: number;        // MODE_STOCK | MODE_TIMED | MODE_TRAINING
  stocks: number;
  timeFrames: number;  // timed length, or the stock-mode cap
  teams: boolean;      // 2v2: friendly fire off
  seed: number;
  players: PlayerConfig[];
}

const isSide = (slot: number) => slot === S_GS || slot === S_AS || slot === S_HS;

export class Sim {
  readonly s = new Int32Array(STATE_SIZE);
  readonly ev = new Int32Array(MAX_EVENTS * EVSIZE);
  nev = 0;
  readonly map: CompiledMap;
  // Dynamic platforms derived from state each step (never stored): x0 x1 y active dx dy
  readonly dyn = new Int32Array(MAX_HAZARDS * 6);
  private readonly hA = new Int32Array(32);
  private readonly hT = new Int32Array(32);
  private readonly hK = new Int32Array(32);
  private nh = 0;

  constructor(map: MapData | CompiledMap, readonly cfg: MatchConfig) {
    this.map = 'solids' in map && map.solids instanceof Int32Array ? (map as CompiledMap) : compileMap(map as MapData);
    const s = this.s;
    s[H_RNG] = (cfg.seed | 0) || 0x2545f491;
    s[H_NF] = cfg.players.length;
    s[H_MODE] = cfg.mode;
    s[H_TEAMS] = cfg.teams ? 1 : 0;
    s[H_PHASE] = cfg.mode === MODE_TRAINING ? PH_PLAY : PH_COUNTDOWN;
    s[H_TIMER] = T.countdownFrames;
    s[H_WINNER] = -1;
    s[H_DROP_T] = 120;
    const m = this.map;
    const midX = (m.cam[0] + m.cam[2]) >> 1;
    for (let i = 0; i < cfg.players.length && i < MAX_FIGHTERS; i++) {
      const o = fo(i), p = cfg.players[i]!;
      const sp = (i % (m.spawns.length >> 1)) * 2;
      s[o + F_ACTIVE] = 1;
      s[o + F_X] = m.spawns[sp]!;
      s[o + F_Y] = m.spawns[sp + 1]!;
      s[o + F_FACE] = s[o + F_X] <= midX ? 1 : -1;
      s[o + F_ST] = ST_AIR;
      s[o + F_STOCKS] = cfg.mode === MODE_STOCK ? cfg.stocks : 0;
      s[o + F_TEAM] = cfg.teams ? p.team : i;
      s[o + F_PAIR_A] = p.pair[0];
      s[o + F_PAIR_B] = p.pair[1];
      s[o + F_AUTOFACE] = p.autoFace ? 1 : 0;
      s[o + F_JUMPS] = T.airJumps;
    }
  }

  // ---------- small helpers ----------

  private rand(): number {
    const s = this.s;
    let x = s[H_RNG]!;
    x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
    s[H_RNG] = x;
    return x >>> 0;
  }

  private emit(t: number, a: number, b: number, c: number, d: number, e: number) {
    if (this.nev >= MAX_EVENTS) return;
    const k = this.nev++ * EVSIZE, ev = this.ev;
    ev[k] = t; ev[k + 1] = a; ev[k + 2] = b; ev[k + 3] = c; ev[k + 4] = d; ev[k + 5] = e;
  }

  checksum(): number {
    const s = this.s;
    let h = 0x811c9dc5 | 0;
    for (let i = 0; i < s.length; i++) { h ^= s[i]!; h = Math.imul(h, 0x01000193); }
    return h >>> 0;
  }

  save(into: Int32Array) { into.set(this.s); }
  load(from: Int32Array) { this.s.set(from); }

  moveOf(o: number): CMove { return CMOVES[this.s[o + F_MOVE]!]!; }

  isInvuln(o: number): boolean {
    const s = this.s, st = s[o + F_ST];
    if (s[o + F_INVULN]! > 0 || st === ST_RESPAWN || st === ST_DEAD || st === ST_OUT) return true;
    return (st === ST_DODGE) && s[o + F_SF]! >= T.dodgeInvulnFrom && s[o + F_SF]! <= T.dodgeInvulnTo;
  }

  // ---------- step ----------

  step(inputs: ArrayLike<number>) {
    const s = this.s, m = this.map;
    this.nev = 0;
    const phase = s[H_PHASE];
    if (phase === PH_COUNTDOWN) {
      const t = --s[H_TIMER]!;
      if (t === 120 || t === 60 || t === 0) this.emit(t === 0 ? EV_FIGHT : EV_COUNT, t / 60, 0, 0, 0, 0);
      if (t <= 0) s[H_PHASE] = PH_PLAY;
    } else if (phase === PH_END) s[H_ENDT]++;
    const live = s[H_PHASE] === PH_PLAY;

    this.updateDynamic();
    const nf = s[H_NF]!;
    for (let i = 0; i < nf; i++) this.updateFighter(i, live ? (inputs[i]! & 0xffff) : 0);
    this.updateProjectiles();
    this.detectHits();
    this.applyHits();
    this.updateDrops(live);
    this.updateHazards(live);
    this.checkKOs();
    if (live) { s[H_CLOCK]++; this.checkEnd(); }
    s[H_FRAME]++;
  }

  // ---------- dynamic platforms ----------

  private liftPos(h: number, frame: number, out: number) {
    // Writes x-center, y into dyn scratch slot `out`.
    const m = this.map, hz = m.hz, d = this.dyn, o = h * 10;
    const kind = hz[o]!;
    if (kind === HZ_LIFT) {
      const per = hz[o + 6]!, t = frame % per, half = per >> 1;
      const k = t < half ? t : per - t; // 0..half..0
      d[out] = hz[o + 2]! + mulDiv(hz[o + 4]! - hz[o + 2]!, k, half);
      d[out + 1] = hz[o + 3]! + mulDiv(hz[o + 5]! - hz[o + 3]!, k, half);
    } else {
      const per = hz[o + 5]!, a = mulDiv(frame % per, 256, per);
      d[out] = hz[o + 2]! + mulDiv(hz[o + 4]!, cos256(a), 16384);
      d[out + 1] = hz[o + 3]! + mulDiv(hz[o + 4]!, sin256(a), 16384);
    }
  }

  private updateDynamic() {
    const s = this.s, m = this.map, hz = m.hz, d = this.dyn, f = s[H_FRAME]!;
    for (let h = 0; h < m.nHz; h++) {
      const k = m.dynIdx[h]!;
      if (k < 0) continue;
      const o = h * 10, kind = hz[o]!, w = hz[o + 1]!, q = k * 6, z = ZBASE + h * ZSIZE;
      if (kind === HZ_LIFT || kind === HZ_ORBIT) {
        this.liftPos(h, f - 1, q);
        const px = d[q]!, py = d[q + 1]!;
        this.liftPos(h, f, q);
        const cx = d[q]!, cy = d[q + 1]!;
        d[q] = cx - (w >> 1); d[q + 1] = cx + (w >> 1); d[q + 2] = cy; d[q + 3] = 1; d[q + 4] = cx - px; d[q + 5] = cy - py;
      } else if (kind === HZ_CRUMBLE) {
        d[q] = hz[o + 2]!; d[q + 1] = hz[o + 2]! + w; d[q + 2] = hz[o + 3]!; d[q + 3] = s[z]! >= 0 ? 1 : 0; d[q + 4] = 0; d[q + 5] = 0;
      } else {
        d[q] = hz[o + 2]!; d[q + 1] = hz[o + 2]! + w; d[q + 2] = hz[o + 3]! + s[z]!; d[q + 3] = 1; d[q + 4] = 0; d[q + 5] = s[z]! - s[z + 1]!;
      }
    }
  }

  private updateHazards(live: boolean) {
    const s = this.s, m = this.map, hz = m.hz, nf = s[H_NF]!;
    for (let h = 0; h < m.nHz; h++) {
      const o = h * 10, kind = hz[o]!, z = ZBASE + h * ZSIZE, k = m.dynIdx[h]!;
      if (kind === HZ_CRUMBLE || kind === HZ_SINK) {
        let occupied = 0;
        for (let i = 0; i < nf; i++) { const fo_ = fo(i); if (s[fo_ + F_GROUND] && s[fo_ + F_ON] === 2 + k) occupied = 1; }
        if (kind === HZ_CRUMBLE) {
          if (s[z]! < 0) s[z]++;
          else if (occupied || s[z]! > 0) { s[z]++; if (s[z]! >= hz[o + 4]!) s[z] = -hz[o + 5]!; }
        } else {
          s[z + 1] = s[z]!;
          s[z] = occupied ? Math.min(hz[o + 4]!, s[z]! + hz[o + 5]!) : Math.max(0, s[z]! - (hz[o + 5]! >> 1));
        }
      } else if (kind === HZ_ROCKS && live) {
        if (s[H_CLOCK]! % hz[o + 4]! === hz[o + 4]! - 1) {
          const x = hz[o + 1]! + (this.rand() % Math.max(1, hz[o + 2]! - hz[o + 1]!));
          this.spawnProj(PK_ROCK, -1, x, hz[o + 3]!, 0, 0, P(0.18), 10, P(3), P(4.5), 192, 0, 240);
          this.emit(EV_ROCK, x, hz[o + 3]!, 0, 0, 0);
        }
      }
    }
  }

  // ---------- fighters ----------

  private updateFighter(i: number, input: number) {
    const s = this.s, o = fo(i);
    if (!s[o + F_ACTIVE]) return;
    const st0 = s[o + F_ST]!;
    if (st0 === ST_OUT) return;
    s[o + F_INPUT] = input;
    const prev = s[o + F_PREVIN]!;
    const pressed = input & ~prev;
    s[o + F_PREVIN] = input;

    // Input buffers (also during hitstop, so actions can be buffered).
    if (pressed & IN_JUMP) s[o + F_JBUF] = T.jumpBuffer; else if (s[o + F_JBUF]! > 0) s[o + F_JBUF]--;
    if (pressed & (IN_LIGHT | IN_HEAVY)) { s[o + F_ABUF] = T.attackBuffer; s[o + F_ABTN] = pressed & (IN_LIGHT | IN_HEAVY); } else if (s[o + F_ABUF]! > 0) s[o + F_ABUF]--;
    if (pressed & IN_DODGE) s[o + F_DBUF] = 6; else if (s[o + F_DBUF]! > 0) s[o + F_DBUF]--;
    if (pressed & IN_THROW) s[o + F_TBUF] = 6; else if (s[o + F_TBUF]! > 0) s[o + F_TBUF]--;

    if (s[o + F_STOP]! > 0) { s[o + F_STOP]--; return; }

    if (s[o + F_DODGECD]! > 0) s[o + F_DODGECD]--;
    if (s[o + F_INVULN]! > 0) s[o + F_INVULN]--;
    if (s[o + F_GCANCEL]! > 0) s[o + F_GCANCEL]--;
    if (s[o + F_DROP]! > 0) s[o + F_DROP]--;
    if (s[o + F_TURN]! > 0) s[o + F_TURN]--;
    if (s[o + F_HITT]! > 0) s[o + F_HITT]--;
    if (s[o + F_LANDT]! > 0) s[o + F_LANDT]--;
    if (!s[o + F_GROUND] && s[o + F_COYOTE]! > 0) s[o + F_COYOTE]--;

    // Short hop: releasing Jump within the window cuts the rise.
    if (s[o + F_JHELD]! > 0) {
      if (input & IN_JUMP) { if (++s[o + F_JHELD]! > T.shortHopWindow) s[o + F_JHELD] = 0; }
      else { if (s[o + F_VY]! < 0) s[o + F_VY] = mulDiv(s[o + F_VY]!, 1, 2); s[o + F_JHELD] = 0; }
    }

    // Riding a moving platform.
    if (s[o + F_GROUND] && s[o + F_ON]! >= 2) {
      const q = (s[o + F_ON]! - 2) * 6, d = this.dyn;
      if (d[q + 3]) { s[o + F_X] += d[q + 4]!; s[o + F_Y] = d[q + 2]!; }
    }
    if (s[o + F_GROUND] && !this.supported(o)) this.leaveGround(o);

    const dirX = ((input & IN_RIGHT) ? 1 : 0) - ((input & IN_LEFT) ? 1 : 0);
    const dirY = ((input & IN_DOWN) ? 1 : 0) - ((input & IN_UP) ? 1 : 0);

    switch (s[o + F_ST]) {
      case ST_DEAD: this.updateDead(i, o); return;
      case ST_RESPAWN: this.updateRespawn(o, input); return;
      case ST_IDLE: case ST_AIR: this.free(i, o, input, pressed, dirX, dirY); break;
      case ST_ATTACK: this.updateAttack(i, o, input, pressed, dirX, dirY); break;
      case ST_DODGE: this.updateDodge(i, o, input, pressed, dirX, dirY); break;
      case ST_DASH: this.updateDash(i, o, input, pressed, dirX, dirY); break;
      case ST_STUN: this.updateStun(o); break;
      case ST_WALL: this.updateWall(i, o, input, pressed, dirX, dirY); break;
      case ST_LAND: if (--s[o + F_SF]! <= 0) this.setFree(o); this.groundFriction(o); break;
      case ST_THROW: if (++s[o + F_SF]! >= THROW.frames) this.setFree(o); else if (s[o + F_GROUND]) this.groundFriction(o); else this.airDrift(o, dirX); break;
      case ST_EMOTE:
        if ((pressed & ~IN_EMOTE) || ++s[o + F_SF]! >= 120) { this.setFree(o); this.free(i, o, input, pressed, dirX, dirY); }
        else this.groundFriction(o);
        break;
    }
    this.physics(i, o, input, pressed, dirX, dirY);
  }

  private setFree(o: number) {
    const s = this.s;
    s[o + F_ST] = s[o + F_GROUND] ? ST_IDLE : ST_AIR;
    s[o + F_SF] = 0;
  }

  private supported(o: number): boolean {
    const s = this.s, m = this.map, x = s[o + F_X]!, y = s[o + F_Y]!;
    const sol = m.solids;
    for (let k = 0; k < m.nSolids; k++) {
      const q = k * 4;
      if (y === sol[q + 1] && x + HW > sol[q]! && x - HW < sol[q + 2]!) { s[o + F_ON] = 0; return true; }
    }
    if (s[o + F_DROP]! > 0) return false;
    const sf = m.soft;
    for (let k = 0; k < m.nSoft; k++) {
      const q = k * 3;
      if (y === sf[q + 2] && x >= sf[q]! && x <= sf[q + 1]!) { s[o + F_ON] = 1; return true; }
    }
    const d = this.dyn;
    for (let k = 0; k < m.nDyn; k++) {
      const q = k * 6;
      if (d[q + 3] && y === d[q + 2] && x >= d[q]! && x <= d[q + 1]!) { s[o + F_ON] = 2 + k; return true; }
    }
    return false;
  }

  private leaveGround(o: number) {
    const s = this.s;
    s[o + F_GROUND] = 0;
    s[o + F_COYOTE] = T.coyote;
    if (s[o + F_ST] === ST_IDLE) s[o + F_ST] = ST_AIR;
  }

  private land(i: number, o: number) {
    const s = this.s;
    const wasVy = s[o + F_VY]!;
    s[o + F_GROUND] = 1;
    s[o + F_VY] = 0;
    s[o + F_JUMPS] = T.airJumps;
    s[o + F_REC] = 0; s[o + F_GP] = 0; s[o + F_WALLJ] = 0; s[o + F_COYOTE] = 0;
    s[o + F_LANDT] = 6;
    const st = s[o + F_ST]!;
    if (st === ST_AIR || st === ST_WALL) {
      if (s[o + F_FASTFALL]) { s[o + F_ST] = ST_LAND; s[o + F_SF] = T.landLag; } else s[o + F_ST] = ST_IDLE;
    } else if (st === ST_STUN) {
      s[o + F_ST] = ST_LAND; s[o + F_SF] = 8; s[o + F_STUN] = 0;
    } else if (st === ST_ATTACK) {
      const mv = this.moveOf(o);
      if (mv.endOnLand) { s[o + F_ST] = ST_LAND; s[o + F_SF] = mv.landLag; }
    } else if (st === ST_DODGE && s[o + F_DODGEKIND] !== DODGE_SPOT) {
      // Landing out of an air dodge keeps the dodge timing (wavedash-lite) but becomes a ground dodge.
      s[o + F_DODGEKIND] = DODGE_SPOT;
    }
    s[o + F_FASTFALL] = 0;
    this.emit(EV_LAND, i, s[o + F_X]!, s[o + F_Y]!, wasVy, 0);
  }

  private face(o: number, dirX: number) { if (dirX !== 0) this.s[o + F_FACE] = dirX; }

  /** Free states: idle on ground, or airborne. Tries actions, then movement. */
  private free(i: number, o: number, input: number, pressed: number, dirX: number, dirY: number) {
    const s = this.s;
    if (this.tryActions(i, o, input, pressed, dirX, dirY)) return;
    const grounded = s[o + F_GROUND];
    if (dirX !== 0) { this.face(o, dirX); s[o + F_IDLE] = 0; } else if (input === 0) s[o + F_IDLE]++; else s[o + F_IDLE] = 0;
    if (s[o + F_AUTOFACE] && s[o + F_IDLE] === T.idleFaceFrames) this.faceNearest(i, o);
    if (grounded) {
      if ((pressed & IN_DOWN) && s[o + F_ON] !== 0) { s[o + F_DROP] = T.dropThroughFrames; this.leaveGround(o); s[o + F_VY] = P(1); }
      else if ((pressed & IN_EMOTE) && dirX === 0) { s[o + F_ST] = ST_EMOTE; s[o + F_SF] = 0; s[o + F_EMOTE] = dirY > 0 ? 2 : dirY < 0 ? 0 : 1; this.emit(EV_EMOTE, i, s[o + F_EMOTE]!, 0, 0, 0); return; }
      this.run(o, dirX);
    } else {
      if ((pressed & IN_DOWN) && s[o + F_VY]! > -P(1.5)) { s[o + F_FASTFALL] = 1; if (s[o + F_VY]! < T.maxFall) s[o + F_VY] = T.maxFall; }
      this.airDrift(o, dirX);
      // Wall cling when pushing into a wall.
      const side = s[o + F_TOUCHW]!;
      if (side !== 0 && dirX === side && s[o + F_VY]! > -P(2)) {
        s[o + F_ST] = ST_WALL; s[o + F_WALL] = side; s[o + F_SF] = 0; s[o + F_FACE] = -side; s[o + F_VX] = 0; s[o + F_FASTFALL] = 0;
      }
    }
  }

  private faceNearest(i: number, o: number) {
    const s = this.s, nf = s[H_NF]!, x = s[o + F_X]!;
    let best = 0x7fffffff, dir = 0;
    for (let j = 0; j < nf; j++) {
      if (j === i) continue;
      const q = fo(j);
      if (!s[q + F_ACTIVE] || s[q + F_ST] === ST_DEAD || s[q + F_ST] === ST_OUT) continue;
      if (s[H_TEAMS] && s[q + F_TEAM] === s[o + F_TEAM]) continue;
      const dx = s[q + F_X]! - x, ad = dx < 0 ? -dx : dx;
      if (ad < best) { best = ad; dir = dx < 0 ? -1 : 1; }
    }
    if (dir !== 0 && dir !== s[o + F_FACE]) { s[o + F_FACE] = dir; s[o + F_TURN] = 3; }
  }

  private run(o: number, dirX: number) {
    const s = this.s;
    let vx = s[o + F_VX]!;
    if (dirX !== 0) {
      const target = dirX * T.runMax;
      if ((vx > T.runMax || vx < -T.runMax) && (vx > 0) === (dirX > 0)) vx = approach(vx, target, T.friction);
      else vx = approach(vx, target, (vx > 0) === (dirX > 0) || vx === 0 ? T.runAccel : T.runAccel + T.friction);
    } else vx = approach(vx, 0, T.friction);
    s[o + F_VX] = vx;
  }

  private groundFriction(o: number) {
    const s = this.s;
    if (s[o + F_GROUND]) s[o + F_VX] = approach(s[o + F_VX]!, 0, T.friction);
  }

  private airDrift(o: number, dirX: number) {
    const s = this.s;
    let vx = s[o + F_VX]!;
    if (vx > T.airMax || vx < -T.airMax) {
      // Carried momentum (knockback, dash jumps) decays with drag toward air max.
      vx = mulDiv(vx, T.drag, 256);
      if (dirX !== 0 && (vx > 0) !== (dirX > 0)) vx = approach(vx, 0, T.airAccel);
      if (vx < T.airMax && vx > -T.airMax) vx = vx > 0 ? T.airMax : -T.airMax;
    } else if (dirX !== 0) vx = approach(vx, dirX * T.airMax, T.airAccel);
    else vx = approach(vx, 0, P(0.04));
    s[o + F_VX] = vx;
  }

  private tryActions(i: number, o: number, input: number, pressed: number, dirX: number, dirY: number): boolean {
    const s = this.s, grounded = s[o + F_GROUND]!;
    // Dodge / dash
    if (s[o + F_DBUF]! > 0) {
      if (grounded && dirX !== 0) {
        s[o + F_DBUF] = 0;
        s[o + F_ST] = ST_DASH; s[o + F_SF] = 0; s[o + F_FACE] = dirX; s[o + F_VX] = dirX * T.dashSpeed;
        this.emit(EV_DASH, i, dirX, 0, 0, 0);
        return true;
      }
      if (s[o + F_DODGECD] === 0) {
        s[o + F_DBUF] = 0;
        s[o + F_ST] = ST_DODGE; s[o + F_SF] = 0; s[o + F_DODGECD] = T.dodgeCooldown;
        if (grounded) { s[o + F_DODGEKIND] = DODGE_SPOT; }
        else if (dirX === 0 && dirY === 0) { s[o + F_DODGEKIND] = DODGE_NEUTRAL; s[o + F_VX] = mulDiv(s[o + F_VX]!, 1, 4); s[o + F_VY] = 0; s[o + F_GCANCEL] = T.dodgeFrames; }
        else {
          s[o + F_DODGEKIND] = DODGE_AIR;
          const diag = dirX !== 0 && dirY !== 0;
          const sp = diag ? mulDiv(T.airDodgeSpeed, 181, 256) : T.airDodgeSpeed;
          s[o + F_VX] = dirX * sp; s[o + F_VY] = dirY * sp;
          this.face(o, dirX);
        }
        s[o + F_FASTFALL] = 0;
        this.emit(EV_DODGE, i, s[o + F_DODGEKIND]!, 0, 0, 0);
        return true;
      }
    }
    // Jump
    if (s[o + F_JBUF]! > 0) {
      if (grounded || s[o + F_COYOTE]! > 0) {
        s[o + F_JBUF] = 0;
        s[o + F_VY] = -T.jumpGround; s[o + F_GROUND] = 0; s[o + F_COYOTE] = 0; s[o + F_ST] = ST_AIR; s[o + F_SF] = 0;
        s[o + F_JHELD] = (input & IN_JUMP) ? 1 : 0; s[o + F_FASTFALL] = 0;
        this.face(o, dirX);
        this.emit(EV_JUMP, i, 0, s[o + F_X]!, s[o + F_Y]!, 0);
        return true;
      }
      if (s[o + F_JUMPS]! > 0) {
        s[o + F_JBUF] = 0;
        s[o + F_JUMPS]--;
        s[o + F_VY] = -T.jumpAir; s[o + F_ST] = ST_AIR; s[o + F_SF] = 0; s[o + F_FASTFALL] = 0;
        if (dirX !== 0) { this.face(o, dirX); const vx = s[o + F_VX]!; if ((vx > 0) !== (dirX > 0) || (vx < T.airMax && vx > -T.airMax)) s[o + F_VX] = dirX * T.airMax; }
        this.emit(EV_JUMP, i, 1, s[o + F_X]!, s[o + F_Y]!, 0);
        return true;
      }
    }
    // Attack
    if (s[o + F_ABUF]! > 0) {
      const heavy = (s[o + F_ABTN]! & IN_HEAVY) !== 0;
      const groundStyle = grounded || s[o + F_GCANCEL]! > 0;
      let slot = -1;
      if (!heavy) slot = groundStyle ? (dirY > 0 ? S_GD : dirX !== 0 ? S_GS : S_GN) : (dirY > 0 ? S_AD : dirX !== 0 ? S_AS : S_AN);
      else if (groundStyle) slot = dirY > 0 ? S_HD : dirX !== 0 ? S_HS : S_HN;
      else if (dirY > 0) { if (!s[o + F_GP]) slot = S_GP; }
      else if (!s[o + F_REC]) slot = S_REC;
      if (slot >= 0) { this.startMove(i, o, slot, dirX); return true; }
      s[o + F_ABUF] = 0;
    }
    // Throw / pick up
    if (s[o + F_TBUF]! > 0) {
      s[o + F_TBUF] = 0;
      if (s[o + F_WEAPON]) { this.throwWeapon(i, o, dirX, dirY); return true; }
      this.tryPickup(i, o);
    }
    return false;
  }

  private startMove(i: number, o: number, slot: number, dirX: number) {
    const s = this.s;
    s[o + F_ABUF] = 0;
    s[o + F_ST] = ST_ATTACK;
    s[o + F_MOVE] = s[o + F_WEAPON]! * NSLOTS + slot;
    s[o + F_MFRAME] = 0; s[o + F_SF] = 0; s[o + F_CHARGE] = 0; s[o + F_HITMASK] = 0;
    s[o + F_IDLE] = 0;
    if (dirX !== 0 && dirX !== s[o + F_FACE]) { s[o + F_FACE] = dirX; s[o + F_TURN] = 3; }
    if (slot === S_REC) s[o + F_REC] = 1;
    if (slot === S_GP) s[o + F_GP] = 1;
    s[o + F_FASTFALL] = 0;
    this.emit(EV_SWING, i, slot, s[o + F_WEAPON]!, 0, 0);
  }

  private updateAttack(i: number, o: number, input: number, pressed: number, dirX: number, dirY: number) {
    const s = this.s, mv = this.moveOf(o);
    const f = s[o + F_MFRAME]!;
    s[o + F_SF] = f;
    if (f <= 2 && dirX !== 0 && dirX !== s[o + F_FACE] && isSide(mv.slot)) { s[o + F_FACE] = dirX; s[o + F_TURN] = 3; }
    const face = s[o + F_FACE]!;
    for (let k = 0; k < mv.velF.length; k++) {
      if (mv.velF[k] !== f) continue;
      if (mv.velX[k] !== NONE) s[o + F_VX] = face * mv.velX[k]!;
      if (mv.velY[k] !== NONE) { s[o + F_VY] = mv.velY[k]!; if (mv.velY[k]! < 0) { s[o + F_GROUND] = 0; } }
    }
    const sh = mv.shot;
    if (sh && sh.f === f) {
      this.spawnProj(PK_ARROW, i, s[o + F_X]! + face * sh.x, s[o + F_Y]! + sh.y, face * sh.vx, sh.vy, sh.grav,
        sh.dmg + mulDiv(sh.dmg, s[o + F_CHARGE]! * T.chargeBonusPct, 100 * T.chargeFrames), sh.base, sh.growth, face > 0 ? sh.ang : (128 - sh.ang) & 255, 0, sh.life);
      this.emit(EV_SHOT, i, 0, 0, 0, 0);
    }
    if (mv.charge && f === mv.charge && (input & IN_HEAVY) && s[o + F_CHARGE]! < T.chargeFrames) s[o + F_CHARGE]++;
    else s[o + F_MFRAME] = f + 1;
    if (!mv.air && s[o + F_GROUND] && (mv.velF.length === 0 || f > mv.velF[mv.velF.length - 1]!)) this.groundFriction(o);
    else if (mv.air && !s[o + F_GROUND]) this.airDrift(o, mv.slot === S_GP || mv.slot === S_REC ? 0 : dirX);
    if (s[o + F_MFRAME]! >= mv.frames) { this.setFree(o); return; }
    if (f >= mv.cancel && (pressed & (IN_JUMP | IN_DODGE | IN_LIGHT | IN_HEAVY))) {
      if (this.tryActions(i, o, input, pressed, dirX, dirY)) return;
    }
  }

  private updateDodge(i: number, o: number, input: number, pressed: number, dirX: number, dirY: number) {
    const s = this.s, f = ++s[o + F_SF]!;
    const kind = s[o + F_DODGEKIND];
    if (kind === DODGE_SPOT) this.groundFriction(o);
    else {
      s[o + F_VX] = mulDiv(s[o + F_VX]!, 230, 256);
      s[o + F_VY] = mulDiv(s[o + F_VY]!, 230, 256);
    }
    // Gravity cancel: attacks out of a neutral air dodge use ground moves.
    if (kind === DODGE_NEUTRAL && f >= 3 && s[o + F_ABUF]! > 0) {
      s[o + F_ST] = ST_AIR;
      if (this.tryActions(i, o, input, pressed & ~(IN_JUMP | IN_DODGE), dirX, dirY)) return;
      s[o + F_ST] = ST_DODGE;
    }
    if (f >= T.dodgeFrames) this.setFree(o);
  }

  private updateDash(i: number, o: number, input: number, pressed: number, dirX: number, dirY: number) {
    const s = this.s, f = ++s[o + F_SF]!;
    if (f < T.dashFrames - 4) s[o + F_VX] = s[o + F_FACE]! * T.dashSpeed;
    else this.run(o, dirX);
    if (f >= 3 && (pressed & IN_JUMP || s[o + F_JBUF]! > 0 || (f >= 5 && s[o + F_ABUF]! > 0))) {
      s[o + F_DBUF] = 0;
      if (this.tryActions(i, o, input, pressed, dirX, dirY)) return;
    }
    if (f >= T.dashFrames || !s[o + F_GROUND]) this.setFree(o);
  }

  private updateStun(o: number) {
    const s = this.s;
    s[o + F_VX] = mulDiv(s[o + F_VX]!, T.drag, 256);
    s[o + F_VY] = mulDiv(s[o + F_VY]!, T.drag, 256);
    if (--s[o + F_STUN]! <= 0) this.setFree(o);
  }

  private updateWall(i: number, o: number, input: number, pressed: number, dirX: number, dirY: number) {
    const s = this.s, side = s[o + F_WALL]!;
    s[o + F_SF]++;
    s[o + F_VX] = 0;
    if (s[o + F_TOUCHW] !== side || dirX === -side || dirY > 0) { s[o + F_ST] = ST_AIR; return; }
    if (s[o + F_JBUF]! > 0) {
      s[o + F_JBUF] = 0;
      if (s[o + F_WALLJ]! < T.wallJumps || s[o + F_JUMPS]! > 0) {
        if (s[o + F_WALLJ]! >= T.wallJumps) s[o + F_JUMPS]--; else s[o + F_WALLJ]++;
        s[o + F_ST] = ST_AIR; s[o + F_VX] = -side * T.wallJumpX; s[o + F_VY] = -T.wallJumpY; s[o + F_FACE] = -side;
        this.emit(EV_WALLJUMP, i, side, s[o + F_X]!, s[o + F_Y]!, 0);
        return;
      }
    }
    if (s[o + F_ABUF]! > 0 || s[o + F_DBUF]! > 0) {
      s[o + F_ST] = ST_AIR; s[o + F_FACE] = -side;
      this.tryActions(i, o, input, pressed, -side, dirY);
    }
  }

  private updateDead(i: number, o: number) {
    const s = this.s, m = this.map;
    if (--s[o + F_RESPAWN]! > 0) return;
    s[o + F_ST] = ST_RESPAWN; s[o + F_SF] = 0;
    s[o + F_X] = (m.cam[0] + m.cam[2]) >> 1;
    s[o + F_RESPY] = m.cam[1] + P(24);
    s[o + F_Y] = s[o + F_RESPY]!;
    s[o + F_VX] = 0; s[o + F_VY] = 0; s[o + F_DMG] = 0; s[o + F_GROUND] = 0;
    s[o + F_JUMPS] = T.airJumps; s[o + F_REC] = 0; s[o + F_GP] = 0; s[o + F_WEAPON] = 0;
    s[o + F_INVULN] = T.respawnInvuln;
    this.emit(EV_RESPAWN, i, s[o + F_X]!, s[o + F_Y]!, 0, 0);
  }

  private updateRespawn(o: number, input: number) {
    const s = this.s, f = ++s[o + F_SF]!;
    s[o + F_INVULN] = T.respawnInvuln;
    if (f <= T.respawnDescend) s[o + F_Y] = s[o + F_RESPY]! + mulDiv(P(60), f, T.respawnDescend);
    if (input !== 0 || f >= T.respawnDescend + 60) { s[o + F_ST] = ST_AIR; s[o + F_SF] = 0; s[o + F_VY] = 0; }
  }

  private throwWeapon(i: number, o: number, dirX: number, dirY: number) {
    const s = this.s, face = dirX !== 0 ? dirX : s[o + F_FACE]!;
    s[o + F_FACE] = face;
    let vx = T.throwSpeed, vy = -P(1.2);
    if (dirY < 0) { vx = mulDiv(T.throwSpeed, 150, 256); vy = -mulDiv(T.throwSpeed, 200, 256); }
    else if (dirY > 0 && !s[o + F_GROUND]) { vx = mulDiv(T.throwSpeed, 128, 256); vy = mulDiv(T.throwSpeed, 210, 256); }
    this.spawnProj(PK_WEAPON, i, s[o + F_X]! + face * P(THROW.x), s[o + F_Y]! + P(THROW.y), face * vx, vy, P(THROW.grav),
      T.throwDamage, P(THROW.base), P(THROW.growth), face > 0 ? THROW.ang : 128 - THROW.ang, s[o + F_WEAPON]!, THROW.life);
    s[o + F_WEAPON] = 0;
    s[o + F_ST] = ST_THROW; s[o + F_SF] = 0;
    this.emit(EV_THROW, i, 0, 0, 0, 0);
  }

  private tryPickup(i: number, o: number) {
    const s = this.s, x = s[o + F_X]!, y = s[o + F_Y]!;
    for (let k = 0; k < MAX_DROPS; k++) {
      const d = dro(k);
      if (!s[d + D_ACTIVE]) continue;
      const dx = s[d + D_X]! - x, dy = s[d + D_Y]! - y;
      if (dx < -P(14) || dx > P(14) || dy < -HH - P(6) || dy > P(8)) continue;
      s[d + D_ACTIVE] = 0;
      const nw = s[o + F_NEXTW]!;
      s[o + F_WEAPON] = nw ? s[o + F_PAIR_B]! : s[o + F_PAIR_A]!;
      s[o + F_NEXTW] = nw ^ 1;
      this.emit(EV_PICKUP, i, s[o + F_WEAPON]!, s[d + D_X]!, s[d + D_Y]!, 0);
      return;
    }
  }

  /** Gravity, drift caps and swept collision for one fighter. */
  private physics(i: number, o: number, input: number, pressed: number, dirX: number, dirY: number) {
    const s = this.s, st = s[o + F_ST]!;
    if (st === ST_DEAD || st === ST_OUT || st === ST_RESPAWN) return;
    const grounded = s[o + F_GROUND];
    if (!grounded) {
      let g = T.gravity;
      if (st === ST_ATTACK) g = mulDiv(g, this.moveOf(o).grav, 100);
      else if (st === ST_DODGE && s[o + F_DODGEKIND] !== DODGE_SPOT) g = 0;
      if (st === ST_WALL) s[o + F_VY] = T.wallSlide;
      else {
        if (s[o + F_FASTFALL]) g += P(0.35);
        let vy = s[o + F_VY]! + g;
        if (st !== ST_STUN && !(st === ST_ATTACK && this.moveOf(o).slot === S_GP)) {
          const cap = s[o + F_FASTFALL] ? T.fastFall : T.maxFall;
          if (vy > cap) vy = cap;
        }
        s[o + F_VY] = vy;
      }
    }
    this.pushZones(o);
    this.moveBody(i, o);
  }

  private pushZones(o: number) {
    const s = this.s, m = this.map, hz = m.hz, x = s[o + F_X]!, y = s[o + F_Y]! - (HH >> 1);
    for (let h = 0; h < m.nHz; h++) {
      const q = h * 10;
      if (hz[q] !== HZ_PUSH) continue;
      if (x < hz[q + 1]! || x > hz[q + 3]! || y < hz[q + 2]! || y > hz[q + 4]!) continue;
      if (s[H_CLOCK]! % hz[q + 6]! >= hz[q + 7]!) continue;
      s[o + F_VX] += hz[q + 5]!;
    }
  }

  private moveBody(i: number, o: number) {
    const s = this.s, m = this.map, sol = m.solids, sf = m.soft, d = this.dyn;
    const vx = s[o + F_VX]!, vy = s[o + F_VY]!;
    const avx = vx < 0 ? -vx : vx, avy = vy < 0 ? -vy : vy;
    const n = 1 + (((avx > avy ? avx : avy) / 1024) | 0); // ≤ 4 px per substep
    let x = s[o + F_X]!, y = s[o + F_Y]!;
    let doneX = 0, doneY = 0, blockedX = 0, landed = false;
    s[o + F_TOUCHW] = 0;
    for (let k = 1; k <= n; k++) {
      // X
      const tx = mulDiv(vx, k, n), sx = tx - doneX; doneX = tx;
      if (sx !== 0 && !blockedX) {
        x += sx;
        for (let q = 0; q < m.nSolids * 4; q += 4) {
          if (x + HW > sol[q]! && x - HW < sol[q + 2]! && y > sol[q + 1]! && y - HH < sol[q + 3]!) {
            if (sx > 0) { x = sol[q]! - HW; blockedX = 1; } else { x = sol[q + 2]! + HW; blockedX = -1; }
          }
        }
      }
      // Y
      const ty = mulDiv(vy, k, n), sy = ty - doneY; doneY = ty;
      if (sy !== 0 && !landed) {
        const py = y;
        y += sy;
        if (sy > 0) {
          for (let q = 0; q < m.nSolids * 4; q += 4) {
            if (x + HW > sol[q]! && x - HW < sol[q + 2]! && y > sol[q + 1]! && y - HH < sol[q + 3]! && py <= sol[q + 1]!) {
              y = sol[q + 1]!; landed = true; s[o + F_ON] = 0;
            }
          }
          if (!landed && s[o + F_DROP] === 0) {
            for (let q = 0; q < m.nSoft * 3; q += 3) {
              if (py <= sf[q + 2]! && y >= sf[q + 2]! && x >= sf[q]! && x <= sf[q + 1]!) { y = sf[q + 2]!; landed = true; s[o + F_ON] = 1; }
            }
            for (let k2 = 0; k2 < m.nDyn; k2++) {
              const q = k2 * 6;
              if (d[q + 3] && py <= d[q + 2]! - d[q + 5]! && y >= d[q + 2]! && x >= d[q]! && x <= d[q + 1]!) { y = d[q + 2]!; landed = true; s[o + F_ON] = 2 + k2; }
            }
          }
          // Any solid we started inside of (e.g., a platform moved into us): push out upward.
          if (!landed) {
            for (let q = 0; q < m.nSolids * 4; q += 4) {
              if (x + HW > sol[q]! && x - HW < sol[q + 2]! && y > sol[q + 1]! && y - HH < sol[q + 3]!) { y = py; s[o + F_VY] = 0; }
            }
          }
        } else {
          for (let q = 0; q < m.nSolids * 4; q += 4) {
            if (x + HW > sol[q]! && x - HW < sol[q + 2]! && y > sol[q + 1]! && y - HH < sol[q + 3]!) { y = sol[q + 3]! + HH; s[o + F_VY] = 0; }
          }
        }
      }
    }
    s[o + F_X] = x; s[o + F_Y] = y;
    if (blockedX) { s[o + F_VX] = 0; s[o + F_TOUCHW] = blockedX; }
    else if (!s[o + F_GROUND]) {
      // Touching a wall without moving into it still counts for clinging.
      for (let q = 0; q < m.nSolids * 4; q += 4) {
        if (y > sol[q + 1]! + P(4) && y - HH < sol[q + 3]!) {
          if (x + HW === sol[q]!) s[o + F_TOUCHW] = 1;
          else if (x - HW === sol[q + 2]!) s[o + F_TOUCHW] = -1;
        }
      }
    }
    if (landed && !s[o + F_GROUND]) {
      if (this.bounce(i, o)) return;
      this.land(i, o);
    }
  }

  private bounce(i: number, o: number): boolean {
    const s = this.s, m = this.map, hz = m.hz, x = s[o + F_X]!, y = s[o + F_Y]!;
    for (let h = 0; h < m.nHz; h++) {
      const q = h * 10;
      if (hz[q] !== HZ_BOUNCE) continue;
      if (x < hz[q + 1]! || x > hz[q + 3]! || y < hz[q + 2]! || y > hz[q + 4]!) continue;
      s[o + F_VY] = -hz[q + 5]!; s[o + F_JUMPS] = T.airJumps; s[o + F_REC] = 0; s[o + F_GP] = 0;
      if (s[o + F_ST] === ST_ATTACK && this.moveOf(o).endOnLand) this.setFree(o);
      this.emit(EV_BOUNCE, i, x, y, 0, 0);
      return true;
    }
    return false;
  }

  // ---------- projectiles ----------

  private spawnProj(kind: number, owner: number, x: number, y: number, vx: number, vy: number, grav: number,
    dmg: number, base: number, growth: number, ang: number, weapon: number, life: number) {
    const s = this.s;
    for (let k = 0; k < MAX_PROJ; k++) {
      const q = po(k);
      if (s[q + P_ACTIVE]) continue;
      s[q + P_ACTIVE] = 1; s[q + P_KIND] = kind; s[q + P_OWNER] = owner; s[q + P_X] = x; s[q + P_Y] = y;
      s[q + P_VX] = vx; s[q + P_VY] = vy; s[q + P_GRAV] = grav; s[q + P_DMG] = dmg; s[q + P_BASE] = base;
      s[q + P_GROW] = growth; s[q + P_ANG] = ang & 255; s[q + P_WEAPON] = weapon; s[q + P_LIFE] = life; s[q + P_AGE] = 0;
      return;
    }
  }

  private updateProjectiles() {
    const s = this.s, m = this.map, sol = m.solids, b = m.blast;
    for (let k = 0; k < MAX_PROJ; k++) {
      const q = po(k);
      if (!s[q + P_ACTIVE]) continue;
      s[q + P_AGE]++;
      if (--s[q + P_LIFE]! <= 0) { s[q + P_ACTIVE] = 0; continue; }
      s[q + P_VY] += s[q + P_GRAV]!;
      const nx = s[q + P_X]! + s[q + P_VX]!, ny = s[q + P_Y]! + s[q + P_VY]!;
      s[q + P_X] = nx; s[q + P_Y] = ny;
      if (nx < b[0]! || nx > b[2]! || ny < b[1]! || ny > b[3]!) { s[q + P_ACTIVE] = 0; continue; }
      for (let r = 0; r < m.nSolids * 4; r += 4) {
        if (nx > sol[r]! && nx < sol[r + 2]! && ny > sol[r + 1]! && ny < sol[r + 3]!) { s[q + P_ACTIVE] = 0; break; }
      }
    }
  }

  // ---------- hits ----------

  private record(a: number, t: number, kind: number) {
    if (this.nh >= 32) return;
    this.hA[this.nh] = a; this.hT[this.nh] = t; this.hK[this.nh] = kind; this.nh++;
  }

  private canBeHit(a: number, t: number): boolean {
    const s = this.s, q = fo(t);
    if (t === a || !s[q + F_ACTIVE] || this.isInvuln(q)) return false;
    if (a >= 0 && s[H_TEAMS] && s[q + F_TEAM] === s[fo(a) + F_TEAM]) return false;
    return true;
  }

  private detectHits() {
    const s = this.s, nf = s[H_NF]!;
    this.nh = 0;
    for (let a = 0; a < nf; a++) {
      const o = fo(a);
      if (!s[o + F_ACTIVE] || s[o + F_ST] !== ST_ATTACK || s[o + F_STOP]! > 0) continue;
      const mv = this.moveOf(o), f = s[o + F_SF]!, x = s[o + F_X]!, y = s[o + F_Y]!, face = s[o + F_FACE]!;
      for (let h = 0; h < mv.hits.length; h++) {
        const hd = mv.hits[h]!;
        if (f < hd.f0 || f > hd.f1) continue;
        const bx0 = face > 0 ? x + hd.x : x - hd.x - hd.w, bx1 = bx0 + hd.w, by0 = y + hd.y, by1 = by0 + hd.h;
        for (let t = 0; t < nf; t++) {
          if (!this.canBeHit(a, t)) continue;
          const bit = 1 << (h * 4 + t);
          if (s[o + F_HITMASK]! & bit) continue;
          const q = fo(t), tx = s[q + F_X]!, ty = s[q + F_Y]!;
          if (bx1 > tx - HW && bx0 < tx + HW && by1 > ty - HH && by0 < ty) this.record(a, t, h);
        }
      }
    }
    for (let k = 0; k < MAX_PROJ; k++) {
      const q = po(k);
      if (!s[q + P_ACTIVE]) continue;
      const px = s[q + P_X]!, py = s[q + P_Y]!, owner = s[q + P_OWNER]!;
      for (let t = 0; t < nf; t++) {
        if (!this.canBeHit(owner, t)) continue;
        const r = fo(t), tx = s[r + F_X]!, ty = s[r + F_Y]!;
        if (px + P(4) > tx - HW && px - P(4) < tx + HW && py + P(3) > ty - HH && py - P(3) < ty) { this.record(owner, t, 100 + k); break; }
      }
    }
  }

  private applyHits() {
    const s = this.s;
    for (let n = 0; n < this.nh; n++) {
      const a = this.hA[n]!, t = this.hT[n]!, kind = this.hK[n]!, q = fo(t);
      let dmg: number, base: number, growth: number, ang: number, stopA = -1;
      if (kind >= 100) {
        const p = po(kind - 100);
        if (!s[p + P_ACTIVE]) continue;
        dmg = s[p + P_DMG]!; base = s[p + P_BASE]!; growth = s[p + P_GROW]!; ang = s[p + P_ANG]!;
        s[p + P_ACTIVE] = 0;
      } else {
        const o = fo(a), mv = this.moveOf(o), hd = mv.hits[kind]!;
        dmg = hd.dmg + mulDiv(hd.dmg, s[o + F_CHARGE]! * T.chargeBonusPct, 100 * T.chargeFrames);
        base = hd.base; growth = hd.growth;
        ang = s[o + F_FACE]! > 0 ? hd.ang : (128 - hd.ang) & 255;
        s[o + F_HITMASK] |= 1 << (kind * 4 + t);
        stopA = o;
      }
      const total = s[q + F_DMG]! + dmg;
      s[q + F_DMG] = total > 999 ? 999 : total;
      const launch = mulDiv(base + mulDiv(growth, s[q + F_DMG]!, 100), T.kbScalePct, 100);
      // Directional influence: rotate toward the held direction by up to diUnits.
      const inp = s[q + F_INPUT]!;
      const hx = ((inp & IN_RIGHT) ? 1 : 0) - ((inp & IN_LEFT) ? 1 : 0), hy = ((inp & IN_UP) ? 1 : 0) - ((inp & IN_DOWN) ? 1 : 0);
      if (hx !== 0 || hy !== 0) {
        const held = DIR_ANG[(hy + 1) * 3 + hx + 1]!;
        const diff = ((held - ang + 128) & 255) - 128;
        if (diff > 0 && diff < 120) ang = (ang + (diff < T.diUnits ? diff : T.diUnits)) & 255;
        else if (diff < 0 && diff > -120) ang = (ang - (-diff < T.diUnits ? -diff : T.diUnits)) & 255;
      }
      const vx = mulDiv(launch, cos256(ang), 16384), vy = -mulDiv(launch, sin256(ang), 16384);
      let stun = (launch * T.hitstunPerSpeed) >> 8;
      stun = stun < T.hitstunMin ? T.hitstunMin : stun > T.hitstunMax ? T.hitstunMax : stun;
      s[q + F_ST] = ST_STUN; s[q + F_SF] = 0; s[q + F_STUN] = stun;
      s[q + F_VX] = vx; s[q + F_VY] = vy; s[q + F_GROUND] = vy < 0 ? 0 : s[q + F_GROUND]!;
      if (vy < 0) s[q + F_GROUND] = 0;
      s[q + F_REC] = 0; s[q + F_GP] = 0; s[q + F_FASTFALL] = 0; s[q + F_ABUF] = 0; s[q + F_JHELD] = 0;
      s[q + F_LASTHIT] = a + 1; s[q + F_LASTHITT] = s[H_FRAME]!; s[q + F_HITT] = 12; s[q + F_HIT_MOVE] = kind;
      const ko = this.predictKO(s[q + F_X]!, s[q + F_Y]!, vx, vy, stun);
      let stop = 3 + (dmg >> 2);
      if (stop > T.maxHitstop) stop = T.maxHitstop;
      if (ko) stop = T.koHitstop;
      s[q + F_STOP] = stop;
      if (stopA >= 0 && s[stopA + F_STOP]! < stop) s[stopA + F_STOP] = stop;
      this.emit(EV_HIT, a, t, dmg, ko ? 1 : 0, launch);
    }
    this.nh = 0;
  }

  /** Ballistic check: would this launch leave the blast zone before hitstun ends (+30 frames)? */
  predictKO(x: number, y: number, vx: number, vy: number, stun: number): boolean {
    const b = this.map.blast;
    for (let f = 0; f < stun + 30; f++) {
      vx = mulDiv(vx, T.drag, 256);
      vy = mulDiv(vy, T.drag, 256) + T.gravity;
      x += vx; y += vy;
      if (x < b[0]! || x > b[2]! || y < b[1]! || y > b[3]!) return true;
    }
    return false;
  }

  // ---------- drops, KOs, end ----------

  private updateDrops(live: boolean) {
    const s = this.s, m = this.map, nf = s[H_NF]!;
    let active = 0;
    for (let k = 0; k < MAX_DROPS; k++) {
      const d = dro(k);
      if (!s[d + D_ACTIVE]) continue;
      active++;
      s[d + D_AGE]++;
      if (s[d + D_ACTIVE] === 1) {
        s[d + D_Y] += s[d + D_VY]!;
        if (s[d + D_Y]! >= s[d + D_GROUND]!) { s[d + D_Y] = s[d + D_GROUND]!; s[d + D_ACTIVE] = 2; }
      }
      // Automatic pickup on touch for unarmed fighters (spec 7.2; same rule for every device).
      for (let i = 0; i < nf; i++) {
        const o = fo(i), st = s[o + F_ST]!;
        if (!s[o + F_ACTIVE] || s[o + F_WEAPON] || st === ST_DEAD || st === ST_OUT || st === ST_RESPAWN || st === ST_STUN) continue;
        const dx = s[d + D_X]! - s[o + F_X]!, dy = s[d + D_Y]! - s[o + F_Y]!;
        if (dx > -P(12) && dx < P(12) && dy > -HH - P(4) && dy < P(6)) { this.tryPickup(i, o); break; }
      }
    }
    if (!live || m.nWs === 0) return;
    if (--s[H_DROP_T]! > 0) return;
    s[H_DROP_T] = T.dropMin + (this.rand() % (T.dropMax - T.dropMin + 1));
    if (active >= T.maxDrops) return;
    const start = this.rand() % m.nWs;
    for (let n = 0; n < m.nWs; n++) {
      const w = ((start + n) % m.nWs) * 2, wx = m.wspawns[w]!, wy = m.wspawns[w + 1]!;
      let taken = false;
      for (let k = 0; k < MAX_DROPS; k++) { const d = dro(k); if (s[d + D_ACTIVE] && s[d + D_X] === wx) taken = true; }
      if (taken) continue;
      for (let k = 0; k < MAX_DROPS; k++) {
        const d = dro(k);
        if (s[d + D_ACTIVE]) continue;
        s[d + D_ACTIVE] = 1; s[d + D_X] = wx; s[d + D_Y] = wy - P(140); s[d + D_VY] = P(2); s[d + D_GROUND] = wy; s[d + D_AGE] = 0;
        this.emit(EV_DROP, wx, wy, 0, 0, 0);
        return;
      }
    }
  }

  private checkKOs() {
    const s = this.s, b = this.map.blast, nf = s[H_NF]!;
    for (let i = 0; i < nf; i++) {
      const o = fo(i), st = s[o + F_ST]!;
      if (!s[o + F_ACTIVE] || st === ST_DEAD || st === ST_OUT || st === ST_RESPAWN) continue;
      const x = s[o + F_X]!, y = s[o + F_Y]!;
      if (x >= b[0]! && x <= b[2]! && y <= b[3]! && y - HH >= b[1]!) continue;
      const credit = s[o + F_LASTHIT]! > 0 && s[H_FRAME]! - s[o + F_LASTHITT]! < KO_CREDIT_FRAMES ? s[o + F_LASTHIT]! - 1 : -1;
      if (credit >= 0) s[fo(credit) + F_KOS]++;
      s[o + F_FALLS]++;
      s[o + F_KOT] = s[H_FRAME]!;
      this.emit(EV_KO, i, x, y, credit, 0);
      s[o + F_WEAPON] = 0; s[o + F_LASTHIT] = 0; s[o + F_STOP] = 0; s[o + F_GROUND] = 0;
      if (s[H_MODE] === MODE_STOCK && --s[o + F_STOCKS]! <= 0) { s[o + F_ST] = ST_OUT; continue; }
      s[o + F_ST] = ST_DEAD; s[o + F_RESPAWN] = T.respawnFrames;
    }
    for (let i = 0; i < nf; i++) { const o = fo(i); s[o + F_SCORE] = s[o + F_KOS]! - s[o + F_FALLS]!; }
  }

  private checkEnd() {
    const s = this.s, nf = s[H_NF]!, mode = s[H_MODE];
    if (mode === MODE_TRAINING) return;
    let winner = -2;
    if (mode === MODE_STOCK) {
      let aliveTeams = 0, lastTeam = -1, mask = 0;
      for (let i = 0; i < nf; i++) {
        const o = fo(i);
        if (s[o + F_ACTIVE] && s[o + F_ST] !== ST_OUT && !(mask & (1 << s[o + F_TEAM]!))) { mask |= 1 << s[o + F_TEAM]!; aliveTeams++; lastTeam = s[o + F_TEAM]!; }
      }
      if (aliveTeams <= 1) winner = lastTeam;
    }
    if (winner === -2 && s[H_CLOCK]! >= this.cfg.timeFrames) winner = this.bestTeam(mode === MODE_TIMED);
    if (winner === -2) return;
    s[H_PHASE] = PH_END; s[H_WINNER] = winner; s[H_ENDT] = 0;
    this.emit(EV_END, winner, 0, 0, 0, 0);
  }

  /** Team with the best score (timed) or most stocks then least damage (stock cap). -1 on a tie. */
  private bestTeam(timed: boolean): number {
    const s = this.s, nf = s[H_NF]!;
    const score = [0, 0, 0, 0], dmg = [0, 0, 0, 0], present = [0, 0, 0, 0];
    for (let i = 0; i < nf; i++) {
      const o = fo(i), t = s[o + F_TEAM]!;
      present[t] = 1;
      score[t] += timed ? s[o + F_SCORE]! : s[o + F_STOCKS]!;
      dmg[t] += s[o + F_DMG]!;
    }
    let best = -1, tie = false;
    for (let t = 0; t < 4; t++) {
      if (!present[t]) continue;
      if (best < 0 || score[t]! > score[best]! || (!timed && score[t] === score[best] && dmg[t]! < dmg[best]!)) { best = t; tie = false; }
      else if (score[t] === score[best] && (timed || dmg[t] === dmg[best])) tie = true;
    }
    return tie ? -1 : best;
  }
}

// Held-direction angles for DI, indexed by (dy+1)*3 + dx+1 with dy up-positive.
const DIR_ANG = new Int32Array([160, 192, 224, 128, 0, 0, 96, 64, 32]);

function approach(v: number, target: number, step: number): number {
  if (v < target) return v + step > target ? target : v + step;
  if (v > target) return v - step < target ? target : v - step;
  return v;
}

function pts(list: [number, number][]): Int32Array {
  const out = new Int32Array(list.length * 2);
  list.forEach((p, i) => { out[i * 2] = P(p[0]); out[i * 2 + 1] = P(p[1]); });
  return out;
}
