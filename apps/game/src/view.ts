// UI render target: 270 px tall, 480 wide at 16:9, widened up to 21:9 (630).
export const UI_H = 270;
export const UI_MIN_W = 480;
export const UI_MAX_W = 630;

/** UI target size and display scale for a screen of w×h device pixels.
 *  Scale is a whole number whenever the target fits, so pixels stay crisp. */
export function fitView(w: number, h: number) {
  const width = Math.min(UI_MAX_W, Math.max(UI_MIN_W, Math.round((UI_H * w) / h)));
  const fit = Math.min(w / width, h / UI_H);
  return { width, height: UI_H, scale: fit >= 1 ? Math.floor(fit) : fit };
}
