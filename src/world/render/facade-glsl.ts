/**
 * Facade shader code. It draws bricks, windows, doors, shop fronts and roof tiles from the wall coordinates.
 * Every shape is filtered with the exact share of the pixel that it covers, so nothing flickers in the distance.
 */
import { STYLE, WALL } from '../build/facade';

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
float rect( vec2 p, vec2 a, vec2 b, vec2 w ) { return span( p.x, a.x, b.x, w.x ) * span( p.y, a.y, b.y, w.y ); }

const vec3 LAMP_LIGHT = vec3( 1.0, 0.64, 0.32 );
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

/** Is the lamp of this room on? r holds three random numbers of the room. */
float roomLight( vec3 r, float share ) {
  if ( r.z > share ) return 0.0;
  float on = smoothstep( r.x * 0.82, r.x * 0.82 + 0.1, uLamps );
  // People go to bed between about 21:30 and 02:30. A few lamps stay on all night.
  float bed = 9.4 + r.y * r.y * 5.2 + step( 0.965, fract( r.x * 57.0 ) ) * 9.0;
  float evening = 1.0 - smoothstep( bed, bed + 0.12, uEvening );
  float wake = 17.9 + fract( r.y * 13.0 ) * 2.4;
  float morning = smoothstep( wake, wake + 0.1, uEvening ) * step( fract( r.x * 31.0 ), 0.6 );
  return on * max( evening, morning );
}

vec3 roomColour( float r ) {
  return r < 0.62 ? vec3( 1.0, 0.62, 0.3 ) : r < 0.86 ? vec3( 1.0, 0.79, 0.53 ) : r < 0.96 ? vec3( 0.8, 0.88, 1.0 ) : vec3( 0.45, 0.62, 1.0 );
}

/** Brick courses or another finish on the plain wall. */
void wallFinish( inout Surface s, vec2 p, vec2 w, float finish, float seed ) {
  float stain = texture2D( uNoise, vec2( vWorld.x + vWorld.z, vWorld.y * 0.6 ) * 0.021 ).r;
  s.colour *= 0.86 + 0.26 * stain;
  if ( finish < 0.5 ) {
    float near = 1.0 - smoothstep( 0.03, 0.09, w.y );
    if ( near > 0.0 ) {
      vec2 b = vec2( p.x / 0.225, p.y / 0.075 );
      b.x += 0.5 * mod( floor( b.y ), 2.0 );
      vec2 cell = floor( b );
      vec2 f = b - cell;
      vec2 bw = w / vec2( 0.225, 0.075 );
      float joint = 1.0 - span( f.x, 0.045, 0.955, bw.x ) * span( f.y, 0.13, 0.87, bw.y );
      vec3 tone = s.colour * ( 0.82 + 0.36 * hash21( cell + seed ) );
      s.colour = mix( s.colour, mix( tone, vec3( 0.56, 0.52, 0.46 ), joint * 0.6 ), near );
    }
  } else if ( finish < 1.5 ) {
    // Render: rain marks and a fine grain.
    float run = texture2D( uNoise, vec2( p.x * 0.23 + seed, p.y * 0.02 ) ).g;
    s.colour *= 0.93 + 0.1 * run;
  } else if ( finish < 2.5 ) {
    float near = 1.0 - smoothstep( 0.12, 0.35, w.y );
    vec2 b = vec2( p.x / 0.62, p.y / 0.31 );
    b.x += 0.5 * mod( floor( b.y ), 2.0 );
    vec2 cell = floor( b );
    vec2 bw = w / vec2( 0.62, 0.31 );
    vec2 f = b - cell;
    float joint = 1.0 - span( f.x, 0.02, 0.98, bw.x ) * span( f.y, 0.04, 0.96, bw.y );
    s.colour *= mix( 1.0, ( 0.88 + 0.2 * hash21( cell + seed ) ) * ( 1.0 - 0.3 * joint ), near );
  } else if ( finish < 3.5 ) {
    float near = 1.0 - smoothstep( 0.1, 0.24, w.x );
    float rib = fract( p.x / 0.33 );
    s.colour *= mix( 1.0, 0.88 + 0.2 * smoothstep( 0.0, 0.25, rib ) * ( 1.0 - smoothstep( 0.6, 0.85, rib ) ), near );
    s.gloss = 0.1;
  } else if ( finish > 4.5 && finish < 5.5 ) {
    float near = 1.0 - smoothstep( 0.05, 0.14, w.y );
    float b = fract( p.y / 0.17 );
    s.colour *= mix( 1.0, 0.82 + 0.22 * smoothstep( 0.0, 0.2, b ), near ) * ( 0.94 + 0.12 * hash11( floor( p.y / 0.17 ) + seed ) );
  }
}

/** Glass with a room behind it. q is the position in the pane from 0 to 1. */
void glass( inout Surface s, float cover, vec2 q, vec3 room, float lit, float curtains, float size ) {
  vec3 behind = vec3( 0.022, 0.026, 0.032 );
  // Curtains, blinds and net curtains give each window its own face.
  float open = 0.1 + 0.34 * room.x;
  float side = abs( q.x - 0.5 ) * 2.0;
  float drape = curtains * step( 0.28, room.y ) * smoothstep( 1.0 - open - 0.06, 1.0 - open, side );
  float blind = curtains * step( 0.8, room.z ) * step( 0.45 + room.x * 0.4, q.y );
  float net = curtains * step( 0.6, fract( room.x * 9.0 ) ) * step( q.y, 0.52 );
  vec3 cloth = mix( vec3( 0.52, 0.49, 0.44 ), vec3( 0.5, 0.4, 0.36 ) * ( 0.5 + hash33( room * 91.0 ) ), 0.5 );
  float covered = clamp( drape + blind, 0.0, 1.0 );
  behind = mix( behind, cloth * 0.55, covered );
  behind = mix( behind, vec3( 0.42 ), net * 0.45 );
  // The reveal throws a shadow on the top of the pane.
  behind *= 0.65 + 0.35 * smoothstep( 1.0, 1.0 - 0.18 / max( size, 0.3 ), q.y );
  s.colour = mix( s.colour, behind, cover );
  vec3 view = normalize( vWorld - cameraPosition );
  vec3 r = reflect( view, vFaceNormal );
  float fresnel = 0.05 + 0.75 * pow( 1.0 - clamp( - dot( view, vFaceNormal ), 0.0, 1.0 ), 4.0 );
  vec3 sky = mix( uSkyLow, uSkyHigh, smoothstep( 0.0, 0.5, r.y ) );
  // Houses on the other side of the street hide the low sky.
  sky *= 0.35 + 0.65 * smoothstep( - 0.02, 0.2, r.y );
  vec3 shine = sky * ( fresnel + 0.055 );
  shine += uKeyColour * pow( max( dot( r, uKeyDir ), 0.0 ), 900.0 ) * 26.0 * uDaylight;
  vec3 lamp = roomColour( fract( room.x * 7.0 + room.y ) ) * ( 0.55 + 1.15 * room.y );
  // Light falls off towards the edges of the room and shines weakly through cloth.
  lamp *= mix( 1.0, 0.42, covered ) * ( 0.62 + 0.5 * q.y ) * ( 1.0 - 0.25 * net );
  s.light = mix( s.light, shine * ( 1.0 - 0.6 * lit ) + lamp * lit * 1.25, cover );
}

