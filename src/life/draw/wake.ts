/**
 * Foam behind boats, and rings and ripples from fish. All of it lies on the water, which is higher and lower than its
 * mean level near the camera, so the corners follow the waves and the depth is moved a little towards the eye.
 */
import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Mesh, ShaderMaterial, UniformsLib, UniformsUtils } from 'three';
import { shared } from '../../world/atmosphere';
import { waveHeight } from '../../world/water';
import { Decals } from './decals';

/** Sections of one wake and corners across it. */
export const SECTIONS = 28;
const ACROSS = 5;
const SHARE = [-1, -0.5, 0, 0.5, 1] as const;
/** Waves are only drawn near the camera. */
export const WAVES_NEAR = 165;

const LIGHT = /* glsl */ `( uDaylight * 0.92 + 0.035 + 0.05 * uLamps )`;

export class Wakes {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly at: BufferAttribute;
  private readonly foam: BufferAttribute;
  private n = 0;

  constructor(private readonly most: number) {
    const g = new BufferGeometry();
    const corners = most * SECTIONS * ACROSS;
    this.at = new BufferAttribute(new Float32Array(corners * 3), 3).setUsage(DynamicDrawUsage) as BufferAttribute;
    this.foam = new BufferAttribute(new Float32Array(corners * 4), 4).setUsage(DynamicDrawUsage) as BufferAttribute;
    g.setAttribute('position', this.at);
    g.setAttribute('aFoam', this.foam);
    const index = new Uint16Array(most * (SECTIONS - 1) * (ACROSS - 1) * 6);
    let o = 0;
    for (let k = 0; k < most; k++) {
      for (let i = 0; i + 1 < SECTIONS; i++) {
        for (let j = 0; j + 1 < ACROSS; j++) {
          const a = (k * SECTIONS + i) * ACROSS + j, b = a + ACROSS;
          index.set([a, b, a + 1, a + 1, b, b + 1], o);
          o += 6;
        }
      }
    }
    g.setIndex(new BufferAttribute(index, 1));
    const m = new ShaderMaterial({
      transparent: true, depthWrite: false, fog: true, side: 2,
      uniforms: UniformsUtils.merge([UniformsLib.fog]),
      vertexShader: /* glsl */ `
        #include <common>
        #include <fog_pars_vertex>
        attribute vec4 aFoam;
        varying vec4 vFoam; varying vec2 vAt;
        void main() {
          vFoam = aFoam;
          vAt = position.xz;
          vec4 mvPosition = viewMatrix * vec4( position, 1.0 );
          gl_Position = projectionMatrix * mvPosition;
          // The depth of a point that is nearer: waves between two corners do not cut the foam. In a flat view this
          // must be more, but not beside the hull (negative width), where the foam would cover the boat.
          vec4 near = mvPosition;
          float far = max( 1.0, length( near.xyz ) );
          float steep = max( 0.14, ( cameraPosition.y - position.y ) / far );
          near.xyz *= 1.0 - min( ( aFoam.w < 0.0 ? 0.5 : 0.8 / steep ) / far, 0.3 );
          near = projectionMatrix * near;
          gl_Position.z = near.z / near.w * gl_Position.w;
          #include <fog_vertex>
        }`,
      fragmentShader: /* glsl */ `
        #include <common>
        #include <fog_pars_fragment>
        uniform sampler2D uNoise; uniform float uTime; uniform float uDaylight; uniform float uLamps;
        varying vec4 vFoam; varying vec2 vAt;
        void main() {
          // vFoam: place across (-1 to 1), foam at the edges, foam in the middle, width of the middle strip (negative beside the hull).
          float u = abs( vFoam.x );
          vec2 drift = vec2( uTime * 0.05, - uTime * 0.035 );
          float n = texture2D( uNoise, vAt * 0.055 + drift ).r * 0.55 + texture2D( uNoise, vAt * 0.21 - drift ).g * 0.45;
          float lace = texture2D( uNoise, vAt * 0.17 + drift * 1.7 ).a;
          float edge = smoothstep( 1.0, 0.9, u ) * smoothstep( 0.55, 0.9, u ) * vFoam.y;
          float middle = exp( - pow( u / max( 0.05, abs( vFoam.w ) ), 2.0 ) * 1.4 ) * smoothstep( 1.0, 0.8, u ) * vFoam.z;
          float f = clamp( edge + middle, 0.0, 1.3 );
          float a = smoothstep( 1.02 - f, 1.35 - f * 0.75, n + ( 0.5 - lace ) * 0.4 * ( 1.0 - f * 0.5 ) + 0.25 ) * min( 1.0, f * 1.6 );
          // Smooth, lighter water between the streaks.
          a = max( a * 0.9, f * 0.16 );
          if ( a < 0.01 ) discard;
          gl_FragColor = vec4( vec3( 0.9, 0.95, 0.96 ) * ${LIGHT}, a );
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    });
    Object.assign(m.uniforms, { uNoise: shared.uNoise, uTime: shared.uTime, uDaylight: shared.uDaylight, uLamps: shared.uLamps });
    this.mesh = new Mesh(g, m);
    this.mesh.name = 'wakes';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
  }

  begin(): void {
    this.n = 0;
  }

  get full(): boolean {
    return this.n >= this.most;
  }

  /** Starts a new wake. Then call section() exactly SECTIONS times. */
  open(): void {
    this.n++;
    this.section_ = 0;
  }
  private section_ = 0;

  section(x: number, y: number, z: number, yaw: number, half: number, edge: number, middle: number, strip: number, time: number, near: boolean): void {
    const p = this.at.array as Float32Array, f = this.foam.array as Float32Array;
    const c = Math.cos(yaw), s = Math.sin(yaw);
    let i = ((this.n - 1) * SECTIONS + this.section_++) * ACROSS;
    for (const u of SHARE) {
      const px = x + c * u * half, pz = z + s * u * half;
      p[i * 3] = px;
      p[i * 3 + 1] = y + 0.05 + (near ? waveHeight(px, pz, time) : 0);
      p[i * 3 + 2] = pz;
      f[i * 4] = u;
      f[i * 4 + 1] = edge;
      f[i * 4 + 2] = middle;
      f[i * 4 + 3] = strip;
      i++;
    }
  }

  end(): void {
    const { geometry } = this.mesh;
    geometry.setDrawRange(0, this.n * (SECTIONS - 1) * (ACROSS - 1) * 6);
    this.mesh.visible = this.n > 0;
    if (!this.n) return;
    const corners = this.n * SECTIONS * ACROSS;
    for (const a of [this.at, this.foam]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, corners * a.itemSize);
      a.needsUpdate = true;
    }
  }
}

/** Rings and rough patches on the water. c = age from 0 to 1 for a ring or -1 for a patch, d = strength. */
export function rippleDecals(most: number): Decals {
  const m = new ShaderMaterial({
    transparent: true, depthWrite: false, fog: true,
    uniforms: UniformsUtils.merge([UniformsLib.fog]),
    vertexShader: /* glsl */ `
      #include <common>
      #include <fog_pars_vertex>
      attribute vec4 aSpot; attribute vec4 aSize;
      varying vec2 vP; varying vec4 vSize; varying vec2 vAt;
      void main() {
        vP = position.xz * 2.0;
        vSize = aSize;
        vec3 at = aSpot.xyz + vec3( vP.x * aSize.x, 0.04, vP.y * aSize.y );
        vAt = at.xz;
        vec4 mvPosition = viewMatrix * vec4( at, 1.0 );
        gl_Position = projectionMatrix * mvPosition;
        vec4 near = mvPosition;
        near.xyz *= 1.0 - min( 0.35 / max( 1.0, length( near.xyz ) ), 0.3 );
        near = projectionMatrix * near;
        gl_Position.z = near.z / near.w * gl_Position.w;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <fog_pars_fragment>
      uniform sampler2D uNoise; uniform float uTime; uniform float uDaylight; uniform float uLamps;
      varying vec2 vP; varying vec4 vSize; varying vec2 vAt;
      void main() {
        float r = length( vP );
        float a;
        if ( vSize.z < 0.0 ) {
          // Many small fish just below: the surface looks like boiling water.
          float n = texture2D( uNoise, vAt * 0.31 + uTime * vec2( 0.19, 0.11 ) ).a * texture2D( uNoise, vAt * 0.23 - uTime * vec2( 0.13, 0.17 ) ).a;
          float gleam = smoothstep( 0.45, 0.65, texture2D( uNoise, vAt * 0.12 + uTime * 0.09 ).g );
          a = smoothstep( 0.36, 0.85, n ) * ( 0.2 + 0.8 * gleam ) * smoothstep( 1.0, 0.3, r ) * 0.42;
        } else {
          float age = vSize.z;
          float ring = exp( - pow( ( r - 0.2 - age * 0.7 ) / 0.06, 2.0 ) ) + 0.55 * exp( - pow( ( r - 0.1 - age * 0.42 ) / 0.05, 2.0 ) );
          float foam = smoothstep( 0.42, 0.7, texture2D( uNoise, vAt * 1.6 ).g ) * smoothstep( 0.45, 0.1, r ) * ( 1.0 - age );
          a = ( ring * 0.6 + foam ) * ( 1.0 - age );
        }
        a *= vSize.w;
        if ( a < 0.01 ) discard;
        gl_FragColor = vec4( vec3( 0.86, 0.93, 0.95 ) * ${LIGHT}, a );
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  Object.assign(m.uniforms, { uNoise: shared.uNoise, uTime: shared.uTime, uDaylight: shared.uDaylight, uLamps: shared.uLamps });
  return new Decals('ripples', most, 2, m);
}
