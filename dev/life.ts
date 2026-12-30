/**
 * Viewer for the models of the city life, without the city.
 *
 * ?set=cars|big|two|people|poses|things|birds|boats &t=day|dusk|night &detail=0|1|2   boats: &only=trawler,yacht
 * &view=az,el,dist,height,x,z   az = compass bearing of the camera seen from the point it looks at.
 */
import {
  ACESFilmicToneMapping, Color, DirectionalLight, Fog, HemisphereLight, Mesh, MeshLambertMaterial, PCFShadowMap, PerspectiveCamera, PlaneGeometry, Scene, Vector3, WebGLRenderer,
} from 'three';
import { atOnce, Batch } from '../src/life/draw/batch';
import { boatShape } from '../src/life/draw/boat-shapes';
import { Crowd } from '../src/life/draw/crowd';
import { CLOTHES } from '../src/life/draw/fleet';
import { BODY_KINDS } from '../src/life/draw/people-shapes';
import { Figure } from '../src/life/draw/pose';
import { THINGS, type Thing } from '../src/life/draw/thing-shapes';
import type { Arms, Stance } from '../src/life/sim/person';
import { LAMP } from '../src/life/draw/material';
import type { Shape } from '../src/life/draw/shape';
import { vehicleModel, type Detail, type ModelKind } from '../src/life/draw/vehicle-shapes';
import { BOATS, type BoatModel } from '../src/life/sim/boats';
import { KINDS, PAINTS } from '../src/life/sim/kinds';
import { shared } from '../src/world/atmosphere';
import { noiseTexture } from '../src/world/render/noise';

const q = new URLSearchParams(location.search);
const canvas = document.querySelector<HTMLCanvasElement>('#c')!;
const info = document.querySelector<HTMLElement>('#info')!;
const renderer = new WebGLRenderer({ canvas, antialias: true });
renderer.toneMapping = ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = PCFShadowMap;
const scene = new Scene();
const sun = new DirectionalLight(0xffffff, 3);
const sky = new HemisphereLight(0xbfd6ee, 0x77705f, 1.6);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0003;
sun.shadow.normalBias = 0.03;
const ground = new Mesh(new PlaneGeometry(600, 600).rotateX(-Math.PI / 2), new MeshLambertMaterial({ color: 0x55585a }));
ground.receiveShadow = true;
scene.add(sun, sun.target, sky, ground);
scene.fog = new Fog(0xb9c9d6, 800, 9000);

const TIMES = {
  day: { sky: 0xa9c4db, sun: 0xfff3e0, power: 3.2, fill: 1.7, dir: new Vector3(0.5, 0.75, -0.45), lamps: 0, light: 1 },
  dusk: { sky: 0x8a7f97, sun: 0xffa566, power: 1.2, fill: 0.8, dir: new Vector3(-0.85, 0.24, 0.2), lamps: 0.75, light: 0.4 },
  night: { sky: 0x0c1220, sun: 0x9fb4e0, power: 0.12, fill: 0.16, dir: new Vector3(0.3, 0.7, -0.4), lamps: 1, light: 0 },
};
const T = TIMES[(q.get('t') as keyof typeof TIMES) || 'day'];
scene.background = new Color(T.sky);
scene.fog.color.set(T.sky);
sun.color.set(T.sun);
sun.intensity = T.power;
sky.intensity = T.fill;
sun.position.copy(T.dir).multiplyScalar(60);
Object.assign(sun.shadow.camera, { left: -24, right: 24, top: 24, bottom: -24, near: 1, far: 200 });
shared.uNoise.value = noiseTexture();
shared.uLamps.value = T.lamps;
shared.uDaylight.value = T.light;
shared.uSkyHigh.value.set(T.sky);
shared.uSkyLow.value.set(T.sky).lerp(new Color(0xffffff), 0.3 * T.light);
shared.uKeyDir.value.copy(T.dir).normalize();
shared.uKeyColour.value.set(T.sun).multiplyScalar(T.power);

