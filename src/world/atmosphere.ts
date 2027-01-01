/**
 * Shared colours and light values of the sky. Other systems can read "atmosphere" (for example to tint a sprite),
 * and use "shared" uniform objects in their own shaders. Everything here changes smoothly with the sun height.
 *
 * Fog: this module replaces the fog code of Three.js for ALL materials with "fog: true". The fog gets the colour of
 * the sky behind it (warm near the sun, cool on the other side) and is thicker near the ground. Built-in materials
 * need no change. Own ShaderMaterials work when they merge UniformsLib.fog and include the fog chunks.
 *
 * Sky colours are display values (sRGB, after tone mapping), because the sky, the fog and the water are painted
 * directly on the screen. The light values are linear, for the lights of the scene.
 */
import { Color, DataTexture, ShaderChunk, ShaderLib, SRGBColorSpace, UniformsLib, Vector3, Vector4, type IUniform, type Texture } from 'three';
import type { EnvironmentState } from '../core/contracts';

export const atmosphere = {
  /** Display colours, 0 to 1. */
  zenith: new Vector3(), middle: new Vector3(), horizon: new Vector3(), horizonSun: new Vector3(), belt: new Vector3(), glow: new Vector3(),
  cloudLit: new Vector3(), cloudShade: new Vector3(),
  /** Linear light. "key" is the sun, or the moon at night. */
  keyColour: new Color(), keyIntensity: 0, keyDirection: new Vector3(0, 1, 0), keyIsSun: true,
  skyLight: new Color(), groundLight: new Color(), ambient: 1,
  exposure: 1,
  /** Fog density per metre, and the height where the haze thins out. */
  density: 1e-4, hazeHeight: 900,
  /** 0 to 1: brightness of a lightning flash now. */
  flash: 0,
};

/** Uniform objects for all world shaders. They are shared, so one change reaches every material. */
const dark = new DataTexture(new Uint8Array(4), 1, 1);
dark.needsUpdate = true;

export const shared = {
  uTime: { value: 0 },
  uLamps: { value: 0 },
  /** Hours since noon, 0 to 24. Runs without a jump through the night. */
  uEvening: { value: 0 },
  uDaylight: { value: 1 },
  uWet: { value: 0 },
  uSnow: { value: 0 },
  uRain: { value: 0 },
  uWind: { value: new Vector3() },
  uSunDir: { value: new Vector3(0, 1, 0) },
  uKeyDir: { value: new Vector3(0, 1, 0) },
  uKeyColour: { value: new Color() },
  /** Linear sky colours for reflections in glass and wet ground. */
  uSkyHigh: { value: new Color() },
  uSkyLow: { value: new Color() },
  /** 0 = summer grass and leaves, 1 = bare winter. */
  uSeason: { value: 0 },
  uNoise: { value: null as Texture | null },
  /** Picture of the whole city whose alpha is the light of the street lamps, and its frame. See LAMP_MAP_GLSL. */
  tLamps: { value: dark as Texture },
  uLampFrame: { value: new Vector4(0, 0, 1, 1) },
  /** The channel with the light: alpha in the picture of Portsmouth, red in the picture of both areas together. */
  uLampPick: { value: new Vector4(0, 0, 0, 1) },
} satisfies Record<string, IUniform>;

/**
 * Light of the street lamps at a place (x, z), 0 to about 1.5. Things near a lamp are black at night without it:
 * totalEmissiveRadiance += diffuseColor.rgb * vec3( 1.0, 0.64, 0.32 ) * lampAt( world.xz ) * uLamps;
 * Works in vertex and fragment shaders. The uniforms are in "shared".
 */
export const LAMP_MAP_GLSL = /* glsl */ `
uniform sampler2D tLamps;
uniform vec4 uLampFrame;
uniform vec4 uLampPick;
float lampAt( vec2 p ) { return dot( textureLod( tLamps, ( p - uLampFrame.xy ) * uLampFrame.zw, 0.0 ), uLampPick ) * 1.7; }
`;