/** Window with frame, sill and glazing bars. c is the middle, h the half size. */
void window( inout Surface s, vec2 p, vec2 c, vec2 h, vec2 w, vec3 frame, float bars, vec3 room, float lit, float curtains ) {
  vec2 q = p - c;
  if ( abs( q.x ) > h.x + 0.3 + w.x || abs( q.y ) > h.y + 0.4 + w.y ) return;
  float sill = rect( q, vec2( - h.x - 0.12, - h.y - 0.17 ), vec2( h.x + 0.12, - h.y - 0.05 ), w );
  float under = rect( q, vec2( - h.x - 0.1, - h.y - 0.27 ), vec2( h.x + 0.1, - h.y - 0.17 ), w );
  float lintel = rect( q, vec2( - h.x - 0.1, h.y + 0.05 ), vec2( h.x + 0.1, h.y + 0.22 ), w );
  s.colour *= 1.0 - 0.28 * under;
  s.colour = mix( s.colour, vec3( 0.66, 0.63, 0.57 ), sill * 0.9 );
  s.colour = mix( s.colour, s.colour * 0.78 + 0.1, lintel * 0.7 );
  float outer = rect( q, - h - 0.05, h + 0.05, w );
  float pane = rect( q, - h + 0.03, h - 0.03, w );
  s.colour = mix( s.colour, frame, outer );
  float mullion = bars > 0.5 ? span( q.x, - 0.035, 0.035, w.x ) : 0.0;
  if ( bars > 2.5 ) mullion = max( span( q.x, - h.x / 3.0 - 0.03, - h.x / 3.0 + 0.03, w.x ), span( q.x, h.x / 3.0 - 0.03, h.x / 3.0 + 0.03, w.x ) );
  float transom = bars > 1.5 ? span( q.y, h.y * 0.3 - 0.03, h.y * 0.3 + 0.03, w.y ) : 0.0;
  pane *= 1.0 - clamp( mullion + transom, 0.0, 1.0 );
  glass( s, pane, clamp( q / h * 0.5 + 0.5, 0.0, 1.0 ), room, lit, curtains, h.y * 2.0 );
}

vec3 doorColour( float r ) {
  return r < 0.2 ? vec3( 0.05, 0.09, 0.16 ) : r < 0.36 ? vec3( 0.3, 0.035, 0.03 ) : r < 0.5 ? vec3( 0.03, 0.12, 0.08 ) : r < 0.66 ? vec3( 0.62, 0.62, 0.6 )
    : r < 0.8 ? vec3( 0.04, 0.045, 0.05 ) : r < 0.92 ? vec3( 0.2, 0.1, 0.05 ) : vec3( 0.12, 0.3, 0.42 );
}

void door( inout Surface s, vec2 p, float x, vec2 w, float r, vec3 frame, float lit ) {
  vec2 q = p - vec2( x, 0.0 );
  if ( abs( q.x ) > 0.8 + w.x || p.y > 2.8 + w.y ) return;
  s.colour = mix( s.colour, frame, rect( q, vec2( - 0.54, - 0.2 ), vec2( 0.54, 2.58 ), w ) );
  vec3 c = doorColour( r );
  float leaf = rect( q, vec2( - 0.45, 0.06 ), vec2( 0.45, 2.08 ), w );
  float panels = rect( vec2( abs( q.x ) - 0.21, abs( q.y - 1.05 ) - 0.48 ), vec2( - 0.14, - 0.34 ), vec2( 0.14, 0.34 ), w );
  s.colour = mix( s.colour, c * ( 1.0 - 0.32 * panels ), leaf );
  s.colour = mix( s.colour, vec3( 0.55, 0.45, 0.2 ), rect( q, vec2( - 0.13, 0.98 ), vec2( 0.13, 1.04 ), w ) );
  s.colour = mix( s.colour, vec3( 0.5, 0.48, 0.44 ), rect( q, vec2( - 0.6, - 0.3 ), vec2( 0.6, 0.06 ), w ) );
  glass( s, rect( q, vec2( - 0.43, 2.15 ), vec2( 0.43, 2.48 ), w ), vec2( 0.5 ), vec3( r, 0.2, 0.3 ), lit, 0.0, 0.4 );
}

