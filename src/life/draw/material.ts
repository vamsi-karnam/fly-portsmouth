/**
 * One shader for everything that lives: vehicles, people, birds, boats. Each object is an instance in a batch, so the
 * whole street is one or two draw calls. What an object does (wheels, lamps, limbs, colours) comes from a small
 * texture with TEXELS pixels for each instance:
 *
 *   0  vehicles: metres rolled, steering angle, lamp bits, seed.   People: head turn, 0, bits, seed
 *   1  first colour (sRGB) and how visible the object is, 0 to 1
 *   2  second colour (sRGB) and skin tone, 0 to 1
 *   3  swing angles 0-3; people: left thigh, right thigh, left knee, right knee; birds: wing, wing tip
 *   4  people: left shoulder, right shoulder, left elbow, right elbow
 *   5  people: left arm outwards, right arm outwards, lean of the body, nod of the head
 */
import { DataTexture, FloatType, MeshDepthMaterial, MeshLambertMaterial, NearestFilter, RGBADepthPacking, RGBAFormat, type WebGLProgramParametersWithUniforms } from 'three';
import { shared } from '../../world/atmosphere';
import { COMMON_GLSL } from '../../world/render/facade-glsl';
import { BONE, ROLE } from './shape';

export const TEXELS = 6;
/** Bits of texel 0, z. */
export const LAMP = { on: 1, brake: 2, left: 4, right: 8, beacon: 16, parked: 32, sea: 64 } as const;
/** Joints of a person of standard size, metres. people-shapes.ts builds the bodies around them. */
export const JOINT = { hip: 0.93, hipX: 0.095, knee: 0.5, shoulder: 1.43, shoulderX: 0.19, elbow: 1.15, neck: 1.5, waist: 1.0 } as const;

const PER_ROW = 32;

export function lifeTexture(instances: number): DataTexture {
  const rows = Math.ceil(instances / PER_ROW);
  const t = new DataTexture(new Float32Array(PER_ROW * TEXELS * rows * 4), PER_ROW * TEXELS, rows, RGBAFormat, FloatType);
  t.minFilter = t.magFilter = NearestFilter;
  t.needsUpdate = true;
  return t;
}

const f = (v: number) => v.toFixed(3);
const J = JOINT;

const BONES = /* glsl */ `
uniform highp sampler2D tLife;
attribute vec4 aTint;
attribute vec4 aPart;
vec4 lifeTexel( int instance, int k ) { return texelFetch( tLife, ivec2( ( instance % ${PER_ROW} ) * ${TEXELS} + k, instance / ${PER_ROW} ), 0 ); }
void turn( inout vec2 p, inout vec2 n, vec2 pivot, float a ) {
  float c = cos( a ), s = sin( a );
  mat2 m = mat2( c, s, - s, c );
  p = m * ( p - pivot ) + pivot;
  n = m * n;
}
/** Moves a corner with its bone. */
void lifeBone( int instance, inout vec3 p, inout vec3 n ) {
  int bone = int( aPart.y + 0.5 );
  if ( bone == ${BONE.none} ) return;
  vec4 a = lifeTexel( instance, 0 );
  vec2 pivot = aPart.zw;
  if ( bone <= ${BONE.steered} ) {
    turn( p.yz, n.yz, pivot, - a.x / pivot.x );
    if ( bone == ${BONE.steered} ) {
      vec2 at = vec2( aTint.a * 2.55 * sign( p.x ), pivot.y );
      turn( p.xz, n.xz, at, a.y );
    }
  } else if ( bone <= ${BONE.driver} ) {
    if ( mod( floor( a.z / ${f(LAMP.parked)} ), 2.0 ) > 0.5 ) p = vec3( 0.0 );
    else if ( bone != ${BONE.driver} ) {
      float q = - a.x * 1.15 + ( bone == ${BONE.pedalL} ? 3.14159 : 0.0 );
      p.yz += vec2( cos( q ), sin( q ) ) * 0.17 * pivot.x;
    }
  } else if ( bone >= ${BONE.wingL} ) {
    vec4 w = lifeTexel( instance, 3 );
    float side = bone >= ${BONE.wingR} ? 1.0 : - 1.0;
    if ( bone == ${BONE.tipL} || bone == ${BONE.tipR} ) turn( p.xy, n.xy, vec2( pivot.x * side, pivot.y ), w.y * side );
    turn( p.xy, n.xy, vec2( aTint.a * 2.55 * side, pivot.y ), w.x * side );
  } else if ( bone >= ${BONE.swing0} ) {
    vec4 w = lifeTexel( instance, 3 );
    turn( p.yz, n.yz, pivot, bone == ${BONE.swing0} ? w.x : bone == ${BONE.swing1} ? w.y : bone == ${BONE.swing2} ? w.z : w.w );
  } else if ( bone >= ${BONE.thighL} ) {
    vec4 w = lifeTexel( instance, 3 );
    bool right = bone >= ${BONE.thighR};
    if ( bone == ${BONE.shinL} || bone == ${BONE.shinR} ) turn( p.yz, n.yz, vec2( ${f(J.knee)}, 0.0 ), right ? w.w : w.z );
    turn( p.yz, n.yz, vec2( ${f(J.hip)}, 0.0 ), right ? w.y : w.x );
  } else {
    vec4 w = lifeTexel( instance, 5 );
    if ( bone == ${BONE.neck} ) {
      turn( p.yz, n.yz, vec2( ${f(J.neck)}, 0.0 ), - w.w );
      turn( p.xz, n.xz, vec2( 0.0 ), a.x );
    } else if ( bone >= ${BONE.armL} ) {
      vec4 arm = lifeTexel( instance, 4 );
      bool right = bone >= ${BONE.armR};
      if ( bone == ${BONE.foreL} || bone == ${BONE.foreR} ) turn( p.yz, n.yz, vec2( ${f(J.elbow)}, 0.0 ), right ? arm.w : arm.z );
      turn( p.yz, n.yz, vec2( ${f(J.shoulder)}, 0.0 ), right ? arm.y : arm.x );
      turn( p.xy, n.xy, vec2( ${f(J.shoulderX)} * ( right ? 1.0 : - 1.0 ), ${f(J.shoulder)} ), right ? w.y : - w.x );
    }
    turn( p.yz, n.yz, vec2( ${f(J.waist)}, 0.0 ), - w.z );
  }
}
`;

