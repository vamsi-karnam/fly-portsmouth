/**
 * A small test town for the player: the real `Bird` class in a world made of boxes. It loads at once and does not need
 * the city data. Open dev/bird.html?town=1 with the normal game options (at, yaw, view, time, weather, wind, debug=1).
 *   West: narrow streets with lamp posts and a van that drives around a block. Middle: the start tower and a green.
 *   East of x = 300: water with a fish. The boundary is a square of 1200 m.
 */
import {
  ACESFilmicToneMapping, BoxGeometry, CapsuleGeometry, Color, ConeGeometry, DirectionalLight, Fog, Group, HemisphereLight, InstancedMesh, Matrix4, Mesh, MeshLambertMaterial,
  PCFShadowMap, PerspectiveCamera, PlaneGeometry, Scene, SphereGeometry, SRGBColorSpace, Vector3, WebGLRenderer,
} from 'three';
import { Bird } from '../src/bird';
import type { Carrier, GameContext, LifeApi, SnatchTarget, SurfaceHit, WorldQuery } from '../src/core/contracts';
import { EventBus } from '../src/core/events';
import { SPAWN } from '../src/core/geo';
import { readOptions } from '../src/core/options';
import { detectQuality } from '../src/core/quality';
import { Environment } from '../src/env/environment';

interface Box { x0: number; x1: number; z0: number; z1: number; top: number; colour: number; prop?: boolean }

const GROUND = 3;
const SHORE = 300;
const HALF = 1200;
const STREET = 9;

const boxes: Box[] = [{ x0: SPAWN.x - 2.5, x1: SPAWN.x + 2.5, z0: SPAWN.z - 2.5, z1: SPAWN.z + 2.5, top: SPAWN.y - 1, colour: 0xf4f4f2 }];
for (let i = 0; i < 9; i++) {
  for (let j = -8; j < 9; j++) {
    const x = -150 - i * (22 + STREET);
    const z = j * (48 + STREET);
    const n = Math.abs(i * 7 + j * 13) % 11;
    const top = GROUND + (n === 3 ? 42 : n === 5 ? 24 : 7.5 + (n % 4));
    boxes.push({ x0: x - 22, x1: x, z0: z - 24, z1: z + 24, top, colour: [0xa8583f, 0xb0674a, 0xd9cdb8, 0x8f5a44, 0xc9b79a][n % 5]! });
    if (i % 2 === 0) boxes.push({ x0: x + 1.2, x1: x + 1.36, z0: z + 10, z1: z + 10.16, top: GROUND + 7, colour: 0x4a5058, prop: true });
  }
}

class TownWorld implements WorldQuery {
  ready = true;
  private readonly hit: SurfaceHit = { y: 0, kind: 'ground' };
  groundHeight = (x: number): number => (x > SHORE ? -6 : GROUND);
  isWater = (x: number): boolean => x > SHORE;
  groundType = (): number => 1;
  boundaryDistance = (x: number, z: number): number => HALF - Math.max(Math.abs(x), Math.abs(z));
  surface(x: number, z: number, maxY = Infinity): SurfaceHit {
    const h = this.hit;
    h.y = this.isWater(x) ? 0 : GROUND;
    h.kind = this.isWater(x) ? 'water' : 'ground';
    for (const b of boxes) {
      const r = b.prop ? 0.25 : 0;
      if (x > b.x0 - r && x < b.x1 + r && z > b.z0 - r && z < b.z1 + r && b.top <= maxY && b.top > h.y) {
        h.y = b.top;
        h.kind = b.prop ? 'prop' : 'roof';
      }
    }
    return h;
  }
  collide(p: Vector3, r: number, n: Vector3): boolean {
    let contact = false;
    n.set(0, 0, 0);
    for (const b of boxes) {
      if (b.prop || p.y - r > b.top || p.x < b.x0 - r || p.x > b.x1 + r || p.z < b.z0 - r || p.z > b.z1 + r) continue;
      const west = p.x - b.x0 + r, east = b.x1 + r - p.x, north = p.z - b.z0 + r, south = b.z1 + r - p.z, up = b.top + r - p.y;
      const least = Math.min(west, east, north, south, up);
      if (least === up) (p.y += up), (n.y += 1);
      else if (least === west) (p.x -= west), (n.x -= 1);
      else if (least === east) (p.x += east), (n.x += 1);
      else if (least === north) (p.z -= north), (n.z -= 1);
      else (p.z += south), (n.z += 1);
      contact = true;
    }
    const floor = (this.isWater(p.x) ? 0 : GROUND) + r;
    if (p.y < floor) {
      p.y = floor;
      n.y += 1;
      contact = true;
    }
    if (contact) n.normalize();
    return contact;
  }
}

/** A small mackerel, across the bill. */
const FISH = new SphereGeometry(0.13, 14, 8).scale(1, 0.24, 0.17);

