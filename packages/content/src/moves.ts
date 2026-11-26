// Every move is data (spec 6.2). Units: px and px/frame at 60 Hz, angles in 1/256 turns
// (0 = forward, 64 = up, 192 = down). Boxes are [x forward, y (up is negative), w, h]
// relative to the fighter's feet while facing right; the sim mirrors them with facing.

export const WEAPONS = ['unarmed', 'blade', 'hammer', 'spear', 'gauntlets', 'bow'] as const;
export const WEAPON_NAMES = ['Fists', 'Blade', 'Hammer', 'Spear', 'Gauntlets', 'Bow'] as const;
export const W_UNARMED = 0, W_BLADE = 1, W_HAMMER = 2, W_SPEAR = 3, W_GAUNTLETS = 4, W_BOW = 5;
export const NWEAPONS = 6;

// Move slots per weapon: 6 lights, 5 heavies.
export const S_GN = 0, S_GS = 1, S_GD = 2, S_AN = 3, S_AS = 4, S_AD = 5;
export const S_HN = 6, S_HS = 7, S_HD = 8, S_REC = 9, S_GP = 10;
export const NSLOTS = 11;
export const SLOT_NAMES = ['Neutral light', 'Side light', 'Down light', 'Neutral air', 'Side air', 'Down air', 'Neutral heavy', 'Side heavy', 'Down heavy', 'Recovery', 'Ground pound'] as const;

export type Box = [number, number, number, number];

export interface HitDef {
  f0: number; f1: number; // active frames, inclusive
  box: Box;
  dmg: number;
  base: number;   // launch speed at 0 damage, px/f
  growth: number; // extra launch per 100 damage, px/f
  ang: number;
}

export interface ShotDef {
  f: number; x: number; y: number; vx: number; vy: number; grav: number;
  dmg: number; base: number; growth: number; ang: number; life: number;
}

export interface MoveDef {
  name: string;
  frames: number;
  hits: HitDef[];
  cancel: number;     // from this frame on, jump/dodge/attacks may interrupt
  vel: [number, number | null, number | null][]; // [frame, vx forward, vy] set at that frame
  grav: number;       // gravity percent during the move
  air: boolean;
  endOnLand: boolean; // landing ends the move with landLag
  landLag: number;
  charge: number;     // frame that holds while charging (0 = cannot charge)
  shot: ShotDef | null;
  pose: string;       // animation family for the renderer
}

type Opts = Partial<Omit<MoveDef, 'name' | 'frames' | 'hits'>> & { hits?: HitDef[] };

function mv(name: string, frames: number, pose: string, o: Opts): MoveDef {
  return {
    name, frames, pose,
    hits: o.hits ?? [],
    cancel: o.cancel ?? frames,
    vel: o.vel ?? [],
    grav: o.grav ?? 100,
    air: o.air ?? false,
    endOnLand: o.endOnLand ?? !!o.air,
    landLag: o.landLag ?? 6,
    charge: o.charge ?? 0,
    shot: o.shot ?? null,
  };
}

const h = (f0: number, f1: number, box: Box, dmg: number, base: number, growth: number, ang: number): HitDef =>
  ({ f0, f1, box, dmg, base, growth, ang });

const arrow = (f: number, x: number, y: number, vx: number, vy: number, dmg = 7, base = 2.5, growth = 3.5, ang = 24, grav = 0.04, life = 60): ShotDef =>
  ({ f, x, y, vx, vy, grav, dmg, base, growth, ang, life });

const air = { air: true } as const;

