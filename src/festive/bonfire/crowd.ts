/**
 * People who came to watch: simple figures on the common, all in one draw call. The council plans for about 12,000; this
 * is a small part of them. They look up to the sea, sway a little, and some lift their arms after a large burst.
 */
import { CylinderGeometry, InstancedBufferAttribute, InstancedBufferGeometry, BufferAttribute, BoxGeometry, Color, Mesh, MeshLambertMaterial, SphereGeometry, type BufferGeometry } from 'three';
import { Rng } from '../../core/rng';
import type { WorldQuery } from '../../core/contracts';
import { BARRIER, pathAt, STAGE, STALLS } from './ground';
import { DISPLAY_SECONDS, place } from './programme';

export const CROWD = { low: 150, medium: 320, high: 600 } as const;
const MOST = CROWD.high;

/** 0 at a, 1 at b, smooth between. */
export const ramp = (a: number, b: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** Share of the crowd that is there: they come from half past five and leave after the last shell. */
export const attendance = (t: number): number => 0.06 + 0.94 * ramp(-5400, -300, t) * (1 - 0.9 * ramp(DISPLAY_SECONDS + 60, 3500, t));

/** What a part of the body is made of. The numbers are used in the shader. */
const COAT = 0, LEGS = 1, SKIN = 2, HAIR = 3, ITEM = 4;

export interface Stand { along: number; inland: number; /** Turn away from the show, radians. */ turn: number }

/** Where they stand: small groups, close together at the barrier and in the middle, and queues at the stalls. */
export function standing(count: number): Stand[] {
  const rng = new Rng(511);
  const out: Stand[] = [];
  // Squares of a metre: only the neighbours count for the space round a person.
  const squares = new Map<number, Stand[]>();
  const square = (along: number, inland: number) => Math.floor(along) * 1000 + Math.floor(inland);
  const free = (along: number, inland: number) => {
    for (const a of [-1, 0, 1]) for (const d of [-1, 0, 1]) for (const s of squares.get(square(along + a, inland + d)) ?? []) if (Math.hypot(s.along - along, s.inland - inland) < 0.62) return false;
    return true;
  };
  while (out.length < count) {
    const queue = rng.chance(0.13);
    const s = rng.pick(STALLS);
    const along = queue ? s.along + rng.range(-2, 2) : 48 + (rng.next() + rng.next() + rng.next() - 1.5) * 54;
    const far = pathAt(along) - 7 - BARRIER;
    const inland = queue ? s.inland - rng.range(2.6, 8) : BARRIER + 1.2 + far * rng.next() ** 2.7;
    // Nobody stands on the stage, or in front of the memorial.
    if (Math.hypot(along - STAGE.along, inland - STAGE.inland) < 13 || along < -26) continue;
    const group = 1 + rng.int(5);
    for (let i = 0; i < group && out.length < count; i++) {
      const a = along + (i ? rng.range(-1.3, 1.3) : 0), d = inland + (i ? rng.range(-0.8, 0.8) : 0);
      if (d <= BARRIER + 0.6 || !free(a, d)) continue;
      const s: Stand = { along: a, inland: d, turn: queue ? rng.range(-0.5, 0.5) + (rng.chance(0.6) ? Math.PI : 0) : rng.range(-0.3, 0.3) };
      out.push(s);
      const key = square(a, d), there = squares.get(key);
      if (there) there.push(s);
      else squares.set(key, [s]);
    }
  }
  return out;
}

/** Joins simple shapes. Each has one material and belongs to an arm or not. */
function figure(): InstancedBufferGeometry {
  const parts: { g: BufferGeometry; what: number; arm: number }[] = [];
  const add = (g: BufferGeometry, what: number, x: number, y: number, z: number, arm = 0, flat = 1): void => {
    g.scale(1, 1, flat).translate(x, y, z);
    parts.push({ g, what, arm });
  };
  for (const s of [-1, 1]) {
    add(new CylinderGeometry(0.085, 0.06, 0.82, 5, 1, true), LEGS, s * 0.095, 0.44, 0);
    add(new BoxGeometry(0.1, 0.07, 0.25), LEGS, s * 0.1, 0.035, -0.05);
    add(new CylinderGeometry(0.05, 0.048, 0.6, 5, 1, true), COAT, s * 0.212, 1.12, 0, s);
    add(new SphereGeometry(0.066, 5, 3), COAT, s * 0.205, 1.42, 0, s);
    add(new SphereGeometry(0.052, 4, 3), SKIN, s * 0.225, 0.8, 0, s);
  }
  add(new CylinderGeometry(0.17, 0.2, 0.66, 7, 1, true), COAT, 0, 1.09, 0, 0, 0.66);
  add(new CylinderGeometry(0.07, 0.17, 0.1, 7, 1, true), COAT, 0, 1.47, 0, 0, 0.66);
  // The head looks up a little.
  add(new SphereGeometry(0.115, 7, 5), SKIN, 0, 1.62, -0.015);
  add(new SphereGeometry(0.128, 7, 5).scale(1, 0.8, 1), HAIR, 0, 1.672, 0.028);
  add(new BoxGeometry(0.08, 0.15, 0.012), ITEM, 0.225, 0.72, -0.02, 1);
  const n = parts.reduce((sum, p) => sum + p.g.getAttribute('position').count, 0);
  const index: number[] = [];
  const position = new Float32Array(n * 3), normal = new Float32Array(n * 3), part = new Float32Array(n * 2);
  let v = 0;
  for (const { g, what, arm } of parts) {
    const count = g.getAttribute('position').count;
    position.set(g.getAttribute('position').array, v * 3);
    normal.set(g.getAttribute('normal').array, v * 3);
    for (let i = 0; i < count; i++) part.set([what, arm], (v + i) * 2);
    for (const i of g.index!.array) index.push(v + i);
    v += count;
    g.dispose();
  }
  const out = new InstancedBufferGeometry();
  out.setIndex(index);
  out.setAttribute('position', new BufferAttribute(position, 3));
  out.setAttribute('normal', new BufferAttribute(normal, 3));
  out.setAttribute('aPart', new BufferAttribute(part, 2));
  return out;
}

const COATS = [0x1d2430, 0x23272b, 0x2c3a52, 0x4a2f2c, 0x6e2a2a, 0x7c6a4a, 0x3d4f3a, 0x5a5f66, 0xa8482e, 0x2f6d7a, 0xb8b2a4, 0x8a3558, 0xc79a34, 0x32406e] as const;
const HATS = [0x191512, 0x3a2618, 0x6b4a28, 0xa87c48, 0x8f8b86, 0x9c2f2f, 0x23456e, 0xd8d2c4, 0x2d2d30] as const;
const SKINS = [0xe3b495, 0xd29c79, 0xb57a56, 0x8a5a3c, 0x5e3b27] as const;
const TOYS = [0xff4fa0, 0x4dff8a, 0x4fb4ff, 0xffb13d] as const;

export class Crowd {
  readonly mesh: Mesh<InstancedBufferGeometry, MeshLambertMaterial>;
  private readonly uniforms = { uTime: { value: 0 }, uCheer: { value: 0 } };
  private readonly at = new Float32Array(MOST * 4);
  private readonly size = new Float32Array(MOST * 4);
  /** Coat, skin, hair or hat, and what the hand holds. */
  private readonly colours = [0, 1, 2, 3].map(() => new Float32Array(MOST * 3));

  constructor() {
    const { at, size, colours } = this;
    const g = figure();
    g.setAttribute('iAt', new InstancedBufferAttribute(at, 4));
    g.setAttribute('iSize', new InstancedBufferAttribute(size, 4));
    ['iCoat', 'iSkin', 'iHat', 'iToy'].forEach((name, k) => g.setAttribute(name, new InstancedBufferAttribute(colours[k]!, 3)));
    g.instanceCount = 0;
    const material = new MeshLambertMaterial();
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('void main() {', /* glsl */ `
          attribute vec2 aPart; attribute vec4 iAt; attribute vec4 iSize; attribute vec3 iCoat; attribute vec3 iSkin; attribute vec3 iHat; attribute vec3 iToy;
          uniform float uTime; uniform float uCheer;
          varying vec3 vCloth; varying vec3 vShine;
          void main() {
            float pick = fract( iSize.w * 7.13 );
            // Telephones stay up. Others lift their arms for a large burst, each a moment later than the neighbour.
            float cheers = smoothstep( iSize.w * 0.5, iSize.w * 0.5 + 0.3, uCheer ) * step( pick, 0.42 );
            float lift = max( iSize.z > 0.5 && iSize.z < 1.5 && aPart.y > 0.0 ? 1.9 : iSize.z > 1.5 && aPart.y > 0.0 ? 1.1 + 0.5 * sin( uTime * 2.2 + iSize.w * 40.0 ) : 0.12 + 0.3 * pick, cheers * ( 2.55 + 0.2 * sin( uTime * 5.0 + iSize.w * 50.0 ) ) );
            float armC = cos( lift ), armS = sin( lift ), turnC = cos( iAt.w ), turnS = sin( iAt.w );
            mat3 toWorld = mat3( turnC, 0.0, turnS, 0.0, 1.0, 0.0, - turnS, 0.0, turnC );
            mat3 arm = mat3( 1.0, 0.0, 0.0, 0.0, armC, armS, 0.0, - armS, armC );
            bool isArm = abs( aPart.y ) > 0.5;
            float what = aPart.x;
            vCloth = what < 0.5 ? iCoat : what < 1.5 ? iCoat * 0.25 + 0.012 : what < 2.5 ? iSkin : what < 3.5 ? iHat : iToy;
            vShine = what > 3.5 ? iToy * 1.6 : what > 1.5 && what < 2.5 && iSize.z > 0.5 && iSize.z < 1.5 ? iSkin * vec3( 0.05, 0.06, 0.08 ) : vec3( 0.0 );`)
        .replace('#include <beginnormal_vertex>', /* glsl */ `
          vec3 objectNormal = toWorld * ( isArm ? arm * normal : normal );`)
        .replace('#include <begin_vertex>', /* glsl */ `
          vec3 transformed = position;
          if ( isArm ) transformed = arm * ( position - vec3( 0.0, 1.4, 0.0 ) ) + vec3( 0.0, 1.4, 0.0 );
          if ( what > 3.5 && iSize.z < 0.5 ) transformed = vec3( 0.0, 1.0, 0.0 );
          transformed.xz *= iSize.y;
          transformed *= iSize.x;
          float sway = transformed.y * 0.022;
          transformed.x += sin( uTime * ( 0.6 + 0.5 * pick ) + iSize.w * 60.0 ) * sway;
          transformed.y += cheers * max( 0.0, sin( uTime * 7.0 + iSize.w * 50.0 ) ) * 0.09;
          transformed = toWorld * transformed + iAt.xyz;`);
      shader.fragmentShader = shader.fragmentShader
        .replace('void main() {', 'varying vec3 vCloth; varying vec3 vShine;\nvoid main() {')
        .replace('#include <color_fragment>', 'diffuseColor.rgb = vCloth;')
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vShine;');
    };
    material.customProgramCacheKey = () => 'bonfire-crowd';
    this.mesh = new Mesh(g, material);
    this.mesh.frustumCulled = false;
    this.mesh.name = 'crowd';
  }

  /** Gives the people their places and clothes, some in each step: "pause" gives the next picture its turn. */
  async gather(world: WorldQuery, people: readonly Stand[], pause: () => Promise<unknown>): Promise<void> {
    const { at, size, colours } = this;
    const rng = new Rng(523);
    const colour = new Color();
    for (const [i, s] of people.entries()) {
      if (i % 100 === 99) await pause();
      const p = place(s.along, s.inland), aim = place(s.along * 0.55, -30);
      at.set([p.x, world.groundHeight(p.x, p.z), p.z, Math.atan2(aim.x - p.x, -(aim.z - p.z)) + s.turn], i * 4);
      const child = rng.chance(0.2);
      // What the right hand holds: a telephone in the air, a light toy, or nothing.
      const phone = !child && rng.chance(0.12), toy = child && rng.chance(0.45);
      size.set([child ? rng.range(0.58, 0.78) : rng.range(0.92, 1.08), child ? 0.9 : rng.range(0.92, 1.2), phone ? 1 : toy ? 2 : 0, rng.next()], i * 4);
      const paint = (k: number, hex: number, shade: number) => void colour.setHex(hex).multiplyScalar(shade).toArray(colours[k]!, i * 3);
      paint(0, rng.pick(COATS), rng.range(0.8, 1.3));
      paint(1, rng.pick(SKINS), rng.range(0.9, 1.1));
      paint(2, rng.pick(HATS), 1);
      paint(3, phone ? 0xbcd4ff : rng.pick(TOYS), 1);
    }
  }

  /** "here" is the share of the people who have come, "cheer" the joy after a large burst, both 0 to 1. */
  update(dt: number, here: number, most: number, cheer: number): void {
    this.uniforms.uTime.value = (this.uniforms.uTime.value + dt) % 3600;
    this.uniforms.uCheer.value += (cheer - this.uniforms.uCheer.value) * Math.min(1, dt * (cheer > this.uniforms.uCheer.value ? 2.2 : 0.7));
    this.mesh.geometry.instanceCount = Math.round(most * here);
  }
}
