/**
 * Landmark viewer: one landmark at a time, without the city.
 *
 * ?id=guildhall &t=day|dusk|night &far=1 (cheap version) &h=17.5 (clock)
 * &views=az,el,dist[,height];...  several cameras in one picture. az = compass bearing of the camera seen from the
 * landmark, el = degrees above the horizon, dist and height in metres. &at=x,z moves the point that the cameras look at
 * (metres from the anchor). &group=1 also shows the neighbours from the same file. &bare=1 hides the buttons.
 */
import {
  ACESFilmicToneMapping, Color, DirectionalLight, Fog, Group, HemisphereLight, Mesh, MeshLambertMaterial, PCFShadowMap, PerspectiveCamera, PlaneGeometry, Points, Scene,
  Vector2, Vector3, WebGLRenderer,
} from 'three';
import { frontColour, LAG } from '../src/landmarks/hues';
import { buildNear, GROUPS } from '../src/landmarks/index';
import { Kit, type Model } from '../src/landmarks/kit';
import { farMaterial, lampMaterial, ropeMaterial, shared } from '../src/landmarks/material';

const q = new URLSearchParams(location.search);
const canvas = document.querySelector<HTMLCanvasElement>('#c')!;
const info = document.querySelector<HTMLElement>('#info')!;
const bar = document.querySelector<HTMLElement>('#bar')!;
const renderer = new WebGLRenderer({ canvas, antialias: true });
renderer.toneMapping = ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = PCFShadowMap;
renderer.autoClear = false;

const scene = new Scene();
const sun = new DirectionalLight(0xffffff, 3);
const sky = new HemisphereLight(0xbfd6ee, 0x77705f, 1.6);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.25;
const ground = new Mesh(new PlaneGeometry(4000, 4000).rotateX(-Math.PI / 2), new MeshLambertMaterial({ color: 0x8b8f88 }));
ground.receiveShadow = true;
scene.add(sun, sun.target, sky, ground);
scene.fog = new Fog(0xb9c9d6, 800, 9000);

const TIMES = {
  day: { sky: 0xa9c4db, sun: 0xfff3e0, power: 3.2, fill: 1.7, dir: new Vector3(0.45, 0.75, 0.5), lamps: 0, hours: 14 },
  dusk: { sky: 0x8a7f97, sun: 0xffa566, power: 1.2, fill: 0.8, dir: new Vector3(-0.85, 0.14, 0.2), lamps: 0.75, hours: 20.6 },
  night: { sky: 0x0c1220, sun: 0x9fb4e0, power: 0.12, fill: 0.16, dir: new Vector3(0.3, 0.7, -0.4), lamps: 1, hours: 22 },
};
type Time = keyof typeof TIMES;

const models = (await Promise.all(GROUPS.map((g) => g.load()))).map((g) => g.models);
const all = models.flat();
let current: Group | null = null;
let movers: ReturnType<typeof buildNear>['movers'] = [];
let model: Model = all.find((m) => m.id === q.get('id')) ?? all[0]!;
let time: Time = (q.get('t') as Time) || 'day';
let far = q.has('far');
let triangles = 0;
const [atX, atZ] = (q.get('at') ?? '0,0').split(',').map(Number) as [number, number];

function show(): void {
  if (current) scene.remove(current);
  current = new Group();
  movers = [];
  triangles = 0;
  let points = 0, solids = 0, ropes = 0;
  const list = q.has('group') ? models.find((g) => g.includes(model))! : [model];
  for (const m of list) {
    if (far) {
      const kit = new Kit(false, m.x, m.z);
      m.build(kit);
      const mesh = new Mesh(Kit.merge([{ kit, id: 0, x: m.x, z: m.z }]), farMaterial);
      current.add(mesh);
      triangles += kit.triangles;
      solids += kit.solids.length;
    } else {
      const near = buildNear(m);
      current.add(near.group);
      movers.push(...near.movers);
      triangles += near.kit.triangles + near.kit.movers.reduce((s, v) => s + v.kit.triangles, 0);
      solids += near.kit.solids.length;
      ropes += near.kit.rope.length / 6;
      near.group.traverse((o) => { if (o instanceof Points) points += (o.geometry.getAttribute('position') as { count: number }).count; });
    }
  }
  current.position.set(-model.x, 0, -model.z);
  // Water line for ships, quay level for the rest.
  ground.position.y = Number(q.get('ground') ?? (model.floats ? 0 : 2.5));
  (ground.material as MeshLambertMaterial).color.set(model.floats ? 0x44606a : 0x8b8f88);
  scene.add(current);
  const T = TIMES[time];
  (scene.background as Color | null) = new Color(T.sky);
  scene.fog!.color.set(T.sky);
  sun.color.set(T.sun);
  sun.intensity = T.power;
  sky.intensity = T.fill;
  shared.uLamps.value = T.lamps;
  ropeMaterial.color.setScalar(1.08 - T.lamps);
  shared.uHours.value = Number(q.get('h') ?? T.hours);
  shared.uLit.value = 0.55;
  const r = model.size * 1.3 + 25;
  sun.position.copy(T.dir).normalize().multiplyScalar(r * 3);
  Object.assign(sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 1, far: r * 7 });
  sun.shadow.camera.updateProjectionMatrix();
  info.textContent = `${model.id} | ${time} | ${Math.round(triangles)} triangles | ${ropes} ropes | ${points} lamps | ${solids} solids${far ? ' | far version' : ''}`;
}

