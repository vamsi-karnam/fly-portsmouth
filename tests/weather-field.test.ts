import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EnvironmentState, GameContext, WeatherKind } from '../src/core/contracts';
import type { GameOptions } from '../src/core/options';
import { Rng } from '../src/core/rng';
import { Environment } from '../src/env/environment';
import { blendWeather, emptyMix, haylingShare, hourAt, wordFor, type Mix } from '../src/env/field';
import { fetchLive, kindFromCode, PLACES, readCache, type HourWeather, type LiveData } from '../src/env/live';

const HOUR = 3_600_000;

/** What Open-Meteo.com (CC BY 4.0) answered on 1 January 2027 at 09:30 GMT for the four places, cut to three hours and without the units. */
const SAMPLE = [
  {"latitude":50.807343,"longitude":-1.077713,"current":{"time":1798795800,"interval":900,"weather_code":1,"temperature_2m":7,"rain":0,"snowfall":0,"cloud_cover":48,"visibility":14740,"wind_speed_10m":3.1,"wind_direction_10m":352,"wind_gusts_10m":5.9},"hourly":{"time":[1798794000,1798797600,1798801200],"weather_code":[53,0,3],"temperature_2m":[6.4,7.4,6.5],"rain":[0.7,0,0],"snowfall":[0,0,0],"cloud_cover":[100,7,100],"visibility":[14140,15340,23580],"wind_speed_10m":[1.6,4.8,3.4],"wind_direction_10m":[68,276,2],"wind_gusts_10m":[3.1,9.4,7.3]}},
  {"latitude":50.78823,"longitude":-0.9929962,"location_id":1,"current":{"time":1798795800,"interval":900,"weather_code":3,"temperature_2m":7.6,"rain":0,"snowfall":0,"cloud_cover":94,"visibility":29200,"wind_speed_10m":4.5,"wind_direction_10m":348,"wind_gusts_10m":6.7},"hourly":{"time":[1798794000,1798797600,1798801200],"weather_code":[61,3,3],"temperature_2m":[6.9,8,6.6],"rain":[1.7,0,0],"snowfall":[0,0,0],"cloud_cover":[100,89,100],"visibility":[31780,26600,27880],"wind_speed_10m":[2.3,7.1,5.6],"wind_direction_10m":[62,274,358],"wind_gusts_10m":[3.4,10.8,9.3]}},
  {"latitude":50.842213,"longitude":-0.9912262,"location_id":2,"current":{"time":1798795800,"interval":900,"weather_code":3,"temperature_2m":6.8,"rain":0,"snowfall":0,"cloud_cover":100,"visibility":18020,"wind_speed_10m":3.4,"wind_direction_10m":354,"wind_gusts_10m":6.3},"hourly":{"time":[1798794000,1798797600,1798801200],"weather_code":[61,3,3],"temperature_2m":[6.2,7.2,5.6],"rain":[1.4,0,0],"snowfall":[0,0,0],"cloud_cover":[100,100,100],"visibility":[20040,15980,21240],"wind_speed_10m":[2.6,4.6,4.2],"wind_direction_10m":[70,278,14],"wind_gusts_10m":[4.9,8.6,7.6]}},
  {"latitude":50.787453,"longitude":-0.93614197,"location_id":3,"current":{"time":1798795800,"interval":900,"weather_code":3,"temperature_2m":7.7,"rain":0,"snowfall":0,"cloud_cover":97,"visibility":32500,"wind_speed_10m":3.9,"wind_direction_10m":337,"wind_gusts_10m":6.6},"hourly":{"time":[1798794000,1798797600,1798801200],"weather_code":[61,3,3],"temperature_2m":[7.2,8,6.3],"rain":[1.7,0,0],"snowfall":[0,0,0],"cloud_cover":[100,94,100],"visibility":[38580,26420,37620],"wind_speed_10m":[1.3,7,5.3],"wind_direction_10m":[42,272,360],"wind_gusts_10m":[2.8,11.3,8.8]}},
];
const NOW = SAMPLE[0]!.current.time * 1000;

const EASTNEY = { x: 4300, z: 1100 }, FERRY = { x: 5950, z: 700 }, SANDY = PLACES[3];

