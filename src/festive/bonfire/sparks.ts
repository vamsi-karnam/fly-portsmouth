/**
 * All stars of the display in one draw call. A star is a ribbon: its head, and the tail that it leaves in the air. The
 * vertex shader works out every point of it from the age of the effect, so nothing is stored and nothing is simulated.
 *
 * The stars come in blocks of BLOCK. An effect takes as many blocks as it needs, and only its few numbers are written
 * in each frame.
 */
import { AdditiveBlending, BufferAttribute, DynamicDrawUsage, InstancedBufferGeometry, InstancedInterleavedBuffer, InterleavedBufferAttribute, Mesh, ShaderMaterial, Vector3 } from 'three';
import { ALONG, firstAfter, FORM, LONGEST, span, type Fire } from './programme';

export const BLOCK = 16;
/** The programme never needs more, see tests/bonfire.test.ts. */
export const MAX_BLOCKS = 320;
const ROWS = 10;
const FLOATS = 32;

/** Stars of an effect at this quality. A ring or a fan keeps its shape. */
export const starsAt = (f: Fire, share: number): number =>
  f.form === FORM.ball || f.form === FORM.cone ? Math.max(1, Math.round((f.stars * share) / 4) * 4) : f.form === FORM.ring ? Math.max(20, Math.round(f.stars * share)) : f.stars;

export const blocksOf = (f: Fire, share: number): number => Math.ceil(starsAt(f, share) / BLOCK);

/** Writes the blocks of this moment. Returns their number. The share can be different for each effect: 0 = not drawn. */
export function fill<F extends Fire>(data: Float32Array, list: readonly F[], t: number, share: number | ((f: F) => number)): number {
  const most = data.length / FLOATS;
  let n = 0;
  for (let i = firstAfter(list, t - LONGEST); i < list.length && list[i]!.t <= t; i++) {
    const f = list[i]!;
    const age = t - f.t;
    if (age > span(f)) continue;
    const part = typeof share === 'number' ? share : share(f);
    if (part <= 0) continue;
    const stars = starsAt(f, part);
    // Fewer stars are a little larger, so the shell keeps its light.
    const size = f.size * (1 + 0.25 * (1 - stars / f.stars));
    for (let first = 0; first < stars && n < most; first += BLOCK, n++) {
      const q = n * FLOATS;
      data[q] = f.x; data[q + 1] = f.y; data[q + 2] = f.z; data[q + 3] = age;
      data[q + 4] = f.speed; data[q + 5] = f.drag; data[q + 6] = f.fall; data[q + 7] = f.windage;
      data[q + 8] = f.life; data[q + 9] = f.trail; data[q + 10] = f.ember; data[q + 11] = size;
      data[q + 12] = f.a[0]; data[q + 13] = f.a[1]; data[q + 14] = f.a[2]; data[q + 15] = f.turn;
      data[q + 16] = f.b[0]; data[q + 17] = f.b[1]; data[q + 18] = f.b[2]; data[q + 19] = f.grain;
      data[q + 20] = f.form; data[q + 21] = first; data[q + 22] = stars; data[q + 23] = f.seed;
      data[q + 24] = f.axis[0]; data[q + 25] = f.axis[1]; data[q + 26] = f.axis[2]; data[q + 27] = f.spread;
      data[q + 28] = f.trick; data[q + 29] = f.tricked; data[q + 30] = f.step; data[q + 31] = 0;
    }
  }
  return n;
}

