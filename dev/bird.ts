/**
 * Stand-alone viewer for the gull model. Not part of the game.
 *   ?sheet=views | flap | poses | actions | walk | fold     contact sheets for reviews
 *   ?pose=stand | glide | flap | tuck | flare | bank | soar | swim   one large view (drag to turn, wheel to zoom)
 *   &az=deg&el=deg&dist=m&winter=1&atlas=1&light=day|dusk|night
 */
import {
  ACESFilmicToneMapping, AmbientLight, Color, DirectionalLight, HemisphereLight, Mesh, MeshStandardMaterial, PerspectiveCamera, PlaneGeometry, PCFShadowMap,
  Scene, SRGBColorSpace, WebGLRenderer,
} from 'three';
import { Gull, STAND, type Action } from '../src/bird/gull';
import { ACTION_SECONDS } from '../src/bird/gull/pose';

const q = new URLSearchParams(location.search);
const num = (k: string, d: number) => (q.has(k) ? Number(q.get(k)) : d);
const canvas = document.getElementById('c') as HTMLCanvasElement;
const renderer = new WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.outputColorSpace = SRGBColorSpace;
renderer.toneMapping = ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = PCFShadowMap;
renderer.setPixelRatio(devicePixelRatio);
renderer.setSize(innerWidth, innerHeight, false);

const scene = new Scene();
const light = q.get('light') ?? 'day';
scene.background = new Color(light === 'night' ? 0x0b1420 : light === 'dusk' ? 0x8a7f8c : q.has('dark') ? 0x4a6672 : 0x7f9bab);
const hemi = new HemisphereLight(0xcfe3ff, 0x6b6455, light === 'night' ? 0.25 : light === 'dusk' ? 0.7 : 1.4);
const sun = new DirectionalLight(light === 'dusk' ? 0xffb070 : 0xfff2dd, light === 'night' ? 0 : light === 'dusk' ? 1.6 : 2.4);
sun.position.set(num('sx', -2), num('sy', 4), num('sz', 2.5));
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -1.4, right: 1.4, top: 1.4, bottom: -1.4, near: 0.1, far: 14 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.004;
const ground = new Mesh(new PlaneGeometry(60, 60).rotateX(-Math.PI / 2), new MeshStandardMaterial({ color: 0x8c8e88, roughness: 1 }));
ground.receiveShadow = true;
ground.position.y = -STAND;
scene.add(hemi, sun, ground, new AmbientLight(0xffffff, 0.05));

const started = performance.now();
const gull = new Gull({ winter: q.has('winter'), detail: q.has('low') ? 'low' : 'high' });
const buildMs = performance.now() - started;
scene.add(gull.root);
const camera = new PerspectiveCamera(num('fov', 32), 1, 0.02, 200);

type Setup = { label: string; go: (d: typeof gull.drive) => void; act?: Action; t?: number; phase?: number; az?: number; el?: number; dist?: number; y?: number; z?: number; run?: number };

const air = (d: typeof gull.drive, over: Partial<typeof gull.drive> = {}) =>
  Object.assign(d, { mode: 'air', speed: 16, climb: 0, pitch: 0, roll: 0, yawRate: 0, power: 0, tuck: 0, flare: 0, soar: 0, gust: 0.1, walk: 0, turn: 0, headwind: 0 }, over);
const stand = (d: typeof gull.drive, over: Partial<typeof gull.drive> = {}) => air(d, { mode: 'ground', speed: 0, ...over });

const POSES: Record<string, (d: typeof gull.drive) => void> = {
  stand: (d) => stand(d), glide: (d) => air(d), flap: (d) => air(d, { power: 0.85 }), tuck: (d) => air(d, { tuck: 1, speed: 34, climb: -16, pitch: -0.5 }),
  flare: (d) => air(d, { flare: 1, power: 0.6, speed: 5 }), bank: (d) => air(d, { roll: 0.75, yawRate: 1 }), soar: (d) => air(d, { soar: 1, speed: 12, roll: 0.3 }),
  swim: (d) => air(d, { mode: 'water', speed: 0 }), walk: (d) => stand(d, { walk: 0.35 }), ride: (d) => stand(d, { headwind: 13 }),
};

const VIEWS = (go: Setup['go'], label: string): Setup[] => [
  { label: `${label}: behind`, go, az: 0, el: 22 }, { label: 'side', go, az: 90, el: 4 }, { label: 'front three-quarter', go, az: 145, el: 12 },
  { label: 'above', go, az: 1, el: 88 }, { label: 'below', go, az: 20, el: -50 }, { label: 'front', go, az: 180, el: 3 },
];

