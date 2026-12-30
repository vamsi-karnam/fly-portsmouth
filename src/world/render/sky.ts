/** The sky: colour gradients, sun, moon, stars and clouds in one shader on a large sphere around the eye. */
import { BackSide, Matrix3, Mesh, ShaderMaterial, SphereGeometry, Vector3, type Camera } from 'three';
import type { EnvironmentState } from '../../core/contracts';
import { atmosphere, shared } from '../atmosphere';
import { pointScale } from './glow';

/** Sky colour for a direction, without sun disc, stars and clouds. The water uses the same function for reflections. */
export const SKY_GLSL = /* glsl */ `
uniform vec3 skyZenith;
uniform vec3 skyMiddle;
uniform vec3 skyHorizon;
uniform vec3 skyHorizonSun;
uniform vec3 skyBelt;
uniform vec3 skyGlow;
uniform vec3 skySun;
uniform float skyTwilight;

vec3 skyGradient( vec3 d ) {
  vec2 az = normalize( d.xz + vec2( 1e-5 ) );
  vec2 sunAz = normalize( skySun.xz + vec2( 1e-5 ) );
  float side = dot( az, sunAz );
  float y = max( d.y, 0.0 );
  vec3 low = mix( skyHorizon, skyHorizonSun, pow( 0.5 + 0.5 * side, 2.6 ) );
  // Twilight colours lie in a thicker band than the pale haze of the day.
  vec3 c = mix( low, skyMiddle, 1.0 - exp( - y * mix( 9.0, 5.2, skyTwilight ) ) );
  c = mix( c, skyZenith, smoothstep( 0.08, 0.95, y ) );
  // Opposite the sun: the shadow of the Earth, with the pink Belt of Venus above it.
  float anti = smoothstep( 0.0, 0.95, - side ) * skyTwilight;
  float height = 0.075 + clamp( - skySun.y, 0.0, 0.14 ) * 1.35;
  c = mix( c, skyBelt, anti * 0.75 * exp( - pow( ( y - height - 0.05 ) / 0.085, 2.0 ) ) );
  c = mix( c, mix( skyMiddle, skyHorizon, 0.55 ) * 0.86, anti * 0.7 * ( 1.0 - smoothstep( height - 0.05, height + 0.02, y ) ) * smoothstep( 0.005, 0.03, y ) );
  return c;
}

/** Glow around the sun, without the disc. */
vec3 sunGlow( vec3 d, vec3 c ) {
  float s = max( dot( d, skySun ), 0.0 );
  float low = 1.0 - smoothstep( 0.05, 0.4, skySun.y );
  // A low sun spreads its light along the horizon.
  float wide = pow( s, 7.0 ) * 0.34 + pow( s, 40.0 ) * 0.34;
  float band = exp( - abs( d.y ) * 7.0 ) * pow( s, 3.0 ) * 0.5 * low;
  float g = ( wide + band ) * smoothstep( - 0.17, 0.02, skySun.y ) + pow( s, 420.0 ) * 0.75 * smoothstep( - 0.03, 0.01, skySun.y );
  vec3 add = skyGlow * g;
  return c + add * ( 1.0 - c * 0.72 );
}
`;

export const skyUniforms = {
  skyZenith: { value: atmosphere.zenith }, skyMiddle: { value: atmosphere.middle }, skyHorizon: { value: atmosphere.horizon },
  skyHorizonSun: { value: atmosphere.horizonSun }, skyBelt: { value: atmosphere.belt }, skyGlow: { value: atmosphere.glow },
  skySun: { value: new Vector3(0, 1, 0) }, skyTwilight: { value: 0 },
};

const vertex = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * mat4( mat3( viewMatrix ) ) * vec4( position, 1.0 );
  // On the far plane, so everything else is in front.
  gl_Position = p.xyww;
}
`;

const fragment = /* glsl */ `
precision highp float;
varying vec3 vDir;
uniform vec3 uMoon;
uniform float uMoonGlow;
uniform float uStars;
uniform mat3 uSkyTurn;
uniform float uCover;
uniform vec2 uDrift;
uniform vec3 uCloudLit;
uniform vec3 uCloudShade;
uniform float uFlash;
uniform float uTime;
uniform float uScale;
uniform sampler2D uNoise;
${SKY_GLSL}