// [weapon][slot]
export const MOVES: MoveDef[][] = [
  // Unarmed: quick and short, low knockback.
  [
    mv('Jab', 18, 'jab', { hits: [h(4, 6, [3, -23, 14, 8], 7, 2.5, 3.5, 24)], cancel: 14 }),
    mv('Shoulder rush', 24, 'rush', { vel: [[6, 3.2, null], [12, 0.5, null]], hits: [h(7, 11, [4, -24, 14, 12], 10, 3, 4.5, 28)] }),
    mv('Sweep', 22, 'sweep', { hits: [h(6, 9, [2, -7, 20, 7], 9, 3, 4, 56)] }),
    mv('Spin kick', 22, 'spin', { ...air, hits: [h(5, 10, [-12, -28, 26, 22], 9, 2.5, 4, 40)] }),
    mv('Flying kick', 22, 'flykick', { ...air, hits: [h(6, 10, [4, -18, 16, 10], 10, 3, 4.5, 26)] }),
    mv('Stomp', 24, 'stomp', { ...air, vel: [[7, null, 3]], hits: [h(7, 12, [-6, -6, 12, 10], 10, 2, 3, 216)] }),
    mv('Uppercut', 38, 'uppercut', { charge: 4, hits: [h(14, 18, [0, -44, 16, 26], 18, 7, 13, 60)] }),
    mv('Haymaker', 40, 'bigswing', { charge: 4, vel: [[14, 2.5, null], [20, 0, null]], hits: [h(16, 20, [6, -25, 18, 12], 20, 7, 14, 34)] }),
    mv('Shockwave', 40, 'slam', { charge: 4, hits: [h(16, 21, [-24, -10, 48, 10], 17, 6.5, 12, 50)] }),
    mv('Rising fist', 40, 'rise', { ...air, endOnLand: false, grav: 40, vel: [[6, 1.2, -6.8]], hits: [h(6, 17, [-2, -38, 16, 32], 13, 5.5, 9, 62)] }),
    mv('Meteor drop', 60, 'pound', { ...air, grav: 0, landLag: 14, vel: [[0, 0, -1], [10, 0, 9]], hits: [h(10, 59, [-9, -10, 18, 12], 14, 6, 10, 52)] }),
  ],
  // Blade: balanced, a little more reach.
  [
    mv('Quick cut', 20, 'slash', { hits: [h(5, 7, [4, -26, 20, 10], 9, 2.8, 3.8, 28)], cancel: 16 }),
    mv('Lunge', 26, 'thrust', { vel: [[6, 3.6, null], [12, 0.5, null]], hits: [h(7, 11, [6, -22, 18, 10], 11, 3, 4.5, 26)] }),
    mv('Low cut', 22, 'sweep', { hits: [h(6, 9, [4, -8, 24, 8], 10, 3, 4, 58)] }),
    mv('Circle cut', 22, 'spin', { ...air, hits: [h(5, 10, [-14, -34, 30, 30], 10, 2.8, 4, 44)] }),
    mv('Air slash', 22, 'slash', { ...air, hits: [h(6, 9, [6, -20, 22, 10], 11, 3, 4.5, 28)] }),
    mv('Plunge', 24, 'stomp', { ...air, vel: [[7, null, 2.5]], hits: [h(7, 11, [-4, -4, 18, 12], 10, 2.5, 3, 212)] }),
    mv('Rising arc', 40, 'uppercut', { charge: 4, hits: [h(15, 19, [-6, -48, 26, 30], 19, 7, 13.5, 62)] }),
    mv('Heavy cleave', 42, 'bigswing', { charge: 4, vel: [[15, 3, null], [21, 0, null]], hits: [h(16, 20, [8, -24, 26, 12], 21, 7.5, 14.5, 32)] }),
    mv('Ground split', 40, 'slam', { charge: 4, hits: [h(15, 20, [-26, -10, 52, 10], 18, 7, 12.5, 48)] }),
    mv('Sky cut', 40, 'rise', { ...air, endOnLand: false, grav: 40, vel: [[5, 1.6, -7]], hits: [h(5, 16, [-4, -36, 22, 30], 14, 5.5, 9, 60)] }),
    mv('Falling blade', 60, 'pound', { ...air, grav: 0, landLag: 14, vel: [[0, 0, -1], [10, 0, 9.5]], hits: [h(10, 59, [-10, -10, 20, 12], 15, 6, 10, 50)] }),
  ],
  // Hammer: slow, huge boxes, big knockback.
  [
    mv('Pommel', 26, 'jab', { hits: [h(8, 11, [4, -30, 22, 16], 12, 3.5, 5, 34)] }),
    mv('Swing', 30, 'bigswing', { vel: [[9, 2.4, null], [15, 0, null]], hits: [h(10, 14, [8, -24, 22, 16], 13, 3.5, 5, 30)] }),
    mv('Knee crusher', 28, 'sweep', { hits: [h(9, 12, [2, -10, 28, 10], 12, 3.5, 4.5, 54)] }),
    mv('Whirl', 28, 'spin', { ...air, hits: [h(8, 13, [-16, -36, 34, 30], 12, 3, 4.5, 42)] }),
    mv('Air smash', 28, 'overhead', { ...air, hits: [h(8, 12, [6, -26, 24, 18], 13, 3.5, 5, 28)] }),
    mv('Drop smash', 30, 'stomp', { ...air, vel: [[10, null, 3]], hits: [h(10, 15, [-8, -2, 22, 14], 12, 2.5, 3.5, 214)] }),
    mv('Sky hammer', 48, 'uppercut', { charge: 5, hits: [h(20, 24, [-8, -52, 30, 32], 22, 8, 15, 64)] }),
    mv('Home run', 50, 'bigswing', { charge: 5, vel: [[18, 2, null], [24, 0, null]], hits: [h(20, 25, [10, -30, 30, 20], 24, 8.5, 16, 34)] }),
    mv('Quake', 48, 'slam', { charge: 5, hits: [h(19, 24, [-30, -12, 60, 12], 21, 8, 14, 46)] }),
    mv('Hammer lift', 44, 'rise', { ...air, endOnLand: false, grav: 45, vel: [[7, 1, -6.6]], hits: [h(7, 18, [-6, -40, 24, 34], 16, 6, 10, 60)] }),
    mv('Anvil', 64, 'pound', { ...air, grav: 0, landLag: 16, vel: [[0, 0, -1], [12, 0, 10]], hits: [h(12, 63, [-12, -12, 24, 14], 18, 7, 11, 50)] }),
  ],
  // Spear: long, thin pokes.
  [
    mv('Poke', 20, 'thrust', { hits: [h(5, 7, [6, -24, 30, 6], 8, 2.8, 3.6, 24)], cancel: 16 }),
    mv('Long stab', 26, 'thrust', { vel: [[6, 3, null], [11, 0.5, null]], hits: [h(7, 10, [8, -20, 32, 6], 10, 3, 4.5, 22)] }),
    mv('Low poke', 24, 'sweep', { hits: [h(7, 10, [6, -6, 30, 6], 9, 3, 4, 60)] }),
    mv('Sky poke', 24, 'upthrust', { ...air, hits: [h(6, 10, [-4, -50, 10, 30], 9, 2.8, 4, 64)] }),
    mv('Air stab', 24, 'thrust', { ...air, hits: [h(6, 9, [6, -22, 32, 6], 10, 3, 4.5, 26)] }),
    mv('Down stab', 24, 'downthrust', { ...air, hits: [h(7, 11, [-3, 0, 8, 22], 9, 2.5, 3, 200)] }),
    mv('Pillar', 42, 'upthrust', { charge: 4, hits: [h(16, 20, [-4, -58, 12, 40], 18, 7, 13, 66)] }),
    mv('Piercer', 44, 'thrust', { charge: 4, vel: [[16, 3.4, null], [22, 0, null]], hits: [h(17, 21, [10, -22, 40, 8], 20, 7.5, 14, 28)] }),
    mv('Wide sweep', 42, 'slam', { charge: 4, hits: [h(16, 21, [-34, -8, 68, 8], 17, 7, 12, 46)] }),
    mv('Vault', 40, 'rise', { ...air, endOnLand: false, grav: 40, vel: [[6, 0.8, -7.2]], hits: [h(6, 17, [-4, -50, 12, 46], 13, 5.5, 9, 64)] }),
    mv('Impale', 60, 'pound', { ...air, grav: 0, landLag: 14, vel: [[0, 0, -1], [10, 0, 9.5]], hits: [h(10, 59, [-5, -6, 10, 24], 14, 6, 10, 54)] }),
  ],
  // Gauntlets: fastest, short, multi-hits.
  [
    mv('One-two', 16, 'jab', { hits: [h(3, 4, [3, -24, 12, 8], 4, 1, 0.5, 10), h(8, 9, [3, -24, 14, 8], 4, 2.5, 3.5, 26)], cancel: 13 }),
    mv('Dash punch', 22, 'rush', { vel: [[4, 4, null], [10, 0.5, null]], hits: [h(5, 9, [4, -24, 14, 12], 10, 3, 4.2, 26)] }),
    mv('Low hook', 20, 'sweep', { hits: [h(5, 7, [2, -8, 18, 8], 9, 3, 4, 62)] }),
    mv('Flurry', 20, 'spin', { ...air, hits: [h(4, 5, [-10, -28, 22, 20], 4, 1, 0.5, 46), h(9, 11, [-10, -28, 22, 20], 5, 2.5, 4, 46)] }),
    mv('Air hook', 20, 'flykick', { ...air, hits: [h(5, 8, [4, -20, 14, 10], 10, 3, 4.2, 30)] }),
    mv('Hammer fist', 22, 'stomp', { ...air, vel: [[6, null, 4]], hits: [h(6, 10, [-6, -4, 12, 10], 9, 2.2, 3, 212)] }),
    mv('Rocket uppercut', 36, 'uppercut', { charge: 3, hits: [h(13, 16, [-2, -46, 16, 28], 17, 7, 13, 62)] }),
    mv('Piston', 38, 'bigswing', { charge: 3, vel: [[12, 3.5, null], [18, 0, null]], hits: [h(14, 17, [6, -26, 16, 14], 19, 7, 14, 34)] }),
    mv('Ground punch', 36, 'slam', { charge: 3, hits: [h(13, 17, [-20, -10, 40, 10], 16, 6.5, 12, 50)] }),
    mv('Rising rocket', 38, 'rise', { ...air, endOnLand: false, grav: 40, vel: [[5, 1.5, -7]], hits: [h(5, 16, [-2, -38, 16, 32], 13, 5.5, 9, 62)] }),
    mv('Comet', 56, 'pound', { ...air, grav: 0, landLag: 12, vel: [[0, 0, -1], [8, 0, 9.5]], hits: [h(8, 55, [-8, -8, 16, 12], 14, 6, 10, 52)] }),
  ],
  // Bow: arrows for lights, close heavies, one charged shot.
  [
    mv('Quick shot', 22, 'shoot', { shot: arrow(6, 10, -22, 8, 0), cancel: 18 }),
    mv('Limb jab', 24, 'jab', { vel: [[4, 2.5, null], [9, 0, null]], hits: [h(5, 8, [4, -24, 16, 10], 9, 2.8, 4, 28)] }),
    mv('Low shot', 24, 'shootlow', { shot: arrow(7, 10, -8, 7, 0, 7, 2.5, 3.5, 40, 0) }),
    mv('Sky shot', 24, 'shootup', { ...air, shot: arrow(6, 6, -30, 5.5, -5.5, 7, 2.5, 3.5, 50, 0.06) }),
    mv('Air shot', 22, 'shoot', { ...air, shot: arrow(6, 10, -20, 8, 0, 7, 2.5, 3.5, 26) }),
    mv('Rain shot', 24, 'shootdown', { ...air, shot: arrow(7, 4, -6, 4, 6, 7, 2, 3, 210, 0.06) }),
    mv('Bow swing', 40, 'uppercut', { charge: 4, hits: [h(15, 19, [-6, -46, 24, 28], 18, 7, 13, 62)] }),
    mv('Power shot', 44, 'shoot', { charge: 4, shot: arrow(18, 10, -22, 11, 0, 16, 6.5, 13, 30, 0, 70) }),
    mv('Spin sweep', 40, 'slam', { charge: 4, hits: [h(15, 20, [-24, -10, 48, 10], 17, 6.5, 12, 48)] }),
    mv('Updraft', 40, 'rise', { ...air, endOnLand: false, grav: 40, vel: [[6, 1.2, -7]], hits: [h(6, 17, [-4, -38, 20, 32], 13, 5.5, 9, 62)] }),
    mv('Dive', 60, 'pound', { ...air, grav: 0, landLag: 14, vel: [[0, 0, -1], [10, 0, 9.5]], hits: [h(10, 59, [-9, -10, 18, 12], 14, 6, 10, 50)] }),
  ],
];

// Thrown weapon (spec 6.3): 8 damage projectile.
export const THROW = { frames: 14, f: 4, x: 8, y: -22, life: 100, grav: 0.12, base: 4, growth: 6, ang: 34 } as const;
