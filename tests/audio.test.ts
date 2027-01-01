import { readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { plainHunt } from '../src/audio/ambience';
import { chime } from '../src/audio/chime';
import { CoastMap } from '../src/audio/coast';
import { EFFECTS, GULL_CALLS, SCREEN_SOUNDS } from '../src/audio/effects';
import { gustiness, nextBeat, windMix, type FlightState } from '../src/audio/flight';
import { GROUPS, LinePicker, LINES, PACKS, REACH, SPEAKERS, speakerFor, type Line } from '../src/audio/lines';
import { CALLS, GULL_CLIPS } from '../src/audio/gulls';
import { clipRange } from '../src/audio/packs';
import { CHURCHES, CLARENCE_PIER, GUILDHALL, SHIPS } from '../src/audio/places';
import { RECIPES, render } from '../src/audio/recipes';
import { waveEnergy } from '../src/audio/sea';
import { airCutoff, carry, doppler, Ear } from '../src/audio/space';
import { flap, MovingFilter, noise } from '../src/audio/synth';
import { HumMap, songbirds, thunderAt, trafficAt } from '../src/audio/town';
import { engineRate, motorFor, MOTORS, Vehicles } from '../src/audio/vehicles';
import { Voices } from '../src/audio/voices';
import { decodeGround, decodeRoads, decodeTerrain } from '../src/core/city';
import type { Container } from '../src/core/container';
import { readCity } from './city-file';
import type { LineGroup, SoundId } from '../src/core/contracts';
import { Rng } from '../src/core/rng';

const RATE = 44100;
const rms = (x: Float32Array, from = 0, to = x.length) => Math.sqrt(x.subarray(from, to).reduce((s, v) => s + v * v, 0) / (to - from));
/** Share of the energy below a frequency, by a plain Fourier sum on a coarse grid. */
function shareBelow(x: Float32Array, hertz: number): number {
  let low = 0;
  let all = 0;
  for (let f = 40; f < 8000; f *= 1.06) {
    let re = 0;
    let im = 0;
    for (let i = 0; i < x.length; i++) {
      re += x[i]! * Math.cos((2 * Math.PI * f * i) / RATE);
      im += x[i]! * Math.sin((2 * Math.PI * f * i) / RATE);
    }
    const e = (re * re + im * im) * f;
    all += e;
    if (f < hertz) low += e;
  }
  return low / all;
}

describe('wing beat', () => {
  const beats = [1, 2, 3, 4, 5, 6].map((s) => flap(RATE, s));

  it('is loud enough, never clips and starts and ends in silence', () => {
    for (const b of beats) {
      const peak = b.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
      expect(peak).toBeGreaterThan(0.6);
      expect(peak).toBeLessThanOrEqual(0.91);
      expect(Math.abs(b[0]!)).toBeLessThan(0.001);
      expect(Math.abs(b.at(-1)!)).toBeLessThan(0.001);
      expect(b.every(Number.isFinite)).toBe(true);
    }
  });

  it('is a soft whoosh: most energy is below 1 kHz and in the first 0.2 s, but a phone speaker can play it', () => {
    for (const b of beats) {
      expect(shareBelow(b, 170)).toBeLessThan(0.35);
      expect(shareBelow(b, 1000)).toBeGreaterThan(0.6);
      expect(rms(b, 0, RATE * 0.2)).toBeGreaterThan(3 * rms(b, RATE * 0.24));
    }
  });

  it('gives different beats, and the same beat for the same seed', () => {
    expect(beats[0]).not.toEqual(beats[1]);
    expect(flap(RATE, 3)).toEqual(beats[2]);
  });

  it('uses all beats and never the same one twice in a row', () => {
    const rng = new Rng(1);
    const seen = new Set<number>();
    for (let i = 0, last = 0; i < 200; i++) {
      const next = nextBeat(last, rng);
      expect(next).not.toBe(last);
      seen.add((last = next));
    }
    expect(seen.size).toBe(6);
  });
});

describe('wind', () => {
  const air = (v: Partial<FlightState>): FlightState => ({ airspeed: 0, wind: 5, gust: 8, height: 60, wet: 0, first: false, ...v });

  it('has no rush of air when the bird sits, only the weather wind', () => {
    const m = windMix(air({}), 3);
    expect(m.rush + m.roar + m.whistle).toBe(0);
    expect(m.weather).toBeGreaterThan(0.05);
  });

  it('gets louder and brighter with the speed', () => {
    const steps = [4, 10, 16, 28, 38].map((airspeed) => windMix(air({ airspeed }), 3));
    for (let i = 1; i < steps.length; i++) {
      expect(steps[i]!.rush).toBeGreaterThan(steps[i - 1]!.rush);
      expect(steps[i]!.rushHertz).toBeGreaterThan(steps[i - 1]!.rushHertz);
    }
    expect(steps[4]!.rush / steps[2]!.rush).toBeGreaterThan(3);
    expect(steps[2]!.whistle).toBe(0);
    expect(steps[4]!.whistle).toBeGreaterThan(0);
  });

  it('follows the real wind, the gusts and the height', () => {
    expect(windMix(air({ wind: 14, gust: 22 }), 3).weather).toBeGreaterThan(2 * windMix(air({ wind: 3, gust: 4 }), 3).weather);
    expect(windMix(air({ height: 170 }), 3).weather).toBeGreaterThan(windMix(air({ height: 2 }), 3).weather);
    const g = Array.from({ length: 600 }, (_, i) => gustiness(i / 10));
    expect(Math.min(...g)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...g) - Math.min(...g)).toBeGreaterThan(0.6);
  });

  it('stays behind the city: a player hears it for the whole flight', () => {
    const white = noise(RATE, 2, 11), other = noise(RATE, 2, 12);
    /** Level of all parts of the wind together, dB, at the volume of 100 percent. */
    const level = (state: Partial<FlightState>): number => {
      const m = windMix(air(state), 3), rush = new MovingFilter(RATE), roar = new MovingFilter(RATE), weather = new MovingFilter(RATE);
      const sum = white.map((v, i) => m.rush * rush.run(v, m.rushHertz, 0.55).band + m.roar * roar.run(v, 190, 0.7).low + m.weather * weather.run(other[i]!, m.weatherHertz, 0.7).band);
      return 20 * Math.log10(rms(sum));
    };
    // The forward key held, on a calm day and in a fresh wind. It was -21 and -20 dB once, and players found that too loud.
    expect(level({ airspeed: 28, wind: 3, gust: 5 })).toBeLessThan(-28);
    expect(level({ airspeed: 28, wind: 8, gust: 13 })).toBeLessThan(-26);
    // The fastest flight in a gale is the loudest moment.
    expect(level({ airspeed: 38, wind: 15, gust: 23 })).toBeLessThan(-20);
    // It must not disappear: a gale on a roof and a dive are there to be heard.
    expect(level({ airspeed: 0, wind: 15, gust: 23 })).toBeGreaterThan(-30);
    expect(level({ airspeed: 38, wind: 3, gust: 5 }) - level({ airspeed: 16, wind: 3, gust: 5 })).toBeGreaterThan(7);
  });

  it('has even noise', () => {
    const n = noise(RATE, 1, 3);
    expect(Math.abs(n.reduce((s, v) => s + v, 0) / n.length)).toBeLessThan(0.01);
    expect(rms(n)).toBeGreaterThan(0.3);
  });
});

