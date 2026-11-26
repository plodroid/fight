// M0 hello screen: a slow drift through the Lost Woods. Canvas 2D for now;
// the WebGL sprite batcher replaces this in M1.
import { FIREBASE, GAME_NAME } from './config';
import { drawText, textWidth } from './font';
import { fitView, UI_H as H } from './view';
import version from '../../../version.json';

declare const __BUILD__: string;

// Lost Woods palette (subset). Full palette moves to packages/content in M1.
const ink = '#130E0A', bark0 = '#1E180F', teal0 = '#00484A', teal1 = '#056764';
const moss0 = '#135727', moss1 = '#3A7433', moss2 = '#5F923D';
const leaf0 = '#409457', leaf2 = '#8ED46B', leaf3 = '#B9EA87';
const sand0 = '#9C7F5B', sand1 = '#BA9F71', sand2 = '#D8C089', sand3 = '#EEDBAA';

const TILE = 480;
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

let seed = 0x9e3779b9;
const rnd = () => {
  seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
  return (seed >>> 0) / 4294967296;
};

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')!];
}

function disc(g: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
  for (let dy = -r; dy <= r; dy++) {
    const half = Math.floor(Math.sqrt(r * r - dy * dy));
    g.fillRect(cx - half, cy + dy, half * 2 + 1, 1);
  }
}