const COLOURS = /* glsl */ `
void lifeColour( int instance ) {
  vec4 a = lifeTexel( instance, 0 );
  vec4 first = lifeTexel( instance, 1 );
  vec4 second = lifeTexel( instance, 2 );
  int role = int( aPart.x + 0.5 );
  int bits = int( a.z + 0.5 );
  bool lit = ( bits & ${LAMP.on} ) != 0;
  vec3 c = pow( aTint.rgb, vec3( 2.2 ) );
  vec3 glow = vec3( 0.0 );
  float gloss = 0.0;
  bool blink = fract( uTime * 1.45 + a.w * 3.0 ) < 0.52;
  if ( role == ${ROLE.paint} ) { c *= pow( first.rgb, vec3( 2.2 ) ); gloss = 0.36; }
  else if ( role == ${ROLE.cloth} ) c *= pow( first.rgb, vec3( 2.2 ) );
  else if ( role == ${ROLE.second} ) c *= pow( second.rgb, vec3( 2.2 ) );
  else if ( role == ${ROLE.skin} ) c *= mix( vec3( 0.72, 0.45, 0.33 ), vec3( 0.12, 0.06, 0.04 ), second.w );
  else if ( role == ${ROLE.hair} ) {
    float h = fract( a.w * 7.31 );
    c *= second.w > 0.55 || h < 0.3 ? vec3( 0.012, 0.01, 0.009 ) : h < 0.62 ? vec3( 0.06, 0.03, 0.016 ) : h < 0.8 ? vec3( 0.3, 0.19, 0.08 ) : h < 0.88 ? vec3( 0.26, 0.08, 0.025 ) : vec3( 0.42, 0.42, 0.42 );
  }
  else if ( role == ${ROLE.glass} ) gloss = 1.0;
  else if ( role == ${ROLE.chrome} ) gloss = 0.5;
  else if ( role == ${ROLE.head} ) { gloss = 0.7; glow = lit ? vec3( 3.4, 3.1, 2.6 ) : ( bits & ${LAMP.parked} ) != 0 ? vec3( 0.0 ) : vec3( 0.35 ); }
  else if ( role == ${ROLE.tail} ) { gloss = 0.4; glow = vec3( 1.0, 0.035, 0.02 ) * ( ( bits & ${LAMP.brake} ) != 0 ? 3.0 : lit ? 0.55 : 0.0 ); }
  else if ( role == ${ROLE.left} ) glow = ( bits & ${LAMP.left} ) != 0 && blink ? vec3( 3.2, 1.3, 0.06 ) : vec3( 0.0 );
  else if ( role == ${ROLE.right} ) glow = ( bits & ${LAMP.right} ) != 0 && blink ? vec3( 3.2, 1.3, 0.06 ) : vec3( 0.0 );
  else if ( role == ${ROLE.cabin} ) {
    // Bus windows: dark glass by day, a warm inside after dusk.
    float inside = lit ? uLamps : 0.0;
    glow = c * inside * 0.85;
    c = mix( vec3( 0.012, 0.017, 0.022 ), c * 0.2, inside );
    gloss = 1.0 - 0.6 * inside;
  }
  else if ( role == ${ROLE.beacon} ) glow = ( bits & ${LAMP.beacon} ) != 0 && fract( uTime * 2.6 + step( 0.0, position.x ) * 0.5 ) < 0.4 ? vec3( 0.3, 0.8, 6.0 ) : vec3( 0.0 );
  else if ( role == ${ROLE.sign} ) glow = ( bits & ${LAMP.parked} ) != 0 ? vec3( 0.0 ) : c * 1.7;
  vPaint = vec4( c, gloss );
  // Street lamps light things a little from all sides. Boats have only their own lamps.
  vGlow = vec4( glow + c * LAMP_LIGHT * ( 1.0 - uDaylight ) * uLamps * ( ( bits & ${LAMP.sea} ) != 0 ? 0.07 : 0.3 ), first.w );
}
`;

