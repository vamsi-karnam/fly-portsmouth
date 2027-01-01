import { ACESFilmicToneMapping, PerspectiveCamera, Scene, SRGBColorSpace, WebGLRenderer, PCFShadowMap } from 'three';
import { Bird } from './bird';
import { again } from './core/again';
import { Areas } from './core/areas';
import { CityStore } from './core/city';
import type { GameContext, GameSystem } from './core/contracts';
import { EventBus } from './core/events';
import { readOptions } from './core/options';
import { Pace } from './core/pace';
import { applyLevel, detectQuality, fitScreen } from './core/quality';
import { Environment } from './env/environment';
import { Festive } from './festive';
import { Rail } from './rail';
import { Screens } from './ui';
import { graphics } from './ui/failure';
import { storedQuality } from './ui/store';
import { World } from './world';
import { markRamps } from './world/build/railway';

/** Seconds of play before the pace of the pictures counts: the first streets still arrive. */
const SETTLE = 1.5;

const boot = document.getElementById('boot')!;
const bootBar = document.getElementById('boot-bar')!;

async function main(): Promise<void> {
  const options = readOptions(location.search);
  const quality = detectQuality(options.quality ?? storedQuality());
  const canvas = document.getElementById('view') as HTMLCanvasElement;
  // Without a graphics chip the processor draws every pixel, so the lightest picture is right from the start.
  if (graphics.software && !options.quality) {
    if (!storedQuality()) applyLevel(quality, 'low');
    quality.pixelRatio = quality.pixelRatioLow;
  }
  const renderer = new WebGLRenderer({ canvas, antialias: quality.level !== 'low', powerPreference: 'high-performance', preserveDrawingBuffer: options.debug });
  // Reading the messages of the graphics driver stops the game for up to 0.1 s for each new shader.
  renderer.debug.checkShaderErrors = options.debug;
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.shadowMap.enabled = quality.shadows;
  renderer.shadowMap.type = PCFShadowMap;

  const progress = (share: number) => bootBar.style.setProperty('--p', String(share));
  const city = new CityStore();
  // The city data and the code of the larger systems arrive at the same time, in files of their own.
  const [{ Life }, { Audio }, { Landmarks }] = await Promise.all([
    again(() => import('./life')), again(() => import('./audio')), again(() => import('./landmarks')), city.loadBase((done, total) => progress((done / total) * 0.6)),
  ]);
  markRamps(city.roads, city.terrain);
  const areas = new Areas((hayling) => markRamps(hayling.roads, hayling.terrain));
  const events = new EventBus();
  const env = new Environment(options);
  const world = new World(city);
  const player = new Bird();
  const life = new Life();
  const audio = new Audio();
  const ctx: GameContext = {
    renderer, scene: new Scene(), camera: new PerspectiveCamera(62, 1, 0.1, 30000), city, areas, events, quality, options,
    time: 0, paused: true, env, world, player, life, audio,
  };
  const screens = new Screens();
  // Update order matters: the time and the city move first, then the bird, then what follows the bird.
  const systems: GameSystem[] = [env, life, new Rail(), player, world, new Landmarks(), new Festive(), audio, screens];

  const resize = () => {
    renderer.setPixelRatio(quality.pixelRatio);
    renderer.setSize(innerWidth, innerHeight, false);
    const aspect = innerWidth / innerHeight;
    ctx.camera.aspect = aspect;
    // Keep a useful width of view on tall phones and a natural height on ultra-wide screens.
    ctx.camera.fov = aspect < 1 ? Math.min(82, 62 / Math.sqrt(aspect)) : aspect > 2 ? 54 : 62;
    ctx.camera.updateProjectionMatrix();
  };
  const pace = new Pace(quality);
  let { level } = quality;
  addEventListener('resize', () => {
    fitScreen(quality);
    // The menu sends this message too, after the player chose a level.
    if (quality.level === level) pace.reset(20);
    else pace.restart();
    level = quality.level;
    resize();
  });
  resize();

  // Listen before the systems start: the screens can send "game:start" from their init.
  events.on('game:start', () => {
    ctx.paused = false;
    audio.unlock();
  });
  events.on('game:pause', () => void (ctx.paused = true));
  events.on('game:resume', () => void (ctx.paused = false));

  for (const [i, system] of systems.entries()) {
    await system.init?.(ctx);
    progress(0.6 + (0.4 * (i + 1)) / systems.length);
  }
  // Systems that start after the world add their own shaders. Without this the first frame waits for each of them in turn.
  await Promise.race([renderer.compileAsync(ctx.scene, ctx.camera), new Promise((done) => setTimeout(done, 1500))]);
  boot.classList.add('done');
  setTimeout(() => boot.remove(), 900);

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && !ctx.paused) events.emit('game:pause', { reason: 'hidden' });
  });

  let last = performance.now();
  let work = 0;
  let frames = 0;
  let fps = 60;
  let ready = 0;
  const frame = (now: number) => {
    // The time stamp of the first frame can be older than `last`: time must never run backwards.
    const real = Math.min(0.25, Math.max(0, (now - last) / 1000));
    const { enough } = screens;
    if (enough !== null && now - last < 1000 / enough - 2) return screens.between();
    const start = performance.now();
    // Change the picture before it is drawn, never after: a new size clears the canvas.
    if (world.ready) ready += real;
    if (ready < SETTLE || enough !== null || world.busy || (ctx.paused && screens.started)) pace.reset();
    else if (!options.quality) {
      pace.fixedLevel = screens.levelChosen;
      const change = pace.frame(now - last, work);
      if (change === 'level') {
        level = quality.level;
        renderer.shadowMap.enabled = quality.shadows;
      }
      if (change) renderer.setPixelRatio(quality.pixelRatio);
    }
    last = now;
    const dt = ctx.paused ? 0 : Math.min(0.1, real);
    ctx.time += dt;
    for (const system of systems) system.update?.(dt, ctx);
    renderer.render(ctx.scene, ctx.camera);
    frames++;
    if (real > 0) fps += (1 / real - fps) * 0.05;
    work = performance.now() - start;
  };
  renderer.setAnimationLoop(frame);
  void world.drawAhead(ctx);

  // For tests and for the console. Not part of the game.
  Object.assign(window, { __fp: { ctx, systems, stats: () => ({ fps, frames, ...renderer.info.render, ...renderer.info.memory }), setQuality: (l: 'low' | 'medium' | 'high') => (applyLevel(quality, l), resize()) } });
}

main().catch((error: unknown) => {
  console.error(error);
  boot.querySelector('p')!.textContent = 'Sorry, the city could not load. Check your connection and reload the page.';
});
