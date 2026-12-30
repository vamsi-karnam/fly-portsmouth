import { describe, expect, it } from 'vitest';
import { again, WAITS } from '../src/core/again';
import { SPAWN } from '../src/core/geo';
import { CATALOGUE } from '../src/landmarks/catalogue';
import { TOWER_TOP } from '../src/landmarks/models/gunwharf';

describe('start of the game', () => {
  const tower = CATALOGUE.find((l) => l.id === 'spinnaker-tower')!;

  it('puts the gull on the axis of the Spinnaker Tower', () => {
    // The platform has a radius of 0.46 m, so a few centimetres matter.
    expect(Math.hypot(SPAWN.x - tower.x, SPAWN.z - tower.z)).toBeLessThan(0.05);
  });

  it('puts the gull at the height of the top platform', () => {
    expect(Math.abs(SPAWN.y - TOWER_TOP)).toBeLessThan(0.05);
  });
});

describe('a lost download', () => {
  const losing = (times: number) => {
    let calls = 0;
    const work = async (): Promise<string> => {
      if (++calls <= times) throw new Error(`lost ${calls}`);
      return 'here';
    };
    return { work, calls: () => calls };
  };
  const none = WAITS.map(() => 0);

  it('is asked for again', async () => {
    const file = losing(2);
    expect(await again(file.work, none)).toBe('here');
    expect(file.calls()).toBe(3);
  });

  it('gives the last error after the last try', async () => {
    const file = losing(99);
    await expect(again(file.work, none)).rejects.toThrow('lost 4');
    expect(file.calls()).toBe(WAITS.length + 1);
  });

  it('that arrives at once is not asked for twice', async () => {
    const file = losing(0);
    await again(file.work, none);
    expect(file.calls()).toBe(1);
  });
});
