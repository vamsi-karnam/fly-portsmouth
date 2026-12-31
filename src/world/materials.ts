/**
 * Materials of the city. All are MeshLambertMaterial with extra shader code, so scene lights, shadows and fog work as
 * for every other object.
 *
 * For other systems: "solidMaterial()" draws plain coloured geometry that glows at night where the alpha of the
 * colour attribute is above 0 (attributes: position, normal, tint = RGB sRGB + glow, all as bytes except position).
 * "facadeMaterial()" draws walls and roofs from the attributes that FacadeBuffer in build/facade-buffer.ts writes:
 * fill a FacadeBuffer with look(), size() and vertex(), then use facadeParts() from render/meshes.ts.
 * Create each material once and share it.
 */
import { DoubleSide, FrontSide, MeshLambertMaterial, ShaderMaterial, type Material, type Texture, Vector3, type Vector4, type WebGLProgramParametersWithUniforms } from 'three';
import { LAMP_MAP_GLSL, shared } from './atmosphere';
import { FIELD_RANGE } from './build/ground';
import { MARK } from './build/markings';
import { COMMON_GLSL, FACADE_GLSL } from './render/facade-glsl';

type Shader = WebGLProgramParametersWithUniforms;

/** Distance to the coast and height of the sea bed for the whole city. The water and the far ground share it. */
export interface SeaMask {
  [name: string]: { value: unknown };
  tMask: { value: Texture | null };
  /** West edge, north edge, 1 / width, 1 / height of the picture in metres. */
  uMaskFrame: { value: Vector4 };
}
export const SEA_MASK_GLSL = /* glsl */ `
uniform sampler2D tMask;
uniform vec4 uMaskFrame;
/** x = metres to the coast (positive on land, +-64), y = height of the bed (+-8). */
vec2 seaMask( vec2 p ) { return ( texture2D( tMask, ( p - uMaskFrame.xy ) * uMaskFrame.zw ).rg * 255.0 - 128.0 ) / vec2( 2.0, 16.0 ); }
`;

interface Patch {
  key: string;
  vertexHead: string;
  /** Runs after the world position is known as "world" (vec4) and the object normal as "objectNormal". */
  vertex: string;
  fragmentHead: string;
  /** Sets diffuseColor. */
  colour: string;
  /** Adds to totalEmissiveRadiance; may change "normal". */
  light: string;
  uniforms?: Record<string, { value: unknown }>;
}