/** A van that drives around one block, a person with chips and a fish. */
class TownLife implements LifeApi {
  readonly stats = { people: 1, vehicles: 1, boats: 0 };
  bustle = 0.2;
  wanted = 0;
  time = 0;
  readonly van: Carrier = { id: 1, kind: 'van', half: { x: 0.95, z: 2.3 }, roof: (out) => this.vanAt(out) };
  private readonly vanMesh = box(1.9, 2.3, 4.6, 0xe8e6df);
  private readonly person = new Group();
  private readonly fishMesh = new Mesh(new SphereGeometry(0.16, 12, 8).scale(0.5, 0.6, 1.4), new MeshLambertMaterial({ color: 0x8fa9b5 }));
  private readonly list: SnatchTarget[] = [];
  private readonly roofHit: SurfaceHit = { y: 0, kind: 'vehicle', carrier: this.van };
  private readonly p = new Vector3();
  private vanYaw = 0;
  private gone = [-99, -99];

  constructor(scene: Scene) {
    const body = new Mesh(new CapsuleGeometry(0.22, 1.2, 6, 12).translate(0, 0.82, 0), new MeshLambertMaterial({ color: 0x3f6d8c }));
    const chips = new Mesh(new ConeGeometry(0.08, 0.18, 10).rotateX(Math.PI).translate(0.1, 1.25, -0.32), new MeshLambertMaterial({ color: 0xf0d27a }));
    this.person.add(body, chips);
    for (const m of [body, chips, this.vanMesh]) m.castShadow = true;
    scene.add(this.vanMesh, this.person, this.fishMesh);
    const target = (id: number, kind: 'food' | 'fish', label: string, place: (out: Vector3) => void): SnatchTarget => ({
      id, kind, label,
      position: (out) => {
        place(out);
        return this.time - this.gone[id - 1]! > 8;
      },
      grab: () => ((this.gone[id - 1] = this.time), true),
      carryMesh: () => (kind === 'fish' ? new Mesh(FISH, this.fishMesh.material) : box(0.09, 0.014, 0.014, 0xe9b949)),
    });
    this.list.push(
      target(1, 'food', 'chips', (out) => out.copy(this.person.position).add(this.p.set(0.1, 1.3, -0.32))),
      target(2, 'fish', 'mackerel', (out) => out.copy(this.fishMesh.position)),
    );
  }

  private vanAt(out: Vector3): { yaw: number; speed: number } {
    // Around the block x -172 to -150, z -24 to 24, with rounded corners.
    const x0 = -176.5, x1 = -145.5, z0 = -28.5, z1 = 28.5, r = 4;
    const legs = [z1 - z0 - 2 * r, (Math.PI * r) / 2, x1 - x0 - 2 * r, (Math.PI * r) / 2, z1 - z0 - 2 * r, (Math.PI * r) / 2, x1 - x0 - 2 * r, (Math.PI * r) / 2];
    let s = (this.time * 7) % legs.reduce((a, b) => a + b, 0);
    let k = 0;
    while (s > legs[k]!) s -= legs[k++]!;
    const turn = s / r;
    const at = (x: number, z: number, yaw: number) => (out.set(x, GROUND + 2.45, z), (this.vanYaw = yaw));
    if (k === 0) at(x1, z1 - r - s, 0);
    else if (k === 1) at(x1 - r + Math.cos(turn) * r, z0 + r - Math.sin(turn) * r, -turn);
    else if (k === 2) at(x1 - r - s, z0, -Math.PI / 2);
    else if (k === 3) at(x0 + r - Math.sin(turn) * r, z0 + r - Math.cos(turn) * r, -Math.PI / 2 - turn);
    else if (k === 4) at(x0, z0 + r + s, Math.PI);
    else if (k === 5) at(x0 + r - Math.cos(turn) * r, z1 - r + Math.sin(turn) * r, Math.PI - turn);
    else if (k === 6) at(x0 + r + s, z1, Math.PI / 2);
    else at(x1 - r + Math.sin(turn) * r, z1 - r + Math.cos(turn) * r, Math.PI / 2 - turn);
    return { yaw: this.vanYaw, speed: 7 };
  }

  readonly surfaces = {
    surfaceAt: (x: number, z: number, maxY: number): SurfaceHit | null => {
      const { yaw } = this.vanAt(this.p);
      const dx = x - this.p.x, dz = z - this.p.z;
      const side = dx * Math.cos(yaw) + dz * Math.sin(yaw), back = -dx * Math.sin(yaw) + dz * Math.cos(yaw);
      if (this.p.y > maxY || Math.abs(side) > this.van.half.x || Math.abs(back) > this.van.half.z) return null;
      this.roofHit.y = this.p.y;
      return this.roofHit;
    },
  };

  targets(): readonly SnatchTarget[] {
    return this.list;
  }

