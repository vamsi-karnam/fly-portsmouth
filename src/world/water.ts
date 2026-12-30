/**
 * The sea and the lakes. The waves are a fixed set of directions and lengths; the wind only changes how high each
 * one is. So the water never jumps when the wind turns, and the function below gives the same height as the shader.
 */
import { BufferAttribute, BufferGeometry, Color, Group, Mesh, ShaderMaterial, Vector3, Vector4, type Texture } from 'three';
import type { EnvironmentState } from '../core/contracts';
import { atmosphere, fogForShaders, shared } from './atmosphere';
import type { LakeMesh } from './build/lakes';
import { SEA_MASK_GLSL, type SeaMask } from './materials';
import { SKY_GLSL, skyUniforms } from './render/sky';

/** Heading in degrees, length in metres. */
const WAVES: readonly [heading: number, length: number][] = [
  [12, 19], [58, 13.5], [101, 23], [147, 11], [190, 21], [236, 14.5], [281, 25], [327, 12],
];
const N = WAVES.length;
const dirX = WAVES.map(([a]) => Math.sin((a * Math.PI) / 180));
const dirZ = WAVES.map(([a]) => -Math.cos((a * Math.PI) / 180));
const number = WAVES.map(([, l]) => (2 * Math.PI) / l);
const speed = number.map((k) => Math.sqrt(9.81 * k));
const height = new Float32Array(N);
const packed = Array.from({ length: N }, (_, i) => new Vector4(dirX[i]! * number[i]!, dirZ[i]! * number[i]!, speed[i]!, 0));

/** Sea bed for the calming of waves in shallow water. Set when the city is ready. */
let depthAt: ((x: number, z: number) => number) | null = null;
export const setDepth = (f: (x: number, z: number) => number): void => void (depthAt = f);

/**
 * Height of the waves above the calm sea level at a place, metres. "time" is the clock of the water in seconds:
 * use waterTime() for the moment on the screen. Add env.tide to get the height above datum.
 */
export function waveHeight(x: number, z: number, time: number): number {
  let y = 0;
  for (let i = 0; i < N; i++) y += height[i]! * Math.sin((dirX[i]! * x + dirZ[i]! * z) * number[i]! - speed[i]! * time);
  return y * (depthAt ? Math.min(1, Math.max(0.12, depthAt(x, z) / 3)) : 1);
}

/** Seconds on the clock of the water. It runs with real time. */
export const waterTime = (): number => shared.uTime.value;

const WAVE_GLSL = /* glsl */ `
uniform vec4 uWaves[ ${N} ];
uniform float uTime;
float waveY( vec2 p ) {
  float y = 0.0;
  for ( int i = 0; i < ${N}; i ++ ) y += uWaves[ i ].w * sin( dot( uWaves[ i ].xy, p ) - uWaves[ i ].z * uTime );
  return y;
}
vec2 waveSlope( vec2 p ) {
  vec2 s = vec2( 0.0 );
  for ( int i = 0; i < ${N}; i ++ ) s += uWaves[ i ].w * uWaves[ i ].xy * cos( dot( uWaves[ i ].xy, p ) - uWaves[ i ].z * uTime );
  return s;
}
`;

const vertex = /* glsl */ `
varying vec3 vWorld;
${WAVE_GLSL}
#ifndef LAKE
${SEA_MASK_GLSL}
uniform vec2 uCity;
#endif
#include <fog_pars_vertex>
void main() {
  vec4 world = modelMatrix * vec4( position, 1.0 );
  #if defined( DISPLACE ) && ! defined( LAKE )
    float reach = 1.0 - smoothstep( 70.0, 160.0, length( world.xz - cameraPosition.xz ) );
    if ( reach > 0.0 ) world.y += waveY( world.xz ) * reach * clamp( ( world.y - seaMask( world.xz ).y ) / 3.0, 0.12, 1.0 );
  #endif
  vWorld = world.xyz;
  vec4 mvPosition = viewMatrix * world;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const fragment = /* glsl */ `
