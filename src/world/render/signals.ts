/**
 * Lamps of the traffic signals. The posts are part of the street furniture; the life system decides what they show:
 *
 *   world.signals.set(control, 'green', 'stop')
 *
 * "control" is the index in RoadData.controls. The state is kept for the whole city, also for posts that are not
 * loaded. "world.signals.heads" lists the heads that are loaded now, with their positions.
 */
import { CustomBlending, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, ShaderMaterial } from 'three';
import { shared } from '../atmosphere';
import type { SignalHeads } from '../build/props';

export type VehicleLight = 'dark' | 'red' | 'redAmber' | 'green' | 'amber' | 'flashAmber';
export type PeopleLight = 'dark' | 'stop' | 'go' | 'flashGo';

/** Bits: 1 red (or red figure), 2 amber, 4 green (or green figure), 8 flashing. */
const VEHICLE: Record<VehicleLight, number> = { dark: 0, red: 1, redAmber: 3, green: 4, amber: 2, flashAmber: 10 };
const PEOPLE: Record<PeopleLight, number> = { dark: 0, stop: 1, go: 4, flashGo: 12 };

export interface SignalHead {
  x: number;
  y: number;
  z: number;
  /** Direction that the face looks to, radians, 0 = north, clockwise. */
  yaw: number;
  control: number;
  /** False for a head for vehicles, true for the small head with the figures. */
  people: boolean;
}

const MAX = 600;

export class Signals {
  /** Heads that are loaded now. Do not keep a reference to the items. */
  readonly heads: SignalHead[] = [];
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private vehicles: Uint8Array;
  private people: Uint8Array;
  private readonly place: InstancedBufferAttribute;
  private readonly state: InstancedBufferAttribute;
  private readonly sets = new Map<SignalHeads, SignalHead[]>();
  private dirty = false;

