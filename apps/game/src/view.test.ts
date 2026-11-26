import { expect, test } from 'vitest';
import { fitView } from './view';

test('16:9 screens get the 480 target at a whole-number scale', () => {
  expect(fitView(1920, 1080)).toEqual({ width: 480, height: 270, scale: 4 });
  expect(fitView(3840, 2160)).toEqual({ width: 480, height: 270, scale: 8 });
  expect(fitView(1280, 720).scale).toBe(2); // 2.67 rounds down, letterboxed
});

test('wide screens widen the target up to 21:9', () => {
  expect(fitView(2560, 1080)).toEqual({ width: 630, height: 270, scale: 4 });
  expect(fitView(1080 * 3, 1080).width).toBe(630);
});

test('narrow screens keep 480 and shrink below 1x instead of cropping', () => {
  const v = fitView(375, 812);
  expect(v.width).toBe(480);
  expect(v.scale).toBeCloseTo(375 / 480);
});