// ---------------------------------------------------------------- fog for every material

const fogShape = new Float32Array(4);
const fogSun = new Float32Array(4);
const fogUniforms = { wFogShape: { value: fogShape }, wFogSun: { value: fogSun } };

Object.assign(UniformsLib.fog, fogUniforms);
for (const shader of Object.values(ShaderLib)) if ('fogColor' in shader.uniforms) Object.assign(shader.uniforms, fogUniforms);

ShaderChunk.fog_pars_vertex = /* glsl */ `
#ifdef USE_FOG
  varying vec3 vFogRay;
#endif
`;
ShaderChunk.fog_vertex = /* glsl */ `
#ifdef USE_FOG
  // The view-space position turned back to world axes: the ray from the eye to the point.
  vFogRay = mvPosition.xyz * mat3( viewMatrix );
#endif
`;
ShaderChunk.fog_pars_fragment = /* glsl */ `
#ifdef USE_FOG
  uniform vec3 fogColor;
  varying vec3 vFogRay;
  /** density, 1 / haze height, sun direction on the map */
  uniform vec4 wFogShape;
  /** colour towards the sun, sharpness */
  uniform vec4 wFogSun;
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear;
    uniform float fogFar;
  #endif
  vec3 wHorizonColour( vec3 ray ) {
    // The limit is needed: opposite the sun the sum can be a little below zero, and pow() would give NaN (black dots).
    float side = max( 0.5 + 0.5 * dot( normalize( ray.xz + vec2( 1e-5 ) ), wFogShape.zw ), 0.0 );
    return mix( fogColor, wFogSun.rgb, pow( side, wFogSun.w ) );
  }
  float wFogAmount( vec3 ray, float eyeHeight ) {
    float far = length( ray );
    // Mean haze density along the ray, for a density that falls with height.
    float a = max( eyeHeight, 0.0 ) * wFogShape.y;
    float b = max( eyeHeight + ray.y, 0.0 ) * wFogShape.y;
    float mean = abs( b - a ) < 0.02 ? exp( - 0.5 * ( a + b ) ) : ( exp( - a ) - exp( - b ) ) / ( b - a );
    return 1.0 - exp( - far * wFogShape.x * mean );
  }
#endif
`;
ShaderChunk.fog_fragment = /* glsl */ `
#ifdef USE_FOG
  #ifdef FOG_EXP2
    float fogFactor = 1.0 - exp( - fogDensity * fogDensity * dot( vFogRay, vFogRay ) );
  #else
    float fogFactor = wFogShape.x > 0.0 ? wFogAmount( vFogRay, cameraPosition.y ) : smoothstep( fogNear, fogFar, length( vFogRay ) );
  #endif
  gl_FragColor.rgb = mix( gl_FragColor.rgb, wFogShape.x > 0.0 ? wHorizonColour( vFogRay ) : fogColor, fogFactor );
#endif
`;

// The shadow map covers only the area around the player. Fade its border, so no line shows where it ends.
ShaderChunk.shadowmap_pars_fragment = ShaderChunk.shadowmap_pars_fragment.replaceAll(
  'return mix( 1.0, shadow, shadowIntensity );',
  `vec2 wRim = abs( shadowCoord.xy - 0.5 ) * 2.0;
   return mix( 1.0, shadow, shadowIntensity * ( 1.0 - smoothstep( 0.8, 0.98, max( wRim.x, wRim.y ) ) ) );`,
).replaceAll(
  // Three.js turns the samples by a different angle in each pixel. Without temporal anti-aliasing that shows as dots
  // and stripes in every soft shadow. The hardware filters each sample already, so one fixed angle gives a smooth edge.
  'interleavedGradientNoise( gl_FragCoord.xy ) * PI2',
  '0.6',
);

// ---------------------------------------------------------------- colours by sun height

