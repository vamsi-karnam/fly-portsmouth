/** Sound board: press a button to hear a sound through the real engine. The tools also use this page to render scenes. */
import { loadCity, render, Stage, STEP } from './audio-stage';
import { TOUR, type Scene } from './audio-tour';
import * as extra from './audio-tour';
import { EFFECTS, GULL_CALLS } from '../src/audio/effects';
import { LINES, SPEAKERS } from '../src/audio/lines';
import { RECIPES } from '../src/audio/recipes';
import type { SoundId } from '../src/core/contracts';

const city = loadCity();
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

// ---------------------------------------------------------------- for the tools

function encode(channels: Float32Array[]): string {
  const n = channels[0]!.length;
  const out = new Int16Array(n * channels.length);
  channels.forEach((c, k) => {
    for (let i = 0; i < n; i++) out[i * channels.length + k] = Math.round(Math.max(-1, Math.min(1, c[i]!)) * 32767);
  });
  const bytes = new Uint8Array(out.buffer);
  let s = '';
  for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(s);
}

Object.assign(window, {
  __scenes: () => TOUR.map((s) => ({ name: s.name, seconds: s.seconds })),
  /** Renders one scene. Returns 16-bit stereo at 44.1 kHz in base 64, and some numbers. */
  __render: async (which: number | string, quality: 'low' | 'high' = 'high', seed = 1, solo?: string) => {
    const scene = typeof which === 'number' ? TOUR[which]! : (extra as unknown as Record<string, Scene>)[which]!;
    let first = -1;
    const r = await render(await city, scene.seconds, quality, (s, t) => {
      if (first < 0) first = t;
      scene.run(s, Math.round((t - first) / STEP) * STEP);
    }, seed, solo);
    return { pcm: encode(r.channels), spoken: r.spoken, ms: r.ms, tick: r.tick, over: r.channels.reduce((n, c) => n + c.filter((v) => Math.abs(v) > 1).length, 0) };
  },
});

// ---------------------------------------------------------------- the board

let stage: Stage | null = null;
let scene: { run: Scene; from: number } | null = null;

async function open(): Promise<Stage> {
  if (stage) return stage;
  const s = (stage = new Stage(await city, 'high'));
  const audio = new AudioContext();
  s.engine.connect(audio);
  s.engine.fetch();
  s.engine.mixer!.volume(Number($<HTMLInputElement>('volume').value));
  s.engine.mixer!.run(true);
  s.env.wind.set(0.6, 0, -0.6);
  s.env.gust = 1;
  const meter = audio.createAnalyser();
  s.engine.mixer!.master.connect(meter);
  const wave = new Float32Array(meter.fftSize);
  const bar = $('meter').firstElementChild as HTMLElement;
  setInterval(() => {
    if (scene) {
      const t = Math.round((s.ctx.time - scene.from) / STEP) * STEP;
      if (t < scene.run.seconds) scene.run.run(s, t);
      else scene = null;
    }
    s.step(STEP);
    meter.getFloatTimeDomainData(wave);
    const db = 10 * Math.log10(wave.reduce((a, v) => a + v * v, 0) / wave.length + 1e-9);
    bar.style.width = `${Math.max(0, 100 + db * 1.6)}%`;
  }, STEP * 1000);
  return s;
}

/** The place that the sliders show. */
function spot(s: Stage): { x: number; y: number; z: number } {
  const d = Number($<HTMLInputElement>('distance').value), a = (Number($<HTMLInputElement>('side').value) * Math.PI) / 180 + s.player.yaw;
  const p = s.player.position;
  return { x: p.x + Math.sin(a) * d, y: p.y, z: p.z - Math.cos(a) * d };
}

function group(title: string, items: [label: string, run: (s: Stage) => void][]): void {
  const h = document.createElement('h2');
  h.textContent = title;
  const row = document.createElement('div');
  row.className = 'row';
  for (const [label, run] of items) {
    const b = document.createElement('button');
    b.textContent = label;
    b.onclick = () => void open().then(run);
    row.append(b);
  }
  $('board').append(h, row);
}

group('Scenes', TOUR.map((s) => [s.name, (st) => (scene = { run: { ...s, seconds: s.seconds }, from: st.ctx.time })]));
group('Gulls', [...(Object.keys(GULL_CALLS) as SoundId[]).map((id): [string, (s: Stage) => void] => [id, (s) => s.engine.play(id, spot(s))]), ['own squawk (Q)', (s) => s.engine.squawk()]]);
group('Effects, horns and signals', (Object.keys(EFFECTS) as SoundId[]).map((id) => [id, (s) => s.engine.play(id, spot(s))]));
group('Weather and hours', [
  ['light rain', (s) => (s.env.rain = 0.8)], ['heavy rain', (s) => (s.env.rain = 8)], ['dry', (s) => (s.env.rain = 0)], ['near thunder', (s) => s.engine.ambience.roll(0.7)], ['far thunder', (s) => s.engine.ambience.roll(4)],
  ['strong wind', (s) => (s.env.wind.set(9, 0, -9), (s.env.gust = 20))], ['calm', (s) => (s.env.wind.set(0.6, 0, -0.6), (s.env.gust = 1))],
  ['Guildhall: quarter past', (s) => (s.go(1025, 20, -60, 0), s.engine.ambience.strike(1, 3))], ['Guildhall: three o\'clock', (s) => (s.go(1025, 20, -60, 0), s.engine.ambience.strike(0, 3))], ['far ship', (s) => s.engine.ambience.shipHorn(s.engine.ear)],
]);
group('Places', [
  ['tower top', (s) => s.go(-69, 170, 64, 160)], ['Clarence Pier (organ)', (s) => s.go(530, 8, 1150, 220)], ['Southsea beach', (s) => s.go(700, 5, 1440, 180)], ['Hot Walls, Old Portsmouth', (s) => s.go(80, 6, 660, 200)], ['Camber', (s) => s.go(190, 6, 480, 200)], ['Southsea Marina', (s) => s.go(5250, 6, 450, 0)],
]);
group('Recipes, without distance', Object.keys(RECIPES).map((name) => [name, (s) => {
  const b = s.engine.bank.get(name);
  if (b) s.engine.shots.flat(b, s.engine.mixer!.world, { gain: 0.6 });
  else setTimeout(() => (s.engine.bank.get(name) ? s.engine.shots.flat(s.engine.bank.get(name)!, s.engine.mixer!.world, { gain: 0.6 }) : 0), 600);
}]));
for (const g of [...new Set(LINES.map((l) => l.group))]) {
  group(`Voices: ${g}`, LINES.filter((l) => l.group === g).map((l) => [`${SPEAKERS[l.speaker]!.name}: ${l.text}`, (s) => {
    const p = spot(s);
    void s.engine.voices.packs[l.pack]!.load().then(() => s.engine.voices.packs[l.pack]!.clip(l.clip)).then((b) => b && s.engine.shots.at(b, s.engine.mixer!.voices, p.x, p.y, p.z, { full: 3, reach: 45 }));
    $('text').textContent = l.text;
  }]));
}

$('distance').oninput = () => ($('metres').textContent = `${$<HTMLInputElement>('distance').value} m`);
$('volume').oninput = () => stage?.engine.mixer!.volume(Number($<HTMLInputElement>('volume').value));