float hash31( vec3 p ) {
  p = fract( p * 0.1031 );
  p += dot( p, p.zyx + 31.32 );
  return fract( ( p.x + p.y ) * p.z );
}

/** Stars sit in the cells of a cube around the eye. Their size is given in pixels, so they stay sharp points. */
vec3 stars( vec3 d ) {
  vec3 q = uSkyTurn * d;
  vec3 a = abs( q );
  vec2 uv = q.xy / a.z;
  float face = q.z > 0.0 ? 1.0 : 2.0;
  if ( a.x > a.y && a.x > a.z ) { uv = q.yz / a.x; face = q.x > 0.0 ? 3.0 : 4.0; }
  else if ( a.y > a.z ) { uv = q.xz / a.y; face = q.y > 0.0 ? 5.0 : 6.0; }
  vec3 sum = vec3( 0.0 );
  for ( int i = 0; i < 2; i ++ ) {
    float n = i == 0 ? 15.0 : 42.0;
    vec2 p = uv * n;
    vec2 cell = floor( p );
    float id = face + float( i ) * 9.0;
    float h = hash31( vec3( cell + 60.0, id ) );
    if ( h < 0.55 ) continue;
    vec2 centre = cell + 0.2 + 0.6 * vec2( hash31( vec3( cell.yx + 71.0, id + 17.0 ) ), hash31( vec3( cell + 90.0, id + 29.0 ) ) );
    float r = length( p - centre ) / n * uScale;
    float k = fract( h * 791.0 );
    float bright = i == 0 ? 0.3 + 1.1 * pow( k, 5.0 ) : 0.08 + 0.24 * k * k;
    float twinkle = 0.8 + 0.2 * sin( uTime * ( 2.0 + 4.0 * fract( h * 313.0 ) ) + h * 900.0 );
    vec3 tint = mix( vec3( 0.72, 0.83, 1.0 ), vec3( 1.0, 0.84, 0.66 ), fract( h * 517.0 ) );
    float size = 0.75 + bright * 0.8;
    sum += tint * bright * twinkle * ( smoothstep( size + 0.7, size - 0.5, r ) + 0.12 * bright * exp( - r * 0.5 ) );
  }
  // A faint Milky Way.
  float band = exp( - pow( dot( q, normalize( vec3( 0.5, 0.35, 0.79 ) ) ) * 4.2, 2.0 ) );
  float dust = texture2D( uNoise, q.xy * 1.3 + q.z ).r * texture2D( uNoise, q.yz * 2.9 ).g;
  return sum + vec3( 0.55, 0.62, 0.8 ) * band * dust * 0.16;
}

vec3 moon( vec3 d, vec3 c, inout float solid ) {
  float s = dot( d, uMoon );
  if ( s < 0.9 ) return c;
  c += vec3( 0.5, 0.58, 0.75 ) * uMoonGlow * ( pow( s, 900.0 ) * 0.35 + pow( s, 90.0 ) * 0.1 );
  vec3 t = normalize( cross( uMoon, vec3( 0.0, 1.0, 0.0 ) ) );
  vec3 b = cross( t, uMoon );
  // A little larger than in nature, as it feels to the eye.
  vec2 p = vec2( dot( d, t ), dot( d, b ) ) / 0.0135;
  float r = length( p );
  if ( r > 1.06 ) return c;
  vec3 n = p.x * t + p.y * b - sqrt( max( 0.0, 1.0 - r * r ) ) * uMoon;
  float lit = smoothstep( - 0.06, 0.16, dot( n, skySun ) );
  float maria = 0.72 + 0.4 * texture2D( uNoise, p * 0.13 + 0.37 ).r;
  float edge = smoothstep( 1.04, 0.97, r );
  vec3 face = vec3( 1.0, 0.97, 0.9 ) * maria * lit;
  float strength = mix( 1.0, 0.5, clamp( skySun.y * 3.0 + 0.4, 0.0, 1.0 ) );
  solid = edge * lit;
  return mix( c, max( c, face * strength + c * 0.2 ), edge );
}

float cloudShape( vec2 p ) {
  float a = texture2D( uNoise, p * 0.041 + uDrift * 0.041 ).r;
  float b = texture2D( uNoise, p * 0.13 + uDrift * 0.145 + 0.37 ).r;
  float f = a * 0.64 + b * 0.36;
  #if CLOUD_STEPS > 1
    f += ( texture2D( uNoise, p * 0.43 + uDrift * 0.5 ).r - 0.5 ) * 0.2;
  #endif
  return f;
}

