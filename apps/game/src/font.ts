// Hand-drawn 5×7 pixel font: 7 row bitmasks per glyph, bit 4 = leftmost pixel.
// ponytail: hello-screen font only; M1 bakes an OFL pixel font into the UI atlas.
const GLYPHS: Record<string, number[]> = {
  A: [14, 17, 17, 31, 17, 17, 17], B: [30, 17, 17, 30, 17, 17, 30], C: [14, 17, 16, 16, 16, 17, 14],
  D: [30, 17, 17, 17, 17, 17, 30], E: [31, 16, 16, 30, 16, 16, 31], F: [31, 16, 16, 30, 16, 16, 16],
  G: [14, 17, 16, 23, 17, 17, 15], H: [17, 17, 17, 31, 17, 17, 17], I: [14, 4, 4, 4, 4, 4, 14],
  J: [7, 2, 2, 2, 2, 18, 12], K: [17, 18, 20, 24, 20, 18, 17], L: [16, 16, 16, 16, 16, 16, 31],
  M: [17, 27, 21, 21, 17, 17, 17], N: [17, 17, 25, 21, 19, 17, 17], O: [14, 17, 17, 17, 17, 17, 14],
  P: [30, 17, 17, 30, 16, 16, 16], Q: [14, 17, 17, 17, 21, 18, 13], R: [30, 17, 17, 30, 20, 18, 17],
  S: [15, 16, 16, 14, 1, 1, 30], T: [31, 4, 4, 4, 4, 4, 4], U: [17, 17, 17, 17, 17, 17, 14],
  V: [17, 17, 17, 17, 17, 10, 4], W: [17, 17, 17, 21, 21, 21, 10], X: [17, 17, 10, 4, 10, 17, 17],
  Y: [17, 17, 17, 10, 4, 4, 4], Z: [31, 1, 2, 4, 8, 16, 31],
  0: [14, 17, 19, 21, 25, 17, 14], 1: [4, 12, 4, 4, 4, 4, 14], 2: [14, 17, 1, 2, 4, 8, 31],
  3: [31, 2, 4, 2, 1, 17, 14], 4: [2, 6, 10, 18, 31, 2, 2], 5: [31, 16, 30, 1, 1, 17, 14],
  6: [6, 8, 16, 30, 17, 17, 14], 7: [31, 1, 2, 4, 8, 8, 8], 8: [14, 17, 17, 14, 17, 17, 14],
  9: [14, 17, 17, 15, 1, 2, 12],
  '.': [0, 0, 0, 0, 0, 12, 12], ':': [0, 12, 12, 0, 12, 12, 0], '-': [0, 0, 0, 14, 0, 0, 0],
  '/': [1, 1, 2, 4, 8, 16, 16], '!': [4, 4, 4, 4, 4, 0, 4], '·': [0, 0, 0, 4, 0, 0, 0],
};

export const GLYPH_W = 5;
export const GLYPH_H = 7;

export function textWidth(s: string, scale = 1) {
  return s.length ? (s.length * (GLYPH_W + 1) - 1) * scale : 0;
}

/** Draws text at (x, y). `color` is one color, or one per glyph row (7) for shading. */
export function drawText(g: CanvasRenderingContext2D, s: string, x: number, y: number, color: string | string[], scale = 1) {
  for (let i = 0; i < s.length; i++) {
    const rows = GLYPHS[s[i]!.toUpperCase()];
    if (!rows) continue;
    const gx = x + i * (GLYPH_W + 1) * scale;
    for (let r = 0; r < GLYPH_H; r++) {
      g.fillStyle = typeof color === 'string' ? color : color[r]!;
      const bits = rows[r]!;
      for (let c = 0; c < GLYPH_W; c++) {
        if (bits & (16 >> c)) g.fillRect(gx + c * scale, y + r * scale, scale, scale);
      }
    }
  }
}