const vertexShader = /* glsl */ `
attribute vec3 aStar;
attribute vec4 iAt;
attribute vec4 iFly;
attribute vec4 iBurn;
attribute vec4 iHueA;
attribute vec4 iHueB;
attribute vec4 iForm;
attribute vec4 iAxis;
attribute vec4 iTrick;
uniform vec3 uWind;
uniform float uScale;
uniform float uLeast;
uniform float uHaze;
uniform float uPower;
varying vec3 vHue;
varying vec4 vAt;
varying float vHot;

vec3 hash3( float a, float b ) {
  vec3 p = fract( vec3( a, a + 17.3, b * 91.7 ) * vec3( 0.1031, 0.1030, 0.0973 ) );
  p += dot( p, p.yxz + 33.33 );
  return fract( ( p.xxy + p.yxx ) * p.zyx );
}

void main() {
  float star = aStar.x + iForm.y;
  gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );
  vHue = vec3( 0.0 ); vAt = vec4( 0.0 ); vHot = 0.0;
  if ( star >= iForm.z ) return;
  // A crossette flies as one star until it breaks, so its four parts share their way.
  bool splits = iTrick.x > 2.5;
  float flier = splits ? floor( star / 4.0 ) : star;
  float count = splits ? iForm.z / 4.0 : iForm.z;
  vec3 h = hash3( flier, iForm.w );
  vec3 own = hash3( star + 71.0, iForm.w );

  float form = iForm.x;
  vec3 d;
  float pace = 1.0;
  vec3 front = vec3( ${ALONG.x}, 0.0, ${ALONG.z} );
  if ( form < 0.5 || form > 3.5 && form < 4.5 ) {
    // Even over a ball, with small mistakes.
    float up = 1.0 - 2.0 * ( flier + 0.5 ) / count;
    float turn = flier * 2.3999632 + iForm.w * 40.0;
    d = vec3( cos( turn ) * sqrt( 1.0 - up * up ), up, sin( turn ) * sqrt( 1.0 - up * up ) );
    d = normalize( d + ( h - 0.5 ) * 0.22 );
    if ( form > 3.5 ) d = normalize( vec3( d.x, d.y * 0.62 + 0.3, d.z ) );
    pace = 1.0 + iAxis.w * ( 2.0 * h.z - 1.0 );
  } else if ( form < 1.5 ) {
    vec3 u = normalize( cross( iAxis.xyz, vec3( 0.13, 0.97, 0.2 ) ) );
    vec3 v = cross( iAxis.xyz, u );
    float a = 6.2831853 * ( flier + 0.3 * h.x ) / count;
    d = u * cos( a ) + v * sin( a );
    pace = 1.0 + iAxis.w * ( 2.0 * h.z - 1.0 );
  } else if ( form < 2.5 ) {
    vec3 u = normalize( cross( iAxis.xyz, front ) );
    float a = 6.2831853 * h.x, r = tan( iAxis.w ) * sqrt( h.y );
    d = normalize( iAxis.xyz + ( u * cos( a ) + front * sin( a ) ) * r );
    pace = 0.5 + 0.55 * h.z;
  } else if ( form < 3.5 ) {
    float a = count > 1.0 ? iAxis.w * ( 2.0 * flier / ( count - 1.0 ) - 1.0 ) : 0.0;
    vec3 side = normalize( front - iAxis.xyz * dot( front, iAxis.xyz ) );
    d = iAxis.xyz * cos( a ) + side * sin( a );
  } else d = iAxis.xyz;

  float even = step( 2.5, form ) * step( form, 3.5 ) + step( 4.5, form );
  float life = iBurn.x * mix( 0.84 + 0.3 * h.y, 1.0, even );
  float trail = iBurn.y;
  float now = iAt.w - flier * iTrick.z;
  float sizing = 1.0, bright = 1.0;
  bool pops = iTrick.x > 1.5 && iTrick.x < 2.5 && now > iTrick.y;
  float popAge = 0.0;
  vec3 aside = vec3( 0.0 );
  if ( pops ) {
    // Crackle: each star bangs a few times on its way out, never two times at one place.
    float turn = ( now - iTrick.y ) / 0.42 + own.x * 1.5 - 1.5;
    float k = floor( turn );
    if ( k < 0.0 || k > 2.0 ) { pops = false; }
    else {
      popAge = ( turn - k ) * 0.42;
      aside = ( hash3( star + k * 13.0, iForm.w + 0.37 ) - 0.5 ) * 9.0;
      sizing = 2.3 * ( 0.6 + 0.8 * own.y );
      bright = 1.5 * exp( - popAge * 15.0 ) * smoothstep( 0.0, 0.03, popAge );
      now = min( now, life * 0.98 );
      trail = 0.01;
    }
  }
  if ( now <= 0.0 || now > life + trail ) return;

  // The place on the ribbon: when did the star pass here, and how old is the spark that it left?
  float back = max( aStar.z, 0.0 );
  float te = clamp( min( now, life ) - back * min( trail, now ), 0.0, life );
  float old = now - te;
  float k = iFly.y;
  float slow = exp( - k * te );
  vec3 air = uWind * iFly.w;
  vec3 least = air + vec3( 0.0, - iFly.z / k, 0.0 );
  vec3 kick = d * iFly.x * pace - least;
  vec3 at = iAt.xyz + kick * ( 1.0 - slow ) / k + least * te;
  vec3 go = kick * slow + least;
  if ( splits && te > iTrick.y ) {
    vec3 u = normalize( cross( d, vec3( 0.31, 0.2, 0.93 ) ) ), v = cross( d, u );
    float turn = own.x * 0.5 + 1.5707963 * mod( star, 4.0 );
    vec3 out_ = ( u * cos( turn ) + v * sin( turn ) ) * 24.0;
    float s = te - iTrick.y;
    at += out_ * ( 1.0 - exp( - 1.7 * s ) ) / 1.7;
    go += out_ * exp( - 1.7 * s );
  }
  // Sparks of the tail stop in the air, then drift and sink.
  float rest = old - ( 1.0 - exp( - 3.0 * old ) ) / 3.0;
  vec3 sink = air + vec3( 0.0, - 1.7, 0.0 );
  at += sink * rest + aside;
  go -= sink * ( 1.0 - exp( - 3.0 * old ) );

  // Colour: white hot at first, then the salt of the star, then dark red.
  float burnt = te / life;
  vec3 hue = mix( iHueA.rgb, iHueB.rgb, smoothstep( iHueA.w - 0.07, iHueA.w + 0.07, burnt ) );
  float young = exp( - te * 7.0 );
  float fade = 1.0 - smoothstep( 0.62 + 0.2 * h.x, 1.0, burnt );
  float head = step( now, life ) * step( back, 0.001 );
  float cool = back > 0.001 || now > life ? iBurn.z * exp( - 2.6 * old / max( trail, 0.01 ) ) * step( 0.0, trail - old + 0.001 ) : 1.0;
  // The iron and charcoal of a gold tail go from yellow to deep orange.
  float warm = smoothstep( 0.0, 0.5, hue.r - hue.b ) * step( 0.2, hue.g );
  hue = mix( hue, hue * vec3( 1.0, 0.5, 0.25 ), warm * smoothstep( 0.0, 0.9, old / max( trail, 0.01 ) ) );
  hue = mix( hue, vec3( 1.0, 0.3, 0.1 ), 0.45 * smoothstep( 0.8, 1.0, burnt ) * ( 1.0 - young ) );
  bright *= ( 0.35 + 0.65 * fade ) * fade * cool * ( 1.0 + 1.1 * young );
  if ( splits && te < iTrick.y ) bright *= 0.4;
  // At the very start all stars are at one point. The flash in puffs.ts does the work there.
  if ( even < 0.5 ) bright *= 0.03 + 0.97 * smoothstep( 0.02, 0.28, now );
  if ( iTrick.x > 0.5 && iTrick.x < 1.5 ) {
    // Strobe: each star has its own slow clock, about one and a half times per second.
    float beat = fract( te * ( 1.1 + 0.7 * h.x ) + h.y );
    bright = fade * smoothstep( 0.0, 0.8, te ) * ( 0.1 + 1.5 * exp( - beat * 9.0 ) * smoothstep( 0.0, 0.05, beat ) ) + young;
    sizing = 1.0 + 0.7 * exp( - beat * 9.0 );
  }
  if ( pops ) {
    hue = mix( vec3( 1.0, 0.86, 0.6 ), hue, 0.25 );
    bright *= 1.2;
  } else if ( iTrick.x > 1.5 && iTrick.x < 2.5 && now > iTrick.y ) bright *= 0.35;

  vec4 seen = viewMatrix * vec4( at, 1.0 );
  float far = length( seen.xyz );
  if ( seen.z > - 1.5 ) return;
  vec3 run = mat3( viewMatrix ) * go;
  vec2 way = run.xy * - seen.z + seen.xy * run.z;
  float speed = length( way );
  way = speed > 1e-3 * far ? way / speed : vec2( 0.0, 1.0 );
  // Thin where it leaves the tube, so a fan stands on its rack like a brush.
  float px = iBurn.w * sizing * mix( 1.0, 0.6, back ) * mix( 1.0, 0.3 + 0.7 * smoothstep( 0.0, 0.4, te ), even ) * uScale / far;
  float wide = clamp( px, uLeast, uLeast * 12.0 );
  bright *= pow( min( 1.0, px / uLeast ), 0.5 ) * exp( - far * uHaze ) * uPower * smoothstep( 1.5, 9.0, far );
  // A star before the beak is wide. It must not turn the picture white.
  bright *= pow( min( 1.0, uLeast * 3.0 / px ), 0.85 );
  if ( bright < 0.004 ) return;
  float cap = step( aStar.z, - 0.5 );
  float edge = aStar.y;
  seen.xy += ( vec2( - way.y, way.x ) * edge + way * cap ) * wide * far / uScale;
  gl_Position = projectionMatrix * seen;
  vHue = hue * bright;
  vAt = vec4( edge, cap, ( te * ( 27.0 + 9.0 * own.y ) + own.z * 50.0 ), iHueB.w * min( 1.0, back * 6.0 + step( life, now ) ) );
  vHot = head * ( 0.45 + 0.55 * max( young, fade ) );
}
`;

