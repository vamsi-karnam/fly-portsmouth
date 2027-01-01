/** The posters of Pompey Billy in the city, and the small card that comes when the gull has found one. */
import { BufferGeometry, CanvasTexture, Float32BufferAttribute, Mesh, MeshLambertMaterial, SRGBColorSpace, Vector3, type BufferAttribute } from 'three';
import type { WorldQuery } from '../core/contracts';
import type { Solid } from '../world/query';
import { medalIcon } from './challenges';
import { button, h } from './dom';
import { ART, posterArt, posterPicture, SHEET } from './poster-art';
import { before, foundPosters, HEIGHT, HUNT, huntMedal, inPicture, LOOK, nearestPoster, nextMedal, openView, POSTERS, readable, WIDTH, type Poster } from './poster-rule';
import type { Ui } from './ui';

/** Seconds between two looks around. */
const STEP = 0.1;
const STAY = 9;
/** Air between a wall and its poster, metres. */
const GAP = 0.06;
/** Half thickness of a board, metres. */
const THICK = 0.05;
/** Share of its own light at night, so that a poster can be read in a dark street. */
const NIGHT = 0.34;

const LINES = ['That is you!', 'There you are again', 'They got your good side', 'Still at large', 'What a handsome bird', 'You look innocent'];

/** Lower edge of the posters in the picture; the timber lies below it. */
const SPLIT = 1 - SHEET.h / ART.h;

type V = readonly [number, number, number];

/** Collects quads. The corners go round against the clock, from the lower left, as seen from the front. */
class Quads {
  readonly position: number[] = [];
  readonly normal: number[] = [];
  readonly uv: number[] = [];
  readonly index: number[] = [];

  add(corners: readonly [V, V, V, V], n: V, uv: readonly number[]): void {
    const at = this.position.length / 3;
    for (const c of corners) {
      this.position.push(...c);
      this.normal.push(...n);
    }
    this.uv.push(...uv);
    this.index.push(at, at + 1, at + 2, at, at + 2, at + 3);
  }
}

const PAPER = [0, SPLIT, 0.5, SPLIT, 0.5, 1, 0, 1];
const TIMBER = [0.1, 0.01, 0.2, 0.01, 0.2, 0.03, 0.1, 0.03];

export class Posters {
  readonly root = h('section', { class: 'glass result-card poster-card', role: 'status' });
  private readonly art = posterArt(() => (this.picture.needsUpdate = true));
  private readonly picture = new CanvasTexture(this.art);
  private readonly mesh: Mesh<BufferGeometry, MeshLambertMaterial>;
  /** For each poster: height of its middle, and the first corners of its papers in the mesh. */
  private readonly spots = new Map<Poster, { y: number; papers: number[] }>();
  private readonly time = new Map<Poster, number>();
  private readonly at = new Vector3();
  private stay = 0;
  private reading = false;
  private wait = 0;
  private painted = '';

  constructor(private readonly ui: Ui) {
    const { scene, world } = ui.ctx;
    const map = this.picture;
    map.colorSpace = SRGBColorSpace;
    map.anisotropy = ui.ctx.quality.level === 'low' ? 2 : 8;
    const material = new MeshLambertMaterial({ map, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 });
    this.mesh = new Mesh(this.build(world), material);
    this.mesh.name = 'posters';
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    scene.add(this.mesh);
    this.root.addEventListener('keydown', (e) => void (e.key === 'Tab' && (this.reading = true)));
  }

  get showing(): boolean {
    return this.stay > 0;
  }

  get count(): number {
    return foundPosters(this.ui.store.progress.posters).length;
  }