precision highp float;
varying vec3 vWorld;
uniform sampler2D uNoise;
uniform sampler2D tPicture;
uniform vec4 uPicture;
uniform float uTide;
uniform float uRain;
uniform float uLamps;
uniform vec3 uWind;
uniform vec3 uBody;
uniform vec3 uShallow;
uniform vec3 uFoam;
uniform vec3 uKeyDir;
uniform vec3 uGlint;
uniform vec3 uCloudLit;
uniform float uCover;
uniform float uRough;
${WAVE_GLSL}
${SKY_GLSL}
#ifndef LAKE
${SEA_MASK_GLSL}
#endif
#include <common>
#include <fog_pars_fragment>

void main() {
  vec3 toEye = cameraPosition - vWorld;
  float far = length( toEye );
  vec3 view = - toEye / far;
  vec2 p = vWorld.xz;

  #ifdef LAKE
    float coast = - 20.0;
    float depth = 1.6;
    float calm = 0.25;
  #else
    vec2 mask = seaMask( p );
    // Outside the picture there is only open sea.
    vec2 uv = ( p - uMaskFrame.xy ) * uMaskFrame.zw;
    bool inside = uv.x > 0.001 && uv.y > 0.001 && uv.x < 0.999 && uv.y < 0.999;
    float coast = inside ? mask.x : - 64.0;
    float depth = inside ? uTide - mask.y : 9.0;
    if ( coast > 4.0 ) discard;
    float calm = clamp( depth / 3.0, 0.12, 1.0 );
  #endif

  // Slope of the surface: long waves, then ripples from the noise texture in two directions.
  float fade = 1.0 / ( 1.0 + far * 0.0032 );
  // From high up equal waves would make a pattern, so far away wide patches of wind take their place.
  float close = exp( - far * 0.0024 );
  vec2 slope = waveSlope( p ) * calm * ( 0.12 + 0.88 * close );
  vec4 gust = texture2D( uNoise, vec2( p.x * 0.87 + p.y * 0.5, p.y * 0.87 - p.x * 0.5 ) * 0.0039 - uWind.xz * uTime * 0.0011 );
  float patches = gust.r;
  vec2 drift = uWind.xz * 0.055 + vec2( 0.05, 0.03 );
  #if WATER_DETAIL > 0
    vec2 n1 = texture2D( uNoise, p * 0.031 - drift * uTime * 0.09 ).rg;
    vec2 n2 = texture2D( uNoise, vec2( p.y, - p.x ) * 0.083 + drift.yx * uTime * 0.13 ).gr;
    slope += ( n1 + n2 - 1.0 ) * uRough * 1.1 * ( 0.45 + 0.55 * close ) * ( 0.55 + 0.9 * patches ) + ( gust.gr - 0.5 ) * uRough * 0.8 * ( 1.0 - close );
  #else
    vec2 n1 = texture2D( uNoise, p * 0.04 - drift * uTime * 0.09 ).rg;
    vec2 n2 = n1.yx;
    slope += ( n1 - 0.5 ) * uRough * 1.6;
  #endif
  #if WATER_DETAIL > 1
    vec2 n3 = texture2D( uNoise, p * 0.27 - drift * uTime * 0.5 ).gr;
    vec2 n4 = texture2D( uNoise, vec2( - p.y, p.x ) * 0.61 + drift * uTime * 0.7 ).rg;
    slope += ( n3 + n4 - 1.0 ) * uRough * 0.75 * exp( - far * 0.012 );
    if ( uRain > 0.05 && far < 45.0 ) {
      // Rings of rain drops.
      vec2 q = p * 2.4;
      vec2 cell = floor( q );
      vec3 h = fract( sin( vec3( dot( cell, vec2( 127.1, 311.7 ) ), dot( cell, vec2( 269.5, 183.3 ) ), dot( cell, vec2( 419.2, 371.9 ) ) ) ) * 43758.5 );
      float t = fract( uTime * 1.3 + h.z );
      vec2 d = q - cell - 0.3 - 0.4 * h.xy;
      float r = length( d );
      slope += normalize( d + 1e-4 ) * smoothstep( 0.09, 0.0, abs( r - t * 0.45 ) ) * ( 1.0 - t ) * min( uRain * 0.3, 1.0 ) * 0.5 * ( 1.0 - far / 45.0 );
    }
  #endif
  slope *= fade;
  vec3 normal = normalize( vec3( - slope.x, 1.0, - slope.y ) );
  float facing = max( dot( - view, normal ), 0.0 );
  vec3 r = reflect( view, normal );
  // Rays that would go down hit another wave, which again shows the low sky.
  r.y = abs( r.y ) + 0.02;
  r = normalize( r );

  float fresnel = 0.025 + 0.9 * pow( 1.0 - facing, 5.0 ) / ( 1.0 + uRough * 1.8 );
  vec3 sky = sunGlow( r, skyGradient( r ) );
  #if WATER_DETAIL > 0
    float cloud = texture2D( uNoise, r.xz / ( r.y + 0.15 ) * 0.11 ).r;
    sky = mix( sky, uCloudLit, smoothstep( 0.75 - uCover * 0.5, 1.05 - uCover * 0.3, cloud ) * 0.45 );
  #endif

  // The water itself: dark and blue-green where it is deep, green-brown over sand and mud.
  float murk = 1.0 - exp( - max( depth, 0.0 ) * 0.42 );
  vec3 body = mix( uShallow, uBody, murk );
  float crest = clamp( ( slope.x * uWind.x + slope.y * uWind.z ) * 0.2, - 0.5, 0.5 );
  body *= 1.0 + crest * close + ( n1.x - 0.5 ) * 0.22 * close + ( patches - 0.5 ) * 0.16;
  vec3 c = mix( body, sky, clamp( fresnel, 0.0, 1.0 ) );

  // Path of the sun or the moon on the water. It becomes wider and softer with the distance.
  float shine = max( dot( r, uKeyDir ), 0.0 );
  float sharp = mix( 900.0, 150.0, clamp( far / 900.0 + uRough * 0.5, 0.0, 1.0 ) );
  float glint = pow( shine, sharp ) * 1.6 + pow( shine, sharp * 0.12 ) * 0.22;
  #if WATER_DETAIL > 0
    float spark = texture2D( uNoise, p * 0.9 + uTime * 0.31 ).b * texture2D( uNoise, p.yx * 0.7 - uTime * 0.23 ).b;
    glint += smoothstep( 0.42, 0.62, spark ) * pow( shine, 34.0 ) * 1.5 * ( 1.0 - smoothstep( 100.0, 900.0, far ) );
  #endif
  c += uGlint * glint;

  // Lights of the shore in the water: look up the lamps where the reflected ray comes down.
  #ifndef LAKE
  if ( uLamps > 0.01 ) {
    vec2 dir = normalize( view.xz + slope * 0.6 );
    float glow = 0.0;
    for ( int i = 1; i <= 4; i ++ ) {
      vec2 at = ( p + dir * float( i ) * float( i ) * 9.0 - uPicture.xy ) * uPicture.zw;
      glow += texture2D( tPicture, at ).a / ( 1.0 + float( i ) * 0.5 );
    }
    c += vec3( 1.0, 0.66, 0.34 ) * glow * uLamps * ( 0.16 + 0.5 * fresnel ) * ( 0.6 + 0.8 * n2.x );
  }
  #endif

  // Foam: a line that runs up the beach, a thin edge at walls, and white caps in strong wind.
  float alpha = 1.0;
  #ifndef LAKE
    float lace = texture2D( uNoise, p * 0.19 + drift * uTime * 0.05 ).a;
    float lace2 = texture2D( uNoise, p * 0.053 - drift * uTime * 0.02 ).r;
    float run = sin( coast * 0.55 + uTime * 0.75 + lace2 * 7.0 ) * 0.5 + 0.5;
    float beach = smoothstep( 0.75, 0.02, depth ) * ( 0.35 + 0.65 * run ) + smoothstep( 2.6, 0.2, depth ) * pow( run, 9.0 ) * 0.8;
    float edge = step( - 1.2, coast ) * step( 1.4, depth ) * 0.4;
    float foam = max( beach, edge ) * smoothstep( 0.62, 0.25, lace * ( 0.75 + 0.5 * lace2 ) );
    float force = smoothstep( 6.5, 17.0, length( uWind.xz ) );
    #if WATER_DETAIL > 0
      foam += smoothstep( 0.86 - force * 0.3, 0.95, n1.x * 0.6 + texture2D( uNoise, p * vec2( 0.021, 0.047 ) - drift * uTime * 0.06 ).g * 0.55 ) * force * smoothstep( 0.5, 0.2, lace ) * calm;
    #endif
    foam *= 1.0 - smoothstep( 300.0, 1600.0, far ) * 0.8;
    c = mix( c, uFoam, clamp( foam, 0.0, 0.92 ) );
    // Clear at the very edge, so the wet sand shows through.
    alpha = clamp( max( 1.0 - exp( - max( depth, 0.0 ) * 2.4 ), foam ), 0.0, 1.0 );
    alpha = max( alpha, step( coast, - 0.2 ) * step( 1.2, depth ) );
  #endif
  gl_FragColor = vec4( c, alpha );
  #include <fog_fragment>
}
`;

const mix3 = (out: Vector3, a: Vector3, b: Vector3, t: number) => out.lerpVectors(a, b, t);

export class Water {
  readonly group = new Group();
  readonly sea: Mesh<BufferGeometry, ShaderMaterial>;
  private lakeMesh: Mesh<BufferGeometry, ShaderMaterial> | null = null;
  private readonly uniforms;
  private detail = -1;
  private readonly light = new Vector3();

  constructor(mask: SeaMask, tide: { value: number }) {
    this.uniforms = {
      ...skyUniforms, ...mask, ...fogForShaders, fogColor: { value: new Color() }, fogNear: { value: 1 }, fogFar: { value: 1e5 },
      uNoise: shared.uNoise, uTime: shared.uTime, uRain: shared.uRain, uWind: shared.uWind, uLamps: shared.uLamps, uKeyDir: shared.uKeyDir, uTide: tide,
      uWaves: { value: packed }, uBody: { value: new Vector3() }, uShallow: { value: new Vector3() }, uFoam: { value: new Vector3() }, uGlint: { value: new Vector3() },
      uCloudLit: { value: atmosphere.cloudLit }, uCover: { value: 0 }, uRough: { value: 0.2 }, tPicture: { value: null as Texture | null }, uPicture: { value: new Vector4(0, 0, 1, 1) },
    };
    this.sea = new Mesh(new BufferGeometry(), this.material(false, 1));
    this.sea.frustumCulled = false;
    this.sea.renderOrder = -5;
    this.sea.name = 'sea';
    this.group.add(this.sea);
  }

  private material(lake: boolean, detail: number): ShaderMaterial {
    const defines: Record<string, unknown> = { WATER_DETAIL: detail };
    if (lake) defines.LAKE = '';
    if (detail > 0) defines.DISPLACE = '';
    return new ShaderMaterial({ defines, uniforms: this.uniforms, vertexShader: vertex, fragmentShader: fragment, transparent: true, toneMapped: false, fog: true });
  }

  /** Picture of the whole city; its alpha is the light of the street lamps. */
  setPicture(texture: Texture, x0: number, z0: number, width: number, height2: number): void {
    this.uniforms.tPicture.value = texture;
    this.uniforms.uPicture.value.set(x0, z0, 1 / width, 1 / height2);
  }

  setLakes(lakes: LakeMesh): void {
    if (!lakes.index.length) return;
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(lakes.position, 3));
    g.setIndex(new BufferAttribute(lakes.index, 1));
    g.computeBoundingSphere();
    this.lakeMesh = new Mesh(g, this.material(true, Math.max(0, this.detail)));
    this.lakeMesh.renderOrder = -6;
    this.lakeMesh.name = 'lakes';
    this.group.add(this.lakeMesh);
  }

  update(env: EnvironmentState, eye: Vector3, detail: number): void {
    if (detail !== this.detail) {
      this.detail = detail;
      this.sea.geometry.dispose();
      this.sea.geometry = seaGrid(detail);
      this.sea.material.dispose();
      this.sea.material = this.material(false, detail);
      if (this.lakeMesh) {
        this.lakeMesh.material.dispose();
        this.lakeMesh.material = this.material(true, detail);
      }
    }
    const step = 3;
    this.sea.position.set(Math.round(eye.x / step) * step, env.tide, Math.round(eye.z / step) * step);

    const wind = Math.hypot(env.wind.x, env.wind.z);
    const total = 0.015 + 0.0042 * Math.pow(Math.min(wind, 24), 1.6);
    for (let i = 0; i < N; i++) {
      const along = wind > 0.1 ? (dirX[i]! * env.wind.x + dirZ[i]! * env.wind.z) / wind : 0;
      // Most of the height runs with the wind, a little always stays from everywhere.
      const share = 0.06 + Math.max(0, along) ** 2 * 0.52;
      height[i] = total * share * Math.min(1.25, 17 / WAVES[i]![1]) * 0.8;
      packed[i]!.w = height[i]!;
    }

    const u = this.uniforms;
    const a = atmosphere;
    const sky = mix3(this.light, a.horizon, a.middle, 0.55);
    const day = env.daylight;
    const bright = 0.35 + 0.65 * Math.min(1, a.keyIsSun ? a.keyIntensity / 2.6 : 0);
    u.uBody.value.set(0.075 + 0.09 * bright, 0.18 + 0.115 * bright, 0.235 + 0.14 * bright).multiply(sky).multiplyScalar(1.1);
    u.uShallow.value.set(0.3 + 0.11 * bright, 0.34 + 0.12 * bright, 0.26 + 0.08 * bright).multiply(sky).multiplyScalar(1.05);
    u.uFoam.value.copy(sky).lerp(a.cloudLit, 0.6).multiplyScalar(0.82 + 0.16 * day);
    const g = Math.min(1, a.keyIntensity / (a.keyIsSun ? 2.4 : 0.42)) * (a.keyIsSun ? 1 : 0.42);
    // The path takes the colour of the sun: gold in the evening, white at noon.
    u.uGlint.value.set(Math.pow(a.keyColour.r, 0.55), Math.pow(a.keyColour.g, 0.55), Math.pow(a.keyColour.b, 0.55)).multiplyScalar(g);
    u.uCover.value = env.cloudCover;
    u.uRough.value = Math.min(0.62, 0.1 + wind * 0.026);
  }
}

/** Square net around the eye: small cells near, cells that grow to the horizon. */
function seaGrid(detail: number): BufferGeometry {
  const lines: number[] = [];
  const inner = detail > 1 ? 34 : detail > 0 ? 18 : 1;
  const cell = detail > 1 ? 1.5 : 3;
  for (let i = 0; i <= inner; i++) lines.push(i * cell);
  let step = cell;
  while (lines[lines.length - 1]! < 30000) {
    step *= detail > 1 ? 1.28 : detail > 0 ? 1.4 : 3;
    lines.push(lines[lines.length - 1]! + step);
  }
  const axis = [...lines.slice(1).reverse().map((v) => -v), ...lines];
  const n = axis.length;
  const position = new Float32Array(n * n * 3);
  const index = new Uint32Array((n - 1) * (n - 1) * 6);
  for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++, k += 3) position.set([axis[i]!, 0, axis[j]!], k);
  let q = 0;
  for (let j = 0; j < n - 1; j++) {
    for (let i = 0; i < n - 1; i++) {
      const k = j * n + i;
      index.set([k, k + n, k + 1, k + 1, k + n, k + n + 1], q);
      q += 6;
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(position, 3));
  g.setIndex(new BufferAttribute(index, 1));
  return g;
}
