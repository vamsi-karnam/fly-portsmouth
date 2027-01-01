/**
 * Materials of the Christmas decorations. The solid things use the material of the landmarks with three additions: snow
 * lies on them only when it snows, the street lamps light them, and there are some patterns more. The bulbs are points of
 * light like the street lamps, but each has its own colour and size.
 */
import { AdditiveBlending, Color, CustomBlending, DoubleSide, MeshLambertMaterial, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial, Vector2 } from 'three';
import { nearMaterial, shared as landmark } from '../../landmarks/material';
import { fogForShaders, LAMP_MAP_GLSL, shared } from '../../world/atmosphere';
import { pointLeast, pointScale } from '../../world/render/glow';

/** Patterns of the decorations, after those in landmarks/kit.ts: roof with round shingles, needles, table cloth, ice. */
export const SCALLOP = 20, NEEDLES = 21, GINGHAM = 22, ICE = 23;

/**
 * What a bulb belongs to: 0 burns all night, 1 and 2 take part in the hourly show, 3 burns while the market is open, 4 while the huts at the
 * harbour are open. */
export const STEADY = 0, SHOW_TREE = 1, SHOW_WHEEL = 2, MARKET = 3, QUAY = 4;

export const mood = {
  /** 1 = soft twinkle, 0 = none. */
  uTwinkle: { value: 1 },
  /** 0 to 1: the market, and the huts at the harbour, are open. */
  uOpen: { value: new Vector2(1, 1) },
  /** The two colours that run over the tree and the wheel, and how much of them is seen. */
  uShowA: { value: new Color() },
  uShowB: { value: new Color() },
  uShow: { value: 0 },
};

const POINT_PARS = /* glsl */ `
attribute vec4 aHue;
attribute vec4 aBulb;
uniform float uScale;
uniform float uLeast;
uniform float uLamps;
uniform float uTime;
uniform float uTwinkle;
uniform vec2 uOpen;
uniform vec3 uShowA;
uniform vec3 uShowB;
uniform float uShow;
uniform vec4 wFogShape;
varying vec4 vLight;
varying float vSmall;
varying float vCore;
/** Colour of the bulb and how bright it burns now. */
vec4 burn( float height ) {
  float on = max( aHue.a, smoothstep( 0.08 + aBulb.y * 0.1, 0.4 + aBulb.y * 0.15, uLamps ) );
  if ( aBulb.z > 2.5 ) on *= aBulb.z > 3.5 ? uOpen.y : uOpen.x;
  vec3 hue = aHue.rgb;
  if ( aBulb.z > 0.5 && aBulb.z < 2.5 ) hue = mix( hue, mix( uShowA, uShowB, 0.5 + 0.5 * sin( height * 0.55 + aBulb.z * 2.0 - uTime * 0.35 ) ), uShow );
  on *= 1.0 - uTwinkle * 0.3 * ( 0.5 + 0.5 * sin( uTime * ( 1.4 + aBulb.y * 1.7 ) + aBulb.y * 91.0 ) );
  return vec4( hue, on );
}
/** Sets the size of the point and returns how bright it is. */
float place( vec3 at, float metres, float bias ) {
  vec4 view = viewMatrix * vec4( at, 1.0 );
  float far = max( 0.5, length( view.xyz ) );
  view.xyz *= 1.0 - min( bias / far, 0.5 );
  gl_Position = projectionMatrix * view;
  float size = metres * uScale / far;
  gl_PointSize = clamp( size, uLeast, 160.0 );
  vSmall = smoothstep( 5.0, 2.5, gl_PointSize );
  return min( 1.0, pow( size / uLeast, 0.6 ) ) * exp( - far * wFogShape.x * 0.8 );
}
`;

const points = {
  uScale: pointScale, uLeast: pointLeast, uLamps: shared.uLamps, uTime: shared.uTime, wFogShape: fogForShaders.wFogShape, ...mood,
};

export const bulbMaterial = new ShaderMaterial({
  uniforms: points, transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false,
  vertexShader: /* glsl */ `
    ${POINT_PARS}
    void main() {
      vec4 at = modelMatrix * vec4( position, 1.0 );
      vec4 light = burn( position.y );
      float bright = place( at.xyz, aBulb.x, 0.12 );
      // From far away many bulbs share one pixel. Fewer of them keep the colour, all of them would add up to white.
      float keep = clamp( aBulb.x * uScale / distance( at.xyz, cameraPosition ) * 1.1, 0.12, 1.2 );
      vLight = vec4( light.rgb, light.a * bright * smoothstep( keep, keep - 0.12, aBulb.y ) );
      vCore = smoothstep( 1.6, 0.9, aBulb.x );
      if ( vLight.a < 0.004 ) gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );
    }`,
  fragmentShader: /* glsl */ `
    varying vec4 vLight;
    varying float vSmall;
    varying float vCore;
    void main() {
      float r = length( gl_PointCoord - 0.5 ) * 2.0;
      float a = max( 0.0, 1.0 - r );
      float core = smoothstep( 0.66, 0.92, a ) * vCore;
      vec3 glow = vLight.rgb * ( a * a * a * 0.62 + a * a * 0.1 ) + mix( vLight.rgb, vec3( 1.0 ), 0.5 ) * core * 0.85;
      gl_FragColor = vec4( mix( glow, vLight.rgb * 0.85, vSmall * vCore ) * vLight.a, 1.0 );
    }`,
});