const SHEETS: Record<string, Setup[]> = {
  views: VIEWS(POSES[q.get('pose') ?? 'glide']!, q.get('pose') ?? 'glide'),
  flap: Array.from({ length: 8 }, (_, i) => ({ label: `flap ${i}/8`, go: POSES.flap!, phase: i / 8, az: num('az', 160), el: num('el', 8), dist: 2.9 })),
  poses: Object.entries(POSES).map(([label, go]) => ({ label, go, az: num('az', 35), el: num('el', 18), dist: label === 'stand' || label === 'swim' || label === 'walk' || label === 'ride' ? 1.7 : 2.7 })),
  actions: (Object.keys(ACTION_SECONDS) as Action[]).flatMap((act) => [0.3, 0.55].map((k) => ({ label: `${act} ${k}`, go: POSES.stand!, act, t: ACTION_SECONDS[act] * k, az: num('az', 115), el: 10, dist: 1.7, y: 0.02 }))),
  walk: Array.from({ length: 6 }, (_, i) => ({ label: `walk ${i}`, go: POSES.walk!, run: 1.5 + i * 0.081, az: num('az', 90), el: 6, dist: 1.4 })),
  fold: Array.from({ length: 8 }, (_, i) => ({ label: `take-off ${i}`, go: POSES.glide!, run: i * 0.04, az: num('az', 40), el: num('el', 20), dist: 2.4, act: undefined })),
};

function place(s: Setup): void {
  const az = ((s.az ?? num('az', 35)) * Math.PI) / 180;
  const el = ((s.el ?? num('el', 18)) * Math.PI) / 180;
  const dist = q.has('dist') ? num('dist', 2) : s.dist ?? 2.6;
  const [ty, tz] = [s.y ?? num('ty', 0.01), s.z ?? num('tz', 0.02)];
  // Azimuth 0 is behind the bird.
  camera.position.set(Math.sin(az) * Math.cos(el) * dist, ty + Math.sin(el) * dist, tz + Math.cos(az) * Math.cos(el) * dist);
  camera.lookAt(0, ty, tz);
}

const labels = document.getElementById('labels')!;
let drawMs = 0;

function sheet(cells: Setup[]): void {
  const columns = Math.ceil(Math.sqrt((cells.length * innerWidth) / innerHeight / 1.35));
  const rows = Math.ceil(cells.length / columns);
  const w = innerWidth / columns;
  const h = innerHeight / rows;
  renderer.setScissorTest(true);
  cells.forEach((s, i) => {
    // Settle in the start pose, then run the change.
    (s.label.startsWith('take-off') ? POSES.stand! : s.go)(gull.drive);
    for (let k = 0; k < 90; k++) gull.update(1 / 60, false);
    s.go(gull.drive);
    if (s.phase !== undefined) (gull as unknown as { phase: number }).phase = s.phase;
    if (s.act) gull.act(s.act);
    const run = s.t ?? s.run ?? 0;
    const steps = Math.ceil(run * 120);
    for (let k = 0; k < steps; k++) gull.update(run / steps, false);
    if (!steps) gull.update(0, false);
    ground.visible = gull.drive.mode === 'ground';
    const x = (i % columns) * w;
    const y = Math.floor(i / columns) * h;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    place(s);
    renderer.setViewport(x, innerHeight - y - h, w, h);
    renderer.setScissor(x, innerHeight - y - h, w, h);
    renderer.render(scene, camera);
    const t = document.createElement('span');
    t.textContent = s.label;
    t.style.left = `${x}px`;
    t.style.top = `${y}px`;
    labels.append(t);
  });
}

let ready = false;
if (q.has('atlas')) {
  const map = gull.mesh.material as MeshStandardMaterial;
  const image = (q.get('atlas') === 'bump' ? map.bumpMap : map.map)!.image as HTMLCanvasElement;
  Object.assign(image.style, { position: 'fixed', inset: '0', width: '100%', height: 'auto', zIndex: '5' });
  document.body.append(image);
  ready = true;
} else if (q.has('sheet')) {
  sheet(SHEETS[q.get('sheet')!] ?? SHEETS.views!);
  ready = true;
} else {
  let go = POSES[q.get('pose') ?? 'stand'] ?? POSES.stand!;
  let az = num('az', 35), el = num('el', 14), dist = num('dist', 1.8);
  const bar = document.getElementById('bar')!;
  const button = (text: string, click: () => void) => {
    const b = document.createElement('button');
    b.textContent = text;
    b.onclick = click;
    bar.append(b);
  };
  if (!q.has('clean')) {
    for (const [name, f] of Object.entries(POSES)) button(name, () => (go = f));
    for (const name of Object.keys(ACTION_SECONDS) as Action[]) button(`action: ${name}`, () => gull.act(name));
  }
  if (q.has('act')) setTimeout(() => gull.act(q.get('act') as Action), 600);
  canvas.onpointermove = (e) => {
    if (e.buttons) {
      az -= e.movementX * 0.4;
      el += e.movementY * 0.3;
    }
  };
  canvas.onwheel = (e) => void (dist *= Math.exp(e.deltaY * 0.001));
  let last = performance.now();
  renderer.setAnimationLoop((now) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    go(gull.drive);
    ground.visible = gull.drive.mode === 'ground';
    const t0 = performance.now();
    gull.update(dt);
    drawMs += (performance.now() - t0 - drawMs) * 0.05;
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    place({ label: '', go, az, el, dist });
    renderer.setSize(innerWidth, innerHeight, false);
    renderer.render(scene, camera);
    ready = true;
  });
}

// The screenshot tool waits for this.
Object.assign(window, {
  gull,
  __fp: { ctx: { world: { get ready() { return ready; } } }, stats: () => ({ triangles: gull.triangles, buildMs, updateMs: drawMs, calls: renderer.info.render.calls }) },
});
