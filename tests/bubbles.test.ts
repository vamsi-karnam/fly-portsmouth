import { describe, expect, it } from 'vitest';
import { above, type Box } from '../src/ui/bubble-rule';

const hit = (a: Box, b: Box) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 && a.y > b.y - b.h && a.y - a.h < b.y;

describe('speech bubbles', () => {
  it('stay where they are when there is room', () => {
    expect(above({ x: 100, y: 300, w: 120, h: 40 }, [])).toBe(300);
    expect(above({ x: 100, y: 300, w: 120, h: 40 }, [{ x: 400, y: 300, w: 120, h: 40 }])).toBe(300);
  });

  it('never cover each other', () => {
    for (let round = 0; round < 200; round++) {
      const put: Box[] = [];
      for (let i = 0; i < 4; i++) {
        const box = { x: 300 + ((round * 37 + i * 61) % 160), y: 400 + ((round * 53 + i * 29) % 120), w: 120 + ((i * 50 + round) % 90), h: 34 + (round % 3) * 18 };
        const before = box.y;
        box.y = above(box, put);
        expect(box.y).toBeLessThanOrEqual(before);
        for (const o of put) expect(hit(box, o)).toBe(false);
        put.push(box);
      }
    }
  });
});