type Row = [elevation: number, zenith: number, middle: number, horizon: number, horizonSun: number, belt: number, glow: number, cloudLit: number, cloudShade: number];

/** Colours of a clear sky for sun heights in degrees. Made by eye from photographs of the Solent. */
const SKY: Row[] = [
  [-18, 0x050914, 0x0a1122, 0x161d2e, 0x1a2133, 0x161d2e, 0x1a2133, 0x232b3c, 0x10151f],
  [-12, 0x081029, 0x101b3a, 0x1e2a47, 0x2f3753, 0x22294a, 0x40404f, 0x2c3650, 0x141b2b],
  [-8, 0x0f1c47, 0x1c2f60, 0x323f68, 0x7a5f6c, 0x4a4270, 0xa4604f, 0x53506e, 0x1f2740],
  [-5, 0x182f69, 0x344d86, 0x535c89, 0xcf8560, 0x86648f, 0xe87e42, 0x9b6a77, 0x36405f],
  [-2.5, 0x234686, 0x4f6fa4, 0x7c7ba3, 0xf2a164, 0xbd87a6, 0xff9647, 0xe98f77, 0x5b5f83],
  [0, 0x2f5c9f, 0x6b8fbb, 0xa096b2, 0xfbb770, 0xd99fac, 0xffae55, 0xffb083, 0x7a7896],
  [3, 0x386fb3, 0x81a6cb, 0xb4b1c0, 0xfbd198, 0xd9b4b6, 0xffcb82, 0xffd3a6, 0x8f8ea6],
  [8, 0x3d7bc2, 0x8db5d9, 0xbccddb, 0xf0deba, 0xd0c8ca, 0xffe3b0, 0xfff0d8, 0xa3a9b8],
  [20, 0x377bc9, 0x82b3df, 0xc2d7e6, 0xd8e2e6, 0xc2d7e6, 0xfff2d8, 0xffffff, 0xb3bdc9],
  [62, 0x2a71c4, 0x74addf, 0xbbd6e9, 0xc5dbe9, 0xbbd6e9, 0xfff8ea, 0xffffff, 0xbac4ce],
];

/** Sun light: elevation, colour, strength. */
const SUN: [number, number, number][] = [
  [-1.2, 0xff6a30, 0], [0, 0xff7436, 0.35], [1.5, 0xff8a48, 0.95], [4, 0xffaa6c, 1.75], [8, 0xffc794, 2.5], [16, 0xffe2c0, 3.3], [35, 0xfff1de, 3.9], [62, 0xfff6ea, 4.2],
];

const targets = ['zenith', 'middle', 'horizon', 'horizonSun', 'belt', 'glow', 'cloudLit', 'cloudShade'] as const;

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const channel = (hex: number, c: number) => ((hex >> (16 - 8 * c)) & 255) / 255;

function mixHex(out: Vector3, a: number, b: number, t: number): void {
  out.set(mix(channel(a, 0), channel(b, 0), t), mix(channel(a, 1), channel(b, 1), t), mix(channel(a, 2), channel(b, 2), t));
}

const CITY_GLOW = [['horizon', 1], ['horizonSun', 1], ['belt', 0.6], ['middle', 0.25], ['cloudShade', 0.9], ['cloudLit', 0.7]] as const;

const grey = new Vector3();
const scratch = new Color();