const fragmentShader = /* glsl */ `
varying vec3 vHue;
varying vec4 vAt;
varying float vHot;
float hash1( float n ) { return fract( sin( n * 12.9898 ) * 43758.5453 ); }
float noise1( float x ) {
  float cell = floor( x ), f = x - cell;
  return mix( hash1( cell ), hash1( cell + 1.0 ), f * f * ( 3.0 - 2.0 * f ) );
}
void main() {
  float r = vAt.x * vAt.x + vAt.y * vAt.y;
  float body = exp( - r * 4.2 ) - 0.015;
  if ( body <= 0.0 ) discard;
  float core = exp( - r * 16.0 );
  // Single sparks that stay where the star dropped them.
  float spark = 0.55 * noise1( vAt.z ) + 0.45 * noise1( vAt.z * 0.31 + 7.0 );
  float grain = mix( 1.0, 0.12 + 3.4 * spark * spark, vAt.w );
  float most = max( vHue.r, max( vHue.g, vHue.b ) );
  vec3 c = vHue * body * 0.95 + ( vHue * 0.35 + most * 0.75 ) * core * ( 0.22 + 0.78 * vHot );
  gl_FragColor = vec4( c * grain, 1.0 );
}
`;

export class Sparks {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private readonly data: Float32Array;
  private readonly buffer: InstancedInterleavedBuffer;
  readonly uniforms = {
    uWind: { value: new Vector3() }, uScale: { value: 600 }, uLeast: { value: 1.3 }, uHaze: { value: 0 }, uPower: { value: 1 },
  };
  /** Blocks in the last frame. */
  blocks = 0;

