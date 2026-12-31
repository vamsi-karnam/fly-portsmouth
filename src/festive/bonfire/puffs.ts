/**
 * Everything soft: the smoke that hangs over the site, the flash of a burst, the shine round it, and the lit air of the
 * whole show. One draw call. Smoke covers what is behind it, light only adds: with premultiplied colours both fit in
 * the same blending.
 */
import { BufferAttribute, CustomBlending, DynamicDrawUsage, InstancedBufferGeometry, InstancedInterleavedBuffer, InterleavedBufferAttribute, Mesh, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial, type Texture, type Vector3 } from 'three';
import type { Lamp } from './light';
import { firstAfter, FORM, LONGEST, SMOKE_LIFE, type Fire } from './programme';

export const MAX_PUFFS = 160;
/** Clouds of smoke at the same time: the programme starts one every 1.5 s at most. */
const FLOATS = 12;
const SMOKE = 0, SHINE = 1, AIR = 2;

export interface Look {
  wind: Vector3;
  /** Share of the smoke that is drawn, and if the bursts light it. */
  smoke: number;
  lit: boolean;
  /** 0 = clear, 1 = thick mist. */
  mist: number;
  /** Colour of the smoke without fireworks. */
  dark: { r: number; g: number; b: number };
  /** 0 to 1: strength of everything that shines. */
  power: number;
  /** Lit air: zero for players who want little movement. */
  air: number;
}

const vertexShader = /* glsl */ `
attribute vec2 aCorner;
attribute vec4 iAt;
attribute vec4 iHue;
attribute vec4 iKind;
uniform float uHaze;
varying vec2 vAt;
varying vec4 vHue;
varying vec4 vKind;
varying float vHigh;
void main() {
  vec4 middle = viewMatrix * vec4( iAt.xyz, 1.0 );
  float far = length( middle.xyz );
  // Lit air hangs a little before the burst, so it also covers what stands close to it.
  if ( iKind.x > 1.5 ) middle.xyz *= 1.0 - min( 0.5, 30.0 / far );
  vec4 seen = middle;
  seen.xy += aCorner * iAt.w;
  vec3 up = vec3( viewMatrix[ 0 ][ 1 ], viewMatrix[ 1 ][ 1 ], viewMatrix[ 2 ][ 1 ] );
  vec3 right = vec3( viewMatrix[ 0 ][ 0 ], viewMatrix[ 1 ][ 0 ], viewMatrix[ 2 ][ 0 ] );
  vHigh = iAt.y + ( right.y * aCorner.x + up.y * aCorner.y ) * iAt.w;
  gl_Position = projectionMatrix * seen;
  vAt = aCorner;
  vKind = iKind;
  float clear = exp( - far * uHaze );
  // A gull inside the smoke sees a veil and not a wall.
  float inside = iKind.x < 0.5 ? smoothstep( 0.1, 1.5, far / iAt.w ) : smoothstep( 2.0, 24.0, far );
  vHue = vec4( iHue.rgb * clear, iHue.a * clear * ( iKind.x < 0.5 ? inside : 1.0 ) );
  if ( iKind.x > 0.5 ) vHue.rgb *= iKind.x > 1.5 ? 1.0 : inside;
  // What nobody can see costs no pixels.
  if ( max( max( vHue.r, vHue.g ), max( vHue.b, vHue.a ) ) < 0.004 || iKind.x < 0.5 && vHue.a < 0.004 ) gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );
}
`;

const fragmentShader = /* glsl */ `
uniform sampler2D uNoise;
varying vec2 vAt;
varying vec4 vHue;
varying vec4 vKind;
varying float vHigh;
void main() {
  float r = length( vAt );
  if ( r >= 1.0 ) discard;
  float low = smoothstep( 1.0, 26.0, vHigh );
  float edge = 1.0 - r;
  if ( vKind.x < 0.5 ) {
    float c = cos( vKind.y * 6.3 + vKind.z * 0.012 ), s = sin( vKind.y * 6.3 + vKind.z * 0.012 );
    vec2 p = mat2( c, s, - s, c ) * vAt;
    float n = texture2D( uNoise, p * 0.11 + vKind.y ).r;
    float m = texture2D( uNoise, p * 0.31 - vKind.y * 3.0 + vKind.z * 0.0016 ).g;
    float cloud = smoothstep( 0.1, 0.8, edge + ( n - 0.5 ) * 1.3 + ( m - 0.5 ) * 0.55 ) * smoothstep( 0.0, 0.4, edge );
    float a = cloud * vHue.a * low;
    gl_FragColor = vec4( vHue.rgb * ( 0.5 + 1.0 * m ) * a, a );
  } else if ( vKind.x < 1.5 ) {
    float glow = mix( edge * edge * ( 0.4 + 0.6 * edge ), 0.35 * edge * edge * edge + 0.95 * exp( - r * r * 22.0 ), vKind.z );
    gl_FragColor = vec4( vHue.rgb * glow, 0.0 );
  } else {
    float glow = ( exp( - r * 4.1 ) - 0.0166 ) * low;
    // Grain against steps in the dark sky.
    glow = max( 0.0, glow + ( fract( 52.9829 * fract( dot( gl_FragCoord.xy, vec2( 0.0671, 0.00584 ) ) ) ) - 0.5 ) * 0.02 * step( 0.003, glow ) );
    gl_FragColor = vec4( vHue.rgb * glow, 0.0 );
  }
}
`;