void house( inout Surface s, vec2 p, vec2 size, vec2 w, vec4 style, vec4 option, float eaves ) {
  float units = style.z;
  if ( units < 0.5 || p.y > eaves ) return;
  float uw = size.x / units;
  float unit = min( floor( p.x / uw ), units - 1.0 );
  float x = p.x - unit * uw;
  float fh = eaves / style.w;
  float level = floor( p.y / fh );
  float y = p.y - level * fh;
  vec3 r = hash33( vec3( style.y + unit * 17.0, option.w, 5.0 ) );
  bool front = ${flag('front')};
  bool rear = ${flag('rear')};
  // Some houses of a row are painted. The join is sharp, as in the real streets.
  if ( units > 1.5 && r.x > 0.72 ) s.colour = mix( vec3( 0.72, 0.68, 0.58 ), vec3( 0.55, 0.62, 0.64 ), step( 0.88, r.x ) ) * ( 0.86 + 0.2 * r.y );
  vec3 frame = r.z < 0.78 ? vec3( 0.74, 0.74, 0.71 ) : r.z < 0.9 ? vec3( 0.12, 0.13, 0.14 ) : vec3( 0.3, 0.19, 0.11 );
  float bars = r.y < 0.5 ? 1.0 : 2.0;
  if ( mod( unit + mod( style.y, 2.0 ), 2.0 ) > 0.5 ) x = uw - x;
  vec2 q = vec2( x, y );
  vec3 roomA = hash33( vec3( style.y + unit * 31.0, option.w + level * 7.0, 1.0 ) );
  vec3 roomB = hash33( vec3( style.y + unit * 31.0, option.w + level * 7.0, 2.0 ) );
  float top = min( fh - 0.35, 2.32 );
  float sill = level < 0.5 ? 0.82 : 0.78;
  float hy = max( 0.35, ( top - sill ) * 0.5 );
  float cy = ( top + sill ) * 0.5;
  if ( front ) {
    if ( uw > 7.6 ) {
      // Wide house: the door is in the middle and the windows are on both sides.
      float m = x - uw * 0.5;
      vec2 f = vec2( abs( m ), y );
      vec3 room = m < 0.0 ? roomA : roomB;
      if ( level < 0.5 ) door( s, vec2( m + 5.0, y ), 5.0, w, r.y, frame, roomLight( roomB.zxy, 0.5 ) );
      window( s, f, vec2( uw * 0.31, cy ), vec2( min( 1.05, uw * 0.13 ), hy ), w, frame, bars, room, roomLight( room, 0.62 ), 1.0 );
      if ( level > 0.5 ) window( s, vec2( m, y ), vec2( 0.0, cy + 0.08 ), vec2( 0.45, hy - 0.08 ), w, frame, 0.0, roomB.yzx, roomLight( roomB.yzx, 0.4 ), 0.6 );
      return;
    }
    if ( uw < 3.5 ) {
      window( s, q, vec2( uw * 0.5, cy ), vec2( min( 0.62, uw * 0.5 - 0.45 ), hy ), w, frame, 1.0, roomA, roomLight( roomA, 0.6 ), 1.0 );
      return;
    }
    float free = uw - 1.55 - 0.3;
    vec2 main = vec2( 1.55 + free * 0.5, cy );
    vec2 h = vec2( min( 1.9, free - 0.3 ) * 0.5, hy );
    if ( level < 0.5 ) {
      door( s, q, 0.92, w, r.y, frame, roomLight( roomB.zxy, 0.5 ) );
      window( s, q, main, h, w, frame, h.x > 0.7 ? 3.0 : bars, roomA, roomLight( roomA, 0.66 ), 1.0 );
    } else {
      window( s, q, vec2( 0.95, cy + 0.05 ), vec2( 0.42, hy - 0.05 ), w, frame, 0.0, roomB, roomLight( roomB, 0.42 ), 1.0 );
      window( s, q, main, vec2( min( h.x, 0.86 ), hy ), w, frame, bars, roomA, roomLight( roomA, 0.6 ), 1.0 );
    }
    return;
  }
  if ( rear ) {
    if ( level < 0.5 && uw > 3.4 ) {
      door( s, q, 0.95, w, fract( r.y * 7.0 ), frame, 0.0 );
      window( s, q, vec2( uw * 0.64, cy + 0.12 ), vec2( min( 0.8, uw * 0.2 ), hy - 0.12 ), w, frame, 1.0, roomA, roomLight( roomA, 0.66 ), 0.4 );
    } else {
      window( s, q, vec2( uw * 0.5 + min( 0.7, uw * 0.18 ), cy ), vec2( min( 0.65, uw * 0.2 ), hy ), w, frame, 1.0, roomA, roomLight( roomA, 0.55 ), 1.0 );
      if ( uw > 3.6 ) window( s, q, vec2( uw * 0.2 + 0.1, cy + 0.22 ), vec2( 0.32, hy - 0.22 ), w, frame, 0.0, roomB, roomLight( roomB, 0.35 ), 0.2 );
      s.colour = mix( s.colour, vec3( 0.1 ), rect( q, vec2( uw - 0.32, - 1.0 ), vec2( uw - 0.22, 9.0 ), w ) * 0.7 );
    }
    return;
  }
  // Side wall: one small window on some floors.
  if ( uw > 3.0 && roomA.x > 0.52 ) window( s, q, vec2( uw * ( 0.35 + 0.3 * r.x ), cy + 0.15 ), vec2( 0.4, hy - 0.15 ), w, frame, 0.0, roomB, roomLight( roomB, 0.35 ), 0.5 );
}