  constructor(most = MAX_BLOCKS) {
    this.data = new Float32Array(most * FLOATS);
    const g = new InstancedBufferGeometry();
    const star = new Float32Array(BLOCK * ROWS * 2 * 3);
    const index: number[] = [];
    for (let s = 0, v = 0; s < BLOCK; s++) {
      for (let row = 0; row < ROWS; row++) {
        for (const side of [-1, 1]) {
          // Row 0 is the round front of the head, row 1 its middle, and the rest is the tail.
          star.set([s, side, row === 0 ? -1 : ((row - 1) / (ROWS - 2)) ** 1.35], v * 3);
          v++;
        }
        if (row) index.push(v - 4, v - 3, v - 2, v - 2, v - 3, v - 1);
      }
    }
    g.setAttribute('aStar', new BufferAttribute(star, 3));
    g.setIndex(index);
    this.buffer = new InstancedInterleavedBuffer(this.data, FLOATS);
    this.buffer.setUsage(DynamicDrawUsage);
    ['iAt', 'iFly', 'iBurn', 'iHueA', 'iHueB', 'iForm', 'iAxis', 'iTrick'].forEach((name, i) => g.setAttribute(name, new InterleavedBufferAttribute(this.buffer, 4, i * 4)));
    g.instanceCount = 0;
    this.mesh = new Mesh(g, new ShaderMaterial({ uniforms: this.uniforms, vertexShader, fragmentShader, transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false, side: 2 }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 27;
    this.mesh.name = 'fireworks';
  }

  update<F extends Fire>(list: readonly F[], t: number, share: number | ((f: F) => number)): void {
    this.blocks = fill(this.data, list, t, share);
    this.mesh.geometry.instanceCount = this.blocks;
    this.mesh.visible = this.blocks > 0;
    if (!this.blocks) return;
    this.buffer.clearUpdateRanges();
    this.buffer.addUpdateRange(0, this.blocks * FLOATS);
    this.buffer.needsUpdate = true;
  }
}
