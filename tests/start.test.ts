import { describe, expect, it } from 'vitest';
import { SPAWN } from '../src/core/geo';
import { CATALOGUE } from '../src/landmarks/catalogue';
import { TOWER_TOP } from '../src/landmarks/models/gunwharf';

describe('start of the game', () => {
  const tower = CATALOGUE.find((l) => l.id === 'spinnaker-tower')!;

  it('puts the gull on the axis of the Spinnaker Tower', () => {
    // The platform has a radius of 0.62 m, so a few centimetres matter.
    expect(Math.hypot(SPAWN.x - tower.x, SPAWN.z - tower.z)).toBeLessThan(0.05);
  });

  it('puts the gull at the height of the top platform', () => {
    expect(Math.abs(SPAWN.y - TOWER_TOP)).toBeLessThan(0.05);
  });
});