/**
 * Clouds with a flat base and round tops. The ray crosses the cloud layer in a few steps, so low in the sky the sides
 * of the clouds show and overhead their base.
 */
vec4 clouds( vec3 d ) {
  float y = d.y;
  if ( y < 0.012 ) return vec4( 0.0 );
  vec2 flat2 = d.xz / ( y + 0.075 ) * 2.1;
  float edge = mix( 0.7, 0.14, pow( uCover, 0.72 ) );
  float soft = mix( 0.1, 0.3, uCover );
  vec2 sunWay = normalize( skySun.xz + 1e-4 ) * ( 0.16 + 0.5 * clamp( 1.0 - abs( skySun.y ) * 2.5, 0.0, 1.0 ) );
  float towards = pow( 0.5 + 0.5 * dot( normalize( d.xz ), normalize( skySun.xz + 1e-4 ) ), 2.0 );
  float under = skyTwilight * smoothstep( - 0.17, - 0.02, skySun.y ) * ( 0.35 + 0.65 * towards );
  float jitter = fract( 52.9829189 * fract( dot( floor( gl_FragCoord.xy ), vec2( 0.06711056, 0.00583715 ) ) ) );
  float through = 1.0;
  vec3 sum = vec3( 0.0 );
  for ( int i = 0; i < CLOUD_STEPS; i ++ ) {
    float h = CLOUD_STEPS > 1 ? ( float( i ) + jitter ) / float( CLOUD_STEPS ) : 0.35;
    vec2 p = flat2 * ( 1.0 + h * 0.42 );
    float n = cloudShape( p );
    // The higher the step, the denser the noise must be: this makes the round tops.
    float body = smoothstep( 0.0, soft, n - edge - h * h * 0.17 );
    if ( body < 0.004 ) continue;
    float ahead = cloudShape( p + sunWay );
    float lit = clamp( 0.3 + 0.62 * h + ( n - ahead ) * 3.0 - ( n - edge ) * 0.35 * ( 1.0 - h ), 0.0, 1.0 );
    vec3 c = mix( uCloudShade, uCloudLit, lit );
    // A low sun paints the base of the clouds.
    c = mix( c, mix( skyGlow, uCloudLit, 0.45 ), under * ( 0.35 + 0.65 * lit ) * 0.7 );
    float a = CLOUD_STEPS > 1 ? 1.0 - exp( - body * 8.5 / float( CLOUD_STEPS ) ) : body;
    sum += through * a * c;
    through *= 1.0 - a;
  }
  float body = 1.0 - through;
  vec3 c = sum / max( body, 1e-3 );
  // Thin edges near the sun light up.
  c += skyGlow * pow( max( dot( d, skySun ), 0.0 ), 5.0 ) * ( 1.0 - body * 0.72 ) * 0.7;
  c += uFlash * vec3( 0.5, 0.55, 0.7 ) * 0.6;
  float alpha = body * smoothstep( 0.012, 0.13, y ) * mix( 0.95, 1.0, uCover );
  // High thin cloud streaks, the ones that turn pink first.
  vec2 v = flat2 * 1.14;
  float high = texture2D( uNoise, vec2( v.x * 0.05 + v.y * 0.021, v.y * 0.16 - v.x * 0.04 ) + uDrift * 0.03 ).r;
  float veil = smoothstep( 0.52, 0.95, high ) * smoothstep( 0.04, 0.3, y ) * 0.5 * ( 0.35 + uCover * 0.65 ) * smoothstep( 0.02, 0.12, uCover );
  vec3 veilColour = mix( uCloudLit, skyGlow, under * 0.6 );
  float total = alpha + veil * ( 1.0 - alpha );
  return vec4( mix( veilColour, c, alpha / max( total, 1e-3 ) ), total );
}

