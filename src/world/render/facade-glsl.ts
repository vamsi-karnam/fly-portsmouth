/**
 * Facade shader code. It draws bricks, windows, doors, shop fronts and roof tiles from the wall coordinates.
 * Every shape is filtered with the exact share of the pixel that it covers, so nothing flickers in the distance.
 *
 * Rule for changes: the time that Direct3D needs to compile this grows with the amount of code after every function is
 * copied into every place that calls it. The first version called the window code 15 times and needed 46 seconds.
 * So a style only DESCRIBES what a pixel can show, in the global variables below: one band, one panel, one opening,
 * one thing in front of it. facade() draws each of them once at the end. Random numbers and noise are read once, before
 * the branches. Check a change with tools/qa/shader_times.py.
 */
import { SPAWN } from '../../core/geo';
import { FINISH, STYLE, WALL } from '../build/facade';

export const COMMON_GLSL = /* glsl */ `
uniform float uTime;
uniform float uLamps;
uniform float uEvening;
uniform float uDaylight;
uniform float uWet;
uniform float uSnow;
uniform vec3 uSkyHigh;
uniform vec3 uSkyLow;
uniform vec3 uKeyDir;
uniform vec3 uKeyColour;
uniform sampler2D uNoise;

float hash11( float p ) { p = fract( p * 0.1031 ); p *= p + 33.33; return fract( p * ( p + p ) ); }
float hash21( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
vec3 hash33( vec3 p ) { p = fract( p * vec3( 0.1031, 0.1030, 0.0973 ) ); p += dot( p, p.yxz + 33.33 ); return fract( ( p.xxy + p.yxx ) * p.zyx ); }

/** Share of a pixel of width w around x that lies between a and b. */
float span( float x, float a, float b, float w ) { return clamp( ( min( x + w * 0.5, b ) - max( x - w * 0.5, a ) ) / w, 0.0, 1.0 ); }
float rect( vec2 p, vec2 a, vec2 b, vec2 w ) { vec2 c = clamp( ( min( p + w * 0.5, b ) - max( p - w * 0.5, a ) ) / w, 0.0, 1.0 ); return c.x * c.y; }

const vec3 LAMP_LIGHT = vec3( 1.0, 0.64, 0.32 );

/** The purple light of the Spinnaker Tower on everything around its foot. */
vec3 towerLight( vec3 p, vec3 viewNormal ) {
  vec3 way = vec3( ${SPAWN.x.toFixed(1)}, 45.0, ${SPAWN.z.toFixed(1)} ) - p;
  float d = length( way.xz );
  if ( d > 170.0 || uDaylight > 0.98 ) return vec3( 0.0 );
  float facing = 0.35 + 0.65 * max( dot( viewNormal, normalize( ( viewMatrix * vec4( way, 0.0 ) ).xyz ) ), 0.0 );
  return vec3( 0.25, 0.05, 0.8 ) * 1.15 * uLamps * ( 1.0 - uDaylight ) * facing * exp( - d * 0.026 ) * ( 1.0 - smoothstep( 100.0, 170.0, d ) );
}
`;

const n = (v: number) => v.toFixed(1);
const flag = (name: keyof typeof WALL) => `mod( floor( option.x / ${n(WALL[name])} ), 2.0 ) > 0.5`;

