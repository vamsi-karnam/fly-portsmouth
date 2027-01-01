/** Falling rain and snow around the eye. The drops live in a box that wraps around, so they never run out. */
import { InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry, ShaderMaterial, Vector3 } from 'three';
import { Rng } from '../../core/rng';
import type { EnvironmentState } from '../../core/contracts';
import { atmosphere, shared } from '../atmosphere';

const MAX = 3600;
const BOX = new Vector3(34, 20, 34);
const WHITE = new Vector3(0.97, 0.98, 1);
/** Time in which most of the drops come or go, seconds. */
const EASE = 2.5;

export class Weather {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private readonly fall = new Vector3(0, -9, 0);
  private readonly drift = new Vector3();
  private readonly colour = new Vector3();
  private readonly uniforms;
  /** Drops or flakes in the air now. */
  private shown = -1;

  constructor() {
    const rng = new Rng(99);
    const quad = new PlaneGeometry(1, 1);
    const g = new InstancedBufferGeometry();
    g.setAttribute('position', quad.attributes.position!);
    g.setIndex(quad.index);
    g.setAttribute('aSeed', new InstancedBufferAttribute(Float32Array.from({ length: MAX * 4 }, () => rng.next()), 4));
    g.instanceCount = 0;
    this.uniforms = {
      uBox: { value: BOX }, uDrift: { value: this.drift }, uFall: { value: this.fall }, uSnowing: { value: 0 }, uTime: shared.uTime,
      uColour: { value: this.colour }, uLamps: shared.uLamps, uDaylight: shared.uDaylight,
    };
    const material = new ShaderMaterial({
      uniforms: this.uniforms, transparent: true, depthWrite: false, toneMapped: false,
      vertexShader: /* glsl */ `
        attribute vec4 aSeed; uniform vec3 uBox; uniform vec3 uDrift; uniform vec3 uFall; uniform float uSnowing; uniform float uTime;
        varying vec2 vP; varying float vA;
        void main() {
          vec3 at = aSeed.xyz * uBox + uDrift * ( 0.85 + 0.3 * aSeed.w );
          if ( uSnowing > 0.5 ) at.xz += vec2( sin( uTime * 0.9 + aSeed.w * 40.0 ), cos( uTime * 0.7 + aSeed.w * 60.0 ) ) * 0.35;
          vec3 near = mod( at - cameraPosition, uBox ) - uBox * 0.5;
          float d = length( near );
          vec4 view;
          if ( uSnowing > 0.5 ) {
            view = viewMatrix * vec4( cameraPosition + near, 1.0 );
            view.xy += position.xy * ( 0.022 + 0.03 * aSeed.w );
          } else {
            vec3 along = normalize( uFall );
            // This order turns the front of the drop to the eye. The other way round no drop is ever drawn.
            vec3 side = normalize( cross( near, along ) );
            vec3 p = cameraPosition + near + along * position.y * ( 0.45 + 0.35 * aSeed.w ) + side * position.x * ( 0.009 + d * 0.0014 );
            view = viewMatrix * vec4( p, 1.0 );
          }
          vP = position.xy * 2.0;
          vA = smoothstep( 0.5, 1.8, d ) * ( 1.0 - smoothstep( uBox.x * 0.3, uBox.x * 0.5, d ) );
          gl_Position = projectionMatrix * view;
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vP; varying float vA; uniform vec3 uColour; uniform float uSnowing;
        void main() {
          float a = uSnowing > 0.5 ? smoothstep( 1.0, 0.35, length( vP ) ) * 0.9 : ( 1.0 - vP.y * vP.y ) * ( 1.0 - vP.x * vP.x ) * 0.46;
          gl_FragColor = vec4( uColour, a * vA );
        }`,
    });
    this.mesh = new Mesh(g, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 60;
    this.mesh.name = 'rain and snow';
    this.mesh.visible = false;
  }

  update(env: EnvironmentState, seconds: number, share: number): void {
    const snowing = env.snow > env.rain || (env.weather === 'snow' && env.rain < 0.1);
    const rate = snowing ? Math.max(env.snow, 0.5) * 900 : env.rain * 720;
    const most = snowing || env.rain > 0.03 ? Math.min(MAX, 160 + rate) * share : 0;
    // A shower starts with single drops, also for a gull that flies into it.
    const count = (this.shown = this.shown < 0 ? most : this.shown + (most - this.shown) * (1 - Math.exp(-seconds / EASE)));
    this.mesh.geometry.instanceCount = Math.floor(count);
    this.mesh.visible = count > 1;
    if (!this.mesh.visible) return;
    this.uniforms.uSnowing.value = snowing ? 1 : 0;
    this.fall.set(env.wind.x * (snowing ? 0.8 : 0.55), snowing ? -1.25 : -8.6, env.wind.z * (snowing ? 0.8 : 0.55));
    this.drift.addScaledVector(this.fall, seconds);
    // Whole boxes make no difference, so keep the numbers small.
    this.drift.set(this.drift.x % (BOX.x * 200), this.drift.y % (BOX.y * 200), this.drift.z % (BOX.z * 200));
    const a = atmosphere;
    if (snowing) this.colour.set(0.16, 0.17, 0.21).lerp(WHITE, 0.15 + 0.85 * env.daylight);
    else this.colour.copy(a.horizon).lerp(a.cloudLit, 0.4).multiplyScalar(1.2);
    this.colour.addScalar(0.1 * env.lamps * (1 - env.daylight));
  }
}