void main() {
  vec3 d = normalize( vDir );
  vec3 c = skyGradient( d );
  float solid = 0.0;
  float above = smoothstep( - 0.005, 0.02, d.y );
  if ( uStars > 0.01 && d.y > 0.0 ) c += stars( d ) * uStars * smoothstep( 0.0, 0.22, d.y );
  c = mix( c, moon( d, c, solid ), above );
  c = sunGlow( d, c );
  float s = dot( d, skySun );
  float disc = smoothstep( 0.999925, 0.999952, s ) * above;
  c = mix( c, mix( vec3( 1.0, 0.72, 0.4 ), vec3( 1.0, 0.98, 0.93 ), smoothstep( 0.0, 0.22, skySun.y ) ), disc * smoothstep( - 0.02, 0.0, skySun.y ) * ( 1.0 - uCover * uCover ) );
  vec4 k = clouds( d );
  // The haze at the horizon also hides the clouds.
  c = mix( c, mix( skyGradient( d ), k.rgb, smoothstep( 0.0, 0.16, d.y ) * 0.9 + 0.1 ), k.a );
  // Fine grain against visible colour steps.
  c += ( texture2D( uNoise, gl_FragCoord.xy / 256.0 ).b - 0.5 ) / 160.0;
  gl_FragColor = vec4( c, 1.0 );
}
`;

export class Sky {
  readonly mesh: Mesh;
  private readonly material: ShaderMaterial;
  private readonly drift = { x: 0, y: 0 };
  private readonly uniforms;

  constructor() {
    this.uniforms = {
      ...skyUniforms, uNoise: shared.uNoise, uTime: shared.uTime,
      uMoon: { value: new Vector3() }, uMoonGlow: { value: 0 }, uStars: { value: 0 }, uSkyTurn: { value: new Matrix3() }, uCover: { value: 0 },
      uDrift: { value: this.drift }, uCloudLit: { value: atmosphere.cloudLit }, uCloudShade: { value: atmosphere.cloudShade }, uFlash: { value: 0 }, uScale: pointScale,
    };
    const material = new ShaderMaterial({ uniforms: this.uniforms, vertexShader: vertex, fragmentShader: fragment, side: BackSide, depthWrite: false, toneMapped: false, fog: false, defines: { CLOUD_STEPS: 5 } });
    this.material = material;
    this.mesh = new Mesh(new SphereGeometry(1, 48, 24), material);
    this.mesh.frustumCulled = false;
    // After all solid things: only the visible part of the sky costs time.
    this.mesh.renderOrder = 900;
    this.mesh.name = 'sky';
  }

  update(env: EnvironmentState, seconds: number, detail: number, _camera: Camera): void {
    const u = this.uniforms;
    skyUniforms.skySun.value.copy(env.sunDir);
    const e = env.sunElevation;
    skyUniforms.skyTwilight.value = smooth(-12, -4, e) * (1 - smooth(5, 16, e)) * (1 - 0.85 * smooth(0.6, 1, env.cloudCover));
    u.uMoon.value.copy(env.moonDir);
    u.uMoonGlow.value = env.moonPhase * (1 - env.daylight);
    u.uStars.value = smooth(-6, -14, e) * (1 - smooth(0.6, 1, env.cloudCover)) * smooth(1500, 8000, env.visibilityM);
    u.uCover.value = env.cloudCover;
    u.uFlash.value = atmosphere.flash;
    const steps = detail >= 2 ? 5 : detail === 1 ? 3 : 1;
    if (this.material.defines.CLOUD_STEPS !== steps) {
      this.material.defines.CLOUD_STEPS = steps;
      this.material.needsUpdate = true;
    }
    this.drift.x = (this.drift.x - env.wind.x * seconds * 0.0035) % 1000;
    this.drift.y = (this.drift.y - env.wind.z * seconds * 0.0035) % 1000;
    // The stars turn around the pole star once per day.
    const angle = (env.now.getTime() / 86_164_000) * Math.PI * 2;
    turn(u.uSkyTurn.value, angle % (Math.PI * 2));
  }
}

const LAT = (50.8 * Math.PI) / 180;
/** Rotation around the axis of the Earth (north, tilted up by the latitude). */
function turn(m: Matrix3, a: number): void {
  const [x, y, z] = [0, Math.sin(LAT), -Math.cos(LAT)];
  const c = Math.cos(a), s = Math.sin(a), t = 1 - c;
  m.set(t * x * x + c, t * x * y - s * z, t * x * z + s * y, t * x * y + s * z, t * y * y + c, t * y * z - s * x, t * x * z - s * y, t * y * z + s * x, t * z * z + c);
}

const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