void shop( inout Surface s, vec2 p, vec2 size, vec2 w, vec4 style, vec4 option, float eaves ) {
  float units = style.z;
  if ( units < 0.5 || p.y > eaves ) return;
  float uw = size.x / units;
  float unit = min( floor( p.x / uw ), units - 1.0 );
  float x = p.x - unit * uw;
  float ground = style.w < 1.5 ? eaves : min( 3.7, eaves / style.w * 1.25 );
  vec3 r = hash33( vec3( style.y + unit * 13.0, option.w, 9.0 ) );
  bool front = ${flag('shopfront')};
  if ( p.y >= ground ) {
    float fh = ( eaves - ground ) / max( style.w - 1.0, 1.0 );
    float level = floor( ( p.y - ground ) / fh );
    float y = p.y - ground - level * fh;
    float half2 = uw * 0.5;
    float col = floor( x / half2 );
    vec3 room = hash33( vec3( style.y + unit * 31.0 + col * 3.0, option.w + level * 7.0, 3.0 ) );
    vec3 frame = r.z < 0.75 ? vec3( 0.72, 0.72, 0.69 ) : vec3( 0.1 );
    window( s, vec2( x - col * half2, y ), vec2( half2 * 0.5, fh * 0.52 ), vec2( min( 0.62, half2 * 0.3 ), min( 0.85, fh * 0.29 ) ), w, frame, 2.0, room, roomLight( room, 0.5 ), 1.0 );
    s.colour = mix( s.colour, vec3( 0.58, 0.55, 0.5 ), span( p.y, ground, ground + 0.16, w.y ) * 0.8 );
    return;
  }
  if ( ! front ) {
    if ( units > 0.5 && r.x > 0.5 ) window( s, vec2( x, p.y ), vec2( uw * 0.5, 1.75 ), vec2( min( 0.7, uw * 0.25 ), 0.5 ), w, vec3( 0.5 ), 1.0, r, roomLight( r, 0.4 ), 0.2 );
    return;
  }
  // Shop front: fascia with a blank sign, stall riser, big panes and a door.
  vec3 paint = r.x < 0.2 ? vec3( 0.03, 0.05, 0.09 ) : r.x < 0.36 ? vec3( 0.26, 0.03, 0.03 ) : r.x < 0.5 ? vec3( 0.03, 0.12, 0.08 ) : r.x < 0.64 ? vec3( 0.55, 0.52, 0.45 )
    : r.x < 0.76 ? vec3( 0.05, 0.2, 0.28 ) : r.x < 0.88 ? vec3( 0.42, 0.24, 0.06 ) : vec3( 0.2, 0.05, 0.17 );
  float glassTop = ground - 1.02;
  // Opening hours: shops close from 17:30, food places and pubs run to about 23:00.
  float close = r.z < 0.6 ? 5.4 + r.y * 1.4 : 9.0 + r.y * 2.8;
  float open = ( 1.0 - smoothstep( close, close + 0.08, uEvening ) ) + smoothstep( 20.0 + r.y, 20.1 + r.y, uEvening );
  float lit = open * ( 0.35 + 0.65 * smoothstep( 0.1, 0.5, uLamps ) ) + ( 1.0 - open ) * uLamps * step( 0.6, fract( r.y * 7.0 ) ) * 0.35;
  s.colour = mix( s.colour, paint, rect( vec2( x, p.y ), vec2( 0.0 ), vec2( uw, ground - 0.05 ), w ) );
  float sign = rect( vec2( x, p.y ), vec2( 0.16, ground - 0.86 ), vec2( uw - 0.16, ground - 0.22 ), w );
  vec3 board = mix( paint * 1.5 + 0.03, vec3( 0.7, 0.67, 0.6 ), step( 0.72, r.y ) );
  s.colour = mix( s.colour, board, sign );
  // Spots over the sign.
  float spot = exp( - pow( ( fract( x / 1.3 ) - 0.5 ) * 2.4, 2.0 ) ) * smoothstep( ground - 1.0, ground - 0.2, p.y );
  s.light += sign * board * spot * LAMP_LIGHT * uLamps * open * 1.6;
  s.colour = mix( s.colour, vec3( 0.5, 0.48, 0.44 ), span( p.y, ground - 0.14, ground, w.y ) );
  float doorX = r.y < 0.5 ? 0.75 : uw - 0.75;
  float panes = max( 1.0, floor( ( uw - 1.5 ) / 1.5 ) );
  float px = r.y < 0.5 ? x - 1.38 : x - 0.18;
  float pw = ( uw - 1.56 ) / panes;
  float inPane = rect( vec2( mod( px, pw ), p.y ), vec2( 0.05, 0.52 ), vec2( pw - 0.05, glassTop ), w ) * step( 0.0, px ) * step( px, pw * panes );
  float doorPane = rect( vec2( x, p.y ), vec2( doorX - 0.42, 0.14 ), vec2( doorX + 0.42, min( 2.25, glassTop ) ), w );
  float cover = max( inPane, doorPane );
  if ( cover > 0.0 ) {
    // A bright room with shelves and a back wall, moved by the view angle for depth.
    vec3 view = normalize( vWorld - cameraPosition );
    vec3 side = normalize( vec3( - vFaceNormal.z, 0.0, vFaceNormal.x ) );
    float deep = 2.6 / max( 0.2, - dot( view, vFaceNormal ) );
    vec2 back = vec2( x + dot( view, side ) * deep, p.y + view.y * deep );
    float shelf = 0.45 + 0.55 * step( 0.18, fract( back.y / 0.45 ) ) * hash21( vec2( floor( back.x / 0.35 ), floor( back.y / 0.45 ) ) + style.y );
    vec3 goods = mix( vec3( 0.8, 0.72, 0.6 ), hash33( vec3( floor( back.x / 0.35 ), floor( back.y / 0.45 ), style.y ) ), 0.45 ) * shelf;
    goods = back.y < 0.0 ? vec3( 0.25, 0.22, 0.2 ) : goods;
    goods = mix( vec3( 0.5, 0.45, 0.4 ), goods, 1.0 - smoothstep( 0.1, 0.4, w.x ) );
    s.colour = mix( s.colour, goods * 0.16, cover );
    Surface t = s;
    glass( t, 1.0, vec2( 0.5, 0.4 ), vec3( 0.3, 0.1, 0.1 ), 0.0, 0.0, 2.0 );
    vec3 lamp = r.z < 0.8 ? vec3( 1.0, 0.82, 0.6 ) : vec3( 0.86, 0.93, 1.0 );
    s.light = mix( s.light, t.light + goods * lamp * lit * mix( 0.9, 1.5, uLamps ), cover );
  }
  s.colour = mix( s.colour, vec3( 0.42, 0.4, 0.38 ), rect( vec2( x, p.y ), vec2( 0.0 ), vec2( 0.13, ground ), w ) + rect( vec2( x, p.y ), vec2( uw - 0.13, 0.0 ), vec2( uw, ground ), w ) );
}