const CALM: HourWeather = { t: 0, code: 0, temperature: 10, rain: 0, snow: 0, cloud: 0.1, visibility: 30_000, wind: 4, windFrom: 230, gust: 7 };
const KINDS: Record<WeatherKind, HourWeather> = {
  clear: CALM,
  cloudy: { ...CALM, code: 2, cloud: 0.5 },
  overcast: { ...CALM, code: 3, cloud: 1, visibility: 16_000 },
  // The code comes from the last hour and the amount from the last minutes: a little rain under "overcast", and none under "rain".
  drizzle: { ...CALM, code: 53, cloud: 1, rain: 0.4, visibility: 8000 },
  rain: { ...CALM, code: 61, cloud: 1, rain: 0, visibility: 6000 },
  fog: { ...CALM, code: 45, cloud: 1, visibility: 250, wind: 1, gust: 2 },
  snow: { ...CALM, code: 73, cloud: 1, snow: 1.2, visibility: 1500, temperature: -1, windFrom: 20, wind: 9, gust: 15 },
  thunder: { ...CALM, code: 95, cloud: 1, rain: 9, visibility: 4000, temperature: 19, windFrom: 170, wind: 12, gust: 22 },
};
const names = Object.keys(KINDS) as WeatherKind[];
type Spots = (HourWeather | null)[];

/** The way from Eastney over the ferry to Sandy Point, k from 0 to 1. */
const way = (k: number): [number, number] => [EASTNEY.x + (SANDY.x - EASTNEY.x) * k, EASTNEY.z + (SANDY.z - EASTNEY.z) * k];

describe('weather field', () => {
  it('has its places where the request has them', () => {
    // A flat earth is good to some 200 m here: the grid of the map is turned by 0.7 degrees against true north.
    for (const p of PLACES) {
      expect(Math.abs((+p.lon - -1.09) * 111_320 * Math.cos((50.8 * Math.PI) / 180) - (p.x - PLACES[0].x))).toBeLessThan(200);
      expect(Math.abs((50.8 - +p.lat) * 111_250 - (p.z - PLACES[0].z))).toBeLessThan(200);
    }
  });

  it('gives the values of Portsmouth themselves everywhere west of Eastney, whatever happens on the island', () => {
    const home = KINDS.clear, mix = emptyMix(), rng = new Rng(3);
    for (let i = 0; i < 3000; i++) {
      const spots: Spots = [home, ...[0, 1, 2].map(() => (rng.chance(0.2) ? null : KINDS[rng.pick(names)]))];
      expect(blendWeather(spots, rng.range(-4000, 4300), rng.range(-8000, 9000), mix)).toBe(home);
    }
  });

  it('has no step and no steep place anywhere', () => {
    const mix = emptyMix();
    // One place has a 1 and the others a 0, so the blend shows the share of this place.
    for (let one = 0; one < PLACES.length; one++) {
      const spots: Spots = PLACES.map((_, i) => ({ ...CALM, temperature: i === one ? 1 : 0, visibility: i === one ? 100 : 40_000 }));
      const at = (x: number, z: number): [number, number] => {
        const w = blendWeather(spots, x, z, mix)!;
        return [w.temperature, Math.log(w.visibility)];
      };
      for (let x = 2000; x <= 15_000; x += 250) {
        for (let z = -7000; z <= 6000; z += 250) {
          const [share, sight] = at(x, z);
          expect(share).toBeGreaterThanOrEqual(0);
          expect(share).toBeLessThanOrEqual(1 + 1e-9);
          for (const [dx, dz] of [[1, 0], [0, 1]] as const) {
            const [next, view] = at(x + dx, z + dz);
            // At most 7 % in 100 m, which a gull needs about six seconds for.
            expect(Math.abs(next - share)).toBeLessThan(0.0007);
            expect(Math.abs(view - sight)).toBeLessThan(0.0007 * Math.log(400));
          }
        }
      }
    }
    for (const edge of [4300, 8600]) expect(Math.abs(haylingShare(edge + 1) - haylingShare(edge - 1))).toBeLessThan(1e-5);
  });

  it('changes little by little on a flight from Eastney to Sandy Point, from snow to a thunderstorm', () => {
    const spots: Spots = [KINDS.snow, KINDS.thunder, KINDS.fog, KINDS.thunder], mix = emptyMix(), steps = 800;
    let last: HourWeather | null = null;
    for (let i = 0; i <= steps; i++) {
      const w = { ...blendWeather(spots, ...way(i / steps), mix)! };
      if (last) {
        expect(Math.abs(w.temperature - last.temperature)).toBeLessThan(0.15);
        expect(Math.abs(w.rain - last.rain)).toBeLessThan(0.07);
        expect(Math.abs(w.snow - last.snow)).toBeLessThan(0.01);
        expect(Math.abs(w.cloud - last.cloud)).toBeLessThan(0.01);
        expect(Math.abs(w.gust - last.gust)).toBeLessThan(0.15);
        expect(Math.abs(Math.log(w.visibility / last.visibility))).toBeLessThan(0.03);
        const [ax, ay, bx, by] = [last, w].flatMap((v) => [v.wind * Math.sin((v.windFrom * Math.PI) / 180), v.wind * Math.cos((v.windFrom * Math.PI) / 180)]);
        expect(Math.hypot(bx! - ax!, by! - ay!)).toBeLessThan(0.15);
      }
      last = w;
    }
    expect(last!.temperature).toBeGreaterThan(16);
  });

  it('turns the wind the short way over north, and lets opposite winds meet in a calm', () => {
    const mix = emptyMix();
    const meet = (a: number, b: number) => blendWeather([{ ...CALM, windFrom: a, wind: 6 }, ...[1, 2, 3].map(() => ({ ...CALM, windFrom: b, wind: 6 }))], 6450, 500, mix)!;
    expect(haylingShare(6450)).toBe(0.5);
    const north = meet(350, 10);
    expect(Math.min(north.windFrom, 360 - north.windFrom)).toBeLessThan(1e-6);
    expect(north.wind).toBeCloseTo(6 * Math.cos((10 * Math.PI) / 180), 6);
    expect(meet(80, 120).windFrom).toBeCloseTo(100, 6);
    expect(meet(90, 270).wind).toBeLessThan(1e-9);
    for (let a = 0; a < 360; a += 15) {
      const { windFrom } = meet(a, a + 30);
      expect(windFrom).toBeGreaterThanOrEqual(0);
      expect(windFrom).toBeLessThan(360);
      expect(((windFrom - a + 540) % 360) - 180).toBeCloseTo(15, 6);
    }
  });

  it('lets the others take over where a place has no values', () => {
    const mix = emptyMix(), { clear, thunder, overcast } = KINDS;
    expect(blendWeather([null, null, null, null], 9000, 0, mix)).toBeNull();
    // Nothing from the island: Portsmouth for all. Nothing from Portsmouth: the island for all.
    expect(blendWeather([clear, null, null, null], SANDY.x, SANDY.z, mix)).toBe(clear);
    expect(blendWeather([null, thunder, null, null], 0, 0, mix)!.temperature).toBeCloseTo(thunder.temperature, 9);
    const w = blendWeather([clear, overcast, null, overcast], PLACES[2].x, PLACES[2].z, mix)!;
    expect([w.cloud, w.code]).toEqual([expect.closeTo(1, 9), 3]);
  });
});

