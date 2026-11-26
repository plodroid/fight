// Lost Woods master palette (spec 11.1): the only 31 colors for authored art and UI.
export const BARK = ['#1E180F', '#363025', '#49453B', '#5F5B52'] as const;
export const MOSS = ['#135727', '#3A7433', '#5F923D', '#84A758'] as const;
export const LEAF = ['#409457', '#65B462', '#8ED46B', '#B9EA87'] as const;
export const TEAL = ['#00484A', '#056764', '#23877C', '#539E8E'] as const;
export const SAND = ['#9C7F5B', '#BA9F71', '#D8C089', '#EEDBAA'] as const;
export const EMBER = ['#B5523A', '#DC6E41', '#ED8F5D'] as const;
export const GOLD = ['#D1A24D', '#EEC55E', '#FFE295'] as const;
export const BERRY = ['#984A75', '#C1628A', '#D87F9A'] as const;
export const INK = '#130E0A';
export const MIST = '#F6F2E3';

export const MASTER: readonly string[] = [...BARK, ...MOSS, ...LEAF, ...TEAL, ...SAND, ...EMBER, ...GOLD, ...BERRY, INK, MIST];

// UI tokens.
export const UI = {
  bg: BARK[0],
  panel: BARK[1],
  raised: BARK[2],
  line: BARK[3],
  text: MIST,
  textSoft: SAND[3],
  text2: SAND[0],
  focus: LEAF[2],
  accent: TEAL[2],
  coin: GOLD[1],
  danger: EMBER[1],
  ink: INK,
} as const;

// Player colors pair with a shape so they stay readable without color (spec 11.1).
export const PLAYER_COLORS = [TEAL[2], EMBER[1], LEAF[2], BERRY[1]] as const;
export const PLAYER_SHAPES = ['▲', '●', '■', '◆'] as const;

export const RARITY_COLORS = { common: MOSS[2], rare: TEAL[2], epic: BERRY[1], legendary: GOLD[1] } as const;

/** '#RRGGBB' → 0xAABBGGRR (little-endian RGBA, for Uint32 vertex colors). */
export function abgr(hex: string, a = 255): number {
  const r = parseInt(hex.slice(1, 3), 16), g = parseInt(hex.slice(3, 5), 16), b = parseInt(hex.slice(5, 7), 16);
  return ((a << 24) | (b << 16) | (g << 8) | r) >>> 0;
}

export function rgb(hex: string): [number, number, number] {
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}