function patch(material: MeshLambertMaterial, p: Patch): MeshLambertMaterial {
  material.onBeforeCompile = (shader: Shader) => {
    Object.assign(shader.uniforms, shared, p.uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${p.vertexHead}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n vec4 world = modelMatrix * vec4( transformed, 1.0 );\n${p.vertex}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${COMMON_GLSL}\n${p.fragmentHead}`)
      .replace('#include <color_fragment>', p.colour)
      .replace('#include <emissivemap_fragment>', `${p.light}\n totalEmissiveRadiance += diffuseColor.rgb * towerLight( vWorld, normal );`);
  };
  material.customProgramCacheKey = () => p.key;
  return material;
}

/** Walls and roofs. See the comment at the top of this file. */
export function facadeMaterial(): MeshLambertMaterial {
  return patch(new MeshLambertMaterial({ side: FrontSide }), {
    key: 'fp-facade',
    vertexHead: /* glsl */ `
      attribute vec4 aPlace; attribute vec4 aStyle; attribute vec4 aOption; attribute vec4 aTint;
      varying vec4 vPlace; flat varying vec4 vStyle; flat varying vec4 vOption; varying vec3 vTint; varying vec3 vWorld; varying vec3 vFaceNormal;`,
    vertex: /* glsl */ `
      vPlace = aPlace * 0.02; vStyle = aStyle; vOption = aOption; vTint = pow( aTint.rgb, vec3( 2.2 ) );
      vWorld = world.xyz; vFaceNormal = normalize( mat3( modelMatrix ) * normal );`,
    fragmentHead: FACADE_GLSL,
    colour: 'Surface surf = Surface( vTint, vec3( 0.0 ), 0.0 ); facade( surf ); diffuseColor.rgb = surf.colour;',
    light: 'totalEmissiveRadiance += surf.light;',
  });
}

/**
 * Draws only the depth of the walls and roofs, before their colours. In a street most houses stand behind other houses,
 * and the facade shader is the most expensive part of the picture: with this it runs only for walls that can be seen.
 * The small offset keeps a difference in rounding between the two shaders from making holes.
 */
export function depthMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    name: 'fp-depth', colorWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: 4,
    vertexShader: 'void main() {\n#include <begin_vertex>\n#include <project_vertex>\n}',
    fragmentShader: 'void main() { gl_FragColor = vec4( 1.0 ); }',
  });
}

/** Bricks, boards and leaves for the garden walls. The number stands in the alpha of the colour, see PATTERN. */
const SOLID_GLSL = /* glsl */ `
vec3 surface( vec3 c, float kind ) {
  vec2 size = kind < 1.5 ? vec2( 0.225, 0.075 ) : kind < 2.5 ? vec2( 0.125, 9.0 ) : vec2( 0.3 );
  vec2 p = kind > 2.5 ? vWorld.xz + vWorld.yy * vec2( 0.7, - 0.6 ) : vWall.xy;
  float w = max( length( fwidth( vWorld ) ), 1e-4 );
  float close = 1.0 - smoothstep( 0.25, 0.9, w / min( size.x, size.y ) );
  // One way out for all kinds: Windows warns about a function that returns from inside its branches.
  if ( kind > 2.5 ) {
    // Leaves: light and dark tufts, or the grain of roofing felt.
    float tuft = texture2D( uNoise, p * 0.42 ).a;
    float leaf = texture2D( uNoise, p * 1.9 ).r;
    c *= kind < 3.5 ? 0.62 + 0.55 * tuft + 0.5 * ( leaf - 0.5 ) * close : 0.85 + 0.3 * leaf;
  } else {
    vec2 b = p / size;
    if ( kind < 1.5 ) b.x += 0.5 * mod( floor( b.y ), 2.0 );
    vec2 f = fract( b );
    float tone = hash21( floor( b ) + 3.0 );
    float joint = 1.0 - rect( f, vec2( kind < 1.5 ? 0.05 : 0.07, kind < 1.5 ? 0.11 : 0.0 ), vec2( kind < 1.5 ? 0.95 : 0.93, 1.0 ), vec2( w ) / size );
    if ( kind > 1.5 ) {
      // A post at the end of each panel, and dark gaps between the boards.
      c *= 1.0 - 0.34 * span( fract( p.x / 1.83 ) * 1.83, 0.0, 0.1, w );
      c *= mix( 1.0, ( 0.78 + 0.44 * tone ) * ( 1.0 - 0.6 * joint ), close );
    } else {
      c *= 0.9;
      c = mix( c, mix( c * ( 0.82 + 0.36 * tone ), vec3( 0.5, 0.45, 0.39 ), joint * 0.6 ), close );
    }
  }
  return c;
}`;

/** Plain coloured things: street furniture, quay walls, bridges, trunks, garden walls. */
export function solidMaterial(): MeshLambertMaterial {
  return patch(new MeshLambertMaterial({ side: DoubleSide }), {
    key: 'fp-solid',
    vertexHead: 'attribute vec4 tint; varying vec4 vTint; varying vec3 vWorld; varying vec3 vWall;',
    // On an upright face the wall coordinate runs along the wall. The third number is the slope, for the snow.
    vertex: 'vTint = vec4( pow( tint.rgb, vec3( 2.2 ) ), tint.a ); vWorld = world.xyz; vWall = vec3( dot( world.xz, normalize( vec2( - normal.z, normal.x ) + 1e-5 ) ), world.y, normal.y );',
    fragmentHead: `varying vec4 vTint; varying vec3 vWorld; varying vec3 vWall; ${LAMP_MAP_GLSL} ${SOLID_GLSL}`,
    colour: /* glsl */ `
      float glow = vTint.a < 0.03 ? 0.0 : vTint.a;
      diffuseColor.rgb = vTint.rgb * ( 0.86 + 0.2 * texture2D( uNoise, ( vWorld.xz + vWorld.y ) * 0.21 ).g + 0.06 * texture2D( uNoise, vWorld.xy * 1.7 + vWorld.z ).r );
      if ( glow == 0.0 && vTint.a > 0.002 ) diffuseColor.rgb = surface( diffuseColor.rgb, vTint.a * 255.0 );
      diffuseColor.rgb *= 1.0 - 0.2 * uWet;
      if ( uSnow > 0.0 && glow == 0.0 ) diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.86, 0.89, 0.93 ), smoothstep( 0.4, 0.8, vWall.z ) * smoothstep( 0.0, 0.4, uSnow ) );`,
    light: 'totalEmissiveRadiance += vTint.rgb * glow * uLamps * vec3( 1.0, 0.86, 0.62 ) * 3.2 + diffuseColor.rgb * uLamps * LAMP_LIGHT * ( 0.05 + 0.6 * lampAt( vWorld.xz ) );',
  });
}

/** Position on a wall in window cells, and the size of a pixel in cells. */
const FAR_CELL = /* glsl */ `
  {
    vec3 face = cross( dFdx( vWorld ), dFdy( vWorld ) );
    farCell = vec2( dot( vWorld.xz, normalize( vec2( - face.z, face.x ) + 1e-6 ) ) / 3.4, vWorld.y / 2.8 );
    farSize = min( fwidth( farCell ), vec2( 2.0 ) );
  }`;

/** The far city: colours only, with small lit cells at night so it sparkles. */
export function farMaterial(): MeshLambertMaterial {
  return patch(new MeshLambertMaterial({ side: FrontSide, flatShading: true }), {
    key: 'fp-far',
    vertexHead: 'attribute vec4 tint; varying vec4 vTint; varying vec3 vWorld;',
    vertex: 'vTint = vec4( pow( tint.rgb, vec3( 2.2 ) ), tint.a ); vWorld = world.xyz;',
    fragmentHead: 'varying vec4 vTint; varying vec3 vWorld; vec2 farCell; vec2 farSize;',
    colour: `${FAR_CELL} diffuseColor.rgb = vTint.rgb * mix( 1.0, 1.1 - 0.62 * rect( fract( farCell ), vec2( 0.3, 0.3 ), vec2( 0.68, 0.78 ), farSize ), vTint.a * ( 1.0 - smoothstep( 0.7, 1.5, max( farSize.x, farSize.y ) ) ) ); if ( uSnow > 0.0 ) diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.85, 0.88, 0.92 ), step( 0.4, normalize( cross( dFdx( vWorld ), dFdy( vWorld ) ) ).y ) * uSnow * 0.9 );`,
    light: /* glsl */ `
      {
        vec3 face = normalize( cross( dFdx( vWorld ), dFdy( vWorld ) ) );
        float wall = 1.0 - smoothstep( 0.2, 0.4, abs( face.y ) );
        vec2 cell = farCell;
        vec3 r = hash33( vec3( floor( cell ), floor( vWorld.x / 60.0 ) + floor( vWorld.z / 60.0 ) * 7.0 ) );
        float bed = 9.4 + r.y * r.y * 5.4;
        float on = step( 0.68, r.z ) * smoothstep( r.x * 0.82, r.x * 0.82 + 0.1, uLamps ) * ( 1.0 - smoothstep( bed, bed + 0.12, uEvening ) + smoothstep( 18.0 + r.y * 2.0, 18.1 + r.y * 2.0, uEvening ) );
        float size = max( fwidth( cell.x ), fwidth( cell.y ) );
        float shape = rect( fract( cell ), vec2( 0.3, 0.3 ), vec2( 0.7, 0.75 ), vec2( min( size, 1.0 ) ) );
        // Beyond one cell per pixel the lights turn into an even glow.
        float shown = mix( on * shape, 0.03 * uLamps, smoothstep( 0.8, 2.2, size ) );
        totalEmissiveRadiance += wall * shown * mix( vec3( 1.0, 0.62, 0.3 ), vec3( 0.9, 0.88, 0.8 ), step( 0.8, r.x ) ) * 1.7;
        totalEmissiveRadiance += vTint.rgb * LAMP_LIGHT * uLamps * 0.1;
      }`,
  });
}

const GROUND_GLSL = /* glsl */ `
varying vec3 vWorld;
uniform sampler2D tPaint;
uniform sampler2D tField;
uniform vec3 uFrame;
uniform float uTide;
uniform float uSeason;
uniform float uRain;