export const FACADE_GLSL = /* glsl */ `
varying vec4 vPlace;
flat varying vec4 vStyle;
flat varying vec4 vOption;
varying vec3 vTint;
varying vec3 vWorld;
varying vec3 vFaceNormal;

struct Surface {
  vec3 colour;
  vec3 light;
  float gloss;
};

// What this pixel belongs to.
vec4 style;
vec4 option;
/** Size of the pixel on the wall. */
vec2 w;
/** Number of the house or window column, and of the floor. */
float unit;
float level;
/** 1 when the wall is a street front, a rear wall, a shop front, or under a pitched roof. */
vec4 marks;
/** Three random numbers of the unit, and of the room in it. */
vec3 r;
vec3 room;
/** One paint colour of the unit for doors, shutters and shop fronts. */
vec3 paint;
vec4 noiseA;
vec4 noiseB;
vec4 noiseC;

// What the style wants to show, in the order of drawing.
/** A stripe over the whole width: from, to, and the height to compare. The fourth number of the colour is the strength. */
vec3 band;
vec4 bandColour;
/** A rectangle under the opening: from x, y to x, y. */
vec4 panel;
vec2 panelAt;
vec4 panelColour;
/** The opening: position from its middle, half size, share of glass (0 = no opening), and frame with sill (1) or none (0). */
vec2 holeAt;
vec2 holeSize;
float holeGlass;
float holeTrim;
vec3 frame;
/** Position of the upright bar (on both sides) and of the cross bar. */
vec2 bars;
/** Part of such rooms with a lamp in the evening, the hour when it goes off, and the hour when it comes on again. */
vec3 lamps;
/** Curtains, and part of the windows with a blind. */
vec2 cloths;
/** Something in front of the glass. */
vec4 veil;
/** Light from behind the glass that is not a normal room: goods in a shop, stained glass. */
vec3 extra;

const vec2 NO_BARS = vec2( - 9.0, - 99.0 );

vec3 roomColour( float k ) {
  return k < 0.62 ? vec3( 1.0, 0.62, 0.3 ) : k < 0.86 ? vec3( 1.0, 0.79, 0.53 ) : k < 0.96 ? vec3( 0.8, 0.88, 1.0 ) : vec3( 0.45, 0.62, 1.0 );
}

vec3 paintColour( float k ) {
  return k < 0.2 ? vec3( 0.05, 0.09, 0.16 ) : k < 0.36 ? vec3( 0.3, 0.035, 0.03 ) : k < 0.5 ? vec3( 0.03, 0.12, 0.08 ) : k < 0.66 ? vec3( 0.6, 0.59, 0.54 )
    : k < 0.8 ? vec3( 0.04, 0.045, 0.05 ) : k < 0.92 ? vec3( 0.22, 0.11, 0.05 ) : vec3( 0.12, 0.3, 0.42 );
}

/** Bricks, stone blocks, boards, slates and tiles are the same pattern of courses with other sizes. */
void courses( inout Surface s, vec2 p, bool isRoof, float finish ) {
  bool stone = ! isRoof && finish > 1.5;
  bool board = ! isRoof && abs( finish - ${n(FINISH.board)} ) < 0.5;
  // Large panels of concrete or glass.
  bool slabs = ! isRoof && ( abs( finish - ${n(FINISH.glass)} ) < 0.5 || abs( finish - ${n(FINISH.concrete)} ) < 0.5 );
  bool slate = isRoof && finish > 0.5;
  vec2 size = isRoof ? ( slate ? vec2( 0.28, 0.21 ) : vec2( 0.26, 0.3 ) ) : board ? vec2( 60.0, 0.17 ) : slabs ? vec2( 2.7, 1.35 ) : stone ? vec2( 0.62, 0.31 ) : vec2( 0.225, 0.075 );
  vec2 b = p / size;
  b.x += slabs ? 0.0 : 0.5 * mod( floor( b.y ), 2.0 );
  vec2 cell = floor( b );
  vec2 f = b - cell;
  vec2 bw = w / size;
  float near = 1.0 - smoothstep( 0.38, 1.05, slabs ? bw.y * 4.0 : bw.y );
  if ( isRoof ) s.gloss = slate ? 0.09 + uWet * 0.25 : uWet * 0.18;
  // Far away a course is thinner than a pixel.
  if ( near <= 0.0 ) return;
  float tone = hash21( cell + style.y );
  tone = slabs ? 0.96 + 0.08 * tone : 0.84 + 0.32 * tone;
  float gap = isRoof ? 0.08 : slabs ? 0.012 : stone ? 0.03 : 0.1;
  float joint = 1.0 - rect( f, vec2( gap * 0.45, isRoof ? 0.0 : gap ), vec2( 1.0 - gap * 0.45, 1.0 ), bw );
  // The lower edge of a slate, tile or board throws a small shadow.
  float lip = isRoof || board ? 1.0 - smoothstep( 0.0, 0.28, f.y ) : 0.0;
  vec3 c = s.colour * tone * ( 1.0 - 0.3 * lip );
  c = mix( c, isRoof || stone ? c * 0.7 : vec3( 0.56, 0.52, 0.46 ), joint * 0.6 );
  if ( isRoof ) {
    if ( ! slate ) c *= 0.92 + 0.16 * sin( f.x * 6.283 );
    // Moss and lichen, mostly on old tiles.
    c = mix( c, vec3( 0.13, 0.15, 0.06 ), smoothstep( 0.62, 0.86, noiseC.r ) * ( slate ? 0.14 : 0.32 ) );
  }
  s.colour = mix( s.colour, c, near );
}

/** Metal sheets on walls and roofs. */
void ribs( inout Surface s, float x, float period ) {
  float rib = fract( x / period );
  s.colour *= 0.9 + 0.2 * smoothstep( 0.0, 0.2, rib ) * ( 1.0 - smoothstep( 0.55, 0.8, rib ) ) * ( 1.0 - smoothstep( period * 0.3, period * 0.72, w.x ) );
  s.gloss = 0.15;
}

void house( inout Surface s, vec2 at, float uw, float fh ) {
  bool front = marks.x > 0.5;
  // Some houses of a row are painted. The join is sharp, as in the real streets.
  if ( style.z > 1.5 && r.x > 0.72 ) s.colour = mix( vec3( 0.72, 0.68, 0.58 ), vec3( 0.55, 0.62, 0.64 ), step( 0.88, r.x ) ) * ( 0.86 + 0.2 * r.y );
  frame = r.z < 0.78 ? vec3( 0.74, 0.74, 0.71 ) : r.z < 0.9 ? vec3( 0.12, 0.13, 0.14 ) : vec3( 0.3, 0.19, 0.11 );
  float x = mod( unit + style.y, 2.0 ) > 0.5 ? uw - at.x : at.x;
  float top = min( fh - 0.35, 2.32 );
  float hy = max( 0.35, top * 0.5 - 0.4 );
  // Middle and half size of the window at this pixel. Each part of the front has one.
  vec4 o = vec4( uw * 0.5, top * 0.5 + 0.4, min( 0.62, uw * 0.5 - 0.45 ), hy );
  bars = vec2( 0.0, r.y < 0.5 ? - 99.0 : hy * 0.3 );
  bool small = false;
  float doorX = - 9.0;
  if ( front && uw > 7.6 ) {
    // Wide house: the door is in the middle and the windows are on both sides.
    float m = x - uw * 0.5;
    float wide = min( 1.05, uw * 0.13 );
    if ( abs( m ) > uw * 0.31 - wide - 0.2 ) {
      o.x += m < 0.0 ? - uw * 0.31 : uw * 0.31;
      o.z = wide;
      if ( m > 0.0 ) room = room.zxy;
    } else if ( level < 0.5 ) doorX = uw * 0.5;
    else small = true;
  } else if ( front && uw >= 3.5 ) {
    if ( x > 1.5 ) {
      o.x = uw * 0.5 + 0.625;
      o.z = min( min( 0.95, uw * 0.5 - 1.075 ), level < 0.5 ? 9.0 : 0.86 );
      if ( level < 0.5 ) bars.x = o.z / 3.0;
    } else {
      o.x = 0.93;
      if ( level < 0.5 ) doorX = 0.93;
      else small = true;
    }
  } else if ( marks.y > 0.5 ) {
    if ( uw > 3.4 && x < 1.5 ) {
      o.x = 0.93;
      if ( level < 0.5 ) doorX = 0.93;
      else small = true;
    } else {
      o.x += min( 0.75, uw * 0.18 );
      o.z = min( 0.7, uw * 0.2 );
    }
  } else if ( ! front ) {
    // Side wall: one small window on some floors.
    small = true;
    o.x = uw * ( 0.35 + 0.3 * r.x );
    holeGlass = holeTrim = step( 3.0, uw ) * step( 0.52, room.x );
  }
  if ( small ) {
    o += vec4( 0.0, 0.1, 0.0, - 0.1 );
    o.z = 0.42;
    room = room.yzx;
    lamps.x = 0.4;
    bars = NO_BARS;
  }
  vec2 q = vec2( x, at.y );
  holeAt = q - o.xy;
  holeSize = o.zw;
  if ( doorX > 0.0 ) {
    // Front door with a small window over it.
    q.x -= doorX;
    s.colour = mix( s.colour, frame, rect( q, vec2( - 0.54, - 0.2 ), vec2( 0.54, 2.58 ), w ) );
    float inset = rect( vec2( abs( q.x ) - 0.21, abs( q.y - 1.05 ) - 0.48 ), vec2( - 0.14, - 0.34 ), vec2( 0.14, 0.34 ), w );
    float letters = rect( q, vec2( - 0.13, 0.98 ), vec2( 0.13, 1.04 ), w );
    panel = vec4( - 0.45, 0.06, 0.45, 2.08 );
    panelAt = q;
    panelColour = vec4( mix( paint * ( 1.0 - 0.32 * inset ), vec3( 0.55, 0.45, 0.2 ), letters ), 1.0 );
    holeAt = q - vec2( 0.0, 2.32 );
    holeSize = vec2( 0.45, 0.19 );
    holeTrim = 0.0;
    room = room.yzx;
    lamps.x = 0.4;
    cloths = vec2( 0.0 );
    bars = NO_BARS;
  }
}

void shopFront( inout Surface s, vec2 q, float uw, float ground ) {
  // Fascia with a blank sign, big panes and a door.
  float glassTop = ground - 1.02;
  // Opening hours: shops close from 17:30, food places and pubs run to about 23:00.
  lamps = vec3( 0.0, r.z < 0.6 ? 5.4 + r.y * 1.4 : 9.0 + r.y * 2.8, 20.0 + r.y );
  s.colour = mix( paint, vec3( 0.42, 0.4, 0.38 ), 1.0 - span( q.x, 0.13, uw - 0.13, w.x ) );
  vec3 board = mix( paint * 1.5 + 0.03, vec3( 0.7, 0.67, 0.6 ), step( 0.72, r.y ) );
  panel = vec4( 0.16, ground - 0.86, uw - 0.16, ground - 0.22 );
  panelAt = q;
  panelColour = vec4( board, 1.0 );
  // Spots over the sign.
  float bulb = ( fract( q.x / 1.3 ) - 0.5 ) * 2.4;
  extra = board * exp( - bulb * bulb ) * smoothstep( ground - 1.0, ground - 0.2, q.y ) * LAMP_LIGHT * uLamps * 1.4 * step( ground - 0.86, q.y ) * step( q.y, ground - 0.22 );
  bool left = r.y < 0.5;
  float px = left ? q.x - 1.38 : q.x - 0.18;
  float wide = uw - 1.56;
  float pw = wide / max( 1.0, floor( ( uw - 1.5 ) / 1.5 ) );
  // At this pixel there is a pane or the glass door.
  vec4 o = px > 0.0 && px < wide ? vec4( ( floor( px / pw ) + 0.5 ) * pw, glassTop * 0.5 + 0.26, pw * 0.5 - 0.02, glassTop * 0.5 - 0.23 )
    : vec4( left ? - 0.63 : uw - 0.93, 1.2, 0.42, 1.06 );
  holeAt = vec2( px, q.y ) - o.xy;
  holeSize = o.zw;
  holeTrim = 0.0;
  bars = NO_BARS;
  // A bright room with shelves and a back wall, moved by the view angle for depth.
  vec3 view = normalize( vWorld - cameraPosition );
  float deep = 2.6 / max( 0.2, - dot( view, vFaceNormal ) );
  vec2 back = vec2( q.x + dot( view.xz, vec2( - vFaceNormal.z, vFaceNormal.x ) ) * deep, q.y + view.y * deep ) / vec2( 0.35, 0.45 );
  float thing = hash21( floor( back ) + style.y );
  vec3 goods = mix( vec3( 0.8, 0.72, 0.6 ), fract( thing * vec3( 1.0, 7.0, 13.0 ) ), 0.45 ) * ( 0.45 + 0.55 * step( 0.18, fract( back.y ) ) * fract( thing * 29.0 ) );
  goods = mix( vec3( 0.5, 0.45, 0.4 ), back.y < 0.0 ? vec3( 0.25, 0.22, 0.2 ) : goods, 1.0 - smoothstep( 0.1, 0.4, w.x ) );
  extra += goods * ( r.z < 0.8 ? vec3( 1.0, 0.82, 0.6 ) : vec3( 0.86, 0.93, 1.0 ) ) * ( 0.9 + 0.6 * uLamps ) * rect( holeAt, - holeSize, holeSize, w );
}

/** Wide glass entrance of a block or a public building. */
void entrance( vec2 q, float uw, float height ) {
  panel = vec4( 0.25, - 0.2, uw - 0.25, height + 0.35 );
  panelAt = q;
  panelColour = vec4( 0.5, 0.48, 0.45, 1.0 );
  holeAt = q - vec2( uw * 0.5, height * 0.5 );
  holeSize = vec2( uw * 0.5 - 0.45, height * 0.5 - 0.04 );
  holeTrim = 0.0;
  bars = vec2( 0.0, height * 0.35 );
  room = vec3( 0.2, 0.7, 0.1 );
  lamps = vec3( 1.0, 40.0, 0.0 );
  cloths = vec2( 0.0 );
}

void flats( inout Surface s, vec2 at, float uw, float fh, bool tower ) {
  if ( tower ) {
    // Floor bands of concrete.
    band = vec3( fh - 0.3, fh, at.y );
    bandColour = vec4( 0.56, 0.55, 0.52, 0.75 );
  }
  float row = mod( unit + style.y, 3.0 );
  frame = option.w < 170.0 ? vec3( 0.74 ) : vec3( 0.16, 0.17, 0.18 );
  holeAt = vec2( at.x - uw * 0.5, at.y - 1.55 );
  holeSize = vec2( uw * ( tower ? 0.36 : 0.29 ), 0.62 );
  bars = vec2( 0.0, - 99.0 );
  if ( row > 0.5 && row < 1.5 && style.z > 1.5 && level > 0.5 ) {
    // Balcony: a deep shadow with a glass door, and the front panel before it.
    panel = vec4( 0.08, 0.0, uw - 0.08, fh - 0.16 );
    panelAt = at;
    panelColour = vec4( 0.0, 0.0, 0.0, 0.26 );
    holeAt.y = at.y - 1.1;
    holeSize = vec2( uw * 0.33, 1.04 );
    veil = vec4( option.w < 90.0 ? vec3( 0.36, 0.45, 0.5 ) : vec3( 0.6, 0.6, 0.57 ), 0.92 * rect( at, vec2( 0.06, 0.0 ), vec2( uw - 0.06, 0.95 ), w ) );
  } else if ( tower || option.w > 190.0 ) {
    // Coloured panel below the window.
    float kind = mod( style.y, 4.0 );
    panel = vec4( - 1.0, 0.1, holeSize.x + 0.05, 0.85 );
    panelAt = vec2( abs( holeAt.x ), at.y );
    panelColour = vec4( kind < 1.0 ? vec3( 0.22, 0.36, 0.44 ) : kind < 2.0 ? vec3( 0.5, 0.5, 0.47 ) : s.colour * 0.7, 1.0 );
  }
}

void office( vec2 at, float uw, float fh ) {
  float low = level < 0.5 && marks.x > 0.5 ? 0.1 : 0.85;
  band = vec3( 0.0, low, at.y );
  bandColour = vec4( 0.0, 0.0, 0.0, 0.2 );
  // Rooms of four windows. Offices empty from about 17:30, but some floors stay bright.
  holeAt = at - vec2( uw * 0.5, ( fh - 0.42 + low ) * 0.5 );
  holeSize = vec2( uw * 0.5 - 0.02, ( fh - 0.42 - low ) * 0.5 );
  holeTrim = 0.0;
  bars = NO_BARS;
  lamps = vec3( 0.75, 5.3 + room.x * 3.4 + step( 0.93, room.y ) * 7.0, 19.0 + room.x );
  cloths = vec2( 0.0, 0.5 );
}

void industrial( inout Surface s, vec2 p, float x, float uw, float eaves ) {
  band = vec3( - 2.0, min( 1.6, eaves * 0.3 ), p.y );
  bandColour = vec4( 0.36, 0.2, 0.15, 1.0 );
  vec2 q = vec2( x - 0.5 * uw, p.y );
  if ( marks.x > 0.5 && r.x < 0.55 && eaves > 4.4 && uw > 5.0 ) {
    // Roller door with a lamp over it.
    float slat = 1.0 - 0.2 * step( 0.78, fract( p.y / 0.32 ) ) * ( 1.0 - smoothstep( 0.1, 0.3, w.y ) );
    panel = vec4( - 1.9, 0.0, 1.9, min( 4.2, eaves - 0.7 ) );
    panelAt = q;
    panelColour = vec4( mix( vec3( 0.4, 0.42, 0.44 ), paint * 1.4 + 0.05, step( 0.5, r.z ) ) * slat, 1.0 );
    s.light += vec3( 1.0, 0.8, 0.5 ) * uLamps * exp( - length( ( q - vec2( 0.0, min( 4.8, eaves - 0.3 ) ) ) * vec2( 0.6, 0.9 ) ) * 1.3 ) * 0.7 * s.colour;
    holeGlass = holeTrim = 0.0;
  } else {
    holeGlass = holeTrim = step( r.y, 0.4 );
    holeAt = q - vec2( 0.0, eaves * 0.72 );
    holeSize = vec2( uw * 0.3, 0.45 );
    bars.x = uw * 0.1;
    lamps = vec3( 0.3, 12.0, 18.0 );
    cloths = vec2( 0.0 );
  }
}

void church( inout Surface s, vec2 p, float x, float uw, float eaves ) {
  vec2 q = vec2( abs( x - 0.5 * uw ), p.y );
  float hw = min( 0.62, uw * 0.22 );
  float base = min( 1.9, eaves * 0.25 );
  float spring = eaves * 0.66;
  // A pointed arch: two circles that cross above the window.
  float arch = q.y < spring ? hw - q.x : hw * 2.0 - length( vec2( q.x + hw, q.y - spring ) );
  float wide = max( w.x, w.y );
  vec2 edge = smoothstep( - wide, wide, vec2( arch + 0.18, arch ) ) * smoothstep( vec2( base - 0.2 ) - w.y, vec2( base ) + w.y, q.yy );
  s.colour = mix( s.colour, vec3( 0.6, 0.56, 0.48 ), edge.x );
  float bits = hash21( floor( p * vec2( 7.0, 5.0 ) ) + style.y );
  vec3 stained = mix( vec3( 0.05, 0.06, 0.09 ), fract( bits * vec3( 1.0, 7.0, 13.0 ) ) * vec3( 0.2, 0.13, 0.22 ), ( 1.0 - smoothstep( 0.05, 0.2, wide ) ) * 0.8 );
  holeAt = vec2( 0.0 );
  holeSize = vec2( 1.5 );
  holeTrim = 0.0;
  holeGlass = edge.y;
  bars = NO_BARS;
  lamps = vec3( 0.0, 9.0, 40.0 );
  // Stained glass is dark by day and shines in the evening.
  s.colour = mix( s.colour, stained, edge.y );
  extra = stained * vec3( 10.0, 6.4, 3.2 ) * uLamps * edge.y;
  // Buttresses between the bays.
  s.colour *= 1.0 - 0.22 * span( uw * 0.5 - q.x, 0.3, 0.42, w.x );
}

void civic( vec2 at, float uw, float fh ) {
  band = vec3( fh - 0.18, fh, at.y );
  bandColour = vec4( 0.6, 0.57, 0.51, 0.6 );
  frame = option.w < 200.0 ? vec3( 0.72, 0.72, 0.69 ) : vec3( 0.14, 0.2, 0.26 );
  holeAt = vec2( at.x - uw * 0.5, at.y - 0.85 - fh * 0.29 );
  holeSize = vec2( uw * 0.34, fh * 0.28 );
  bars = vec2( uw * 0.113, fh * 0.084 );
  lamps = vec3( 0.7, 6.0 + room.x * 3.0 + step( 0.86, room.y ) * 9.0, 19.4 + room.x );
  cloths = vec2( 0.25, 0.1 );
}

void roof( inout Surface s, vec2 p ) {
  s.colour *= 0.8 + 0.3 * noiseA.r + 0.12 * noiseB.g;
  bool felt = abs( style.x - ${n(STYLE.flatRoof)} ) < 0.5;
  if ( felt ) {
    // Felt or membrane: seams, puddles and grit.
    s.colour *= 1.0 - 0.18 * span( fract( p.y / 1.05 ) * 1.05, 0.0, 0.05, w.y );
    s.colour *= mix( 1.0, 0.85 + 0.3 * noiseC.b, 0.6 - 0.6 * smoothstep( 0.05, 0.2, w.x ) );
    s.gloss = uWet * smoothstep( 0.45, 0.65, 1.0 - noiseA.r ) * 0.9;
  }
  if ( ! felt && style.x < ${n(STYLE.slate)} + 0.5 && option.x > ${n(WALL.terrace)} - 0.5 ) {
    // One roof light on some houses, solar panels on a few.
    vec2 q = vec2( p.x - unit * 5.0, p.y );
    if ( r.x < 0.16 ) {
      holeAt = q - vec2( 1.6 + r.y * 1.8, 1.8 + r.z );
      holeSize = vec2( 0.42, 0.52 );
      holeGlass = 1.0;
      panel = vec4( - 0.46, - 0.56, 0.46, 0.56 );
      panelAt = holeAt;
      panelColour = vec4( 0.12, 0.12, 0.12, 1.0 );
      lamps.x = 0.4;
    } else if ( r.x > 0.93 ) {
      vec2 k = ( q - vec2( 0.8, 0.9 ) ) / vec2( 1.0, 1.6 );
      float cells = rect( fract( k ), vec2( 0.03 ), vec2( 0.97 ), w );
      panel = vec4( 0.8, 0.9, 3.8, 4.1 );
      panelAt = q;
      panelColour = vec4( mix( vec3( 0.2 ), vec3( 0.012, 0.018, 0.045 ), cells ), 1.0 );
    }
  }
}

/** The opening with its frame, sill, bars, curtains, reflection and the light of the room. */
void opening( inout Surface s, float hours ) {
  vec2 q = holeAt;
  vec2 h = holeSize;
  vec3 row = clamp( ( min( vec3( q.y + w.y * 0.5 ), vec3( - h.y - 0.05, - h.y - 0.17, h.y + 0.22 ) ) - max( vec3( q.y - w.y * 0.5 ), vec3( - h.y - 0.17, - h.y - 0.27, h.y + 0.05 ) ) ) / w.y, 0.0, 1.0 )
    * span( q.x, - h.x - 0.11, h.x + 0.11, w.x ) * holeTrim;
  s.colour *= 1.0 - 0.28 * row.y;
  s.colour = mix( s.colour, vec3( 0.66, 0.63, 0.57 ), row.x * 0.9 );
  s.colour = mix( s.colour, s.colour * 0.78 + 0.1, row.z * 0.7 );
  s.colour = mix( s.colour, frame, rect( q, - h - 0.05, h + 0.05, w ) * holeTrim );
  float bar = max( span( abs( q.x ), bars.x - 0.033, bars.x + 0.033, w.x ), span( q.y, bars.y - 0.03, bars.y + 0.03, w.y ) );
  float cover = rect( q, 0.03 - h, h - 0.03, w ) * ( 1.0 - bar ) * holeGlass;
  // Position in the pane from 0 to 1.
  vec2 u = clamp( q / h * 0.5 + 0.5, 0.0, 1.0 );

  // Is the lamp of this room on? Each room has its own dusk.
  float lit = smoothstep( room.x * 0.82, room.x * 0.82 + 0.1, uLamps ) * hours * step( room.z, lamps.x );
  // Curtains, blinds and net curtains give each window its own face.
  float open = 0.9 - 0.34 * room.x;
  float drape = cloths.x * step( 0.28, room.y ) * smoothstep( open - 0.06, open, abs( u.x - 0.5 ) * 2.0 );
  float blind = step( 1.0 - cloths.y, fract( room.z * 5.0 ) ) * step( 0.45 + room.x * 0.4, u.y );
  float net = cloths.x * step( 0.6, fract( room.x * 9.0 ) ) * smoothstep( 0.55, 0.49, u.y );
  float covered = clamp( drape + blind, 0.0, 1.0 );
  vec3 cloth = vec3( 0.27 ) + vec3( 0.22, 0.18, 0.16 ) * fract( room.zxy * 91.7 );
  vec3 behind = mix( mix( vec3( 0.022, 0.026, 0.032 ), cloth * 0.7, covered ), vec3( 0.42 ), net * 0.45 );
  // The reveal throws a shadow on the top of the pane.
  behind *= 0.65 + 0.35 * smoothstep( 1.0, 1.0 - 0.09 / max( h.y, 0.15 ), u.y );
  s.colour = mix( s.colour, behind, cover );
  vec3 lamp = roomColour( fract( room.x * 7.0 + room.y ) ) * ( 0.7 + 1.4 * room.y );
  // Light falls off towards the edges of the room and shines weakly through cloth.
  lamp *= mix( 1.0, 0.42, covered ) * ( 0.62 + 0.5 * u.y ) * ( 1.0 - 0.25 * net );
  s.light = mix( s.light, lamp * lit, cover );
  // The rest of the glass reflects: facade() adds the sky and the sun.
  s.gloss = mix( s.gloss, 2.0 - lit, cover );
}

void facade( inout Surface s ) {
  vec2 p = vPlace.xy;
  vec2 size = vPlace.zw;
  w = max( fwidth( p ), vec2( 1e-4 ) );
  style = floor( vStyle + 0.5 );
  option = floor( vOption + 0.5 );
  float kind = style.x;
  float eaves = size.y;
  bool isRoof = kind < ${n(STYLE.metalRoof)} + 0.5;
  // The style is the same on the whole triangle, so the choice of the place does not disturb the texture filter.
  noiseA = texture2D( uNoise, isRoof ? vWorld.xz * 0.031 : vec2( vWorld.x + vWorld.z, vWorld.y * 0.6 ) * 0.021 );
  noiseB = texture2D( uNoise, isRoof ? vWorld.xz * 0.23 : vec2( p.x * 0.23 + style.y, p.y * 0.02 ) );
  noiseC = texture2D( uNoise, isRoof && kind > ${n(STYLE.slate)} + 0.5 ? vWorld.xz * 1.7 : vWorld.xz * 0.11 + style.y );

  // Division of the wall into units and floors. Shops have a high ground floor and two windows above each shop.
  bool isShop = kind > ${n(STYLE.shop)} - 0.5 && kind < ${n(STYLE.shop)} + 0.5;
  float ground = isShop ? ( style.w < 1.5 ? eaves : min( 3.7, eaves / style.w * 1.25 ) ) : 0.0;
  bool upper = isShop && p.y >= ground;
  float floors = max( upper ? style.w - 1.0 : style.w, 1.0 );
  float units = max( style.z, 1.0 ) * ( upper ? 2.0 : 1.0 );
  float uw = isRoof ? 5.0 : size.x / units;
  float base = upper ? ground : 0.0;
  float fh = isShop && ! upper ? ground : ( eaves - base ) / floors;
  unit = floor( p.x / uw );
  if ( ! isRoof ) unit = clamp( unit, 0.0, units - 1.0 );
  level = clamp( floor( ( p.y - base ) / fh ), 0.0, floors - 1.0 );
  vec2 at = vec2( p.x - unit * uw, p.y - base - level * fh );
  level += upper ? 1.0 : 0.0;
  bool isOffice = kind > ${n(STYLE.office)} - 0.5 && kind < ${n(STYLE.office)} + 0.5;
  r = hash33( vec3( style.y + unit * 17.0, option.w, isRoof ? 7.0 + sign( vFaceNormal.x + vFaceNormal.z * 0.37 ) : 5.0 ) );
  room = hash33( vec3( style.y + ( isOffice ? floor( unit / 4.0 ) : unit ) * 31.0, option.w + level * 7.0, 1.0 ) );
  paint = paintColour( fract( r.y * 5.0 ) );

  band = vec3( 0.0, 0.0, 9.0 );
  bandColour = vec4( 0.0 );
  panel = vec4( 0.0 );
  panelAt = vec2( 9.0 );
  panelColour = vec4( 0.0 );
  holeAt = vec2( 0.0 );
  holeSize = vec2( 1.0 );
  holeGlass = 0.0;
  holeTrim = 0.0;
  frame = vec3( 0.74, 0.74, 0.71 );
  bars = NO_BARS;
  // People go to bed between about 21:30 and 02:30 and get up from 06:00. A few lamps stay on all night.
  lamps = vec3( 0.6, 9.4 + room.y * room.y * 5.2 + step( 0.965, fract( room.x * 57.0 ) ) * 9.0, 17.9 + fract( room.y * 13.0 ) * 3.6 );
  cloths = vec2( 1.0, 0.2 );
  veil = vec4( 0.0 );
  extra = vec3( 0.0 );

  marks = step( 1.0, mod( floor( option.x / vec4( ${n(WALL.front)}, ${n(WALL.rear)}, ${n(WALL.shopfront)}, ${n(WALL.pitched)} ) ), 2.0 ) );
  bool plain = ! isRoof && kind < ${n(STYLE.trim)} + 0.5;
  float finish = isRoof ? kind : plain ? option.z : 9.0;
  bool metal = isRoof ? kind > ${n(STYLE.flatRoof)} + 0.5 : finish > ${n(FINISH.metal)} - 0.5 && finish < ${n(FINISH.metal)} + 0.5;
  if ( plain ) s.colour *= ( 0.86 + 0.26 * noiseA.r ) * ( finish > 0.5 && finish < 1.5 ? 0.92 + 0.12 * noiseB.g : 1.0 );
  // Openings only where the wall has units, and not in the gable.
  bool open = style.z > 0.5 && p.y < eaves && kind > ${n(STYLE.blind)} + 0.5 && kind < ${n(STYLE.carPark)} + 0.5;
  float type = open ? kind : isRoof ? - 1.0 : kind > ${n(STYLE.bay)} - 0.5 ? kind : 99.0;
  if ( open ) holeGlass = holeTrim = 1.0;

  // Separate blocks, not "else if": every level of nesting multiplies the work of the compiler.
  if ( metal ) ribs( s, p.x, isRoof ? 0.48 : 0.33 );
  if ( isRoof ? kind < ${n(STYLE.slate)} + 0.5 : finish < 0.5 || finish > 1.5 && finish < 8.0 && ! metal ) courses( s, p, isRoof, finish );
  if ( isRoof ) roof( s, p );
  if ( abs( type - ${n(STYLE.house)} ) < 0.5 ) house( s, at, uw, fh );
  if ( isShop && open && ! upper && marks.z > 0.5 ) shopFront( s, at, uw, ground );
  if ( isShop && open && ( upper || marks.z < 0.5 ) ) {
    band = vec3( 0.0, 0.16, upper ? p.y - ground : 9.0 );
    bandColour = vec4( 0.58, 0.55, 0.5, 0.8 );
    holeAt = at - vec2( uw * 0.5, upper ? fh * 0.52 : 1.75 );
    holeSize = vec2( min( 0.68, uw * 0.3 ), upper ? min( 0.85, fh * 0.29 ) : 0.5 );
    holeGlass = holeTrim = upper ? 1.0 : step( 0.5, r.x );
    bars = vec2( 0.0, holeSize.y * 0.3 );
    lamps.x = 0.5;
  }
  if ( type > ${n(STYLE.flats)} - 0.5 && type < ${n(STYLE.tower)} + 0.5 ) flats( s, at, uw, fh, kind > ${n(STYLE.flats)} + 0.5 );
  if ( abs( type - ${n(STYLE.office)} ) < 0.5 ) office( at, uw, fh );
  if ( abs( type - ${n(STYLE.industrial)} ) < 0.5 ) industrial( s, p, at.x, uw, eaves );
  if ( abs( type - ${n(STYLE.church)} ) < 0.5 ) church( s, p, at.x, uw, eaves );
  if ( abs( type - ${n(STYLE.civic)} ) < 0.5 ) civic( at, uw, fh );
  if ( ( abs( type - ${n(STYLE.civic)} ) < 0.5 || type > ${n(STYLE.flats)} - 0.5 && type < ${n(STYLE.tower)} + 0.5 )
    && level < 0.5 && marks.x > 0.5 && abs( unit - floor( style.z * 0.5 ) ) < 0.5 ) entrance( at, uw, min( 2.4, fh - 0.5 ) );
  if ( abs( type - ${n(STYLE.garage)} ) < 0.5 ) {
    float wide = min( 1.15, uw * 0.42 );
    holeGlass = holeTrim = 0.0;
    panel = vec4( - wide, 0.02, wide, min( 2.05, eaves - 0.2 ) );
    panelAt = vec2( at.x - 0.5 * uw, p.y );
    panelColour = vec4( ( r.x < 0.6 ? vec3( 0.62, 0.62, 0.58 ) : paint * 1.2 ) * ( 1.0 - 0.25 * step( 0.86, fract( p.x / 0.2 ) ) * ( 1.0 - smoothstep( 0.06, 0.2, w.x ) ) ), marks.x );
  }
  if ( abs( type - ${n(STYLE.carPark)} ) < 0.5 ) {
    // Open floors of a car park.
    holeGlass = holeTrim = 0.0;
    veil = vec4( vec3( 0.03 ), span( at.y, 1.05, fh - 0.4, w.y ) * ( 1.0 - span( mod( p.x, 5.0 ), 0.0, 0.4, w.x ) ) );
    s.light += vec3( 0.75, 0.85, 0.9 ) * veil.a * ( 0.05 + 0.4 * uLamps ) * ( 0.6 + 0.4 * sin( p.x * 1.3 ) );
  }
  if ( abs( type - ${n(STYLE.bay)} ) < 0.5 ) {
    holeAt = at - vec2( uw * 0.5, fh * 0.5 + 0.2 );
    holeSize = vec2( uw * 0.5 - 0.1, fh * 0.5 - 0.56 );
    bars = vec2( size.x > 1.1 ? 0.0 : - 9.0, holeSize.y * 0.3 );
    holeGlass = holeTrim = step( 0.0, p.y );
  }
  if ( abs( type - ${n(STYLE.dormer)} ) < 0.5 ) {
    holeAt = p - size * vec2( 0.5, 0.62 );
    holeSize = vec2( 0.6, size.y * 0.26 );
    bars.x = 0.0;
    holeGlass = holeTrim = step( 1.5, size.x );
  }
  if ( abs( type - ${n(STYLE.awning)} ) < 0.5 ) s.colour = mix( s.colour, vec3( 0.78, 0.76, 0.7 ), span( fract( p.x / 0.5 ) * 0.5, 0.0, 0.25, w.x ) * step( 0.4, fract( option.w * 0.37 ) ) );

  float hours = clamp( 1.0 - smoothstep( lamps.y, lamps.y + 0.1, uEvening ) + smoothstep( lamps.z, lamps.z + 0.1, uEvening ), 0.0, 1.0 );
  s.colour = mix( s.colour, bandColour.rgb, bandColour.a * span( band.z, band.x, band.y, w.y ) );
  s.colour = mix( s.colour, panelColour.rgb, panelColour.a * rect( panelAt, panel.xy, panel.zw, w ) );
  // Most of a wall lies outside the window with its frame and sill.
  vec2 away = abs( holeAt ) - holeSize - w * 0.5;
  if ( holeGlass + holeTrim > 0.001 && away.x < 0.12 && away.y < 0.28 ) opening( s, hours );
  // Shops are bright inside by day also. After closing, some leave a small light on.
  s.light += extra * mix( uLamps * step( 0.6, fract( r.y * 7.0 ) ) * 0.35, 0.35 + 0.65 * smoothstep( 0.1, 0.5, uLamps ), hours );
  s.colour = mix( s.colour, veil.rgb, veil.a );
  float shine = 1.0 - veil.a;
  if ( plain ) s.light *= holeGlass > 0.5 ? shine : 1.0;

  if ( ! isRoof ) {
    // Gutter board under a pitched roof, and dirt near the ground.
    float gutter = kind < ${n(STYLE.trim)} - 0.5 && ! ( ${flag('corner')} ) ? marks.w : 0.0;
    s.colour *= 1.0 - 0.3 * gutter * smoothstep( eaves - 0.7, eaves - 0.1, p.y );
    s.colour = mix( s.colour, vec3( 0.6, 0.59, 0.56 ), gutter * span( p.y, eaves - 0.17, eaves + 0.1, w.y ) );
    s.colour *= ( 0.72 + 0.28 * smoothstep( - 0.1, 0.9, p.y + noiseC.r * 0.4 ) ) * ( 1.0 - 0.16 * uWet );
    // Light of the street lamps on the wall.
    s.light += s.colour * LAMP_LIGHT * option.y / 255.0 * uLamps * 0.85 * exp( - max( p.y - 1.0, 0.0 ) * 0.2 );
  }
  float level2 = smoothstep( 0.45, 0.8, vFaceNormal.y ) * smoothstep( 0.0, 0.5, uSnow + noiseB.r * 0.5 - 0.35 ) * step( 0.001, uSnow );
  s.colour = mix( s.colour, vec3( 0.86, 0.89, 0.93 ), level2 );

  // Dry brick reflects nothing.
  if ( s.gloss * shine <= 0.0 ) return;
  // Reflection of the sky and the sun. Above 1 the surface is window glass: 2 = dark room, 1 = bright room.
  vec3 view = normalize( vWorld - cameraPosition );
  vec3 mirror = reflect( view, vFaceNormal );
  float k = 1.0 - clamp( - dot( view, vFaceNormal ), 0.0, 1.0 );
  float glassy = smoothstep( 0.6, 1.0, s.gloss );
  float up = clamp( mirror.y, 0.0, 1.0 );
  // Houses on the other side of the street hide the low sky.
  vec3 sky = mix( uSkyLow, uSkyHigh, mix( up, smoothstep( 0.0, 0.5, up ), glassy ) ) * mix( 1.0, 0.35 + 0.65 * smoothstep( - 0.02, 0.2, mirror.y ), glassy );
  float fresnel = 0.1 + 0.85 * k * k * k * k;
  float sun = pow( max( dot( mirror, uKeyDir ), 0.0 ), mix( 60.0, 900.0, glassy ) );
  s.light += ( sky * fresnel + uKeyColour * sun * mix( 1.2, 26.0 * uDaylight, glassy ) ) * mix( s.gloss, 0.4 + 0.6 * clamp( s.gloss - 1.0, 0.0, 1.0 ), glassy ) * shine;
}
`;