void flats( inout Surface s, vec2 p, vec2 size, vec2 w, vec4 style, vec4 option, float eaves, bool tower ) {
  float units = style.z;
  float fh = eaves / style.w;
  // Floor bands of concrete.
  float level = floor( p.y / fh );
  float y = p.y - level * fh;
  if ( tower ) s.colour = mix( s.colour, vec3( 0.56, 0.55, 0.52 ), span( y, fh - 0.3, fh, w.y ) * 0.75 );
  if ( units < 0.5 || p.y > eaves ) return;
  float uw = size.x / units;
  float col = min( floor( p.x / uw ), units - 1.0 );
  float x = p.x - col * uw;
  vec3 room = hash33( vec3( style.y + col * 7.0, option.w + level * 3.0, 4.0 ) );
  vec3 frame = option.w < 170.0 ? vec3( 0.74 ) : vec3( 0.16, 0.17, 0.18 );
  bool balcony = mod( col + style.y, 3.0 ) > 0.5 && mod( col + style.y, 3.0 ) < 1.5 && units > 1.5;
  if ( level < 0.5 && ${flag('front')} && abs( col - floor( units * 0.5 ) ) < 0.5 ) {
    // Entrance with a small canopy.
    s.colour = mix( s.colour, vec3( 0.42, 0.42, 0.4 ), rect( vec2( x, y ), vec2( 0.3, 0.0 ), vec2( uw - 0.3, 2.62 ), w ) );
    glass( s, rect( vec2( x, y ), vec2( 0.5, 0.05 ), vec2( uw - 0.5, 2.2 ), w ), vec2( 0.5 ), vec3( 0.2, 0.7, 0.1 ), uLamps, 0.0, 2.0 );
    s.light += vec3( 1.0, 0.85, 0.6 ) * uLamps * rect( vec2( x, y ), vec2( 0.4, 2.28 ), vec2( uw - 0.4, 2.36 ), w );
    return;
  }
  if ( balcony && level > 0.5 ) {
    s.colour *= mix( 1.0, 0.74, rect( vec2( x, y ), vec2( 0.08, 0.0 ), vec2( uw - 0.08, fh - 0.16 ), w ) );
    window( s, vec2( x, y ), vec2( uw * 0.5, 1.1 ), vec2( uw * 0.33, 1.04 ), w, frame, 1.0, room, roomLight( room, 0.6 ), 1.0 );
    vec3 panel = option.w < 90.0 ? vec3( 0.36, 0.45, 0.5 ) : vec3( 0.6, 0.6, 0.57 );
    s.colour = mix( s.colour, panel, rect( vec2( x, y ), vec2( 0.06, 0.0 ), vec2( uw - 0.06, 0.95 ), w ) * 0.92 );
    s.light *= 1.0 - rect( vec2( x, y ), vec2( 0.06, 0.0 ), vec2( uw - 0.06, 0.95 ), w ) * 0.92;
    return;
  }
  float hw = tower ? uw * 0.36 : uw * 0.29;
  if ( tower || option.w > 190.0 ) {
    // Coloured panel below the window.
    vec3 panel = mod( style.y, 4.0 ) < 1.0 ? vec3( 0.22, 0.36, 0.44 ) : mod( style.y, 4.0 ) < 2.0 ? vec3( 0.5, 0.5, 0.47 ) : s.colour * 0.7;
    s.colour = mix( s.colour, panel, rect( vec2( x, y ), vec2( uw * 0.5 - hw - 0.05, 0.1 ), vec2( uw * 0.5 + hw + 0.05, 0.85 ), w ) );
  }
  window( s, vec2( x, y ), vec2( uw * 0.5, 1.55 ), vec2( hw, 0.62 ), w, frame, 1.0, room, roomLight( room, 0.6 ), 1.0 );
}

void office( inout Surface s, vec2 p, vec2 size, vec2 w, vec4 style, vec4 option, float eaves ) {
  if ( style.z < 0.5 || p.y > eaves ) return;
  float uw = size.x / style.z;
  float fh = eaves / style.w;
  float col = floor( p.x / uw );
  float level = floor( p.y / fh );
  vec2 q = vec2( p.x - col * uw, p.y - level * fh );
  float low = level < 0.5 && ${flag('front')} ? 0.1 : 0.85;
  float bay = floor( col / 4.0 );
  vec3 room = hash33( vec3( style.y + bay * 5.0, option.w + level * 3.0, 6.0 ) );
  s.colour = mix( s.colour * 0.8, s.colour, span( q.y, 0.0, low, w.y ) );
  // Offices empty from about 17:30. Cleaners and late workers keep some floors bright.
  float out2 = 5.3 + room.x * 3.4 + step( 0.93, room.y ) * 7.0;
  float lit = smoothstep( 0.05 + room.y * 0.3, 0.2 + room.y * 0.3, uLamps ) * ( 1.0 - smoothstep( out2, out2 + 0.1, uEvening ) + smoothstep( 19.0 + room.x, 19.1 + room.x, uEvening ) );
  float pane = rect( q, vec2( 0.05, low ), vec2( uw - 0.05, fh - 0.42 ), w );
  Surface t = s;
  glass( t, 1.0, vec2( 0.5, ( q.y - low ) / ( fh - low - 0.4 ) ), vec3( 0.95, 0.1 + 0.5 * room.y, 0.1 ), lit * step( room.z, 0.75 ), 0.0, 2.0 );
  // Blinds at different heights.
  float blind = step( 1.0 - 0.5 * hash21( vec2( col, level ) + style.y ), ( q.y - low ) / ( fh - low - 0.4 ) );
  t.colour = mix( t.colour, vec3( 0.36 ), blind * 0.6 );
  s.colour = mix( s.colour, t.colour, pane );
  s.light = mix( s.light, t.light, pane );
}