/** Steps on the ground to the next pixel at the right (xy) and above (zw). */
vec4 across;

struct Ground {
  vec3 colour;
  vec3 light;
  float gloss;
  vec2 bump;
};

/**
 * Noise for a block that not every pixel needs. A plain texture read inside "if" makes Direct3D run the block for all
 * pixels, because the read needs the neighbours. With a given level the block is really left out.
 */
float detail;
#define DETAIL( p, scale ) textureLod( uNoise, ( p ) * ( scale ), detail + log2( scale ) )

float puddles( vec2 p ) { return smoothstep( 0.52, 0.66, DETAIL( p, 0.043 ).r * 0.75 + DETAIL( p, 0.19 ).g * 0.25 ); }

/** Expanding rings of rain drops in standing water. */
float ripples( vec2 p ) {
  float sum = 0.0;
  for ( int i = 0; i < 2; i ++ ) {
    vec2 q = p * ( i == 0 ? 4.7 : 7.1 ) + float( i ) * 17.3;
    vec2 cell = floor( q );
    float h = hash21( cell );
    float t = fract( uTime * ( 0.9 + h * 0.5 ) + h * 7.0 );
    vec2 c = cell + 0.3 + 0.4 * vec2( hash11( h * 91.0 ), hash11( h * 57.0 ) );
    float r = length( q - c );
    sum += smoothstep( 0.06, 0.0, abs( r - t * 0.34 ) ) * ( 1.0 - t );
  }
  return sum;
}