/** Updates all values from the environment. Called once per frame by the world, before anything is drawn. */
export function updateAtmosphere(env: EnvironmentState, realTime: number, viewDistance: number): void {
  const a = atmosphere;
  const e = env.sunElevation;
  let i = 0;
  while (i < SKY.length - 2 && e > SKY[i + 1]![0]) i++;
  const lo = SKY[i]!, hi = SKY[i + 1]!;
  const t = clamp01((e - lo[0]) / (hi[0] - lo[0]));
  for (let k = 0; k < targets.length; k++) mixHex(a[targets[k]!], lo[k + 1]!, hi[k + 1]!, t);

  // Clouds take the colour out of the sky. A low sun keeps some warmth under a broken cover.
  const cover = smooth(0.55, 1, env.cloudCover);
  const murk = Math.max(cover, smooth(6000, 1500, env.visibilityM));
  const day = smooth(-9, 14, e);
  const dusk = smooth(-10, -1, e) * (1 - smooth(2, 14, e));
  grey.set(mix(0.075, 0.66, day) + dusk * 0.05, mix(0.085, 0.7, day), mix(0.115, 0.735, day) + dusk * 0.02);
  const storm = clamp01(env.rain / 9) * 0.28;
  for (const key of targets) {
    if (key === 'glow') continue;
    const depth = key === 'zenith' ? 0.8 : key === 'middle' ? 0.9 : key === 'cloudShade' ? 0.72 : 1;
    const c = a[key];
    const k = murk * (key === 'horizonSun' ? 0.86 : 0.95);
    c.set(mix(c.x, grey.x * depth, k), mix(c.y, grey.y * depth, k), mix(c.z, grey.z * depth, k)).multiplyScalar(1 - storm * day);
  }
  a.glow.multiplyScalar(1 - murk * 0.9);
  // The lamps of the city light the haze above it.
  const town = env.lamps * (1 - env.daylight);
  for (const [key, k] of CITY_GLOW) {
    const c = a[key];
    c.set(c.x + 0.085 * k * town, c.y + 0.052 * k * town, c.z + 0.024 * k * town);
  }

  // Key light: the sun until it is just below the horizon, then the moon. Both are zero at the change.
  const moonUp = smooth(-1, 12, (Math.asin(env.moonDir.y) * 180) / Math.PI);
  a.keyIsSun = e > -1.2;
  if (a.keyIsSun) {
    let k = 0;
    while (k < SUN.length - 2 && e > SUN[k + 1]![0]) k++;
    const s0 = SUN[k]!, s1 = SUN[k + 1]!;
    const u = clamp01((e - s0[0]) / (s1[0] - s0[0]));
    a.keyColour.setHex(s0[1], SRGBColorSpace).lerp(scratch.setHex(s1[1], SRGBColorSpace), u);
    a.keyIntensity = mix(s0[2], s1[2], u) * (1 - 0.93 * murk) * (1 - 0.35 * smooth(0.2, 0.6, env.cloudCover));
    a.keyDirection.copy(env.sunDir);
  } else {
    a.keyColour.setRGB(0.55, 0.68, 1);
    a.keyIntensity = 0.42 * moonUp * env.moonPhase * smooth(-1.2, -7, e) * (1 - 0.95 * murk);
    a.keyDirection.copy(env.moonDir);
  }

  // Light from the whole sky, from the painted colours, so the ground always fits the sky above it.
  linear(a.skyLight, a.middle, a.zenith, 0.4);
  // The painted sky is more colourful than its light: a real shadow is grey with a little blue.
  const plain = a.skyLight.r * 0.25 + a.skyLight.g * 0.6 + a.skyLight.b * 0.15;
  a.skyLight.lerp(scratch.setRGB(plain * 1.0, plain * 1.04, plain * 1.14), mix(0.45, 0.66, day));
  linear(a.groundLight, a.horizon, a.horizonSun, 0.35);
  a.groundLight.multiplyScalar(0.55);
  a.groundLight.r *= 1.05;
  a.groundLight.b *= 0.86;
  const night = 1 - smooth(-10, 0, e);
  a.ambient = mix(3.3, 3.8, murk) + night * 6.2;
  // A town is never black: the haze above it sends lamp light back, and the eye gets used to the dark. Without this
  // floor the ground between two lamps cannot be seen from the air.
  // The eye opens more when there is no moon, so a park without lamps does not turn black in winter.
  const moonlight = e < 0 ? clamp01(a.keyIntensity / 0.42) : 0;
  scratch.setRGB(0.0135, 0.0155, 0.0215).multiplyScalar(night * (2.1 - 0.9 * moonlight));
  // Low cloud over a town throws its light back down, and wet streets need it: they are half as bright as dry ones.
  scratch.r += 0.017 * murk * night;
  scratch.g += 0.0145 * murk * night;
  scratch.b += 0.0125 * murk * night;
  a.skyLight.add(scratch);
  a.groundLight.r += (0.0035 + 0.008 * town) * night;
  a.groundLight.g += (0.004 + 0.0056 * town) * night;
  a.groundLight.b += (0.006 + 0.0028 * town) * night;
  a.skyLight.r += 0.0052 * town;
  a.skyLight.g += 0.0034 * town;
  a.skyLight.b += 0.0016 * town;
  a.exposure = mix(1.02, 1.3, night);

  // Haze. The city fades at the view distance also in very clear air.
  a.density = Math.max(2.6 / Math.max(200, env.visibilityM), 0.95 / Math.max(9000, viewDistance * 1.4));
  // Fog lies low, mist reaches higher, and clear air has its haze up to the clouds. The gull can fly from one into the other.
  a.hazeHeight = mix(mix(75, 400, smooth(1100, 2200, env.visibilityM)), 1100, smooth(4500, 8500, env.visibilityM));

  a.flash = lightning(env, realTime);
  // The thunder waits for this: sound is slower than light.
  env.flash = a.flash;
  if (a.flash > 0) {
    for (const key of ['zenith', 'middle', 'horizon', 'horizonSun', 'cloudLit', 'cloudShade'] as const) a[key].lerp(grey.set(0.86, 0.88, 1), a.flash * 0.6);
    a.ambient += a.flash * 9;
  }

  const s = shared;
  s.uTime.value = realTime;
  s.uLamps.value = env.lamps;
  s.uEvening.value = (env.hours + 12) % 24;
  s.uDaylight.value = env.daylight;
  s.uWet.value = env.wetness;
  s.uRain.value = env.rain;
  s.uWind.value.copy(env.wind);
  s.uSunDir.value.copy(env.sunDir);
  s.uKeyDir.value.copy(a.keyDirection);
  s.uKeyColour.value.copy(a.keyColour).multiplyScalar(a.keyIntensity);
  linear(s.uSkyHigh.value, a.middle, a.zenith, 0.5);
  linear(s.uSkyLow.value, a.horizon, a.middle, 0.25);

  const flat = Math.hypot(env.sunDir.x, env.sunDir.z) || 1;
  fogShape[0] = a.density;
  fogShape[1] = 1 / a.hazeHeight;
  fogShape[2] = env.sunDir.x / flat;
  fogShape[3] = env.sunDir.z / flat;
  fogSun[0] = a.horizonSun.x;
  fogSun[1] = a.horizonSun.y;
  fogSun[2] = a.horizonSun.z;
  fogSun[3] = 2.6;
}

/** Display colours to linear light, a rough inverse of the screen curve. */
function linear(out: Color, a: Vector3, b: Vector3, t: number): void {
  const f = (v: number) => Math.pow(Math.min(v, 0.97), 2.1);
  out.setRGB(f(mix(a.x, b.x, t)), f(mix(a.y, b.y, t)), f(mix(a.z, b.z, t)));
}

/** Random flashes in a thunderstorm: one main stroke with a weak second one. Uses the time only, so it repeats in tests. */
function lightning(env: EnvironmentState, time: number): number {
  if (env.weather !== 'thunder') return 0;
  const slot = Math.floor(time / 7);
  const r = Math.abs(Math.sin(slot * 127.1) * 43758.5) % 1;
  if (r < 0.35) return 0;
  const at = (time - slot * 7) - r * 5;
  if (at < 0 || at > 0.7) return 0;
  return Math.max(Math.exp(-at * 14), at > 0.16 ? 0.7 * Math.exp(-(at - 0.16) * 9) : 0);
}

/** Fog values for the sky and water shaders. */
export const fogForShaders = fogUniforms;