void industrial( inout Surface s, vec2 p, vec2 size, vec2 w, vec4 style, vec4 option, float eaves ) {
  s.colour = mix( s.colour, vec3( 0.36, 0.2, 0.15 ) * ( 0.9 + 0.2 * hash21( floor( p / vec2( 0.225, 0.075 ) ) ) ), span( p.y, - 2.0, min( 1.6, eaves * 0.3 ), w.y ) );
  if ( style.z < 0.5 || p.y > eaves ) return;
  float uw = size.x / style.z;
  float col = min( floor( p.x / uw ), style.z - 1.0 );
  vec3 r = hash33( vec3( style.y + col * 7.0, option.w, 8.0 ) );
  vec2 q = vec2( p.x - ( col + 0.5 ) * uw, p.y );
  if ( ${flag('front')} && r.x < 0.55 && eaves > 4.4 && uw > 5.0 ) {
    float d = rect( q, vec2( - 1.9, 0.0 ), vec2( 1.9, min( 4.2, eaves - 0.7 ) ), w );
    float slat = 1.0 - 0.2 * step( 0.78, fract( p.y / 0.32 ) ) * ( 1.0 - smoothstep( 0.1, 0.3, w.y ) );
    s.colour = mix( s.colour, mix( vec3( 0.4, 0.42, 0.44 ), doorColour( r.y ) * 1.4 + 0.05, step( 0.5, r.z ) ) * slat, d );
    s.light += vec3( 1.0, 0.8, 0.5 ) * uLamps * exp( - length( ( q - vec2( 0.0, min( 4.8, eaves - 0.3 ) ) ) * vec2( 0.6, 0.9 ) ) * 1.3 ) * 0.7 * s.colour;
  } else if ( r.y < 0.4 ) {
    window( s, q, vec2( 0.0, eaves * 0.72 ), vec2( uw * 0.3, 0.45 ), w, vec3( 0.5 ), 3.0, r, uLamps * step( r.z, 0.3 ), 0.0 );
  }
}

void church( inout Surface s, vec2 p, vec2 size, vec2 w, vec4 style, vec4 option, float eaves ) {
  if ( style.z < 0.5 || p.y > eaves || eaves < 3.0 ) return;
  float uw = size.x / style.z;
  float col = floor( p.x / uw );
  vec2 q = vec2( abs( p.x - ( col + 0.5 ) * uw ), p.y );
  float hw = min( 0.62, uw * 0.22 );
  float base = min( 1.9, eaves * 0.25 );
  float spring = eaves * 0.66;
  // A pointed arch: two circles that cross above the window.
  float arch = q.y < spring ? hw - q.x : hw * 2.0 - length( vec2( q.x + hw, q.y - spring ) );
  float wide = max( w.x, w.y );
  float body = smoothstep( - wide, wide, arch + 0.18 ) * step( base - 0.2, q.y );
  float pane = smoothstep( - wide, wide, arch ) * smoothstep( base - w.y, base + w.y, q.y );
  s.colour = mix( s.colour, vec3( 0.6, 0.56, 0.48 ), body );
  vec3 bits = hash33( vec3( floor( p * vec2( 7.0, 5.0 ) ), style.y ) );
  vec3 stained = mix( vec3( 0.05, 0.06, 0.09 ), bits * vec3( 0.2, 0.13, 0.22 ), ( 1.0 - smoothstep( 0.05, 0.2, wide ) ) * 0.8 );
  Surface t = s;
  glass( t, 1.0, vec2( 0.5 ), vec3( 0.5, 0.1, 0.1 ), 0.0, 0.0, 3.0 );
  s.colour = mix( s.colour, stained, pane );
  s.light = mix( s.light, t.light * 0.5 + stained * vec3( 5.0, 3.2, 1.6 ) * uLamps * ( 1.0 - smoothstep( 9.0, 9.2, uEvening ) ), pane );
  // Buttresses between the bays.
  float edge = uw * 0.5 - q.x;
  s.colour *= 1.0 - 0.22 * span( edge, 0.3, 0.42, w.x );
}

void civic( inout Surface s, vec2 p, vec2 size, vec2 w, vec4 style, vec4 option, float eaves ) {
  float fh = eaves / style.w;
  float level = floor( p.y / fh );
  float y = p.y - level * fh;
  s.colour = mix( s.colour, vec3( 0.6, 0.57, 0.51 ), span( y, fh - 0.18, fh, w.y ) * step( p.y, eaves ) * 0.6 );
  if ( style.z < 0.5 || p.y > eaves ) return;
  float uw = size.x / style.z;
  float col = min( floor( p.x / uw ), style.z - 1.0 );
  float x = p.x - col * uw;
  vec3 room = hash33( vec3( style.y + col * 7.0, option.w + level * 3.0, 4.0 ) );
  vec3 frame = option.w < 200.0 ? vec3( 0.72, 0.72, 0.69 ) : vec3( 0.14, 0.2, 0.26 );
  if ( level < 0.5 && ${flag('front')} && abs( col - floor( style.z * 0.5 ) ) < 0.5 ) {
    s.colour = mix( s.colour, vec3( 0.58, 0.55, 0.5 ), rect( vec2( x, y ), vec2( 0.2, 0.0 ), vec2( uw - 0.2, 2.9 ), w ) );
    glass( s, rect( vec2( x, y ), vec2( 0.45, 0.06 ), vec2( uw - 0.45, 2.5 ), w ), vec2( 0.5 ), vec3( 0.2, 0.7, 0.1 ), uLamps, 0.0, 2.0 );
    return;
  }
  float late = 6.0 + room.x * 3.0 + step( 0.86, room.y ) * 9.0;
  float lit = smoothstep( room.y * 0.4, room.y * 0.4 + 0.15, uLamps ) * step( room.z, 0.7 ) * ( 1.0 - smoothstep( late, late + 0.1, uEvening ) + smoothstep( 19.4 + room.x, 19.5 + room.x, uEvening ) );
  window( s, vec2( x, y ), vec2( uw * 0.5, 0.85 + fh * 0.29 ), vec2( uw * 0.34, fh * 0.28 ), w, frame, 3.0, room, lit, 0.25 );
}

void garage( inout Surface s, vec2 p, vec2 size, vec2 w, vec4 style, vec4 option, float eaves ) {
  if ( style.z < 0.5 || p.y > eaves || !( ${flag('front')} ) ) return;
  float uw = size.x / style.z;
  float col = min( floor( p.x / uw ), style.z - 1.0 );
  vec2 q = vec2( p.x - ( col + 0.5 ) * uw, p.y );
  float hw = min( 1.15, uw * 0.42 );
  float d = rect( q, vec2( - hw, 0.02 ), vec2( hw, min( 2.05, eaves - 0.2 ) ), w );
  float r = hash11( style.y + col * 3.0 );
  float groove = 1.0 - 0.25 * step( 0.86, fract( p.x / 0.2 ) ) * ( 1.0 - smoothstep( 0.06, 0.2, w.x ) );
  s.colour = mix( s.colour, ( r < 0.6 ? vec3( 0.62, 0.62, 0.58 ) : doorColour( fract( r * 5.0 ) ) * 1.2 ) * groove, d );
}