void ground( inout Ground g, vec2 uvG, vec3 paint, float natural, float road, float path, float shade, float lamp, vec2 p, float w, float fp, float fr ) {
  // The picture has 256 points. A little sharper than the longest side of the pixel, as the filter of the texture is.
  detail = log2( w * 256.0 ) - 0.7;
  float n1 = texture2D( uNoise, p * 0.0071 ).r;
  float n2 = texture2D( uNoise, p * 0.043 ).r;
  float n3 = texture2D( uNoise, p * 0.31 ).g;
  float fine = 1.0 - smoothstep( 0.03, 0.16, w );
  float close = 1.0 - smoothstep( 0.006, 0.035, w );
  vec3 c = pow( paint, vec3( 2.2 ) );
  float soft = smoothstep( 0.3, 0.75, natural );
  float green = smoothstep( 0.0, 0.05, c.g - c.r ) * soft;
  float stones = smoothstep( 0.05, 0.0, abs( natural - 0.55 ) ) * ( 1.0 - green );

  // Open ground: patches at several scales, blades of grass close to the eye.
  float mottle = 0.74 + 0.3 * n1 + 0.26 * n2;
  c *= mix( 1.0, mottle, 0.35 + 0.65 * soft );
  c *= 1.0 + ( n3 - 0.5 ) * mix( 0.1, 0.36, soft ) * ( 1.0 - smoothstep( 0.3, 2.5, w ) );
  if ( soft < 0.5 ) {
    // Squares, yards and quays: small slabs with weak joints, because the direction of the place is not known here.
    vec2 q = vec2( p.x * 0.94 + p.y * 0.34, p.y * 0.94 - p.x * 0.34 ) / 0.6;
    vec2 f = fract( q );
    float joint = 1.0 - rect( f, vec2( 0.012 ), vec2( 0.988 ), vec2( max( w, 1e-3 ) / 0.6 ) );
    c *= 1.0 + ( ( hash21( floor( q ) ) - 0.5 ) * 0.08 - joint * 0.16 ) * ( 1.0 - 2.0 * soft ) * ( 1.0 - smoothstep( 0.04, 0.2, w ) );
  }
  vec3 winter = vec3( dot( c, vec3( 0.42, 0.5, 0.08 ) ) ) * vec3( 1.12, 1.02, 0.52 );
  c = mix( c, winter, green * uSeason * ( 0.34 + 0.4 * n2 ) );
  c = mix( c, vec3( 0.19, 0.15, 0.095 ), green * smoothstep( 0.68, 0.92, n2 * 0.6 + n3 * 0.45 ) * ( 0.25 + 0.4 * uSeason ) );
  if ( fine > 0.0 ) {
    vec4 grain = DETAIL( p, 0.9 );
    c *= 1.0 + fine * ( grain.b - 0.5 ) * mix( 0.2, 0.32, soft );
    if ( close * green > 0.0 ) c *= 1.0 + close * green * ( DETAIL( vec2( p.x * 3.7 + p.y * 1.3, p.y * 1.1 - p.x * 0.7 ) / 2.8, 2.8 ).g - 0.5 ) * 1.15;
    g.bump += ( vec2( grain.r, grain.g ) - 0.5 ) * soft * 0.5 * fine;
  }
  if ( stones > 0.0 ) {
    float s1 = DETAIL( p, 0.33 ).a;
    float s2 = DETAIL( p + 0.437, 0.71 ).a;
    float pebble = mix( 0.72, s1 * 0.75 + s2 * 0.45, 1.0 - smoothstep( 0.03, 0.22, w ) );
    c = mix( c, c * ( 0.42 + 0.95 * pebble ) * mix( vec3( 1.0 ), vec3( 1.12, 0.98, 0.82 ), n3 ), stones );
    if ( close > 0.0 ) g.bump += ( vec2( DETAIL( p + across.xy, 0.33 ).a, DETAIL( p + across.zw, 0.33 ).a ) - s1 ) * stones * close * 2.0;
  }
  // Below the high water mark: wet sand and mud, and a dark line of weed.
  float above = vWorld.y - uTide;
  float shoreSide = soft * ( 1.0 - green ) * step( vWorld.y, 3.4 );
  float damp = shoreSide * ( 1.0 - smoothstep( 0.05, 0.75, above + ( n3 - 0.5 ) * 0.4 ) );
  c = mix( c, c * vec3( 0.52, 0.5, 0.49 ), damp );
  c *= 1.0 - 0.45 * shoreSide * smoothstep( 0.35, 0.0, abs( vWorld.y - 2.25 + ( n2 - 0.5 ) * 0.5 ) ) * smoothstep( 0.45, 0.7, n3 );
  g.gloss = max( g.gloss, damp * 0.75 );

  // Paths and pavements.
  float paved = clamp( 0.5 - path / fp, 0.0, 1.0 );
  if ( paved > 0.0 ) {
    vec3 slab = mix( vec3( 0.29, 0.275, 0.25 ), vec3( 0.2, 0.198, 0.195 ), smoothstep( 0.4, 0.6, n1 ) );
    slab *= 0.84 + 0.3 * n2;
    if ( fine > 0.0 ) {
      // The joints run along and across the kerb. The direction comes from the distance field in steps of 7.5 degrees,
      // because a small error would move the pattern by metres. Between two steps both patterns fade over.
      vec2 e = vec2( 0.8 * uFrame.z, 0.0 );
      vec2 away = vec2( textureLod( tField, uvG + e.xy, 0.0 ).g - textureLod( tField, uvG - e.xy, 0.0 ).g, textureLod( tField, uvG + e.yx, 0.0 ).g - textureLod( tField, uvG - e.yx, 0.0 ).g );
      // In the middle of a wide footway both kerbs are equally near, so the field has no direction and its level lines
      // close to rings. No joints there: it reads as the plain drainage channel of a pedestrian street.
      float sure = smoothstep( 0.6, 0.9, length( away ) * ${(FIELD_RANGE * 2 / 1.6).toFixed(1)} );
      float turn = ( atan( away.y, away.x + 1e-5 ) / 3.14159265 + 1.0 ) * 24.0;
      float first = floor( turn );
      vec2 angle = mod( vec2( first, first + 1.0 ), 24.0 ) * 0.1308997;
      vec2 along = cos( angle ) * p.y - sin( angle ) * p.x;
      float row = floor( ( path + 4.0 ) / 0.6 );
      vec2 s = along / 0.9 + 0.5 * mod( row, 2.0 );
      vec2 gaps = vec2( span( fract( s.x ) * 0.9, 0.0, 0.014, max( w, 1e-3 ) ), span( fract( s.y ) * 0.9, 0.0, 0.014, max( w, 1e-3 ) ) );
      vec2 tone = vec2( hash21( vec2( row, floor( s.x ) ) ), hash21( vec2( row, floor( s.y ) ) ) ) * 0.2 - 0.1 - gaps * 0.3;
      float joint = span( fract( ( path + 4.0 ) / 0.6 ) * 0.6, 0.0, 0.014, fp );
      // Some pavements are asphalt, without slabs.
      slab *= 1.0 + ( mix( tone.x, tone.y, smoothstep( 0.3, 0.7, turn - first ) ) - 0.3 * joint ) * fine * sure * ( 1.0 - 0.9 * smoothstep( 0.45, 0.55, n1 ) );
    }
    if ( fine > 0.0 ) slab *= 1.0 + ( DETAIL( p, 1.9 ).b - 0.5 ) * 0.16 * fine;
    c = mix( c, slab, paved );
  }
  // Carriageway.
  float lane = clamp( 0.5 - road / fr, 0.0, 1.0 );
  if ( road < 0.3 + fr ) {
    vec3 tar = vec3( 0.098, 0.099, 0.103 ) * ( 0.76 + 0.34 * n1 + 0.22 * n2 );
    // Repairs, tyre marks and the clean strip where the wheels run.
    float repair = step( 0.9, hash21( floor( p / vec2( 2.3, 3.1 ) ) ) ) * smoothstep( 0.45, 0.55, n2 );
    tar *= 1.0 - 0.09 * repair * ( 1.0 - smoothstep( 0.1, 1.2, w ) );
    tar *= 1.0 + 0.13 * smoothstep( 0.7, 0.2, abs( - road - 1.25 ) );
    if ( fine > 0.0 ) {
      tar *= 1.0 + ( DETAIL( p, 2.3 ).b - 0.5 ) * 0.5 * fine;
      float crack = smoothstep( 0.012, 0.0, abs( DETAIL( p, 0.083 ).g - 0.5 ) ) * smoothstep( 0.66, 0.8, n2 ) * smoothstep( 0.45, 0.6, n3 );
      tar *= 1.0 - 0.2 * crack * fine;
    }
    c = mix( c, tar, lane );
    c = mix( c, c * 0.62, span( road, - 0.16, 0.0, fr ) * 0.7 * step( path, 3.9 ) );
    // Kerb stone, with a lit top edge and a dark face to the road.
    float kerb = span( road, 0.0, 0.15, fr ) * paved;
    c = mix( c, vec3( 0.36, 0.35, 0.33 ) * ( 0.85 + 0.3 * n3 ), kerb );
    c *= 1.0 - 0.45 * span( road, 0.0, 0.035, fr ) * paved;
  }
  float hard = clamp( lane + paved + ( 1.0 - soft ), 0.0, 1.0 );
  // The class below a road can be grass, but its blades do not come through the asphalt.
  g.bump *= 1.0 - clamp( lane + paved, 0.0, 1.0 );
  c *= shade;
  // Rain makes everything darker, and hard ground shines.
  c *= mix( 1.0, mix( 0.8, 0.58, hard ), uWet );
  float pool = uWet > 0.0 ? puddles( p ) * uWet * hard : 0.0;
  g.gloss = max( g.gloss, uWet * hard * 0.42 + pool * 0.55 );
  if ( uRain > 0.02 && w < 0.03 ) g.light += vec3( 0.06, 0.066, 0.072 ) * ripples( p ) * ( 0.3 + pool ) * hard * min( uRain * 0.4, 1.0 ) * ( 0.15 + uDaylight ) * ( 1.0 - smoothstep( 0.01, 0.03, w ) );
  if ( uSnow > 0.0 ) {
    float cover = smoothstep( 0.0, 0.45, uSnow * 1.25 + n2 * 0.4 - 0.4 - lane * 0.55 - damp );
    c = mix( c, vec3( 0.84, 0.87, 0.92 ) * ( 0.9 + 0.1 * n3 ) * ( 0.75 + 0.25 * shade ), cover );
    g.gloss *= 1.0 - cover;
  }
  g.colour = c;
  g.light += ( c * 1.5 + 0.012 ) * LAMP_LIGHT * lamp * uLamps * ( 1.0 + 0.4 * pool );
}