/** The images of the bulbs in the harbour (water = true) and on a wet street: long streaks that point at the eye. */
const mirror = (water: boolean) => new ShaderMaterial({
  uniforms: { ...points, uWet: shared.uWet, uNoise: shared.uNoise }, defines: water ? { WATER: '' } : {},
  transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false,
  vertexShader: /* glsl */ `
    uniform float uWet;
    varying float vSeed;
    ${POINT_PARS}
    void main() {
      vec4 at = modelMatrix * vec4( position, 1.0 );
      float foot = aBulb.w + modelMatrix[ 3 ].y;
      float high = at.y - foot;
      float eye = max( cameraPosition.y - foot, 0.3 );
      // The point where a flat mirror would show the bulb.
      float t = eye / ( eye + high );
      vec3 spot = vec3( mix( cameraPosition.xz, at.xz, t ), 0.0 ).xzy;
      float far = distance( cameraPosition.xz, at.xz );
      vec4 light = burn( position.y );
      #ifdef WATER
        float reach = 1300.0, metres = 1.6 + far * 0.02, show = 0.36 * uLamps, few = 0.17;
        spot.y = foot + 0.25;
        spot.x += sin( uTime * 1.1 + aBulb.y * 60.0 ) * 0.25;
      #else
        float reach = 260.0, metres = high * 2.6 * t, show = uWet * 0.2, few = 0.16;
        spot.y = foot + 0.06;
      #endif
      float bright = place( spot, metres, 0.6 + far * 0.03 );
      vSeed = aBulb.y;
      vCore = 1.0;
      vLight = vec4( light.rgb, light.a * bright * show * smoothstep( reach, reach * 0.5, far ) * smoothstep( 110.0, 30.0, eye ) );
      if ( aBulb.y > few || vLight.a < 0.01 || gl_PointSize < 4.0 ) gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );
    }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D uNoise;
    uniform float uTime;
    varying vec4 vLight;
    varying float vSmall;
    varying float vCore;
    varying float vSeed;
    void main() {
      vec2 p = gl_PointCoord * 2.0 - 1.0;
      #ifdef WATER
        float flow = uTime * 0.05;
      #else
        float flow = 0.0;
      #endif
      float flakes = texture2D( uNoise, vec2( gl_PointCoord.x * 0.05 + vSeed, gl_PointCoord.y * 0.35 + vSeed * 7.0 + flow ) ).g;
      float wide = 0.07 + 0.08 * p.y * p.y;
      float a = exp( - p.x * p.x / ( wide * wide ) ) * pow( max( 0.0, 1.0 - p.y * p.y ), 2.0 ) * smoothstep( 0.2, 0.6, flakes );
      gl_FragColor = vec4( vLight.rgb * a * vLight.a, 1.0 );
    }`,
});
export const waterMirror = mirror(true);
export const streetMirror = mirror(false);

/** Soft light on the ground and on walls: colour per corner, added to the picture. */
export const washMaterial = new ShaderMaterial({
  uniforms: { uLamps: shared.uLamps, uNoise: shared.uNoise, wFogShape: fogForShaders.wFogShape },
  transparent: true, depthWrite: false, side: DoubleSide, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
  vertexShader: /* glsl */ `
    attribute vec3 color;
    uniform vec4 wFogShape;
    varying vec3 vWash;
    varying vec3 vAt;
    void main() {
      vec4 at = modelMatrix * vec4( position, 1.0 );
      vAt = at.xyz;
      vWash = color * exp( - distance( at.xyz, cameraPosition ) * wFogShape.x );
      gl_Position = projectionMatrix * viewMatrix * at;
    }`,
  fragmentShader: /* glsl */ `
    uniform float uLamps;
    uniform sampler2D uNoise;
    varying vec3 vWash;
    varying vec3 vAt;
    void main() {
      // The rough stone takes the light unevenly.
      float grain = texture2D( uNoise, vec2( vAt.x * 0.8 + vAt.z * 0.6, vAt.y + vAt.z * 0.8 - vAt.x * 0.6 ) * 0.21 ).g;
      vec3 light = vWash * uLamps * ( 0.8 + 0.4 * grain );
      // A blue lamp on a wall that has warm light already would give pink. The colour takes the place of the warm light.
      gl_FragColor = vec4( light, clamp( ( light.b - light.r ) * 1.5, 0.0, 0.8 ) );
    }`,
});