  /** The arrow leads to this poster, or to the nearest one that is still missing, and stays until it is found. Returns false when there is none. */
  showTheWay(one?: Poster): boolean {
    const { player } = this.ui.ctx;
    const p = one ?? nearestPoster(player.position.x, player.position.z, this.ui.store.progress.posters);
    if (!p) return false;
    const spot = before(p, 2.5);
    this.ui.hud.setMarker({ label: 'A poster of you', x: spot.x, y: this.spots.get(p)!.y + HEIGHT / 2 + 0.7, z: spot.z, until: 0, fixed: true });
    return true;
  }

  // ------------------------------------------------------------------ the posters in the city

  private build(world: WorldQuery): BufferGeometry {
    const q = new Quads();
    for (const p of POSTERS) {
      const [nx, nz] = [Math.sin(p.yaw), -Math.cos(p.yaw)];
      // To the right for somebody who reads it.
      const [rx, rz] = [nz, -nx];
      const half = WIDTH / 2;
      const front = before(p, 1);
      const ground = world.groundHeight(front.x, front.z);
      const y0 = ground + p.foot;
      const y1 = y0 + HEIGHT;
      const papers: number[] = [];
      /** A corner: across to the right, up, and out of the wall. */
      const c = (a: number, y: number, out: number): V => [p.x + rx * a + nx * out, y, p.z + rz * a + nz * out];
      const paper = (out: number, side: 1 | -1) => {
        papers.push(q.position.length / 3);
        q.add([c(-half * side, y0, out), c(half * side, y0, out), c(half * side, y1, out), c(-half * side, y1, out)], [nx * side, 0, nz * side], PAPER);
      };
      const box = (a0: number, a1: number, low: number, high: number, deep: number) => {
        const face = (from: readonly [number, number], to: readonly [number, number], n: V) => q.add([c(from[0], low, from[1]), c(to[0], low, to[1]), c(to[0], high, to[1]), c(from[0], high, from[1])], n, TIMBER);
        face([a0, deep], [a1, deep], [nx, 0, nz]);
        face([a1, -deep], [a0, -deep], [-nx, 0, -nz]);
        face([a1, deep], [a1, -deep], [rx, 0, rz]);
        face([a0, -deep], [a0, deep], [-rx, 0, -rz]);
        q.add([c(a0, high, deep), c(a1, high, deep), c(a1, high, -deep), c(a0, high, -deep)], [0, 1, 0], TIMBER);
      };
      if (p.kind === 'wall') paper(GAP, 1);
      else {
        box(-half - 0.08, half + 0.08, y0 - 0.08, y1 + 0.08, THICK);
        box(-half + 0.1, -half + 0.26, ground - 0.4, y0, THICK * 0.9);
        box(half - 0.26, half - 0.1, ground - 0.4, y0, THICK * 0.9);
        paper(THICK + 0.012, 1);
        paper(-THICK - 0.012, -1);
        this.makeSolid(world, [[-half, 0.15], [half, 0.15], [half, -0.15], [-half, -0.15]].map(([a, out]) => c(a!, 0, out!)), y0, y1 + 0.08);
      }
      this.spots.set(p, { y: (y0 + y1) / 2, papers });
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(q.position, 3));
    g.setAttribute('normal', new Float32BufferAttribute(q.normal, 3));
    g.setAttribute('uv', new Float32BufferAttribute(q.uv, 2));
    g.setIndex(q.index);
    return g;
  }

  /** The gull can land on a board and does not fly through it. */
  private makeSolid(world: WorldQuery, corners: readonly V[], bottom: number, top: number): void {
    const { addSolid } = world as { addSolid?: (solid: Solid) => void };
    addSolid?.call(world, { xs: corners.map((c) => c[0]), zs: corners.map((c) => c[2]), bottom, top, kind: 'prop' });
  }

  /** Found posters carry a stamp. Runs again when the player starts from zero. */
  private paint(): void {
    const { posters } = this.ui.store.progress;
    const now = posters.join();
    if (now === this.painted) return;
    this.painted = now;
    const uv = this.mesh.geometry.getAttribute('uv') as BufferAttribute;
    for (const [p, { papers }] of this.spots) {
      const shift = posters.includes(p.id) ? 0.5 : 0;
      for (const first of papers) for (let i = 0; i < 4; i++) uv.setX(first + i, PAPER[i * 2]! + shift);
    }
    uv.needsUpdate = true;
  }