void carPark( inout Surface s, vec2 p, vec2 size, vec2 w, vec4 style, float eaves ) {
  if ( p.y > eaves + 0.3 ) return;
  float fh = eaves / style.w;
  float y = mod( p.y, fh );
  float open = span( y, 1.05, fh - 0.4, w.y );
  float post = span( mod( p.x, 5.0 ), 0.0, 0.4, w.x );
  s.light += vec3( 0.75, 0.85, 0.9 ) * open * ( 1.0 - post ) * ( 0.05 + 0.4 * uLamps ) * ( 0.6 + 0.4 * sin( p.x * 1.3 ) );
  s.colour = mix( s.colour, vec3( 0.03 ), open * ( 1.0 - post ) );
}

void bay( inout Surface s, vec2 p, vec2 size, vec2 w, vec4 style, vec4 option ) {
  float fh = size.y / style.w;
  float level = floor( p.y / fh );
  float y = p.y - level * fh;
  if ( p.y < 0.0 ) return;
  vec3 frame = vec3( 0.76, 0.76, 0.73 );
  float base = level < 0.5 ? 0.8 : 0.72;
  float top = fh - 0.36;
  vec3 room = hash33( vec3( style.y + style.z * 31.0, option.w + level * 7.0, 1.0 ) );
  s.colour *= 1.0 - 0.25 * span( y, base - 0.2, base - 0.12, w.y );
  s.colour = mix( s.colour, frame, rect( vec2( p.x, y ), vec2( 0.04, base - 0.12 ), vec2( size.x - 0.04, top + 0.08 ), w ) );
  float pane = rect( vec2( p.x, y ), vec2( 0.12, base ), vec2( size.x - 0.12, top ), w ) * ( 1.0 - span( y, base + ( top - base ) * 0.64, base + ( top - base ) * 0.64 + 0.06, w.y ) );
  if ( size.x > 1.1 ) pane *= 1.0 - span( p.x, size.x * 0.5 - 0.03, size.x * 0.5 + 0.03, w.x );
  glass( s, pane, vec2( size.x > 1.1 ? 0.5 : 0.94, ( y - base ) / ( top - base ) ), room, roomLight( room, 0.66 ), 1.0, 1.6 );
}

void roof( inout Surface s, vec2 p, vec2 w, vec4 style, vec4 option ) {
  float kind = style.x;
  float big = texture2D( uNoise, vWorld.xz * 0.031 ).r;
  float small = texture2D( uNoise, vWorld.xz * 0.23 ).g;
  s.colour *= 0.8 + 0.3 * big + 0.12 * small;
  if ( kind > ${n(STYLE.slate)} + 0.5 && kind < ${n(STYLE.flatRoof)} + 0.5 ) {
    // Felt or membrane: seams, puddles and grit.
    float near = 1.0 - smoothstep( 0.05, 0.2, max( w.x, w.y ) );
    float seam = span( fract( p.y / 1.05 ) * 1.05, 0.0, 0.05, w.y );
    s.colour *= 1.0 - 0.18 * seam;
    s.colour *= mix( 1.0, 0.85 + 0.3 * texture2D( uNoise, vWorld.xz * 1.7 ).b, near * 0.6 );
    s.gloss = uWet * smoothstep( 0.45, 0.65, 1.0 - big ) * 0.9;
    return;
  }
  if ( kind > ${n(STYLE.flatRoof)} + 0.5 ) {
    float rib = fract( p.x / 0.48 );
    float near = 1.0 - smoothstep( 0.12, 0.36, w.x );
    s.colour *= mix( 1.0, 0.86 + 0.28 * smoothstep( 0.0, 0.1, rib ) * ( 1.0 - smoothstep( 0.12, 0.2, rib ) ), near );
    s.gloss = 0.22;
    return;
  }
  bool slate = kind > 0.5;
  vec2 tile = slate ? vec2( 0.28, 0.21 ) : vec2( 0.26, 0.3 );
  float near = 1.0 - smoothstep( 0.35, 0.95, w.y / tile.y );
  if ( near > 0.0 ) {
    vec2 b = p / tile;
    b.x += 0.5 * mod( floor( b.y ), 2.0 );
    vec2 cell = floor( b );
    vec2 f = b - cell;
    float lip = 1.0 - smoothstep( 0.0, 0.3, f.y );
    float gap = 1.0 - span( f.x, 0.04, 0.96, w.x / tile.x );
    vec3 c = s.colour * ( 0.84 + 0.32 * hash21( cell + style.y ) ) * ( 1.0 - 0.34 * lip - 0.22 * gap );
    if ( ! slate ) c *= 0.92 + 0.16 * sin( f.x * 6.283 );
    s.colour = mix( s.colour, c, near );
  }
  // Moss and lichen, mostly on old tiles.
  float moss = smoothstep( 0.62, 0.86, texture2D( uNoise, vWorld.xz * 0.11 + style.y ).r ) * 0.4;
  s.colour = mix( s.colour, vec3( 0.13, 0.15, 0.06 ), moss * ( slate ? 0.35 : 0.8 ) );
  s.gloss = slate ? 0.09 + uWet * 0.25 : uWet * 0.18;
  if ( option.x > ${n(WALL.terrace)} - 0.5 ) {
    // One roof light on some houses, solar panels on a few.
    float cell = floor( p.x / 5.0 );
    vec3 r = hash33( vec3( style.y + cell * 7.0, option.w, sign( vFaceNormal.x + vFaceNormal.z * 0.37 ) + 3.0 ) );
    vec2 q = vec2( p.x - cell * 5.0, p.y );
    if ( r.x < 0.16 ) {
      vec2 a = vec2( 1.2 + r.y * 1.8, 1.3 + r.z );
      s.colour = mix( s.colour, vec3( 0.12 ), rect( q, a - 0.07, a + vec2( 0.85, 1.05 ), w ) );
      Surface t = s;
      glass( t, 1.0, vec2( 0.5 ), vec3( 0.3, 0.1, 0.1 ), roomLight( r.zxy, 0.5 ), 0.0, 1.0 );
      float pane = rect( q, a, a + vec2( 0.78, 0.98 ), w );
      s.colour = mix( s.colour, t.colour, pane );
      s.light = mix( s.light, t.light, pane );
    } else if ( r.x > 0.93 && uDaylight >= 0.0 ) {
      vec2 k = ( q - vec2( 0.8, 0.9 ) ) / vec2( 1.0, 1.6 );
      float panel = step( 0.0, k.x ) * step( k.x, 3.0 ) * step( 0.0, k.y ) * step( k.y, 2.0 );
      vec2 f = fract( k );
      float line = 1.0 - rect( f, vec2( 0.03 ), vec2( 0.97 ), w );
      s.colour = mix( s.colour, mix( vec3( 0.012, 0.018, 0.045 ), vec3( 0.2 ), line ), panel );
      s.gloss = mix( s.gloss, 0.5, panel );
    }
  }
}