/** Night sky in flat bands joined by a 4×4 Bayer dither. */
function sky(w: number) {
  const [c, g] = canvas(w, H);
  const stops: [number, string][] = [[0, ink], [56, bark0], [104, teal0], [140, teal1]];
  const rgb = stops.map(([, hex]) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));
  const img = g.createImageData(w, H);
  const T = 12; // dither band height
  for (let y = 0; y < H; y++) {
    let band = 0;
    while (band + 1 < stops.length && y >= stops[band + 1]![0]) band++;
    const next = stops[band + 1];
    const into = next ? y - (next[0] - T) : -1;
    for (let x = 0; x < w; x++) {
      const k = into >= 0 && BAYER[(y & 3) * 4 + (x & 3)]! < (into * 16) / T ? band + 1 : band;
      const p = (y * w + x) * 4, col = rgb[k]!;
      img.data[p] = col[0]!; img.data[p + 1] = col[1]!; img.data[p + 2] = col[2]!; img.data[p + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}

/** One seamless 480-wide parallax tile of round-canopy trees. */
function trees(color: string, rim: string | null, n: number, top: number, spread: number, rMin: number, rMax: number, ground: number) {
  const [c, g] = canvas(TILE, H);
  g.fillStyle = color;
  g.fillRect(0, ground, TILE, H - ground);
  for (let i = 0; i < n; i++) {
    const x = Math.floor(rnd() * TILE), y = top + Math.floor(rnd() * spread);
    const r = rMin + Math.floor(rnd() * (rMax - rMin));
    const lumps: [number, number, number][] = [[0, 0, r], [-Math.round(r * 0.7), Math.round(r * 0.35), Math.round(r * 0.7)], [Math.round(r * 0.65), Math.round(r * 0.4), Math.round(r * 0.65)]];
    for (const dx of [-TILE, 0, TILE]) {
      // Rim light: the whole canopy drawn lit, one pixel up-left, under the shadow pass.
      if (rim) { g.fillStyle = rim; for (const [lx, ly, lr] of lumps) disc(g, x + dx + lx - 1, y + ly - 1, lr); }
      g.fillStyle = color;
      g.fillRect(x + dx - (r >> 3), y, Math.max(2, r >> 2), ground - y);
      for (const [lx, ly, lr] of lumps) disc(g, x + dx + lx, y + ly, lr);
    }
  }
  return c;
}

/** Foreground: dark ground with a rolling edge, bushes and moss tufts. */
function near() {
  const [c, g] = canvas(TILE, H);
  for (let x = 0; x < TILE; x++) {
    // Whole periods over the tile so the edge wraps cleanly.
    const top = 236 + Math.round(Math.sin((x / TILE) * Math.PI * 6) * 4 + Math.sin((x / TILE) * Math.PI * 14) * 2);
    g.fillStyle = ink; g.fillRect(x, top, 1, H - top);
    if (rnd() < 0.35) { g.fillStyle = rnd() < 0.3 ? moss2 : moss1; g.fillRect(x, top - 1 - Math.floor(rnd() * 3), 1, 2); }
  }
  for (let i = 0; i < 9; i++) {
    const x = Math.floor(rnd() * TILE), r = 6 + Math.floor(rnd() * 10);
    for (const dx of [-TILE, 0, TILE]) {
      g.fillStyle = moss0; disc(g, x + dx - 1, 240 - 1, r);
      g.fillStyle = ink; disc(g, x + dx, 240, r);
    }
  }
  return c;
}

// Fireflies: render-only floats, allocated once.
const FN = 28;
const fx = new Float32Array(FN), fy = new Float32Array(FN), fp = new Float32Array(FN);
for (let i = 0; i < FN; i++) { fx[i] = rnd() * TILE; fy[i] = 130 + rnd() * 100; fp[i] = rnd() * 6.283; }

// Title letters pre-rendered once, so each can bob on its own.
const TITLE_SCALE = 7;
const titleRows = [sand3, sand2, sand2, sand2, sand2, sand1, sand1];
const letters = GAME_NAME.split('').map((ch) => {
  const [c, g] = canvas(textWidth(ch, TITLE_SCALE) + 4, 7 * TITLE_SCALE + 8);
  for (let oy = -2; oy <= 2; oy += 2) for (let ox = -2; ox <= 2; ox += 2) drawText(g, ch, 2 + ox, 2 + oy, ink, TITLE_SCALE);
  drawText(g, ch, 2, 6, ink, TITLE_SCALE); // drop shadow
  drawText(g, ch, 2, 2, titleRows, TITLE_SCALE);
  return c;
});

const far = trees(teal0, null, 46, 150, 30, 8, 16, 200);
const mid = trees(bark0, moss0, 11, 142, 40, 12, 26, 214);
const front = near();

const screen = document.getElementById('screen') as HTMLCanvasElement;
const g = screen.getContext('2d', { alpha: false })!;
let W = 0;
let back: HTMLCanvasElement;
let hud: HTMLCanvasElement;

function resize() {
  const dpr = window.devicePixelRatio || 1;
  const v = fitView(innerWidth * dpr, innerHeight * dpr);
  if (v.width !== W) {
    W = v.width;
    screen.width = W; screen.height = H;
    g.imageSmoothingEnabled = false;
    back = sky(W);
    let hg: CanvasRenderingContext2D;
    [hud, hg] = canvas(W, H);
    const safe = 14; // 5% overscan margin
    const sub = 'HELLO FROM THE LOST WOODS';
    drawText(hg, sub, (W - textWidth(sub)) >> 1, 116, sand1);
    drawText(hg, `V${version.version} · ${__BUILD__}`, safe + 10, H - safe - 7, sand0);
    const fb = `FIREBASE ${FIREBASE.projectId}`;
    drawText(hg, fb, W - safe - 10 - textWidth(fb), H - safe - 7, sand0);
  }
  screen.style.width = `${(W * v.scale) / dpr}px`;
  screen.style.height = `${(H * v.scale) / dpr}px`;
}

function strip(img: HTMLCanvasElement, offset: number) {
  for (let x = -Math.floor(offset % TILE); x < W; x += TILE) g.drawImage(img, x, 0);
}

function frame(ms: number) {
  const t = ms / 1000, drift = still ? 0 : t;
  g.drawImage(back, 0, 0);
  strip(far, drift * 3);
  strip(mid, drift * 7);
  for (let i = 0; i < FN; i++) {
    const p = fp[i]!;
    let x = (fx[i]! - drift * 10 + Math.sin(t * 0.7 + p) * 6) % TILE;
    if (x < 0) x += TILE;
    const y = Math.round(fy[i]! + Math.sin(t * 1.1 + p * 2) * 4);
    const b = (Math.sin(t * 2.3 + p * 3) + 1) / 2;
    if (b < 0.15) continue;
    for (let px = Math.round(x); px < W; px += TILE) {
      if (b > 0.7) { g.fillStyle = leaf0; g.fillRect(px - 1, y, 3, 1); g.fillRect(px, y - 1, 1, 3); }
      g.fillStyle = b > 0.7 ? leaf3 : b > 0.35 ? leaf2 : leaf0;
      g.fillRect(px, y, 1, 1);
    }
  }
  strip(front, drift * 14);
  let lx = (W - textWidth(GAME_NAME, TITLE_SCALE)) >> 1;
  for (let i = 0; i < letters.length; i++) {
    const bob = still ? 0 : Math.round(Math.sin(t * 1.6 - i * 0.55) * 1.5);
    g.drawImage(letters[i]!, lx - 2, 44 + bob);
    lx += 6 * TITLE_SCALE;
  }
  g.drawImage(hud, 0, 0);
  requestAnimationFrame(frame);
}

document.title = GAME_NAME;
addEventListener('resize', resize);
resize();
requestAnimationFrame(frame);
