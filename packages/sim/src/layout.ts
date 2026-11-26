// The whole match state is one Int32Array (spec 5.2). These are its offsets.

// Input mask bits (spec 7): every device becomes this 16-bit mask.
export const IN_LEFT = 1, IN_RIGHT = 2, IN_UP = 4, IN_DOWN = 8, IN_JUMP = 16, IN_LIGHT = 32,
  IN_HEAVY = 64, IN_DODGE = 128, IN_THROW = 256, IN_EMOTE = 512;

export const MAX_FIGHTERS = 4;
export const MAX_PROJ = 12;
export const MAX_DROPS = 4;
export const MAX_HAZARDS = 8;

// Header
export const H_FRAME = 0, H_RNG = 1, H_PHASE = 2, H_TIMER = 3, H_DROP_T = 4, H_WINNER = 5,
  H_NF = 6, H_MODE = 7, H_TEAMS = 8, H_ENDT = 9, H_CLOCK = 10;
export const HEADER = 16;
export const PH_COUNTDOWN = 0, PH_PLAY = 1, PH_END = 2;
export const MODE_STOCK = 0, MODE_TIMED = 1, MODE_TRAINING = 2;

// Fighter block
export const F_X = 0, F_Y = 1, F_VX = 2, F_VY = 3, F_FACE = 4, F_ST = 5, F_SF = 6, F_DMG = 7,
  F_STOCKS = 8, F_KOS = 9, F_FALLS = 10, F_JUMPS = 11, F_GROUND = 12, F_COYOTE = 13, F_JBUF = 14,
  F_ABUF = 15, F_ABTN = 16, F_JHELD = 17, F_MOVE = 18, F_MFRAME = 19, F_CHARGE = 20, F_HITMASK = 21,
  F_REC = 22, F_GP = 23, F_DODGECD = 24, F_INVULN = 25, F_STUN = 26, F_STOP = 27, F_WEAPON = 28,
  F_PAIR_A = 29, F_PAIR_B = 30, F_NEXTW = 31, F_TEAM = 32, F_ACTIVE = 33, F_RESPAWN = 34, F_IDLE = 35,
  F_PREVIN = 36, F_DROP = 37, F_WALL = 38, F_WALLJ = 39, F_GCANCEL = 40, F_LASTHIT = 41, F_LASTHITT = 42,
  F_ON = 43, F_TURN = 44, F_EMOTE = 45, F_AUTOFACE = 46, F_RESPY = 47, F_DBUF = 48, F_FASTFALL = 49,
  F_DODGEKIND = 50, F_KOT = 51, F_HITT = 52, F_LANDT = 53, F_SCORE = 54, F_TOUCHW = 55, F_INPUT = 56,
  F_TBUF = 57, F_HIT_MOVE = 58;
export const FSIZE = 64;
export const FBASE = HEADER;

// Fighter states
export const ST_IDLE = 0, ST_AIR = 1, ST_ATTACK = 2, ST_DODGE = 3, ST_DASH = 4, ST_STUN = 5, ST_WALL = 6,
  ST_LAND = 7, ST_DEAD = 8, ST_RESPAWN = 9, ST_THROW = 10, ST_EMOTE = 11, ST_OUT = 12;
export const DODGE_SPOT = 0, DODGE_AIR = 1, DODGE_NEUTRAL = 2;

// Projectiles
export const P_ACTIVE = 0, P_KIND = 1, P_OWNER = 2, P_X = 3, P_Y = 4, P_VX = 5, P_VY = 6, P_LIFE = 7,
  P_DMG = 8, P_BASE = 9, P_GROW = 10, P_ANG = 11, P_WEAPON = 12, P_GRAV = 13, P_AGE = 14;
export const PSIZE = 16;
export const PBASE = FBASE + MAX_FIGHTERS * FSIZE;
export const PK_ARROW = 1, PK_WEAPON = 2, PK_ROCK = 3;

// Weapon drops
export const D_ACTIVE = 0, D_X = 1, D_Y = 2, D_VY = 3, D_GROUND = 4, D_AGE = 5;
export const DSIZE = 8;
export const DBASE = PBASE + MAX_PROJ * PSIZE;

// Hazard state (crumble timers, sink offsets)
export const ZSIZE = 4;
export const ZBASE = DBASE + MAX_DROPS * DSIZE;

export const STATE_SIZE = ZBASE + MAX_HAZARDS * ZSIZE;

export const fo = (i: number) => FBASE + i * FSIZE;
export const po = (k: number) => PBASE + k * PSIZE;
export const dro = (k: number) => DBASE + k * DSIZE;

// Events (not state): what happened during a step, for audio and effects.
export const EV_HIT = 1, EV_KO = 2, EV_JUMP = 3, EV_LAND = 4, EV_DODGE = 5, EV_SWING = 6, EV_PICKUP = 7,
  EV_THROW = 8, EV_DROP = 9, EV_RESPAWN = 10, EV_COUNT = 11, EV_FIGHT = 12, EV_END = 13, EV_SHOT = 14,
  EV_DASH = 15, EV_WALLJUMP = 16, EV_BOUNCE = 17, EV_ROCK = 18, EV_EMOTE = 19;
export const EVSIZE = 6; // type, a, b, c, d, e
export const MAX_EVENTS = 64;