void facade( inout Surface s ) {
  vec2 p = vPlace.xy;
  vec2 size = vPlace.zw;
  vec2 w = max( fwidth( p ), vec2( 1e-4 ) );
  vec4 style = floor( vStyle + 0.5 );
  vec4 option = floor( vOption + 0.5 );
  float kind = style.x;
  float eaves = size.y;
  if ( kind < ${n(STYLE.metalRoof)} + 0.5 ) {
    roof( s, p, w, style, option );
  } else {
    bool wall = kind < ${n(STYLE.trim)} - 0.5;
    if ( kind < ${n(STYLE.trim)} + 0.5 ) wallFinish( s, p, w, option.z, style.y );
    if ( kind < ${n(STYLE.blind)} + 0.5 ) {}
    else if ( kind < ${n(STYLE.house)} + 0.5 ) house( s, p, size, w, style, option, eaves );
    else if ( kind < ${n(STYLE.shop)} + 0.5 ) shop( s, p, size, w, style, option, eaves );
    else if ( kind < ${n(STYLE.flats)} + 0.5 ) flats( s, p, size, w, style, option, eaves, false );
    else if ( kind < ${n(STYLE.tower)} + 0.5 ) flats( s, p, size, w, style, option, eaves, true );
    else if ( kind < ${n(STYLE.office)} + 0.5 ) office( s, p, size, w, style, option, eaves );
    else if ( kind < ${n(STYLE.industrial)} + 0.5 ) industrial( s, p, size, w, style, option, eaves );
    else if ( kind < ${n(STYLE.church)} + 0.5 ) church( s, p, size, w, style, option, eaves );
    else if ( kind < ${n(STYLE.civic)} + 0.5 ) civic( s, p, size, w, style, option, eaves );
    else if ( kind < ${n(STYLE.garage)} + 0.5 ) garage( s, p, size, w, style, option, eaves );
    else if ( kind < ${n(STYLE.carPark)} + 0.5 ) carPark( s, p, size, w, style, eaves );
    else if ( kind < ${n(STYLE.trim)} + 0.5 ) {}
    else if ( kind < ${n(STYLE.bay)} + 0.5 ) bay( s, p, size, w, style, option );
    else if ( kind < ${n(STYLE.dormer)} + 0.5 ) {
      vec3 room = hash33( vec3( style.y, option.w, 3.0 ) );
      if ( size.x > 1.5 ) window( s, p, vec2( size.x * 0.5, size.y * 0.62 ), vec2( 0.6, size.y * 0.26 ), w, vec3( 0.74 ), 1.0, room, roomLight( room, 0.6 ), 1.0 );
    } else if ( kind > ${n(STYLE.awning)} - 0.5 ) {
      s.colour = mix( s.colour, vec3( 0.78, 0.76, 0.7 ), span( fract( p.x / 0.5 ) * 0.5, 0.0, 0.25, w.x ) * step( 0.4, fract( option.w * 0.37 ) ) );
    }
    if ( wall ) {
      // Gutter board under a pitched roof, coping on a parapet, and dirt near the ground.
      if ( ${flag('pitched')} && !( ${flag('corner')} ) ) {
        s.colour *= 1.0 - 0.3 * smoothstep( eaves - 0.7, eaves - 0.1, p.y );
        s.colour = mix( s.colour, vec3( 0.6, 0.59, 0.56 ), span( p.y, eaves - 0.17, eaves + 0.1, w.y ) );
      } else if ( p.y > eaves && !( ${flag('corner')} ) ) s.colour *= 0.94;
      s.colour *= 0.72 + 0.28 * smoothstep( - 0.1, 0.9, p.y + texture2D( uNoise, vWorld.xz * 0.3 ).r * 0.4 );
      s.colour *= 1.0 - 0.16 * uWet;
    }
    // Light of the street lamps on the wall.
    float lamp = option.y / 255.0 * uLamps;
    s.light += s.colour * LAMP_LIGHT * lamp * 0.85 * exp( - max( p.y - 1.0, 0.0 ) * 0.2 );
  }
  float flat2 = smoothstep( 0.45, 0.8, vFaceNormal.y );
  if ( uSnow > 0.0 ) s.colour = mix( s.colour, vec3( 0.86, 0.89, 0.93 ), flat2 * smoothstep( 0.0, 0.5, uSnow + texture2D( uNoise, vWorld.xz * 0.2 ).r * 0.5 - 0.35 ) );
  if ( s.gloss > 0.01 ) {
    vec3 view = normalize( vWorld - cameraPosition );
    vec3 r = reflect( view, vFaceNormal );
    float fresnel = 0.1 + 0.9 * pow( 1.0 - clamp( - dot( view, vFaceNormal ), 0.0, 1.0 ), 5.0 );
    s.light += ( mix( uSkyLow, uSkyHigh, clamp( r.y, 0.0, 1.0 ) ) * fresnel + uKeyColour * pow( max( dot( r, uKeyDir ), 0.0 ), 60.0 ) * 1.2 ) * s.gloss;
  }
}
`;