describe('the word for the weather', () => {
  const mix = emptyMix();
  const at = (spots: Spots, x: number, z: number, before: WeatherKind | null = null): WeatherKind => {
    const w = blendWeather(spots, x, z, mix)!;
    return w === mix ? wordFor(mix, before) : kindFromCode(w.code, w.cloud);
  };

  it('is the word of the place where all places agree, whatever it was before', () => {
    for (const kind of names) for (const before of [null, ...names]) expect(at(PLACES.map(() => KINDS[kind]), 9000, 0, before)).toBe(kind);
  });

  it('does not change at the edge of the blend', () => {
    for (const home of names) for (const island of names) expect(at([KINDS[home], KINDS[island], KINDS[island], KINDS[island]], 4310, 500, home)).toBe(home);
  });

  it('says rain and not thunderstorm on the way to one, and never a dry word while drops fall', () => {
    const spots: Spots = [KINDS.clear, KINDS.thunder, KINDS.thunder, KINDS.thunder], words: WeatherKind[] = [];
    let word: WeatherKind | null = null;
    for (let i = 0; i <= 500; i++) {
      word = at(spots, ...way(i / 500), word);
      if (words.at(-1) !== word) words.push(word);
      if (mix.rain > 0.2 && i > 0) expect(['drizzle', 'rain', 'thunder']).toContain(word);
      if (word === 'thunder') expect(mix.rain).toBeGreaterThan(4);
    }
    expect(words).toEqual(['clear', 'drizzle', 'rain', 'thunder']);
  });

  it('says fog only where the view is short', () => {
    const spots: Spots = [KINDS.clear, KINDS.fog, KINDS.fog, KINDS.fog];
    let word: WeatherKind | null = null, seen = 0;
    for (let i = 0; i <= 500; i++) {
      word = at(spots, ...way(i / 500), word);
      if (word === 'fog') expect(mix.visibility, String(++seen)).toBeLessThan(1000);
    }
    expect(seen).toBeGreaterThan(100);
  });

  it('does not flicker where two kinds of weather meet', () => {
    for (const a of names) {
      for (const b of names) {
        const spots: Spots = [KINDS[a], KINDS[b], KINDS[b], KINDS[b]];
        // Each change on the way out comes once, and a gull that circles there, 150 m to and fro, sees no more than the one change.
        const seen: WeatherKind[] = [];
        let word: WeatherKind | null = null;
        for (let x = 4200; x < 8800; x += 10) {
          word = at(spots, x, 800, word);
          if (seen.at(-1) !== word) seen.push(word);
        }
        expect(new Set(seen).size, `${a} to ${b}: ${seen}`).toBe(seen.length);
        for (let middle = 4300; middle < 8700; middle += 50) {
          let turns = 0, here = at(spots, middle - 75, 800, null);
          for (let i = 0; i < 400; i++) {
            const next = at(spots, middle + 75 * Math.sin(i / 10), 800, here);
            if (next !== here) turns++;
            here = next;
          }
          expect(turns, `${a} to ${b} at ${middle}`).toBeLessThanOrEqual(2);
        }
      }
    }
  });

  it('stays when it is asked again with the same weather', () => {
    const rng = new Rng(11), values = (): Mix => blendWeather(PLACES.map(() => ({ ...KINDS[rng.pick(names)], rain: rng.range(0, 3) })), rng.range(4400, 13_000), rng.range(-6000, 3000), mix) as Mix;
    for (let i = 0; i < 20_000; i++) {
      const m = values(), word = wordFor(m, rng.chance(0.1) ? null : rng.pick(names));
      expect(wordFor(m, word)).toBe(word);
    }
  });
});