const detail = Number(q.get('detail') ?? 2) as Detail;
const SETS: Record<string, ModelKind[]> = {
  cars: ['hatch', 'saloon', 'suv', 'estate', 'taxi', 'van'],
  big: ['ambulance', 'lorry', 'artic', 'trailer', 'bus', 'doubledecker'],
  two: ['bicycle', 'ebike', 'escooter', 'motorcycle'],
};
const set = q.get('set') ?? 'cars';
let triangles = 0;
const count = (s: Shape) => ((triangles += s.triangles), s.build());
const batches: Batch[] = [];
const kinds = SETS[set];
if (kinds) {
  const models = kinds.map((k) => vehicleModel(k, detail));
  const solid = new Batch('solid', 64, models.map((m) => count(m.solid)));
  const windows = models.filter((m) => m.glass);
  const glass = windows.length ? new Batch('glass', 64, windows.map((m) => count(m.glass!)), true) : null;
  batches.push(solid);
  if (glass) batches.push(glass);
  let x = 0;
  const gap = set === 'two' ? 0.9 : 1.2;
  const widths = kinds.map((k) => (k === 'trailer' ? 2.5 : KINDS[k].width) + gap);
  x = -widths.reduce((a, b) => a + b, 0) / 2;
  kinds.forEach((k, i) => {
    const px = x + widths[i]! / 2;
    x += widths[i]!;
    const bits = (T.lamps ? LAMP.on : 0) | (i % 3 === 1 ? LAMP.brake : 0) | (i % 3 === 2 ? LAMP.right : 0) | LAMP.beacon | (q.has('parked') ? LAMP.parked : 0);
    for (const [b, n] of [[solid, i], [glass, windows.indexOf(models[i]!)]] as const) {
      if (!b || n < 0) continue;
      const id = b.add(n);
      b.place(id, px, 0, 0, 0);
      b.put(id, 0, i * 0.3, i === 1 ? 0.35 : 0, bits, i * 0.17);
      b.colour(id, 1, k === 'bus' ? 0xe8e6df : k === 'doubledecker' ? 0x1f6f78 : k === 'taxi' ? 0xeeeeea : PAINTS[(i * 3 + 4) % PAINTS.length]![0], 1);
      b.colour(id, 2, [0x2b5d8a, 0xc23b2a, 0x2f6b4a, 0x1d5f8f, 0xd2502e, 0xf2c53d][i % 6]!, (i * 0.37) % 1);
    }
  });
}
if (set === 'people' || set === 'poses' || set === 'things' || set === 'birds') {
  const crowd = atOnce(Crowd.make());
  const b = crowd.batch;
  batches.push(b);
  crowd.begin(0);
  const put = (body: number, x: number, z: number, stance: Stance, arms: Arms, speed: number, i: number, thing?: Thing, yaw = Math.PI) => {
    const id = b.add(body);
    const f = new Figure();
    const seed = (i * 0.371) % 1;
    for (let k = 0; k < 40; k++) f.update(0.05, stance, arms, speed, speed * 0.05, Number(q.get('at') ?? 1) + k * 0.05, 1, stance === 'sit' ? 0.46 : 0.5, 0, seed);
    b.place(id, x, f.sink, z, yaw);
    b.put(id, 0, f.head, 0, 0, seed);
    b.colour(id, 1, [0x23304a, 0x6b5e4a, 0x35506f, 0x1f2124][i % 4]!, 1);
    b.colour(id, 2, CLOTHES[(i * 5) % CLOTHES.length]!, i % 6 === 5 ? 0.75 : (i % 5) * 0.06);
    f.write(b, id);
    if (!thing) return;
    const h = { x: 0, y: 0, z: 0 };
    f.hand(arms === 'tray' ? -1 : 1, h);
    crowd.show(9000 + i, thing, x + Math.cos(yaw) * h.x - Math.sin(yaw) * h.z, f.sink + h.y, z + Math.sin(yaw) * h.x + Math.cos(yaw) * h.z, yaw, thing === 'phone' && arms !== 'photo' ? -0.65 : 0, 0, 1, 0xb8342b);
  };
  const n = BODY_KINDS.length;
  if (set === 'people') {
    for (let i = 0; i < n; i++) {
      put(i + (detail === 2 ? 0 : n), (i % 10) * 0.85 - 3.8, i < 10 ? 0 : -1.6, 'stand', 'free', 0, i);
      put(i + n, (i % 10) * 0.85 - 3.8, i < 10 ? -3.2 : -4.8, 'stand', 'free', 1.3, i);
    }
    triangles = b.mesh.geometry.index!.count / 3;
  } else if (set === 'poses') {
    const list: [Stance, Arms, number, Thing?][] = [
      ['stand', 'free', 0], ['stand', 'free', 1.35], ['stand', 'free', 3], ['stand', 'phone', 0, 'phone'], ['stand', 'call', 1.2, 'phone'], ['stand', 'eat', 0, 'ice cream'], ['stand', 'tray', 0, 'fish and chips'], ['stand', 'guard', 0, 'burger'],
      ['stand', 'photo', 0, 'phone'], ['stand', 'point', 0], ['stand', 'shoo', 0], ['stand', 'shock', 0], ['stand', 'empty', 0], ['stand', 'fist', 0], ['stand', 'laugh', 0], ['stand', 'wave', 0],
      ['stand', 'talk', 0], ['stand', 'push', 1.2], ['stand', 'umbrella', 1.2, 'umbrella'], ['stand', 'fish', 0, 'rod'], ['stand', 'drink', 0, 'pint'], ['sit', 'free', 0], ['floor', 'free', 0], ['wheel', 'handlebar', 0],
    ];
    list.forEach(([stance, arms, speed, thing], i) => put([0, 7, 17, 13, 5, 14, 3, 11][i % 8]!, (i % 8) * 1.15 - 4, -Math.floor(i / 8) * 2.4, stance, arms, speed, i, thing));
  } else {
    const birds = THINGS.indexOf('dog');
    const list = set === 'birds' ? THINGS.slice(birds) : THINGS.slice(0, birds);
    list.forEach((k, i) => {
      const id = crowd.show(i + 1, k, (i % 8) * 0.9 - 3.2, set === 'birds' ? 0.3 : i < 11 ? 1 : i < 14 ? 1.2 : 0, -Math.floor(i / 8) * 1.7, Math.PI * 0.8, 0, 0, 1, CLOTHES[(i * 3) % CLOTHES.length]!);
      if (k.endsWith('Fly') || k === 'starling' || k === 'hawk') b.put(id, 3, 0.25, 0.3, 0, 0);
    });
  }
}
if (set === 'boats') {
  const only = q.get('only')?.split(',') as BoatModel[] | undefined;
  const models = only ?? (Object.keys(BOATS) as BoatModel[]);
  const b = new Batch('boats', 32, models.map((m) => count(boatShape(m, detail > 0))));
  batches.push(b);
  let x = -models.reduce((sum, m) => sum + BOATS[m].width * 1.25 + 1, 0) / 2;
  const hulls: Partial<Record<BoatModel, [number, number]>> = {
    harbourferry: [0x1f6b4c, 0xf1f2ee], carferry: [0xf1f2ee, 0x27466f], fastcat: [0xf1f2ee, 0x1e3557], hovercraft: [0xf1f2ee, 0x23509c], ship: [0x1e3557, 0xf1f2ee],
    trawler: [0x2b5f9e, 0xe8862a], patrol: [0x2a3440, 0xf1f2ee], frigate: [0x8b959b, 0x6f787e], coaster: [0x2c5a46, 0xf1f2ee], tug: [0x2a3440, 0xd8a13a], launch: [0xf1f2ee, 0x2c6d8a], moored: [0x7a2230, 0x2f4d77], yacht: [0xf1f2ee, 0xc8442e],
  };
  models.forEach((m, i) => {
    const wide = BOATS[m].width * 1.25 + 1, id = b.add(i);
    b.place(id, x + wide / 2, 0, 0, 0);
    x += wide;
    b.put(id, 0, 0, m === 'yacht' ? 0.4 : 0.6, (T.lamps ? LAMP.on : 0) | LAMP.beacon, i * 0.17);
    b.put(id, 3, 0.4, 0, 0, 0);
    b.colour(id, 1, hulls[m]![0], 1);
    b.colour(id, 2, hulls[m]![1], 0);
  });
  ground.material.color.set(0x35545c);
  Object.assign(sun.shadow.camera, { left: -90, right: 90, top: 90, bottom: -90, far: 400 });
  sun.position.multiplyScalar(3);
}
for (const b of batches) {
  b.flush();
  scene.add(b.mesh);
}
info.textContent = `${set} | ${Math.round(triangles)} triangles`;

