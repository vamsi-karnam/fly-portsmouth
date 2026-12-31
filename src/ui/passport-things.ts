/**
 * What the challenge "The lost passport" puts into the city: the small red booklet with its glint, the ring on the pavement
 * before the police station, and the name over the door of the station. Loads when the gull comes near one of the two places.
 */
import {
  AdditiveBlending, BufferGeometry, CanvasTexture, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, MeshLambertMaterial,
  PlaneGeometry, RingGeometry, Sprite, SpriteMaterial, SRGBColorSpace, Vector3, type Object3D,
} from 'three';
import type { GameContext } from '../core/contracts';
import { beforeDoor, DEEP, STATION } from '../landmarks/police-place';
import type { World } from '../world';
import { calm, h } from './dom';
import { fontsHere, fontsReady, PLAIN, DISPLAY } from './fonts';
import { LIES, RING } from './passport-rule';

const BILL = 0xf2b632;
/** Size of the closed booklet, metres: larger than a real one, so that it can be seen from the air. */
const LONG = 0.215, WIDE = 0.152;
/** Share of their own light at night. */
const NIGHT = { booklet: 0.42, board: 0.62 };
/** Seconds from one glint to the next, and of one glint. */
const EVERY = 4.2, GLINT = 0.75;

// ------------------------------------------------------------------ the booklet

/** Parts of the picture of the booklet: left, top, width and height of 512. */
const ART = { cover: [0, 0, 180, 256], page: [184, 0, 180, 256], text: [184, 256, 180, 256], red: [380, 20, 100, 100], edge: [380, 160, 100, 60] } as const;
type Art = (typeof ART)[keyof typeof ART];

function bookletPicture(again: () => void): HTMLCanvasElement {
  const c = h('canvas', { width: 512, height: 512 });
  const g = c.getContext('2d')!;
  const paint = () => {
    g.fillStyle = '#6b1324';
    g.fillRect(0, 0, 512, 512);
    // The cover: a sun over the sea, and two words. No coat of arms and no country.
    const gold = '#e2bd6a';
    g.strokeStyle = g.fillStyle = gold;
    g.lineWidth = 4;
    g.beginPath();
    g.arc(90, 128, 26, Math.PI, 0);
    g.stroke();
    for (let i = 0; i < 7; i++) {
      const a = Math.PI + (i / 6) * Math.PI;
      g.beginPath();
      g.moveTo(90 + Math.cos(a) * 35, 128 + Math.sin(a) * 35);
      g.lineTo(90 + Math.cos(a) * 47, 128 + Math.sin(a) * 47);
      g.stroke();
    }
    for (const y of [138, 150]) {
      g.beginPath();
      for (let x = 42; x <= 138; x += 4) g.lineTo(x, y + Math.sin(x / 7.6) * 3.4);
      g.stroke();
    }
    g.textAlign = 'center';
    g.font = `650 27px ${DISPLAY}`;
    g.fillText('UTOPIA', 90, 58);
    g.font = `650 21px ${DISPLAY}`;
    g.fillText('PASSPORT', 90, 216);
    // Two pages.
    for (const [x, y] of [[184, 0], [184, 256]] as const) {
      g.fillStyle = '#efe6d3';
      g.fillRect(x, y, 180, 256);
      g.strokeStyle = 'rgba(80, 130, 140, .35)';
      g.lineWidth = 1.5;
      for (let k = 0; k < 9; k++) {
        g.beginPath();
        for (let i = 0; i <= 180; i += 6) g.lineTo(x + i, y + 20 + k * 27 + Math.sin(i / 16 + k) * 8);
        g.stroke();
      }
    }
    g.fillStyle = '#b8bcbd';
    g.fillRect(200, 30, 66, 84);
    g.fillStyle = '#7b8082';
    g.beginPath();
    g.arc(233, 62, 15, 0, 7);
    g.ellipse(233, 114, 27, 27, 0, Math.PI, 0);
    g.fill();
    g.fillStyle = '#4c5355';
    for (let i = 0; i < 4; i++) g.fillRect(278, 36 + i * 20, 66 - i * 9, 6);
    for (let i = 0; i < 2; i++) g.fillRect(200, 204 + i * 18, 148, 7);
    for (let i = 0; i < 6; i++) g.fillRect(202, 300 + i * 26, 130 - (i % 3) * 22, 5);
    g.fillStyle = '#e9dfc9';
    g.fillRect(370, 150, 142, 80);
    g.strokeStyle = 'rgba(120, 100, 80, .5)';
    for (let i = 0; i < 9; i++) g.strokeRect(370, 152 + i * 9, 142, 0.5);
  };
  paint();
  if (!fontsHere('display')) void fontsReady('display').then(() => (paint(), again()));
  return c;
}