/** A browser without a network, with a store, and with an answer for the weather. */
function browser(answer: () => unknown, stored: Record<string, unknown> = {}) {
  const store = new Map(Object.entries(stored).map(([k, v]) => [k, JSON.stringify(v)]));
  const asked: string[] = [];
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k),
  });
  vi.stubGlobal('fetch', async (url: string) => {
    if (!url.includes('open-meteo')) return { ok: false, status: 500 };
    asked.push(url);
    const body = answer();
    return typeof body === 'number' ? { ok: false, status: body } : { ok: true, json: async () => structuredClone(body) };
  });
  return { store, asked };
}

describe('live weather of four places', () => {
  beforeEach(() => void vi.useFakeTimers({ now: NOW + 60_000, toFake: ['Date'] }));
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  const copy = () => structuredClone(SAMPLE) as unknown as Record<string, Record<string, unknown>>[];

  it('asks once, with Portsmouth first at its old point, and reads the list', async () => {
    const { asked, store } = browser(() => SAMPLE, { 'fp.live.v1': {} });
    const data = await fetchLive(null);
    expect(asked).toHaveLength(1);
    const query = new URL(asked[0]!).searchParams;
    expect([query.get('latitude'), query.get('longitude')]).toEqual(['50.80,50.785,50.835,50.787', '-1.09,-0.985,-0.980,-0.936']);
    expect(data.now).toEqual({ t: NOW, code: 1, temperature: 7, rain: 0, snow: 0, cloud: 0.48, visibility: 14_740, wind: 3.1, windFrom: 352, gust: 5.9 });
    expect(data.hayling!.map((p) => [p!.now!.temperature, p!.now!.windFrom, p!.hours.length, p!.hours[0]!.rain])).toEqual([[7.6, 348, 3, 1.7], [6.8, 354, 3, 1.4], [7.7, 337, 3, 1.7]]);
    expect([...store.keys()]).toEqual(['fp.live.v2']);
    expect(readCache()).toEqual(data);
  });

  it('gives Portsmouth the same values as the question for Portsmouth alone', async () => {
    browser(() => SAMPLE[0]);
    const alone = await fetchLive(null);
    browser(() => SAMPLE);
    const all = await fetchLive(null);
    expect([all.now, all.hours]).toEqual([alone.now, alone.hours]);
    expect(alone.hayling).toEqual([null, null, null]);
  });

  it('still uses a stored answer with Portsmouth alone', () => {
    const old = { fetched: Date.now() - HOUR, now: { ...CALM, t: NOW }, hours: [{ ...CALM, t: NOW }], tide: null };
    browser(() => 500, { 'fp.live.v1': old });
    expect(readCache()).toEqual(old);
    // Too old, or broken: as if there was none.
    browser(() => 500, { 'fp.live.v1': { ...old, fetched: Date.now() - 13 * HOUR }, 'fp.live.v2': { fetched: Date.now() } });
    expect(readCache()).toBeNull();
    browser(() => 500, { 'fp.live.v2': { ...old, hayling: [{}, 3] } });
    expect(readCache()).toEqual(old);
  });

  it('fills a gap of one place from the others, Portsmouth first', async () => {
    const body = copy();
    body[1]!.current!.temperature_2m = null;
    delete body[2]!.hourly!.visibility;
    body[0]!.current!.cloud_cover = null;
    browser(() => body);
    const data = await fetchLive(null);
    expect(data.hayling![0]!.now!.temperature).toBe(7);
    expect(data.hayling![1]!.hours.map((h) => h.visibility)).toEqual(data.hours.map((h) => h.visibility));
    expect(data.now!.cloud).toBe(0.94);
  });

  it('keeps what it had of a place that is not in the answer, and of all places after an error', async () => {
    browser(() => SAMPLE);
    const before = await fetchLive(null), kept = structuredClone(before);
    browser(() => [SAMPLE[0], { error: true, reason: 'no data' }, null, SAMPLE[3]]);
    expect((await fetchLive(before)).hayling).toEqual(before.hayling);
    expect((await fetchLive(null)).hayling!.map((p) => p === null)).toEqual([true, true, false]);
    for (const wrong of [429, null, [], { error: true }]) {
      browser(() => wrong);
      const after = await fetchLive(before);
      expect([after.now, after.hours, after.hayling]).toEqual([before.now, before.hours, before.hayling]);
    }
    expect(before).toEqual(kept);
  });

  it('takes the hour of the forecast at each place', () => {
    const place = { now: { ...CALM, t: NOW }, hours: [0, 1, 2, 3].map((h) => ({ ...CALM, t: NOW + h * HOUR, temperature: h })) };
    expect(hourAt(place, NOW + HOUR)).toBe(place.now);
    expect(hourAt(place, NOW + 2.2 * HOUR)).toBe(place.hours[2]);
    expect(hourAt(place, NOW + 30 * HOUR)).toBeNull();
    for (const none of [null, undefined, { now: null, hours: [] }]) expect(hourAt(none, NOW)).toBeNull();
  });
});