const v = (q.get('view') ?? '40,16,14,0.8,0,0').split(',').map(Number);
const orbit = { az: v[0]!, el: v[1]!, dist: v[2]! };
const target = new Vector3(v[4] ?? 0, v[3] ?? 0.8, v[5] ?? 0);
const camera = new PerspectiveCamera(Number(q.get('fov') ?? 45), 1, 0.05, 3000);
let frames = 0;
function frame(now: number): void {
  requestAnimationFrame(frame);
  if (canvas.width !== innerWidth || canvas.height !== innerHeight) renderer.setSize(innerWidth, innerHeight, false);
  shared.uTime.value = q.has('time') ? Number(q.get('time')) : now / 1000;
  const a = (orbit.az * Math.PI) / 180, e = (orbit.el * Math.PI) / 180;
  camera.position.set(target.x + Math.sin(a) * Math.cos(e) * orbit.dist, target.y + Math.sin(e) * orbit.dist, target.z - Math.cos(a) * Math.cos(e) * orbit.dist);
  camera.lookAt(target);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.render(scene, camera);
  frames++;
}
canvas.onpointermove = (e) => {
  if (!e.buttons) return;
  orbit.az += e.movementX * 0.35;
  orbit.el = Math.min(88, Math.max(-5, orbit.el + e.movementY * 0.3));
};
canvas.onwheel = (e) => (orbit.dist = Math.min(400, Math.max(0.6, orbit.dist * Math.exp(e.deltaY * 0.001))));
requestAnimationFrame(frame);
(window as unknown as { __fp: unknown }).__fp = { ctx: { world: { ready: true } }, stats: () => ({ triangles, calls: renderer.info.render.calls, frames }) };