void shine( inout Ground g, vec3 normalW, float lamp ) {
  if ( g.gloss < 0.01 ) return;
  vec3 view = normalize( vWorld - cameraPosition );
  vec3 r = reflect( view, normalW );
  r.y = abs( r.y );
  float fresnel = 0.03 + 0.8 * pow( 1.0 - clamp( - dot( view, normalW ), 0.0, 1.0 ), 4.0 );
  vec3 sky = mix( uSkyLow, uSkyHigh, smoothstep( 0.0, 0.6, r.y ) );
  g.light += ( sky * fresnel + uKeyColour * pow( max( dot( r, uKeyDir ), 0.0 ), 90.0 ) * 0.6 + LAMP_LIGHT * lamp * uLamps * fresnel * 1.6 ) * g.gloss;
}
`;

const GROUND_LIGHT = /* glsl */ `
  {
    vec3 bumped = normalize( vec3( - gr.bump.x, 1.0, - gr.bump.y ) );
    normal = normalize( normal + ( viewMatrix * vec4( bumped - vec3( 0.0, 1.0, 0.0 ), 0.0 ) ).xyz );
    shine( gr, normalize( bumped + ( vec4( normal, 0.0 ) * viewMatrix ).xyz * 2.0 ), lampHere );
    totalEmissiveRadiance += gr.light;
  }`;

const GROUND_VERTEX = { vertexHead: 'varying vec3 vWorld;', vertex: 'vWorld = world.xyz;' };

/** Ground of one near chunk with its own pair of textures. */
export function groundMaterial(paint: Texture, field: Texture, x0: number, z0: number, side: number, tide: { value: number }): MeshLambertMaterial {
  return patch(new MeshLambertMaterial(), {
    key: 'fp-ground', ...GROUND_VERTEX, fragmentHead: GROUND_GLSL,
    uniforms: { tPaint: { value: paint }, tField: { value: field }, uFrame: { value: new Vector3(x0, z0, 1 / side) }, uTide: tide },
    colour: /* glsl */ `
      vec2 uvG = ( vWorld.xz - uFrame.xy ) * uFrame.z;
      vec4 texP = texture2D( tPaint, uvG );
      // The ground ends at quay walls and lake shores.
      if ( texP.a < 0.25 ) discard;
      vec4 texF = texture2D( tField, uvG );
      across = vec4( dFdx( vWorld.xz ), dFdy( vWorld.xz ) );
      vec2 spread = abs( across.xy ) + abs( across.zw );
      // The distances to the edges of roads and paths, metres.
      vec2 kerbs = ( texF.rg - 0.502 ) * ${(FIELD_RANGE * 2).toFixed(1)};
      vec2 kerbSize = max( fwidth( kerbs ), vec2( 1e-3 ) );
      float lampHere = texF.a * 1.5;
      Ground gr = Ground( vec3( 0.0 ), vec3( 0.0 ), 0.0, vec2( 0.0 ) );
      ground( gr, uvG, texP.rgb, clamp( ( texP.a - 0.5 ) * 2.0, 0.0, 1.0 ), kerbs.x, kerbs.y, texF.b, lampHere, vWorld.xz, max( spread.x, spread.y ), kerbSize.y, kerbSize.x );
      diffuseColor.rgb = gr.colour;`,
    light: GROUND_LIGHT,
  });
}

/** Ground far away: one picture for the whole city. */
export function overviewMaterial(picture: Texture, mask: SeaMask, x0: number, z0: number, width: number, height: number, tide: { value: number }): MeshLambertMaterial {
  return patch(new MeshLambertMaterial(), {
    key: 'fp-overview', ...GROUND_VERTEX, fragmentHead: `${GROUND_GLSL}\nuniform vec3 uExtent;\n${SEA_MASK_GLSL}`,
    uniforms: { ...mask, tPaint: { value: picture }, uFrame: { value: new Vector3(x0, z0, 1) }, uTide: tide, uExtent: { value: new Vector3(1 / width, 1 / height, 0) } },
    colour: /* glsl */ `
      vec2 seaBed = seaMask( vWorld.xz );
      // Past the coast the coarse land gives way to the water.
      if ( seaBed.x < - 0.5 && seaBed.y < uTide && vWorld.y > uTide - 0.3 ) discard;
      vec4 texP = texture2D( tPaint, ( vWorld.xz - uFrame.xy ) * uExtent.xy );
      float lampHere = texP.a * 1.7;
      vec3 c = pow( texP.rgb, vec3( 2.2 ) );
      float n1 = texture2D( uNoise, vWorld.xz * 0.0071 ).r;
      float n2 = texture2D( uNoise, vWorld.xz * 0.043 ).r;
      float green = smoothstep( 0.0, 0.05, c.g - c.r );
      c *= 0.7 + 0.32 * n1 + 0.26 * n2;
      c = mix( c, vec3( dot( c, vec3( 0.42, 0.5, 0.08 ) ) ) * vec3( 1.12, 1.02, 0.52 ), green * uSeason * ( 0.34 + 0.4 * n2 ) );
      float low = step( vWorld.y, 3.0 ) * ( 1.0 - green );
      float damp = low * ( 1.0 - smoothstep( 0.05, 0.8, vWorld.y - uTide ) );
      c *= 1.0 - 0.45 * damp;
      c *= 1.0 - 0.3 * uWet;
      if ( uSnow > 0.0 ) c = mix( c, vec3( 0.84, 0.87, 0.92 ), smoothstep( 0.0, 0.45, uSnow * 1.25 + n2 * 0.4 - 0.5 - damp ) );
      Ground gr = Ground( c, ( c * 1.6 + 0.02 ) * LAMP_LIGHT * lampHere * uLamps, damp * 0.6 + uWet * 0.2, vec2( 0.0 ) );
      diffuseColor.rgb = c;`,
    light: GROUND_LIGHT,
  });
}

/** Hills, fields and coast outside the map: soft colours by height, for the haze. */
export function outerLandMaterial(): MeshLambertMaterial {
  return patch(new MeshLambertMaterial(), {
    key: 'fp-outer', ...GROUND_VERTEX, fragmentHead: 'varying vec3 vWorld; uniform float uSeason;',
    colour: /* glsl */ `
      vec2 field = floor( vWorld.xz / vec2( 230.0, 170.0 ) + texture2D( uNoise, vWorld.xz * 0.0009 ).r * 3.0 );
      float r = hash21( field );
      vec3 c = mix( vec3( 0.1, 0.13, 0.045 ), vec3( 0.2, 0.19, 0.09 ), r );
      c = mix( c, vec3( 0.045, 0.065, 0.03 ), step( 0.55, texture2D( uNoise, vWorld.xz * 0.0023 ).g ) * 0.8 );
      float town = smoothstep( 0.5, 0.62, texture2D( uNoise, vWorld.xz * 0.00041 + 0.2 ).r ) * ( 1.0 - smoothstep( 25.0, 60.0, vWorld.y ) );
      c = mix( c, vec3( 0.2, 0.17, 0.15 ) * ( 0.7 + 0.6 * hash21( floor( vWorld.xz / 24.0 ) ) ), town * 0.8 );
      c = mix( c, vec3( 0.26, 0.23, 0.17 ), 1.0 - smoothstep( 0.5, 2.2, vWorld.y ) );
      c = mix( c, vec3( dot( c, vec3( 0.42, 0.5, 0.08 ) ) ) * vec3( 1.12, 1.02, 0.62 ), uSeason * 0.4 );
      if ( uSnow > 0.0 ) c = mix( c, vec3( 0.84, 0.87, 0.92 ), uSnow * 0.8 );
      diffuseColor.rgb = c;`,
    light: 'totalEmissiveRadiance += c * LAMP_LIGHT * town * uLamps * 0.35;',
  });
}

/** Road paint. The strips carry metres, the pattern is made here. */
export function markingMaterial(): MeshLambertMaterial {
  const m = (v: number) => v.toFixed(1);
  const is = (v: number) => `( kind > ${m(v)} - 0.5 && kind < ${m(v)} + 0.5 )`;
  return patch(new MeshLambertMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, side: DoubleSide, forceSinglePass: true }), {
    key: 'fp-marking',
    vertexHead: 'attribute vec4 aMark; varying vec2 vMark; flat varying vec2 vKind; varying vec3 vWorld;',
    vertex: 'vMark = aMark.xy; vKind = aMark.zw; vWorld = world.xyz;',
    fragmentHead: /* glsl */ `
      varying vec2 vMark; flat varying vec2 vKind; varying vec3 vWorld;
      /** Dashes with an exact filter: "on" metres of paint in each "period". */
      float dash( float s, float on, float period, float w ) {
        float share = on / period;
        float x = mod( s, period );
        return mix( max( span( x, 0.0, on, w ), span( x - period, 0.0, on, w ) ), share, smoothstep( 0.5, 1.2, w / period ) );
      }`,
    colour: /* glsl */ `
      float kind = floor( vKind.y + 0.5 );
      float hw = vKind.x;
      vec2 fw = max( fwidth( vMark ), vec2( 1e-4 ) );
      float x = vMark.x, s = vMark.y;
      vec3 paint = vec3( 0.74, 0.74, 0.71 );
      float a = span( x, - hw, hw, fw.x );
      if ( ${is(MARK.dash)} ) a *= dash( s, 2.0, 6.0, fw.y );
      else if ( ${is(MARK.longDash)} ) a *= dash( s, 4.0, 6.0, fw.y );
      else if ( ${is(MARK.cycle)} ) a *= dash( s, 1.0, 1.5, fw.y );
      else if ( ${is(MARK.doubleYellow)} ) {
        a = max( span( abs( x ), 0.06, 0.14, fw.x ), 0.0 );
        paint = vec3( 0.68, 0.47, 0.06 );
      }
      else if ( ${is(MARK.zebra)} ) { a = dash( s - 0.35, 0.55, 1.1, fw.y ) * span( x, - hw, hw, fw.x ); }
      else if ( ${is(MARK.zigzag)} ) {
        // Each stroke is 2 m long and goes from one side of the strip to the other.
        float lean = hw - 0.07;
        a = span( x - lean * ( abs( mod( s, 4.0 ) - 2.0 ) - 1.0 ), - 0.06, 0.06, fw.x + lean * fw.y );
      }
      else if ( ${is(MARK.giveWay)} ) {
        // Two broken lines at a give way, one before a zebra crossing.
        float lines = hw > 0.3 ? span( abs( x ), 0.12, 0.32, fw.x ) : span( abs( x ), 0.0, 0.1, fw.x );
        a = lines * dash( s, 0.6, 0.9, fw.y );
      }
      else if ( ${is(MARK.studs)} ) a *= dash( s, 0.12, 0.5, fw.y );
      else if ( ${is(MARK.busBox)} ) { a *= dash( s, 1.0, 1.6, fw.y ); paint = vec3( 0.66, 0.46, 0.06 ); }
      else if ( ${is(MARK.bay)} ) a = max( dash( s + 0.05, 0.1, 2.5, fw.y ), span( abs( x ), hw - 0.1, hw, fw.x ) * 0.0 );
      else if ( ${is(MARK.rail)} ) {
        // Ballast, sleepers and two steel rails.
        float grit = texture2D( uNoise, vWorld.xz * 0.6 ).a;
        paint = vec3( 0.17, 0.15, 0.13 ) * ( 0.6 + 0.7 * mix( 0.6, grit, 1.0 - smoothstep( 0.03, 0.2, fw.x ) ) );
        float sleeper = dash( s, 0.26, 0.65, fw.y ) * span( abs( x ), 0.0, 1.28, fw.x );
        paint = mix( paint, vec3( 0.23, 0.21, 0.19 ), sleeper );
        paint = mix( paint, vec3( 0.42, 0.38, 0.35 ), span( abs( x ), 0.70, 0.785, fw.x ) );
        a = 1.0 - smoothstep( hw - 0.5, hw, abs( x ) + ( grit - 0.5 ) * 0.3 );
      }
      if ( ! ${is(MARK.rail)} ) {
        float wear = texture2D( uNoise, vWorld.xz * 0.37 ).g * 0.6 + texture2D( uNoise, vWorld.xz * 1.9 ).r * 0.4;
        a *= 0.62 + 0.38 * smoothstep( 0.28, 0.5, wear );
        a *= 1.0 - 0.8 * uSnow;
      }
      if ( a < 0.004 ) discard;
      diffuseColor = vec4( paint * ( 1.0 - 0.25 * uWet ), a );`,
    light: 'totalEmissiveRadiance += paint * LAMP_LIGHT * uLamps * 0.42;',
  });
}

export const disposeMaterial = (m: Material): void => m.dispose();
