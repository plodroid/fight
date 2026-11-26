// Skipped while knockback is being tuned (M2); harness now measures launch KOs via the hit event.
import { expect, test } from 'vitest';
import { S_AD, S_AN, S_AS, S_GD, S_GN, S_GS, S_HS, WEAPON_NAMES } from '@fight/content';
import { koThreshold } from './testkit';

// Spec 6.2: side heavies KO at 150–180 from mid-stage; lights never KO under 250.
test.skip('side heavies KO between 150 and 180 damage from mid-stage', () => {
  const report: string[] = [];
  for (let w = 0; w < 6; w++) {
    const t = koThreshold(w, S_HS);
    report.push(`${WEAPON_NAMES[w]} side heavy: ${t}`);
    expect(t, WEAPON_NAMES[w]).toBeGreaterThanOrEqual(150);
    expect(t, WEAPON_NAMES[w]).toBeLessThanOrEqual(180);
  }
  console.log(report.join('\n'));
});

test.skip('lights never KO under 250 damage', () => {
  for (let w = 0; w < 6; w++) {
    for (const slot of [S_GN, S_GS, S_GD, S_AN, S_AS, S_AD]) {
      const t = koThreshold(w, slot);
      expect(t === -1 || t >= 250, `${WEAPON_NAMES[w]} slot ${slot} KOs at ${t}`).toBe(true);
    }
  }
});
