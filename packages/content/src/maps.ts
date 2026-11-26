// Map format (spec 10.2). Rects [x, y, w, h], soft platforms [x, y, w], points [x, y]; y points down.

export type Rect = [number, number, number, number];
export type Soft = [number, number, number];
export type Pt = [number, number];

export type Hazard =
  | { kind: 'lift'; w: number; a: Pt; b: Pt; period: number }
  | { kind: 'orbit'; w: number; c: Pt; r: number; period: number }
  | { kind: 'crumble'; plat: Soft; delay: number; respawn: number }
  | { kind: 'sink'; plat: Soft; depth: number; speed: number }
  | { kind: 'bounce'; rect: Rect; power: number }
  | { kind: 'push'; rect: Rect; force: number; period: number; on: number }
  | { kind: 'rocks'; x0: number; x1: number; y: number; interval: number };

export interface MapData {
  id: string;
  name: string;
  biome: string;
  competitive: boolean;
  size: [number, number];
  camera: Rect;
  blast: Rect;
  solids: Rect[];
  soft: Soft[];
  spawns: Pt[];
  weaponSpawns: Pt[];
  hazards: Hazard[];
  decor: string;
  music: string;
}

export const BIOMES = [
  { id: 'mossy_ruins', name: 'Mossy Ruins' },
  { id: 'firefly_glade', name: 'Firefly Glade' },
  { id: 'mushroom_hollow', name: 'Mushroom Hollow' },
  { id: 'lantern_village', name: 'Lantern Village' },
  { id: 'whispering_falls', name: 'Whispering Falls' },
  { id: 'rootdeep_caverns', name: 'Rootdeep Caverns' },
  { id: 'old_stone_bridge', name: 'Old Stone Bridge' },
  { id: 'canopy_heights', name: 'Canopy Heights' },
  { id: 'misty_bog', name: 'Misty Bog' },
  { id: 'ancient_shrine', name: 'Ancient Shrine' },
] as const;