// ---------------------------------------------------------------- spoken lines

const file = (path: string) => new URL(`../${path}`, import.meta.url);
const ALL: LineGroup[] = ['shoo', 'snatched', 'startled', 'driver', 'splat', 'chat', 'fisher', 'tourist', 'wanted', 'praise'];

describe('spoken lines', () => {
  it('has every line of the script, with clean text, in every group', () => {
    const script = JSON.parse(readFileSync(file('tools/audio/lines.json'), 'utf8')) as { voices: object; lines: { group: string; voice: string; text: string }[] };
    expect(LINES.length).toBe(script.lines.length);
    expect(SPEAKERS.map((s) => s.name)).toEqual(Object.keys(script.voices));
    for (const l of script.lines) expect(LINES.some((q) => q.text === l.text && q.group === l.group && SPEAKERS[q.speaker]!.name === l.voice)).toBe(true);
    expect([...GROUPS].sort()).toEqual([...ALL].sort());
    for (const g of ALL) expect(REACH[g].reach).toBeGreaterThan(20);
    for (const l of LINES) {
      expect(l.text).toMatch(/^[A-Z'][^<>{}]{6,90}[.!?]$/);
      expect(l.seconds).toBeGreaterThan(0.5);
      expect(l.seconds).toBeLessThan(5);
    }
  });

  it('knows the name of the gull: every speaker shouts for Pompey Billy, and it is always written the same way', () => {
    // The officer at the end of "The lost passport" is a friend, and friends say Billy.
    const named = LINES.filter((l) => /billy/i.test(l.text) && l.group !== 'praise');
    expect(named.length).toBeGreaterThanOrEqual(40);
    for (const l of named) expect(l.text).toContain('Pompey Billy');
    expect(new Set(named.map((l) => l.speaker)).size).toBe(SPEAKERS.length);
    // Whatever the gull does to people, one of the answers has the name.
    for (const g of ['shoo', 'snatched', 'startled', 'driver', 'splat', 'chat', 'wanted'] as const) expect(named.some((l) => l.group === g)).toBe(true);
  });

  it('is family-friendly', () => {
    const bad = /\b(fuck|shit|bloody|bugger|bastard|arse|crap|piss|damn|hell|bollock|wank|twat|tosser|slag|idiot|moron|gyppo|pikey|skate|scummer)/i;
    for (const l of LINES) expect(l.text).not.toMatch(bad);
  });

  it('has a clip for each line, and the sizes in the index fit the files and the budget', () => {
    let first = 0;
    let fallback = 0;
    PACKS.forEach((p, k) => {
      const count = LINES.filter((l) => l.pack === k).length;
      for (const ext of ['ogg', 'mp3'] as const) {
        const bytes = readFileSync(file(`public/audio/voices-${p.name}.${ext}`));
        expect(p.sizes[ext].length).toBe(count);
        expect(clipRange(p.sizes[ext], count - 1)[1]).toBe(bytes.length);
        for (let c = 0; c < count; c++) {
          const [start] = clipRange(p.sizes[ext], c);
          // Each clip starts with the mark of its format.
          if (ext === 'ogg') expect(bytes.toString('latin1', start, start + 4)).toBe('OggS');
          else expect(bytes[start]! === 0xff && (bytes[start + 1]! & 0xe0) === 0xe0).toBe(true);
        }
      }
      first += statSync(file(`public/audio/voices-${p.name}.ogg`)).size;
      fallback += statSync(file(`public/audio/voices-${p.name}.mp3`)).size;
    });
    const gulls = (ext: string) => statSync(file(`public/audio/gulls.${ext}`)).size;
    expect(first).toBeLessThan(950_000);
    expect(first + gulls('ogg')).toBeLessThan(1_050_000);
    expect(fallback + gulls('mp3')).toBeLessThan(1_200_000);
  });

  it('gives one person one voice, and a fitting one where the own voice has no line', () => {
    for (const g of ALL) {
      for (let v = 0; v < 40; v++) {
        const s = speakerFor(g, v);
        expect(speakerFor(g, v)).toBe(s);
        expect(LINES.some((l) => l.group === g && l.speaker === s)).toBe(true);
        if (LINES.some((l) => l.group === g && l.speaker === v % 10)) expect(s).toBe(v % 10);
      }
    }
    // A man does not get the voice of a woman while a man is there.
    expect(SPEAKERS[speakerFor('chat', 9)]!.kind).toBe('man');
    expect(SPEAKERS[speakerFor('fisher', 9)]!.kind).toBe('man');
    expect(SPEAKERS[speakerFor('tourist', 3)]!.kind).toBe('woman');
  });

  it('never repeats a line at once, and uses all lines of a person', () => {
    const picker = new LinePicker(new Rng(3));
    // The praise is one line and is heard once in a challenge.
    for (const g of ALL.filter((group) => group !== 'praise')) {
      let last: Line | null = null;
      const seen = new Set<number>();
      for (let i = 0; i < 400; i++) {
        const line = picker.next(g, i % 10, i * 3);
        if (!line) continue;
        expect(line).not.toBe(last);
        last = line;
        if (line.group === g) seen.add(line.id);
      }
      expect(seen.size).toBe(LINES.filter((l) => l.group === g).length);
    }
    // One person alone with one line stays silent for a while instead.
    const one = new LinePicker(new Rng(1));
    const alone = LINES.find((l) => l.group === 'startled' && LINES.filter((q) => q.group === l.group && q.speaker === l.speaker).length === 1)!;
    expect(one.next(alone.group, alone.speaker, 0)).toBe(alone);
    expect(one.next(alone.group, alone.speaker, 5)).toBeNull();
    expect(one.next(alone.group, alone.speaker, 26)).toBe(alone);
  });
});

describe('who can be heard', () => {
  const ear = new Ear();
  const voices = () => new Voices(new Rng(2));

  it('gives the text in range and nothing out of range', () => {
    ear.move(100, 20, -50, 0);
    const v = voices();
    expect(v.say('chat', { x: 100, y: 20, z: -40 }, 1, ear, 0, false)).toMatch(/\w/);
    expect(v.say('chat', { x: 100, y: 20, z: -27 }, 3, ear, 0, false)).toBeNull();
    expect(v.say('shoo', { x: 100, y: 20, z: -20 }, 3, ear, 0, false)).toMatch(/\w/);
    expect(v.say('shoo', { x: 100, y: 20, z: -4 }, 0, ear, 0, false)).toBeNull();
  });

  it('is full at 3 m, clearly weaker at 12 m and silent at the end of the range', () => {
    expect(carry(2, 3, 22)).toBe(1);
    expect(carry(12, 3, 22)).toBeLessThan(0.35);
    expect(carry(12, 3, 45)).toBeGreaterThan(0.25);
    expect(carry(22, 3, 22)).toBe(0);
    for (let d = 1; d < 50; d++) expect(carry(d + 1, 3, 45)).toBeLessThanOrEqual(carry(d, 3, 45));
  });

  it('never has more than three voices, and a shout goes before small talk', () => {
    ear.move(0, 0, 0, 0);
    const v = voices();
    const at = { x: 2, y: 0, z: 0 };
    expect(v.say('chat', at, 0, ear, 0, false)).not.toBeNull();
    expect(v.say('chat', at, 0, ear, 0.1, false)).toBeNull();
    expect(v.say('chat', at, 1, ear, 0.2, false)).not.toBeNull();
    expect(v.say('chat', at, 3, ear, 0.3, false)).toBeNull();
    expect(v.say('snatched', at, 2, ear, 0.4, false)).not.toBeNull();
    expect(v.speaking).toBe(3);
    expect(v.say('snatched', at, 3, ear, 0.5, false)).not.toBeNull();
    expect(v.speaking).toBe(3);
    v.update(ear, 10, 0);
    expect(v.speaking).toBe(0);
  });

  it('knows left, right and behind', () => {
    // Looks to the east: north is on the left, west is behind.
    ear.move(0, 0, 0, Math.PI / 2);
    ear.look(0, 0, -10);
    expect(ear.right).toBeCloseTo(-10);
    ear.look(-10, 3, 0);
    expect(ear.back).toBeCloseTo(10);
    expect(ear.up).toBe(3);
  });
});

// ---------------------------------------------------------------- sounds that the code makes

/** Sounds that play in a circle. */
const LOOPS = Object.keys(RECIPES).filter((n) => /^(engine-|tyres|rails|wake|sea-bed|rain-|city-hum|fairground)/.test(n));

describe('recipes', () => {
  const made = new Map(Object.keys(RECIPES).map((name) => [name, render(name)]));

  it('make sound that is finite, not empty and never above full scale', () => {
    for (const [name, { rate, channels }] of made) {
      expect(rate, name).toBeGreaterThanOrEqual(8000);
      for (const c of channels) {
        let peak = 0;
        for (const v of c) peak = Math.max(peak, Number.isFinite(v) ? Math.abs(v) : 99);
        expect(peak, name).toBeLessThanOrEqual(1);
        expect(peak, name).toBeGreaterThan(0.05);
      }
    }
  });

  it('start and end in silence, or run in a circle without a step', () => {
    for (const [name, { channels }] of made) {
      for (const c of channels) {
        const last = c.at(-1)!;
        if (LOOPS.includes(name)) {
          // The step from the end to the start is not larger than the steps inside the sound.
          let step = 0;
          for (let i = 1; i < c.length; i++) step = Math.max(step, Math.abs(c[i]! - c[i - 1]!));
          expect(Math.abs(c[0]! - last), name).toBeLessThanOrEqual(step);
        } else {
          expect(Math.abs(c[0]!), name).toBeLessThan(0.02);
          expect(Math.abs(last), name).toBeLessThan(0.002);
        }
      }
    }
  });

  it('are the same at every start of the game', () => {
    for (const name of ['shingle-0', 'horn-car-1', 'splat-2', 'robin-0']) expect(render(name).channels[0]!.slice(0, 4000)).toEqual(made.get(name)!.channels[0]!.slice(0, 4000));
  });

  it('exist for every sound that the game can ask for', () => {
    // The list of SoundId. The type check fails when a name is wrong, and this test fails when a name has no sound.
    const ids: SoundId[] = ['flap', 'gull-cry', 'gull-squawk', 'gull-mew', 'gull-alarm', 'splat', 'gulp', 'crunch', 'splash', 'horn-car', 'horn-van', 'horn-bus', 'horn-lorry', 'horn-ferry', 'horn-ship', 'bike-bell', 'crossing-beep', 'bus-doors', 'dog-bark', 'thunder', 'postcard', 'challenge-start', 'challenge-win', 'challenge-end', 'shutter', 'clock-swish',
      'firework-lift', 'firework-burst', 'firework-boom', 'firework-crackle'];
    const text = readFileSync(file('src/core/contracts.ts'), 'utf8');
    const named = [...text.slice(text.indexOf('type SoundId')).split(';')[0]!.matchAll(/'([a-z-]+)'/g)].map((m) => m[1]!);
    expect([...ids].sort()).toEqual(named.sort());
    for (const id of ids) {
      if (id === 'flap' || GULL_CALLS[id]) continue;
      const e = EFFECTS[id];
      expect(e, id).toBeDefined();
      for (let k = 0; k < (e!.takes ?? 1); k++) expect(RECIPES[e!.takes ? `${e!.sound}-${k}` : e!.sound], id).toBeDefined();
    }
    for (const id of SCREEN_SOUNDS) expect(EFFECTS[id]).toBeDefined();
    for (const [kind, m] of Object.entries(MOTORS)) for (const n of [m.engine, m.rolling]) if (n) expect(RECIPES[n], kind).toBeDefined();
  });

  it('cut the gull calls inside the recordings', () => {
    for (const cuts of Object.values(CALLS)) {
      for (const c of cuts) {
        expect(GULL_CLIPS.has(c.clip)).toBe(true);
        expect((c.from ?? 0) + (c.length ?? 0.1)).toBeLessThanOrEqual(GULL_CLIPS.get(c.clip)! + 0.02);
      }
    }
  });
});

// ---------------------------------------------------------------- the city around the gull

const open = <M>(name: string): Container<M> => {
  return readCity<M>(file(`city/${name}.fpb`));
};

describe('shore and streets', () => {
  const ground = decodeGround(open('ground'));
  const terrain = decodeTerrain(open('terrain'));
  const coast = new CoastMap(ground);
  const hum = new HumMap(decodeRoads(open('roads')));
  const height = (x: number, z: number) => terrain.h[Math.round((z - terrain.z0) / terrain.step) * terrain.nx + Math.round((x - terrain.x0) / terrain.step)] ?? -10;
  const wet = (x: number, z: number) => height(x, z) < 0.5;

  it('knows on which side of the shore the sea is', () => {
    let right = 0;
    let all = 0;
    for (let k = 0; k < coast.count; k += 3) {
      if (coast.kind[k] === 2) continue;
      const sea = height(coast.x[k]! + coast.seaX[k]! * 25, coast.z[k]! + coast.seaZ[k]! * 25), land = height(coast.x[k]! - coast.seaX[k]! * 25, coast.z[k]! - coast.seaZ[k]! * 25);
      all++;
      if (sea <= land) right++;
    }
    expect(all).toBeGreaterThan(500);
    expect(right / all).toBeGreaterThan(0.85);
  });

  it('finds the nearest shore as a plain search does', () => {
    const rng = new Rng(4);
    for (let n = 0; n < 60; n++) {
      const x = rng.range(-3000, 5000), z = rng.range(-6000, 2500);
      let best = 700;
      for (let k = 0; k < coast.count; k++) best = Math.min(best, Math.hypot(coast.x[k]! - x, coast.z[k]! - z));
      const k = coast.nearest(x, z, 700);
      if (best >= 700) expect(k).toBe(-1);
      else expect(Math.hypot(coast.x[k]! - x, coast.z[k]! - z)).toBeCloseTo(best, 2);
    }
  });

  it('has large waves on the open beach and small ones in the harbour', () => {
    const beach = coast.exposure(coast.nearest(700, 1450, 700), wet), harbour = coast.exposure(coast.nearest(-52, 128, 700), wet);
    expect(beach).toBeGreaterThan(0.8);
    expect(harbour).toBeLessThan(0.65);
    expect(waveEnergy(beach, 12, 1)).toBeGreaterThan(1.5 * waveEnergy(harbour, 12, 1));
    expect(waveEnergy(1, 2, 0)).toBeLessThan(waveEnergy(1, 14, 1));
    expect(waveEnergy(0, 3, 0)).toBeLessThan(0.1);
  });

  it('hears the main roads, not the sea', () => {
    expect(hum.at(1100, -420)).toBeGreaterThan(hum.at(700, 2300));
    expect(hum.at(20000, 20000)).toBe(0);
  });

  it('puts the loud places where they are', () => {
    for (const p of [GUILDHALL, CLARENCE_PIER, ...CHURCHES]) expect(height(p.x, p.z), JSON.stringify(p)).toBeGreaterThan(-3);
    for (const s of SHIPS) expect(wet(s.x, s.z) || Math.abs(s.x) > 6000 || s.z > 3000, JSON.stringify(s)).toBe(true);
  });
});

describe('hours, bells and weather', () => {
  it('has two rush hours in the week, a slow Sunday and a quiet night', () => {
    expect(trafficAt(8.2, 2)).toBeGreaterThan(trafficAt(11, 2));
    expect(trafficAt(17.2, 2)).toBeGreaterThan(trafficAt(13.5, 2));
    expect(trafficAt(8.2, 0)).toBeLessThan(0.5 * trafficAt(8.2, 2));
    expect(trafficAt(3, 2)).toBeLessThan(0.1);
    for (let h = 0; h < 24; h += 0.1) for (let d = 0; d < 7; d++) {
      expect(trafficAt(h, d)).toBeGreaterThan(0);
      expect(trafficAt(h, d)).toBeLessThanOrEqual(1);
      expect(Math.abs(trafficAt(h + 0.1, d) - trafficAt(h, d))).toBeLessThan(0.12);
    }
  });

  it('strikes the hour and plays the right quarter', () => {
    expect(chime(1, 9).map((b) => b.semitones)).toHaveLength(4);
    expect(chime(2, 9)).toHaveLength(8);
    expect(chime(3, 9)).toHaveLength(12);
    expect(chime(0, 15).filter((b) => b.semitones === 0)).toHaveLength(3);
    expect(chime(0, 0).filter((b) => b.semitones === 0)).toHaveLength(12);
    for (const q of [0, 1, 2, 3]) chime(q, 12).reduce((t, b) => (expect(b.at).toBeGreaterThanOrEqual(t), b.at + 1), 0);
  });

  it('rings true rows: each bell once, and no bell moves more than one place', () => {
    const rows = plainHunt(8);
    let before = rows.next().value as number[];
    const seen = new Set<string>();
    for (let n = 0; n < 24; n++) {
      const row = rows.next().value as number[];
      expect([...row].sort()).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
      row.forEach((bell, place) => expect(Math.abs(before.indexOf(bell) - place)).toBeLessThanOrEqual(1));
      seen.add(row.join());
      before = row;
    }
    expect(seen.size).toBeGreaterThanOrEqual(16);
  });

  it('has the dawn chorus in spring, and silence in rain at night', () => {
    expect(songbirds(4, 0, true, 0, 2)).toBeGreaterThan(0.85);
    expect(songbirds(4, 40, true, 0, 2)).toBeLessThan(0.4);
    expect(songbirds(4, -40, true, 0, 2)).toBeLessThan(0.02);
    expect(songbirds(4, 0, true, 6, 12)).toBeLessThan(0.15);
  });

  it('lets far thunder come late, low and soft', () => {
    expect(thunderAt(0.5).delay).toBeCloseTo(1.46, 1);
    expect(thunderAt(0.5).take).toBe(0);
    expect(thunderAt(4).take).toBe(2);
    expect(thunderAt(4).gain).toBeLessThan(0.5 * thunderAt(0.5).gain);
  });
});

describe('vehicles', () => {
  it('raise the pitch in each gear and drop it at the change', () => {
    const car = MOTORS.hatch!;
    expect(engineRate(car, 0)).toBeCloseTo(car.low);
    expect(engineRate(car, 5.3)).toBeGreaterThan(engineRate(car, 3));
    expect(engineRate(car, 5.7)).toBeLessThan(engineRate(car, 5.3));
    for (const m of Object.values(MOTORS)) for (let v = 0; v < 40; v += 0.5) {
      expect(engineRate(m, v)).toBeGreaterThan(0.3);
      expect(engineRate(m, v)).toBeLessThan(2.4);
      expect(engineRate(m, -v)).toBe(engineRate(m, v));
    }
  });

  it('give every kind an engine, and make some cars electric', () => {
    for (const kind of ['bus', 'lorry', 'motorcycle', 'bicycle', 'ferry', 'hovercraft', 'yacht']) expect(motorFor(kind, 3)).toBe(MOTORS[kind]);
    expect(motorFor('hovercraft-large', 1)).toBe(MOTORS.hovercraft);
    expect(motorFor('something new', 1).engine).toBe('engine-petrol');
    const share = Array.from({ length: 2000 }, (_, i) => motorFor('hatch', i)).filter((m) => m === MOTORS.electric).length / 2000;
    expect(share).toBeGreaterThan(0.08);
    expect(share).toBeLessThan(0.16);
  });

  it('never use more voices than the limit, and take the near ones', () => {
    // A sound card that only counts: every node has every parameter, and nothing is heard.
    let running = 0;
    const param = () => ({ value: 0, setValueAtTime() {}, setTargetAtTime() {}, linearRampToValueAtTime() {}, cancelScheduledValues() {} });
    const node = () => ({ gain: param(), frequency: param(), Q: param(), pan: param(), playbackRate: param(), connect: (n: unknown) => n, disconnect() {}, start: () => void running++, stop: () => void running-- });
    const audio = { currentTime: 0, sampleRate: 44100, createGain: node, createBiquadFilter: node, createStereoPanner: node, createBufferSource: node } as unknown as BaseAudioContext;
    const cars = Array.from({ length: 60 }, (_, i) => ({ id: i * 7, kind: 'van', pose: { x: 4 + i * 1.5, y: 1, z: 0 }, v: 9, a: 0 }));
    const life = { vehicles: cars as typeof cars | undefined };
    const v = new Vehicles(audio, { get: () => ({ duration: 2 }) } as never, {} as never, {} as never, false, 8, { life, env: { wetness: 0 } } as never);
    const ear = new Ear();
    const play = (seconds: number) => {
      for (let t = 0; t < seconds; t += 0.05) {
        (audio as { currentTime: number }).currentTime += 0.05;
        v.update(0.05, audio.currentTime, ear);
        expect(v.sounding).toBeLessThanOrEqual(8);
      }
    };
    play(2);
    expect(v.sounding).toBe(8);
    expect(running).toBe(24);
    // The bird flies to the other end of the row: the voices follow.
    ear.move(92, 1, 0, 0);
    play(2);
    expect(v.sounding).toBe(8);
    expect(running).toBe(24);
    life.vehicles = undefined;
    play(1);
    expect(v.sounding).toBe(0);
    expect(running).toBe(0);
  });

  it('sound higher when they come and lower when they go', () => {
    expect(doppler(15)).toBeGreaterThan(1.03);
    expect(doppler(-15)).toBeLessThan(0.97);
    expect(doppler(1e6)).toBeLessThan(1.3);
    expect(airCutoff(300)).toBeLessThan(0.3 * airCutoff(5));
  });
});