  constructor(controls: number) {
    // Red is the safe state until somebody sets another one.
    this.vehicles = new Uint8Array(controls).fill(1);
    this.people = new Uint8Array(controls).fill(1);
    const quad = new PlaneGeometry(1, 1);
    const g = new InstancedBufferGeometry();
    g.setAttribute('position', quad.attributes.position!);
    g.setIndex(quad.index);
    this.place = new InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(DynamicDrawUsage) as InstancedBufferAttribute;
    this.state = new InstancedBufferAttribute(new Float32Array(MAX * 2), 2).setUsage(DynamicDrawUsage) as InstancedBufferAttribute;
    g.setAttribute('aHead', this.place);
    g.setAttribute('aState', this.state);
    g.instanceCount = 0;
    const material = new ShaderMaterial({
      uniforms: { uTime: shared.uTime, uDaylight: shared.uDaylight }, transparent: true, depthWrite: false, toneMapped: false,
      blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
      vertexShader: /* glsl */ `
        attribute vec4 aHead; attribute vec2 aState; varying vec2 vP; flat varying vec2 vState;
        void main() {
          vState = aState;
          vP = position.xy * vec2( 1.1, 1.8 );
          float c = cos( aHead.w ), s = sin( aHead.w );
          vec3 right = vec3( c, 0.0, s );
          vec4 view = viewMatrix * vec4( aHead.xyz - right * vP.x + vec3( 0.0, vP.y, 0.0 ), 1.0 );
          // Behind the head there is only the back of the housing.
          float front = dot( cameraPosition.xz - aHead.xz, vec2( s, - c ) );
          gl_Position = front > 0.0 ? projectionMatrix * view : vec4( 2.0, 2.0, 2.0, 1.0 );
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vP; flat varying vec2 vState; uniform float uTime; uniform float uDaylight;
        vec4 lens( vec2 p, vec2 at, vec3 colour, float on, float figure ) {
          float d = length( p - at );
          float w = max( fwidth( d ), 1e-3 );
          float inside = clamp( ( 0.105 - d ) / w + 0.5, 0.0, 1.0 );
          float shape = 1.0;
          if ( figure > 0.5 ) {
            // Simple figure: head, body and legs.
            vec2 q = p - at;
            shape = max( smoothstep( 0.026, 0.02, length( q - vec2( 0.0, 0.062 ) ) ), smoothstep( 0.03, 0.022, abs( q.x ) ) * step( abs( q.y + 0.012 ), 0.05 ) );
            shape = max( shape, smoothstep( 0.016, 0.01, abs( abs( q.x ) - 0.018 * ( figure > 1.5 ? 1.6 : 1.0 ) ) ) * step( abs( q.y + 0.062 ), 0.032 ) );
          }
          vec3 c = mix( colour * 0.1 + 0.015, mix( colour * ( figure > 0.5 ? 0.08 : 1.0 ), colour + 0.35, shape * ( 1.0 - smoothstep( 0.03, 0.105, d ) * 0.4 ) ), on );
          float halo = on * exp( - d * 9.0 ) * mix( 0.8, 0.12, uDaylight );
          return vec4( c * inside + colour * halo * ( 1.0 - inside ), inside );
        }
        void main() {
          float bits = floor( vState.y + 0.5 );
          float red = mod( bits, 2.0 ), amber = mod( floor( bits / 2.0 ), 2.0 ), green = mod( floor( bits / 4.0 ), 2.0 );
          if ( bits > 7.5 && fract( uTime * 1.25 ) > 0.5 ) { amber = 0.0; green = 0.0; }
          vec4 c;
          if ( vState.x < 0.5 ) {
            c = lens( vP, vec2( 0.0, 0.31 ), vec3( 1.0, 0.1, 0.06 ), red, 0.0 );
            vec4 a = lens( vP, vec2( 0.0 ), vec3( 1.0, 0.6, 0.06 ), amber, 0.0 );
            vec4 g = lens( vP, vec2( 0.0, - 0.31 ), vec3( 0.1, 1.0, 0.55 ), green, 0.0 );
            c += a + g;
          } else {
            c = lens( vP, vec2( 0.0, 0.13 ), vec3( 1.0, 0.1, 0.06 ), red, 1.0 ) + lens( vP, vec2( 0.0, - 0.13 ), vec3( 0.1, 1.0, 0.5 ), green, 2.0 );
          }
          gl_FragColor = vec4( c.rgb, min( c.a, 1.0 ) );
        }`,
    });
    this.mesh = new Mesh(g, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 20;
    this.mesh.name = 'signal lamps';
  }

  /** Room for the controls of one more area. Returns the number of its first one. */
  extend(controls: number): number {
    const first = this.vehicles.length;
    const grow = (old: Uint8Array) => {
      const all = new Uint8Array(first + controls).fill(1);
      all.set(old);
      return all;
    };
    this.vehicles = grow(this.vehicles);
    this.people = grow(this.people);
    return first;
  }

  set(control: number, vehicles: VehicleLight, people?: PeopleLight): void {
    const v = VEHICLE[vehicles];
    const p = people === undefined ? this.people[control]! : PEOPLE[people];
    if (this.vehicles[control] === v && this.people[control] === p) return;
    this.vehicles[control] = v;
    this.people[control] = p;
    this.dirty = true;
  }

  add(set: SignalHeads): void {
    if (!set.control.length) return;
    const list: SignalHead[] = [];
    for (let i = 0; i < set.control.length; i++) {
      list.push({ x: set.data[i * 4]!, y: set.data[i * 4 + 1]!, z: set.data[i * 4 + 2]!, yaw: set.data[i * 4 + 3]!, control: set.control[i]!, people: set.kind[i] === 1 });
    }
    this.sets.set(set, list);
    this.rebuild();
  }

  remove(set: SignalHeads): void {
    if (this.sets.delete(set)) this.rebuild();
  }

  private rebuild(): void {
    this.heads.length = 0;
    for (const list of this.sets.values()) for (const h of list) if (this.heads.length < MAX) this.heads.push(h);
    for (const [i, h] of this.heads.entries()) this.place.array.set([h.x, h.y, h.z, h.yaw], i * 4);
    this.place.needsUpdate = true;
    this.mesh.geometry.instanceCount = this.heads.length;
    this.mesh.visible = this.heads.length > 0;
    this.dirty = true;
  }

  update(): void {
    if (!this.dirty) return;
    this.dirty = false;
    const out = this.state.array;
    for (let i = 0; i < this.heads.length; i++) {
      const h = this.heads[i]!;
      out[i * 2] = h.people ? 1 : 0;
      out[i * 2 + 1] = h.people ? this.people[h.control]! : this.vehicles[h.control]!;
    }
    this.state.needsUpdate = true;
  }
}