  update(dt: number): void {
    this.time += dt;
    this.vanAt(this.vanMesh.position);
    this.vanMesh.position.y -= 1.2;
    this.vanMesh.rotation.y = -this.vanYaw;
    this.person.position.set(40 + Math.sin(this.time * 0.2) * 5, GROUND, 40 + Math.cos(this.time * 0.2) * 5);
    this.fishMesh.position.set(345 + Math.sin(this.time * 0.3) * 6, -0.12, Math.cos(this.time * 0.3) * 6);
    this.fishMesh.rotation.y = this.time * -0.3 - Math.PI / 2;
  }
}

function box(x: number, y: number, z: number, color: number): Mesh {
  return new Mesh(new BoxGeometry(x, y, z), new MeshLambertMaterial({ color }));
}

function build(scene: Scene): void {
  const mesh = new InstancedMesh(new BoxGeometry(1, 1, 1).translate(0, 0.5, 0), new MeshLambertMaterial(), boxes.length);
  const m = new Matrix4();
  boxes.forEach((b, i) => {
    m.makeScale(b.x1 - b.x0, b.top - GROUND, b.z1 - b.z0).setPosition((b.x0 + b.x1) / 2, GROUND, (b.z0 + b.z1) / 2);
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, new Color(b.colour));
  });
  const plane = (w: number, d: number, x: number, y: number, z: number, color: number) => {
    const p = new Mesh(new PlaneGeometry(w, d).rotateX(-Math.PI / 2), new MeshLambertMaterial({ color }));
    p.position.set(x, y, z);
    p.receiveShadow = true;
    scene.add(p);
  };
  plane(6000, 6000, SHORE - 3000, GROUND - 0.02, 0, 0x5d6062);
  plane(420, 1200, 80, GROUND, 0, 0x7c9a57);
  plane(6000, 6000, SHORE + 3000, 0, 0, 0x2c5870);
  mesh.castShadow = mesh.receiveShadow = true;
  scene.add(mesh);
}

async function main(): Promise<void> {
  const options = readOptions(location.search);
  const quality = detectQuality(options.quality);
  const canvas = document.getElementById('c') as HTMLCanvasElement;
  const renderer = new WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.shadowMap.enabled = quality.shadows;
  renderer.shadowMap.type = PCFShadowMap;
  const scene = new Scene();
  scene.background = new Color(0x8fb4d6);
  scene.fog = new Fog(0x9dbcd8, 300, 2200);
  build(scene);
  const sun = new DirectionalLight(0xfff0dc, 3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -60, right: 60, top: 60, bottom: -60, near: 1, far: 500 });
  sun.shadow.normalBias = 0.05;
  scene.add(sun, sun.target, new HemisphereLight(0xcfe3ff, 0x6b6455, 2.4));

  const events = new EventBus();
  const env = new Environment(options);
  const world = new TownWorld();
  const life = new TownLife(scene);
  const player = new Bird();
  const ctx = {
    renderer, scene, camera: new PerspectiveCamera(62, 1, 0.1, 30000), city: null, events, quality, options, time: 0, paused: !options.autostart, env, world, player, life,
    audio: null,
  } as unknown as GameContext;
  const resize = () => {
    renderer.setPixelRatio(quality.pixelRatio);
    renderer.setSize(innerWidth, innerHeight, false);
    const aspect = innerWidth / innerHeight;
    ctx.camera.aspect = aspect;
    ctx.camera.fov = aspect < 1 ? Math.min(82, 62 / Math.sqrt(aspect)) : aspect > 2 ? 54 : 62;
  };
  addEventListener('resize', resize);
  resize();
  env.init();
  player.init(ctx);
  events.on('game:start', () => (ctx.paused = false));
  if (options.autostart) events.emit('game:start', {});
  else addEventListener('pointerdown', () => events.emit('game:start', {}), { once: true });

  let last = performance.now();
  let fps = 60;
  let cost = 0;
  let worst = 0;
  renderer.setAnimationLoop((now: number) => {
    const real = Math.min(0.25, (now - last) / 1000);
    last = now;
    const dt = ctx.paused ? 0 : Math.min(0.1, real);
    ctx.time += dt;
    env.update?.(dt, ctx);
    life.update(dt);
    const t = performance.now();
    player.update(dt, ctx);
    const used = performance.now() - t;
    cost += (used - cost) * 0.05;
    if (ctx.time > 2) worst = Math.max(worst, used);
    sun.target.position.copy(player.position);
    sun.position.copy(player.position).add(SUN);
    renderer.render(scene, ctx.camera);
    if (real > 0) fps += (1 / real - fps) * 0.05;
  });
  Object.assign(window, { __fp: { ctx, systems: [player], stats: () => ({ fps, playerMs: cost, playerWorstMs: worst, ...renderer.info.render }) } });
}

const SUN = new Vector3(-90, 150, 110);
void main();