  // ------------------------------------------------------------------ every frame

  update(dt: number): void {
    const { ctx, photo, clock } = this.ui;
    this.mesh.material.emissiveIntensity = ctx.env.lamps * NIGHT;
    if (dt <= 0) return;
    if (this.stay > 0 && !clock.open && !this.reading && !this.root.matches(':hover')) {
      this.stay -= dt;
      if (this.stay <= 0) this.hide();
    }
    this.wait -= dt;
    if (this.wait > 0) return;
    this.wait = STEP;
    this.paint();
    if (photo.active) return;
    for (const p of POSTERS) {
      if (!this.sees(p)) this.time.delete(p);
      else {
        const time = (this.time.get(p) ?? 0) + STEP;
        this.time.set(p, time);
        if (time >= LOOK) return this.find(p);
      }
    }
  }

  private sees(p: Poster): boolean {
    const { camera, player, world } = this.ui.ctx;
    const { position } = player;
    const { y } = this.spots.get(p)!;
    if (!readable(p, position.x, position.z, position.y - y) || this.ui.store.progress.posters.includes(p.id)) return false;
    const ahead = this.at.set(p.x, y, p.z).applyMatrix4(camera.matrixWorldInverse).z < -0.5;
    this.at.applyMatrix4(camera.projectionMatrix);
    if (!inPicture(this.at.x, this.at.y, ahead)) return false;
    const from = camera.position;
    return openView([from.x, from.y, from.z], [p.x, y, p.z], (a, b) => world.surface(a, b).y);
  }

  private find(p: Poster): void {
    const { ctx, store, hud, challenges, postcards } = this.ui;
    const { progress } = store;
    this.time.delete(p);
    progress.posters.push(p.id);
    const { count } = this;
    const medal = huntMedal(count);
    const won = medal !== null && medal !== huntMedal(count - 1) ? medal : null;
    progress.challenges[HUNT.id] = { best: count, medal };
    store.save();
    this.paint();
    hud.deed('poster');
    if (won) {
      hud.deed(won);
      ctx.events.emit('challenge:end', { id: HUNT.id, success: true, score: 0 });
    } else ctx.audio.play('postcard');
    if (hud.marker && Math.hypot(hud.marker.x - p.x, hud.marker.z - p.z) < 5) hud.setMarker(null);
    // A race has the screen for itself.
    if (challenges.showing) return hud.toast(`${p.place}. Poster ${count} of ${POSTERS.length}.`, 5, won ? `${HUNT.name}: ${won} medal` : 'You have found yourself');
    postcards.hide();
    this.ui.outings.hide();
    const next = nextMedal(count);
    this.root.replaceChildren(
      won ? medalIcon(won) : posterPicture(this.art, 180),
      h('div', { class: 'result-text' },
        h('h3', null, won ? `${won[0]!.toUpperCase()}${won.slice(1)} medal` : LINES[(count - 1) % LINES.length]!),
        h('p', null, p.place),
        h('p', { class: 'result-time' }, `Poster ${count} of ${POSTERS.length}`),
        h('p', { class: 'soft' }, next ? `${next.more} more for ${next.medal}` : 'Every one of them. You are famous, Billy.')),
      h('div', { class: 'button-row' },
        next ? button('Next poster', () => {
          this.showTheWay();
          this.hide();
        }, { class: 'button main' }) : null,
        button('Close', () => this.hide(), { class: 'button' })));
    this.root.classList.add('on');
    this.stay = STAY;
    this.reading = false;
  }

  hide(): void {
    this.stay = 0;
    this.root.classList.remove('on');
    if (this.root.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
  }
}