export class Puffs {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  readonly uniforms: { uNoise: { value: Texture | null }; uHaze: { value: number } };
  private readonly data = new Float32Array(MAX_PUFFS * FLOATS);
  private readonly buffer: InstancedInterleavedBuffer;
  private count = 0;

  constructor(noise: { value: Texture | null }) {
    this.uniforms = { uNoise: noise, uHaze: { value: 0 } };
    const g = new InstancedBufferGeometry();
    g.setAttribute('aCorner', new BufferAttribute(new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]), 2));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.buffer = new InstancedInterleavedBuffer(this.data, FLOATS);
    this.buffer.setUsage(DynamicDrawUsage);
    ['iAt', 'iHue', 'iKind'].forEach((name, i) => g.setAttribute(name, new InterleavedBufferAttribute(this.buffer, 4, i * 4)));
    g.instanceCount = 0;
    this.mesh = new Mesh(g, new ShaderMaterial({
      uniforms: this.uniforms, vertexShader, fragmentShader, transparent: true, depthWrite: false, toneMapped: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 26;
    this.mesh.name = 'smoke and shine';
  }

  private put(x: number, y: number, z: number, radius: number, r: number, g: number, b: number, a: number, kind: number, seed: number, more: number): void {
    if (this.count >= MAX_PUFFS) return;
    this.data.set([x, y, z, radius, r, g, b, a, kind, seed, more, 0], this.count++ * FLOATS);
  }

  update(list: readonly Fire[], t: number, lamps: readonly Lamp[], look: Look): void {
    this.count = 0;
    const { wind, mist, power, dark } = look;
    // Lit air first, then smoke, then the shine of the single bursts.
    if (look.air > 0) for (const l of lamps) if (l.power > 0.012) {
      const k = l.power * look.air * (0.62 + 1.7 * mist);
      this.put(l.x, l.y, l.z, 225 + 165 * mist, l.r * k, l.g * k, l.b * k, 0, AIR, 0, 0);
    }
    if (look.smoke > 0) {
      let k = 0;
      for (let i = firstAfter(list, t - SMOKE_LIFE); i < list.length && list[i]!.t <= t; i++) {
        const f = list[i]!;
        if (!f.smoke || (look.smoke < 1 && k++ % Math.round(1 / look.smoke))) continue;
        const age = t - f.t, u = age / SMOKE_LIFE;
        const thick = Math.min(1, age / 3.5) * (1 - u) ** 1.4 * 0.46 - 0.02;
        if (thick <= 0) continue;
        const x = f.x + wind.x * age, z = f.z + wind.z * age, y = f.y + Math.min(14, age * 0.8) + (f.form === FORM.cone || f.form === FORM.fan ? Math.min(16, age * 5) : 0);
        let { r, g, b } = dark;
        if (look.lit) for (const l of lamps) if (l.power > 0.01) {
          const near = (l.power * 0.9) / (1 + ((l.x - x) ** 2 + (l.y - y) ** 2 + (l.z - z) ** 2) / 3600);
          r += (l.r * 0.85 + 0.15) * near; g += (l.g * 0.85 + 0.15) * near; b += (l.b * 0.85 + 0.15) * near;
        }
        this.put(x, y, z, f.smoke * (0.7 + 1.9 * (1 - Math.exp(-age / 7))), r, g, b, thick, SMOKE, f.seed, age);
      }
    }
    for (let i = firstAfter(list, t - LONGEST); i < list.length && list[i]!.t <= t; i++) {
      const f = list[i]!;
      const age = t - f.t;
      if (f.form === FORM.one || !f.light) continue;
      const ground = f.form === FORM.cone || f.form === FORM.fan;
      // The flash is small and short: it lights a few degrees of the picture and not the sky.
      const flash = Math.min(1, age / 0.05) * Math.exp(-age * 7) * power;
      if (flash > 0.02) this.put(f.x, f.y + (ground ? 2 : 0), f.z, ground ? 8 : 22, (0.6 + 0.4 * f.a[0]) * flash, (0.6 + 0.4 * f.a[1]) * flash, (0.6 + 0.4 * f.a[2]) * flash, 0, SHINE, 0, 1);
      if (ground) continue;
      const late = age / f.life > f.turn ? f.b : f.a;
      const open = (f.speed / f.drag) * (1 - Math.exp(-f.drag * age));
      const shine = Math.min(1, age / 0.25) * Math.max(0, 1 - age / (f.life * 1.05)) * Math.min(1, f.light * 1.4) * power * (0.13 + 0.7 * mist);
      if (shine > 0.004) this.put(f.x + wind.x * age * 0.5, f.y - 1.6 * age * age, f.z + wind.z * age * 0.5, (12 + open * 1.25) * (1 + 0.8 * mist), late[0] * shine, late[1] * shine, late[2] * shine, 0, SHINE, 0, 0);
    }
    this.mesh.geometry.instanceCount = this.count;
    this.mesh.visible = this.count > 0;
    if (!this.count) return;
    this.buffer.clearUpdateRanges();
    this.buffer.addUpdateRange(0, this.count * FLOATS);
    this.buffer.needsUpdate = true;
  }
}