describe('the weather around the gull', () => {
  beforeEach(() => void vi.useFakeTimers({ now: NOW, toFake: ['Date'] }));
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  const OPTIONS = { time: null, tide: null, weather: null, wind: null } as GameOptions;
  const home: LiveData = { fetched: NOW, now: { ...CALM, t: NOW }, hours: [], tide: null };
  const storm = { now: { ...KINDS.thunder, t: NOW }, hours: [] };
  const LIVE: LiveData = { ...home, hayling: [storm, storm, storm] };
  const values = ({ weather, temperatureC, cloudCover, rain, snow, visibilityM, wetness, gust, tide, lamps, wind }: EnvironmentState) =>
    [weather, temperatureC, cloudCover, rain, snow, visibilityM, wetness, gust, tide, lamps, wind.x, wind.z];

  function game(data: LiveData | null, options: Partial<GameOptions> = {}) {
    browser(() => 503, data ? { 'fp.live.v2': data } : {});
    const env = new Environment({ ...OPTIONS, ...options });
    env.init();
    const position = { x: 0, y: 50, z: 0 }, ctx = { player: { position } } as unknown as GameContext;
    return {
      env, position,
      run(seconds: number, paused = false) {
        for (let i = 0; i < seconds * 20; i++) {
          vi.advanceTimersByTime(50);
          env.update(paused ? 0 : 0.05, ctx);
        }
      },
      go: (at: { x: number; z: number }) => Object.assign(position, { x: at.x, z: at.z }),
    };
  }

  it('is in the city what it was without the island, also after a jump and with another hour', () => {
    const walk = (data: LiveData) => {
      vi.setSystemTime(NOW);
      const g = game(data), seen: unknown[] = [];
      for (const at of [{ x: 0, z: 0 }, { x: 4300, z: 1100 }, { x: -2000, z: -4000 }]) {
        g.go(at);
        g.run(2);
        seen.push(values(g.env));
      }
      g.env.clock.fastForwardTo(20);
      g.run(7);
      return [...seen, values(g.env)];
    };
    const hours = [...Array(20).keys()].map((h) => ({ ...KINDS[names[h % 8]!], t: NOW + h * HOUR }));
    expect(walk({ ...LIVE, hours })).toEqual(walk({ ...home, hours }));
  });

  it('follows the gull slowly in flight, and within some seconds after a jump to the island and back', () => {
    const g = game(LIVE);
    g.run(1);
    expect(g.env.weather).toBe('clear');
    let rain = 0;
    for (let k = 0; k <= 1; k += 1 / 1200) {
      const [x, z] = way(k);
      g.go({ x, z });
      g.run(0.5);
      expect(g.env.rain - rain).toBeLessThan(0.1);
      rain = g.env.rain;
    }
    expect([g.env.weather, g.env.rain > 8.5]).toEqual(['thunder', true]);
    g.go({ x: 0, z: 0 });
    g.run(4);
    expect(g.env.weather).toBe('clear');
    expect(g.env.rain).toBeLessThan(0.1);
    expect(g.env.wetness).toBeLessThan(0.02);
    g.go(SANDY);
    g.run(4);
    expect(g.env.rain).toBeGreaterThan(8.8);
    expect(g.env.visibilityM).toBeLessThan(4300);
  });

  it('is there at once when the game stands still during the jump', () => {
    const g = game(LIVE);
    g.run(1);
    g.go(SANDY);
    g.run(0.05, true);
    expect([g.env.weather, g.env.rain]).toEqual(['thunder', expect.closeTo(9, 6)]);
  });

  it('obeys the fixed weather and wind in both areas', () => {
    for (const at of [{ x: 0, z: 0 }, FERRY, SANDY]) {
      const g = game(LIVE, { weather: 'snow', wind: [3, -4], tide: 0.7 });
      g.go(at);
      g.run(1);
      expect([g.env.weather, g.env.snow, g.env.rain, g.env.temperatureC, g.env.wind.x, g.env.wind.z, g.env.tide, g.env.source.weather]).toEqual(['snow', 1, 0, 0, 3, -4, 0.7, 'override']);
    }
  });

  it('has the same typical weather, the same sea and the same sun in both areas', () => {
    const [a, b] = [PLACES[0], SANDY].map((at) => {
      vi.setSystemTime(NOW);
      const g = game(null);
      g.go(at);
      g.run(1);
      return [values(g.env), g.env.source.weather, g.env.sunDir.toArray(), g.env.tideRate];
    });
    expect(a).toEqual(b);
    expect(a![1]).toBe('typical');
    const g = game({ ...LIVE, tide: { t: NOW, level: 1.9 } });
    g.go(SANDY);
    g.run(0.05, true);
    expect(g.env.tide).toBeCloseTo(1.9, 2);
  });

  it('does not take a broken position, and works before there is a gull', () => {
    const g = game(LIVE);
    g.go({ x: NaN, z: 0 });
    g.run(1);
    expect(values(g.env).every((v) => typeof v === 'string' || Number.isFinite(v))).toBe(true);
    g.env.update(0.05, {} as GameContext);
    expect(g.env.weather).toBe('clear');
  });

  it('makes no new objects while it blends', () => {
    const spots: Spots = [KINDS.clear, KINDS.rain, KINDS.fog, KINDS.thunder], mix = emptyMix(), places = spots.map((now) => ({ now, hours: [] }));
    let word: WeatherKind | null = null;
    const frames = (n: number) => {
      for (let i = 0; i < n; i++) {
        for (let p = 0; p < 4; p++) spots[p] = hourAt(places[p], i % 1000);
        expect0(blendWeather(spots, 4400 + (i % 8000), i % 3000, mix) === mix);
        word = wordFor(mix, word);
      }
    };
    const expect0 = (ok: boolean) => {
      if (!ok) throw new Error('another object');
    };
    frames(400_000);
    // The best of several rounds, because the rest of the process also uses memory. One small object in each frame would be 20 bytes or more.
    let least = Infinity;
    for (let round = 0; round < 12; round++) {
      const before = process.memoryUsage().heapUsed;
      frames(20_000);
      const used = process.memoryUsage().heapUsed - before;
      if (used >= 0) least = Math.min(least, used / 20_000);
    }
    expect(least).toBeLessThan(8);
  });
});