const orbit = { az: 160, el: 14, dist: model.size * 2.6, height: 0 };
const views = q.get('views')?.split(';').map((v) => v.split(',').map(Number)) ?? null;
const camera = new PerspectiveCamera(45, 1, 0.5, 12000);
const target = new Vector3();
function place(az: number, el: number, dist: number, height: number): void {
  const [a, e] = [(az * Math.PI) / 180, (el * Math.PI) / 180];
  target.set(atX, height, atZ);
  camera.position.set(target.x + Math.sin(a) * Math.cos(e) * dist, target.y + Math.sin(e) * dist, target.z - Math.cos(a) * Math.cos(e) * dist);
  camera.lookAt(target);
}

let frames = 0, last = performance.now(), fps = 0;
const size = new Vector2();
function frame(now: number): void {
  requestAnimationFrame(frame);
  const [w, h] = [innerWidth, innerHeight];
  renderer.getSize(size);
  if (size.x !== w || size.y !== h) renderer.setSize(w, h, false);
  shared.uTime.value = now / 1000;
  frontColour(now / 1000, shared.uFrontMiddle.value);
  frontColour(now / 1000 - LAG, shared.uFrontSide.value);
  const env = { hours: shared.uHours.value, tide: 0, lamps: shared.uLamps.value } as never;
  for (const { pivot, mover } of movers) mover.move(pivot, now / 1000, env);
  renderer.info.autoReset = false;
  renderer.info.reset();
  renderer.setScissorTest(false);
  renderer.clear();
  const list = views ?? [[orbit.az, orbit.el, orbit.dist, orbit.height]];
  const cols = Math.ceil(Math.sqrt(list.length * (w / h) * 0.62)), rows = Math.ceil(list.length / cols);
  list.forEach((v, i) => {
    const [cw, ch] = [w / cols, h / rows];
    const [x, y] = [(i % cols) * cw, h - (Math.floor(i / cols) + 1) * ch];
    renderer.setViewport(x, y, cw, ch);
    renderer.setScissor(x, y, cw, ch);
    renderer.setScissorTest(true);
    camera.aspect = cw / ch;
    camera.updateProjectionMatrix();
    lampMaterial.uniforms.uScale!.value = (ch * renderer.getPixelRatio()) / (2 * Math.tan((camera.fov * Math.PI) / 360));
    place(v[0]!, v[1]!, v[2]!, v[3] ?? model.size * 0.3);
    renderer.clear();
    renderer.render(scene, camera);
  });
  if (++frames % 30 === 0) {
    fps = Math.round(30000 / (now - last));
    last = now;
  }
}

if (!q.has('bare')) {
  const pick = document.createElement('select');
  for (const m of all) pick.add(new Option(m.id, m.id, false, m === model));
  pick.onchange = () => { model = all.find((m) => m.id === pick.value)!; orbit.dist = model.size * 2.6; show(); };
  bar.append(pick);
  const button = (text: string, fn: () => void) => {
    const b = document.createElement('button');
    b.textContent = text;
    b.onclick = () => { fn(); show(); };
    bar.append(b);
  };
  for (const t of Object.keys(TIMES) as Time[]) button(t, () => (time = t));
  button('near / far', () => (far = !far));
}
canvas.onpointermove = (e) => {
  if (!e.buttons) return;
  if (e.buttons & 2) orbit.height += e.movementY * orbit.dist * 0.002;
  else {
    orbit.az += e.movementX * 0.35;
    orbit.el = Math.min(88, Math.max(-10, orbit.el + e.movementY * 0.3));
  }
};
canvas.oncontextmenu = (e) => e.preventDefault();
canvas.onwheel = (e) => (orbit.dist = Math.min(4000, Math.max(3, orbit.dist * Math.exp(e.deltaY * 0.001))));

show();
requestAnimationFrame(frame);
(window as unknown as { __fp: unknown }).__fp = {
  ctx: { world: { ready: true } },
  stats: () => ({ id: model.id, triangles: Math.round(triangles), calls: renderer.info.render.calls, fps }),
  frames: () => frames, models: all, scene, camera,
};