const uniforms = { uSnow: shared.uSnow, tLamps: shared.tLamps, uLampFrame: shared.uLampFrame, uLampPick: shared.uLampPick, uNoise: shared.uNoise };

/** The solid parts. */
export const decorMaterial = new MeshLambertMaterial({ vertexColors: true });
decorMaterial.onBeforeCompile = (shader, renderer) => {
  nearMaterial.onBeforeCompile(shader, renderer);
  Object.assign(shader.uniforms, uniforms);
  shader.vertexShader = shader.vertexShader
    .replace('void main() {', 'varying vec4 vDecor;\nvoid main() {')
    .replace('#include <fog_vertex>', '#include <fog_vertex>\nvDecor = vec4( ( modelMatrix * vec4( transformed, 1.0 ) ).xyz, lmFace.y );');
  shader.fragmentShader = shader.fragmentShader
    .replace('void main() {', `varying vec4 vDecor;\nuniform float uSnow;\nuniform sampler2D uNoise;\n${LAMP_MAP_GLSL}\nvoid main() {`)
    .replace('float lmWarm = 1.0;', /* glsl */ `
      float lmWarm = 1.0;
      {
        int kind = int( vSurf.z + 0.5 );
        vec2 uv = vSurf.xy;
        vec2 fw = max( fwidth( uv ), vec2( 1e-4 ) );
        float near = clamp( 1.5 - max( fw.x, fw.y ) * 2.4, 0.0, 1.0 );
        if ( kind == ${SCALLOP} ) {
          float row = floor( uv.y );
          vec2 f = vec2( fract( uv.x + 0.5 * mod( row, 2.0 ) ) - 0.5, uv.y - row );
          float round = length( vec2( f.x, max( 0.0, 0.5 - f.y ) ) );
          float edge = smoothstep( 0.4, 0.5, round );
          diffuseColor.rgb *= 1.0 + near * ( 0.2 * ( lmHash( vec2( floor( uv.x + 0.5 * mod( row, 2.0 ) ), row ) ) - 0.5 ) - 0.42 * edge + 0.1 * f.y );
        } else if ( kind == ${NEEDLES} ) {
          float strand = lmHash( floor( vec2( uv.x * 9.0 + uv.y * 3.0, uv.y * 3.0 ) ) );
          diffuseColor.rgb *= 1.0 + near * 0.7 * ( strand - 0.5 );
        } else if ( kind == ${GINGHAM} ) {
          vec2 f = step( 0.5, fract( uv ) );
          diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.8 ), mix( 0.5, 1.0 - 0.5 * ( f.x + f.y ), near ) );
        } else if ( kind == ${ICE} ) {
          float line = texture2D( uNoise, uv * vec2( 0.11, 0.5 ) ).g * texture2D( uNoise, uv.yx * vec2( 0.13, 0.4 ) ).r;
          diffuseColor.rgb *= 0.82 + 0.6 * line;
        }
        if ( uSnow > 0.0 ) {
          float patchy = texture2D( uNoise, vDecor.xz * 0.21 ).g;
          diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.84, 0.87, 0.92 ), smoothstep( 0.35, 0.75, vDecor.w ) * smoothstep( 0.0, 0.5, uSnow * 1.3 + patchy * 0.5 - 0.4 ) );
        }
        lmNight += diffuseColor.rgb * vec3( 1.0, 0.64, 0.32 ) * lampAt( vDecor.xz ) * uLamps * mix( 0.6, 0.12, smoothstep( 4.0, 14.0, vDecor.y - 3.0 ) );
      }`);
};
decorMaterial.customProgramCacheKey = () => 'christmas';

/** The clear skin of the ice rink: seen from the side it shows the sky, from the front almost nothing. */
export const skinMaterial = new MeshLambertMaterial({ color: 0xdfe8ee, transparent: true, opacity: 1, depthWrite: false, side: DoubleSide });
skinMaterial.onBeforeCompile = (shader) => {
  shader.uniforms.uLamps = landmark.uLamps;
  shader.fragmentShader = shader.fragmentShader
    .replace('void main() {', 'uniform float uLamps;\nvoid main() {')
    .replace('#include <opaque_fragment>', /* glsl */ `
      float skim = pow( 1.0 - abs( dot( normalize( vNormal ), normalize( vViewPosition ) ) ), 3.0 );
      diffuseColor.a = mix( 0.13, 0.5, skim );
      outgoingLight += vec3( 0.2, 0.07, 0.34 ) * uLamps * 0.8;
      #include <opaque_fragment>`);
};
skinMaterial.customProgramCacheKey = () => 'christmas-skin';