const COLOUR = /* glsl */ `
  if ( vGlow.w < 0.99 && fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) > vGlow.w ) discard;
  diffuseColor.rgb = vPaint.rgb;`;

const LIGHT = (clear: boolean) => /* glsl */ `
  totalEmissiveRadiance += vGlow.rgb;
  if ( vPaint.a > 0.01 ) {
    vec3 nW = normalize( ( vec4( normal, 0.0 ) * viewMatrix ).xyz );
    vec3 eye = normalize( vAt - cameraPosition );
    vec3 r = reflect( eye, nW );
    float edge = pow( 1.0 - clamp( - dot( eye, nW ), 0.0, 1.0 ), 4.0 );
    vec3 sky = mix( vec3( 0.03 ) * ( 0.15 + uDaylight ), mix( uSkyLow, uSkyHigh, smoothstep( 0.0, 0.5, r.y ) ), smoothstep( - 0.08, 0.08, r.y ) );
    float share = ( 0.05 + 0.75 * edge ) * vPaint.a;
    totalEmissiveRadiance += sky * share + uKeyColour * pow( max( dot( r, uKeyDir ), 0.0 ), 70.0 ) * 0.7 * vPaint.a;
    ${clear ? 'diffuseColor.a = 0.58 + 0.4 * edge;' : ''}
  }`;

function program(shader: WebGLProgramParametersWithUniforms, table: DataTexture): void {
  Object.assign(shader.uniforms, shared, { tLife: { value: table } });
}

/** "clear" is for windows that one can look through. */
export function lifeMaterial(table: DataTexture, clear: boolean): MeshLambertMaterial {
  const m = new MeshLambertMaterial({ transparent: clear, depthWrite: !clear });
  m.onBeforeCompile = (shader) => {
    program(shader, table);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        uniform float uTime; uniform float uLamps; uniform float uDaylight;
        const vec3 LAMP_LIGHT = vec3( 1.0, 0.64, 0.32 );
        varying vec4 vPaint; varying vec4 vGlow; varying vec3 vAt;\n${BONES}\n${COLOURS}`)
      .replace('#include <beginnormal_vertex>', `
        int lifeId = int( getIndirectIndex( gl_DrawID ) );
        vec3 lifeAt = position;
        vec3 objectNormal = vec3( normal );
        lifeBone( lifeId, lifeAt, objectNormal );
        lifeColour( lifeId );`)
      .replace('#include <begin_vertex>', 'vec3 transformed = lifeAt; vAt = ( modelMatrix * batchingMatrix * vec4( transformed, 1.0 ) ).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${COMMON_GLSL}\nvarying vec4 vPaint; varying vec4 vGlow; varying vec3 vAt;`)
      .replace('#include <color_fragment>', COLOUR)
      .replace('#include <emissivemap_fragment>', LIGHT(clear));
  };
  m.customProgramCacheKey = () => (clear ? 'fp-life-clear' : 'fp-life');
  return m;
}

/** Shadows with the same limbs and wheels. */
export function lifeDepthMaterial(table: DataTexture): MeshDepthMaterial {
  const m = new MeshDepthMaterial({ depthPacking: RGBADepthPacking });
  m.onBeforeCompile = (shader) => {
    program(shader, table);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${BONES}`)
      .replace('#include <begin_vertex>', `
        int lifeId = int( getIndirectIndex( gl_DrawID ) );
        vec3 transformed = position;
        vec3 lifeNormal = vec3( 0.0, 1.0, 0.0 );
        lifeBone( lifeId, transformed, lifeNormal );
        if ( lifeTexel( lifeId, 1 ).w < 0.5 ) transformed = vec3( 0.0 );`);
  };
  m.customProgramCacheKey = () => 'fp-life-depth';
  return m;
}