/**
 * The booklet lies on the origin with its spine along z, and opens to +x. "leaves" are angles above the ground: the back
 * cover, some pages and the front cover.
 */
function bookletShape(leaves: readonly { angle: number; thick: number; up: number; down: Art; top: Art; short?: number }[]): BufferGeometry {
  const position: number[] = [], normal: number[] = [], uv: number[] = [], index: number[] = [];
  const quad = (corners: readonly (readonly [number, number, number])[], n: readonly [number, number, number], [u, v, w, l]: Art) => {
    const at = position.length / 3;
    for (const c of corners) {
      position.push(...c);
      normal.push(...n);
    }
    const [l0, r0, b0, t0] = [u / 512, (u + w) / 512, 1 - (v + l) / 512, 1 - v / 512];
    uv.push(l0, b0, r0, b0, r0, t0, l0, t0);
    index.push(at, at + 1, at + 2, at, at + 2, at + 3);
  };
  for (const { angle, thick, up, down, top, short = 0 } of leaves) {
    const c = Math.cos(angle), s = Math.sin(angle), z = LONG / 2 - short;
    /** A point on the leaf: away from the spine, and above its lower side. */
    const p = (out: number, high: number, zz: number) => [out * c - high * s, up + out * s + high * c, zz] as const;
    const w = WIDE - short;
    quad([p(0, thick, z), p(w, thick, z), p(w, thick, -z), p(0, thick, -z)], [-s, c, 0], top);
    quad([p(w, 0, z), p(0, 0, z), p(0, 0, -z), p(w, 0, -z)], [s, -c, 0], down);
    const edge = short ? ART.edge : ART.red;
    quad([p(w, 0, z), p(w, 0, -z), p(w, thick, -z), p(w, thick, z)], [c, s, 0], edge);
    quad([p(0, 0, z), p(w, 0, z), p(w, thick, z), p(0, thick, z)], [0, 0, 1], edge);
    quad([p(w, 0, -z), p(0, 0, -z), p(0, thick, -z), p(w, thick, -z)], [0, 0, -1], edge);
    quad([p(0, 0, -z), p(0, 0, z), p(0, thick, z), p(0, thick, -z)], [-c, -s, 0], edge);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new Float32BufferAttribute(normal, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  return g;
}

/** It fell half open: the front cover and a few pages stand up. */
const fallen = () => bookletShape([
  { angle: 0, thick: 0.005, up: 0.004, down: ART.red, top: ART.text },
  { angle: 0.05, thick: 0.009, up: 0.01, down: ART.text, top: ART.page, short: 0.005 },
  { angle: 0.3, thick: 0.0015, up: 0.018, down: ART.text, top: ART.text, short: 0.005 },
  { angle: 0.58, thick: 0.0015, up: 0.018, down: ART.page, top: ART.text, short: 0.005 },
  { angle: 0.86, thick: 0.005, up: 0.018, down: ART.page, top: ART.cover },
]);
const closed = () => bookletShape([
  { angle: 0, thick: 0.005, up: -0.012, down: ART.red, top: ART.text },
  { angle: 0.02, thick: 0.01, up: -0.006, down: ART.text, top: ART.text, short: 0.005 },
  { angle: 0.1, thick: 0.005, up: 0.006, down: ART.page, top: ART.cover },
]);

// ------------------------------------------------------------------ light

/** A small star with four points. */
function starPicture(): CanvasTexture {
  const c = h('canvas', { width: 64, height: 64 });
  const g = c.getContext('2d')!;
  const soft = (x: number, y: number, wide: number, high: number, a: number) => {
    g.save();
    g.translate(x, y);
    g.scale(wide, high);
    const light = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    light.addColorStop(0, `rgba(255,248,226,${a})`);
    light.addColorStop(0.3, `rgba(255,236,190,${a * 0.4})`);
    light.addColorStop(1, 'rgba(255,230,170,0)');
    g.fillStyle = light;
    g.fillRect(-1, -1, 2, 2);
    g.restore();
  };
  soft(32, 32, 32, 3, 1);
  soft(32, 32, 3, 32, 1);
  soft(32, 32, 13, 13, 0.8);
  return new CanvasTexture(c);
}

/** From bright at the ground to nothing at the top. */
function shaftPicture(): CanvasTexture {
  const c = h('canvas', { width: 4, height: 64 });
  const g = c.getContext('2d')!;
  const light = g.createLinearGradient(0, 64, 0, 0);
  for (const [at, a] of [[0, 0.75], [0.12, 0.4], [0.5, 0.14], [1, 0]] as const) light.addColorStop(at, `rgba(255,255,255,${a})`);
  g.fillStyle = light;
  g.fillRect(0, 0, 4, 64);
  return new CanvasTexture(c);
}

/** The name over the door. Plain words: no badge and no crest. */
const BOARD = { wide: 6.6, high: 0.86, y: 2.8 };
function boardPicture(again: () => void): HTMLCanvasElement {
  const c = h('canvas', { width: 1536, height: 200 });
  const g = c.getContext('2d')!;
  const paint = () => {
    g.fillStyle = '#12294a';
    g.fillRect(0, 0, 1536, 200);
    g.strokeStyle = '#d9e2ec';
    g.lineWidth = 4;
    g.strokeRect(12, 12, 1512, 176);
    g.fillStyle = '#ffffff';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `650 72px ${PLAIN}`;
    g.fillText('Hampshire & Isle of Wight Constabulary', 768, 74, 1450);
    g.font = `600 52px ${PLAIN}`;
    g.fillText('Southsea', 768, 146, 1400);
  };
  paint();
  if (!fontsHere('plain')) void fontsReady('plain').then(() => (paint(), again()));
  return c;
}

// ------------------------------------------------------------------

/** The picture for a material. It draws itself again when the fonts are here. */
function paint(draw: (again: () => void) => HTMLCanvasElement): CanvasTexture {
  const map: CanvasTexture = new CanvasTexture(draw(() => (map.needsUpdate = true)));
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}
const lit = (map: CanvasTexture) => new MeshLambertMaterial({ map, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0 });

export class PassportThings {
  readonly root = new Group();
  /** For the beak: the long side across, the pages to the front. */
  readonly carried: Object3D;
  /** For the hand of the officer. */
  readonly given: Object3D;
  private readonly book: Mesh;
  private readonly lying: Mesh;
  private readonly glint: Sprite;
  private readonly ring = new Group();
  private readonly shaft: Mesh<CylinderGeometry, MeshBasicMaterial>;
  private readonly band: Mesh<RingGeometry, MeshBasicMaterial>;
  private readonly paper: MeshLambertMaterial;
  private readonly board: MeshLambertMaterial;
  private strength = 0;

  /** One picture at a time, so that the flight goes on smoothly. */
  static async make(ctx: GameContext, pause: () => Promise<unknown>): Promise<PassportThings> {
    const booklet = paint(bookletPicture);
    await pause();
    const board = paint(boardPicture);
    await pause();
    const star = starPicture(), shaft = shaftPicture();
    await pause();
    return new PassportThings(ctx, booklet, board, star, shaft);
  }

  private constructor({ world }: GameContext, booklet: CanvasTexture, board: CanvasTexture, star: CanvasTexture, shaft: CanvasTexture) {
    this.paper = lit(booklet);
    this.board = lit(board);

    this.lying = new Mesh(fallen(), this.paper);
    this.lying.castShadow = this.lying.receiveShadow = true;
    this.lying.position.set(LIES.x, world.surface(LIES.x, LIES.z).y, LIES.z);
    this.lying.rotation.y = -LIES.turn;
    this.glint = new Sprite(new SpriteMaterial({ map: star, transparent: true, blending: AdditiveBlending, depthWrite: false, fog: false, toneMapped: false }));
    this.glint.position.set(LIES.x, this.lying.position.y + 0.13, LIES.z);

    const shut = closed();
    this.given = new Mesh(shut, this.paper);
    this.book = new Mesh(shut, this.paper);
    this.book.castShadow = true;
    // The bill holds the spine.
    this.book.position.set(0, -0.006, 0.014);
    this.book.scale.setScalar(0.88);
    this.carried = new Group().add(this.book);
    this.tilt(false);

    // The ring lies on the pavement and follows its slope.
    const y = (dx: number, dz: number) => world.surface(RING.x + dx, RING.z + dz, STATION.ground + 1.5).y;
    const reach = 1.2;
    this.ring.position.set(RING.x, y(0, 0), RING.z);
    this.ring.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), new Vector3(y(-reach, 0) - y(reach, 0), 2 * reach, y(0, -reach) - y(0, reach)).normalize());
    const common = { color: BILL, transparent: true, depthWrite: false, fog: false, toneMapped: false } as const;
    this.band = new Mesh(new RingGeometry(RING.radius - 0.14, RING.radius, 72).rotateX(-Math.PI / 2), new MeshBasicMaterial(common));
    this.band.position.y = 0.05;
    this.band.renderOrder = 78;
    this.shaft = new Mesh(new CylinderGeometry(RING.radius, RING.radius, 7, 48, 1, true).translate(0, 3.5, 0), new MeshBasicMaterial({ ...common, map: shaft, side: DoubleSide }));
    this.shaft.renderOrder = 79;
    this.ring.add(this.band, this.shaft);

    const name = new Mesh(new PlaneGeometry(BOARD.wide, BOARD.high), this.board);
    const at = beforeDoor(0, DEEP + 0.03);
    name.position.set(at.x, STATION.ground + BOARD.y, at.z);
    // A plane looks to +z, a door with yaw 0 to -z.
    name.rotation.y = Math.PI - STATION.yaw;
    name.receiveShadow = true;
    this.root.add(this.lying, this.glint, this.ring, name);
    this.root.name = 'lost passport';
  }

  /** Compiles the shaders and draws each once, before anything of it comes into view. */
  async ready(ctx: GameContext, more: readonly Object3D[]): Promise<void> {
    const all = new Group().add(this.root, ...more);
    await (ctx.world as World).prepareToDraw(ctx, all);
    all.clear();
    ctx.scene.add(this.root);
  }

  /** The pages point ahead and up, so the red cover can be seen from behind. Before the own eyes they lie flat, or they would hide the city. */
  tilt(first: boolean): void {
    this.book.rotation.set(0, Math.PI / 2, first ? 0.14 : 0.48);
  }

  /** "lies": the passport is at the door. "wanted": somebody waits for it in the ring. */
  update(real: number, ctx: GameContext, lies: boolean, wanted: boolean, photo: boolean): void {
    const { env, camera, time } = ctx;
    this.paper.emissiveIntensity = env.lamps * NIGHT.booklet;
    this.board.emissiveIntensity = env.lamps * NIGHT.board;
    this.lying.visible = lies;
    const away = camera.position.distanceTo(this.lying.position);
    // Now and then the light catches the gold on the cover.
    const phase = (time % EVERY) / GLINT;
    const flash = calm.matches ? 0.3 : phase < 1 ? Math.sin(phase * Math.PI) ** 2 : 0;
    this.glint.visible = lies && !photo && flash > 0.01 && away < 90;
    if (this.glint.visible) {
      const size = 0.34 + Math.min(0.9, away * 0.022);
      this.glint.scale.setScalar(size * (0.6 + 0.4 * flash));
      this.glint.material.opacity = flash * 0.85;
      if (!calm.matches) this.glint.material.rotation = phase * 0.35;
    }
    this.strength += ((wanted ? 1 : 0) - this.strength) * Math.min(1, real * 4);
    this.ring.visible = this.strength > 0.02 && !photo;
    if (this.ring.visible) {
      const breath = calm.matches ? 1 : 0.9 + 0.1 * Math.sin(time * 2.4);
      this.band.material.opacity = this.strength * 0.95 * breath;
      this.shaft.material.opacity = this.strength * 0.62 * breath;
    }
  }
}
