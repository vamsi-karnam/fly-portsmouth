/**
 * One shared material for all landmarks. Windows, brick, stone, clocks and night light are drawn by the shader, so a
 * landmark needs no texture files and only one draw call.
 *
 * surf = (u, v, pattern): u and v count pattern cells. glow.rgb = lamp light that falls on the surface at night,
 * glow.a = number of the landmark in the merged far mesh.
 */
import { AdditiveBlending, LineBasicMaterial, MeshLambertMaterial, ShaderMaterial, Vector2, Vector3 } from 'three';

export const MAX_FAR = 72;

/** Values that every landmark shares. The Landmarks system sets them each frame. */
export const shared = {
  uTime: { value: 0 },
  /** 0 to 1, follows env.lamps. */
  uLamps: { value: 0 },
  uHours: { value: 12 },
  /** Share of the windows that are lit. */
  uLit: { value: 0.5 },
  uWind: { value: 0.5 },
  /** Linear light of the lamps on the front of the Guildhall: in the middle, and at the ends, which are a little later. */
  uFrontMiddle: { value: new Vector3() },
  uFrontSide: { value: new Vector3() },
  /** For each landmark in the far mesh: x = shown, y = height offset. */
  uFar: { value: Array.from({ length: MAX_FAR }, () => new Vector2(1, 0)) },
};

/**
 * The evening light of the Guildhall, for its stone and for the square before it. hues.ts has the colours. The places of
 * the 19 real lamps are not published, so here they stand at the foot of the columns. All of it is worked out in the
 * frame of the building: x along the front, z into the building, zero in the middle of the hall, y = height above datum.
 */
export const SQUARE_GLSL = /* glsl */ `
uniform vec3 uFrontMiddle;
uniform vec3 uFrontSide;
vec3 frontHue(float x) { return mix(uFrontMiddle, uFrontSide, min(1.0, abs(x) / 27.0)); }
vec3 toHall(vec3 world) {
  vec2 d = world.xz - vec2(1025.0, -178.0);
  return vec3(dot(d, vec2(-0.34202, 0.93969)), world.y, dot(d, vec2(-0.93969, -0.34202)));
}
/** Light that spills from the front over the steps and the paving, 1 at the building. */
float squareSpill(vec2 p) {
  vec2 off = max(vec2(abs(p.x) - 21.0, -32.0 - p.y), 0.0);
  float d = length(off);
  float beam = 0.5 + 0.5 * cos(p.x / (0.484 + 0.012 * d));
  return (0.9 / (1.0 + d * d / 480.0) + 0.1 * exp(-d / 14.0)) * smoothstep(50.0, 14.0, d) * mix(1.0, 0.62 + 0.5 * beam, exp(-d / 13.0));
}
`;

const VERTEX_PARS = /* glsl */ `
attribute vec3 surf;
attribute vec4 glow;
varying vec3 vSurf;
varying vec3 vGlow;
varying float vSeed;
varying vec3 vHall;
varying vec3 vHallFace;
uniform float uTime;
uniform float uWind;
${SQUARE_GLSL}
#ifdef FAR_MESH
uniform vec2 uFar[${MAX_FAR}];
#endif
`;

const VERTEX_COLOUR = /* glsl */ `
vColor = vec4(pow(color.rgb, vec3(2.2)), 1.0);
vSurf = surf;
// Floodlights stand low on one side, so the light must fall off around the shape and leave the roofs dark.
vec3 lmFace = normalize(mat3(modelMatrix) * normal);
vGlow = glow.rgb * glow.rgb * 4.0 * (0.6 + 0.55 * dot(lmFace, vec3(0.42, -0.5, 0.757))) * (1.0 - 0.6 * max(0.0, lmFace.y));
vSeed = glow.a * 255.0;
vHallFace = vec3(dot(lmFace.xz, vec2(-0.34202, 0.93969)), lmFace.y, dot(lmFace.xz, vec2(-0.93969, -0.34202)));
`;

const VERTEX_MOVE = /* glsl */ `
if (surf.z > 11.5 && surf.z < 12.5) {
  float amp = surf.x * (0.16 + 0.12 * uWind);
  transformed.y -= surf.x * surf.x * 0.35 * (1.0 - uWind);
  float phase = surf.x * 7.0 - uTime * (4.0 + 5.0 * uWind) + surf.y * 0.8;
  transformed += normal * 0.0 + vec3(sin(phase) * 0.5, 0.0, sin(phase + 0.6)) * amp;
}
#ifdef FAR_MESH
vec2 farState = uFar[int(vSeed + 0.5)];
transformed.y += farState.y;
#endif
`;

const VERTEX_END = /* glsl */ `
vHall = toHall((modelMatrix * vec4(transformed, 1.0)).xyz);
#ifdef FAR_MESH
if (farState.x < 0.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
#endif
`;

const FRAGMENT_PARS = /* glsl */ `
varying vec3 vSurf;
varying vec3 vGlow;
varying float vSeed;
uniform float uTime;
uniform float uLamps;
uniform float uHours;
uniform float uLit;
varying vec3 vHall;
varying vec3 vHallFace;
vec3 lmNight;
${SQUARE_GLSL}
/** Columns lit from their feet, with dark gaps between them. x along the front, y above datum. */
float hallColumns(float x, float y) {
  float middle = step(abs(x), 9.6);
  float gap = mix(3.0, 3.04, middle);
  float at = mix(abs(x) - 12.6, x + 1.52, middle) / gap;
  float d = (fract(at + 0.5) - 0.5) * gap;
  float h = max(0.0, y - 9.2);
  float wide = 0.46 + 0.075 * h;
  float beam = mix(exp(-d * d / (wide * wide)), 0.62, smoothstep(7.0, 15.0, h));
  return (0.09 + 1.36 * beam) * (0.1 + 1.0 / (1.0 + h * h / 34.0));
}

float lmHash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
/** 1 inside lo..hi, with an edge as wide as one pixel. */
float lmBand(float x, float lo, float hi, float w) {
  return clamp((x - lo) / w + 0.5, 0.0, 1.0) * clamp((hi - x) / w + 0.5, 0.0, 1.0);
}
float lmBox(vec2 f, vec4 r, vec2 w) {
  return lmBand(f.x, r.x, r.z, w.x) * lmBand(f.y, r.y, r.w, w.y);
}
float lmHand(vec2 p, float turns, float size, float width, float soft) {
  float a = turns * 6.2831853;
  vec2 d = vec2(sin(a), cos(a));
  float along = dot(p, d);
  float side = abs(p.x * d.y - p.y * d.x);
  return clamp((width - side) / soft + 0.5, 0.0, 1.0) * step(-0.12, along) * step(along, size);
}
vec3 lmGlass(vec3 tint, vec2 cell, vec3 n, vec3 eye) {
  float rim = pow(1.0 - clamp(abs(dot(n, eye)), 0.0, 1.0), 3.0);
  #ifdef USE_FOG
  vec3 sky = fogColor;
  #else
  vec3 sky = vec3(0.5, 0.6, 0.7);
  #endif
  return mix(tint * (0.75 + 0.5 * lmHash(cell + 7.0)), sky, 0.18 + 0.6 * rim);
}
`;

const FRAGMENT_PATTERN = /* glsl */ `
lmNight = vec3(0.0);
{
  int kind = int(vSurf.z + 0.5);
  vec2 uv = vSurf.xy;
  vec2 fw = max(fwidth(uv), vec2(1e-4));
  vec2 cell = floor(uv);
  vec2 f = uv - cell;
  // Fade the fine patterns before they shimmer.
  float near = clamp(1.6 - max(fw.x, fw.y) * 2.2, 0.0, 1.0);
  vec3 base = diffuseColor.rgb;
  vec3 warm = mix(vec3(1.0, 0.55, 0.2), vec3(1.0, 0.8, 0.5), lmHash(cell + 3.0));
  float lit = step(1.0 - uLit, lmHash(cell + vSeed * 1.7)) * uLamps;
  vec3 eye = normalize(vViewPosition);
  vec3 nrm = normalize(vNormal);
  if (kind == 1) {
    // Bricks: 0.65 m by 0.225 m reads better from the air than true size.
    vec2 b = uv * vec2(1.54, 4.44);
    b.x += 0.5 * mod(floor(b.y), 2.0);
    vec2 bw = fw * vec2(1.54, 4.44);
    vec2 bf = fract(b);
    float k = clamp(1.3 - max(bw.x, bw.y) * 1.8, 0.0, 1.0);
    float mortar = 1.0 - lmBox(bf, vec4(0.04, 0.1, 0.96, 0.9), bw);
    base *= 1.0 + k * (0.34 * (lmHash(floor(b)) - 0.5));
    base = mix(base, vec3(0.62, 0.57, 0.5) * 0.7, mortar * k * 0.45);
  } else if (kind == 2) {
    vec2 b = uv * vec2(0.9, 2.0);
    b.x += 0.5 * mod(floor(b.y), 2.0);
    vec2 bw = fw * vec2(0.9, 2.0);
    float k = clamp(1.3 - max(bw.x, bw.y) * 1.8, 0.0, 1.0);
    float joint = 1.0 - lmBox(fract(b), vec4(0.02, 0.04, 0.98, 0.96), bw);
    base *= 1.0 + k * (0.16 * (lmHash(floor(b)) - 0.5)) - joint * k * 0.22;
  } else if (kind == 3 || kind == 13 || kind == 9) {
    // Sash window, arched window, tall church window.
    vec4 r = kind == 9 ? vec4(0.3, 0.12, 0.7, 0.86) : kind == 13 ? vec4(0.2, 0.0, 0.8, 0.8) : vec4(0.3, 0.24, 0.7, 0.8);
    vec2 q = f;
    float head = 1.0;
    if (kind != 3) {
      float spring = r.w - 0.22;
      vec2 h = vec2((f.x - 0.5) / (0.5 * (r.z - r.x)), max(0.0, f.y - spring) / 0.22);
      head = clamp((1.0 - length(h)) / max(fwidth(length(h)), 1e-3) + 0.5, 0.0, 1.0);
    }
    float frame = lmBox(q, r + vec4(-0.045, -0.04, 0.045, 0.03), fw) * (kind == 3 ? 1.0 : clamp(head + 0.0, 0.0, 1.0));
    float pane = lmBox(q, r, fw) * head;
    float bars = kind == 9 ? 0.0 : max(1.0 - smoothstep(0.012, 0.012 + fw.x, abs(f.x - 0.5)), 1.0 - smoothstep(0.012, 0.012 + fw.y, abs(f.y - mix(r.y, r.w, 0.5))));
    vec3 glass = lmGlass(vec3(0.045, 0.06, 0.075), cell, nrm, eye);
    base = mix(base, vec3(0.78, 0.77, 0.73), frame);
    base = mix(base, mix(glass, vec3(0.7), bars * near), pane);
    lmNight += warm * pane * lit * (1.0 - bars * near * 0.8) * 0.8;
  } else if (kind == 4) {
    // Curtain wall: the colour of the part is the tint of the glass.
    float mull = 1.0 - lmBox(f, vec4(0.035, 0.05, 0.965, 0.95), fw);
    float spandrel = lmBand(f.y, -0.1, 0.24, fw.y);
    vec3 glass = lmGlass(base, cell, nrm, eye);
    base = mix(glass, base * 0.55, spandrel * 0.6);
    base = mix(base, vec3(0.5, 0.53, 0.55), mull * mix(0.25, 0.8, near));
    lmNight += warm * lit * (1.0 - spandrel) * (1.0 - mull) * 0.6;
  } else if (kind == 5) {
    float band = lmBand(f.y, 0.34, 0.8, fw.y);
    float post = 1.0 - lmBand(f.x, 0.06, 0.94, fw.x);
    vec3 glass = lmGlass(vec3(0.05, 0.07, 0.085), cell, nrm, eye);
    base = mix(base, mix(glass, vec3(0.4), post * near), band);
    lmNight += warm * lit * band * (1.0 - post) * 0.65;
  } else if (kind == 16) {
    // One window of a craft: dark glass by day, like the boats that sail. Each cell has its own light.
    float rim = pow(1.0 - clamp(abs(dot(nrm, eye)), 0.0, 1.0), 3.0);
    base = mix(vec3(0.012, 0.017, 0.022), vec3(0.5, 0.6, 0.7), 0.04 + 0.4 * rim);
    lmNight += warm * lit * 0.65;
  } else if (kind == 6) {
    // Boards: v runs across the boards.
    float seam = 1.0 - lmBand(f.y, 0.07, 1.0, fw.y);
    base *= 1.0 + near * (0.12 * (lmHash(vec2(cell.y, floor(uv.x * 0.25))) - 0.5) - 0.3 * seam);
  } else if (kind == 7) {
    float d = length(uv);
    float soft = max(fwidth(d), 0.004);
    float face = clamp((0.94 - d) / soft + 0.5, 0.0, 1.0);
    vec3 dial = vec3(0.86, 0.84, 0.76);
    float a = atan(uv.x, uv.y) / 6.2831853;
    float tick = abs(fract(a * 12.0 + 0.5) - 0.5) * d;
    float marks = clamp((0.055 - tick) / (soft * 2.0) + 0.5, 0.0, 1.0) * lmBand(d, 0.68, 0.86, soft);
    float ring = lmBand(d, 0.89, 0.94, soft);
    float hands = max(lmHand(uv, uHours / 12.0, 0.5, 0.06, soft), lmHand(uv, uHours, 0.76, 0.04, soft));
    dial = mix(dial, vec3(0.03), max(max(marks, ring), hands));
    base = mix(base, dial, face);
    lmNight += face * dial * vec3(1.0, 0.86, 0.6) * uLamps * 0.8;
  } else if (kind == 8) {
    float row = floor(uv.y * 3.0);
    vec2 t = vec2(uv.x * 2.4 + 0.5 * mod(row, 2.0), uv.y * 3.0);
    vec2 tw = fw * vec2(2.4, 3.0);
    float k = clamp(1.3 - max(tw.x, tw.y) * 1.6, 0.0, 1.0);
    base *= 1.0 + k * (0.22 * (lmHash(floor(t)) - 0.5) - 0.3 * (1.0 - lmBand(fract(t.y), 0.14, 1.1, tw.y)));
  } else if (kind == 10) {
    float rib = 1.0 - lmBand(f.x, 0.08, 1.0, fw.x);
    base *= 1.0 - near * 0.28 * rib;
  } else if (kind == 11) {
    float d = length((f - 0.5) * vec2(1.0, 1.0));
    float s = max(fwidth(d), 0.004);
    float pane = clamp((0.2 - d) / s + 0.5, 0.0, 1.0);
    base = mix(base, vec3(0.03, 0.04, 0.05), pane);
    lmNight += warm * pane * lit * 0.8;
  } else if (kind == 14) {
    // Fairground bulbs that chase each other.
    float d = length(f - 0.5);
    float bulb = clamp((0.3 - d) / max(fwidth(d), 0.01) + 0.5, 0.0, 1.0);
    bulb = mix(0.3, bulb, near);
    float phase = fract(cell.x * 0.25 + cell.y * 0.5 - uTime * 0.7);
    vec3 hue = 0.55 + 0.45 * cos(6.2831853 * (floor(mod(cell.x + cell.y * 3.0, 4.0)) / 4.0 + vec3(0.0, 0.33, 0.67)));
    base = mix(base, vec3(0.9), bulb * 0.5);
    lmNight += bulb * mix(vec3(1.0, 0.75, 0.4), hue, 0.6) * (0.35 + 1.6 * step(0.5, phase)) * uLamps;
  } else if (kind == 15) {
    // Welded or riveted plates.
    float seam = 1.0 - lmBox(f, vec4(0.015, 0.02, 0.985, 0.98), fw);
    base *= 1.0 + near * (0.08 * (lmHash(cell) - 0.5) - 0.2 * seam);
  }
  diffuseColor.rgb = base;
}
`;

const FRAGMENT_GLOW = /* glsl */ `
float lmWarm = 1.0;
if (uLamps > 0.0 && abs(vHall.x) < 95.0 && abs(vHall.z) < 125.0) {
  vec3 n = normalize(vHallFace);
  int kind = int(vSurf.z + 0.5);
  float lamps = 0.0;
  if (vHall.z > -32.3 && vHall.z < 28.0 && abs(vHall.x) < 29.0 && vHall.y > 3.0) {
    // The building. Its lamps stand low in front, so soffits are bright and ledges are dark.
    float front = smoothstep(-24.2, -24.9, vHall.z) * clamp(0.66 - 0.34 * n.z - 0.42 * n.y, 0.06, 1.1);
    float low = 0.34 * exp((vHall.y - 9.3) / 6.0);
    float beams = hallColumns(vHall.x, vHall.y);
    // The wall behind the great columns gets the light that passes between them.
    if (abs(vHall.x) < 9.6 && vHall.z > -26.0 && vHall.y < 21.3) beams = 0.6 * (1.55 - 0.85 * beams) * (1.0 - 0.05 * (vHall.y - 9.2));
    lamps = front * (vHall.y < 9.3 ? low : beams);
    lmWarm = 1.0 - 0.94 * smoothstep(-24.2, -24.9, vHall.z);
    // The clock tower: coloured at its foot, and warm white from the clock up.
    if (vHall.y > 25.0 && abs(vHall.x) < 7.0 && vHall.z < -12.0) {
      float up = smoothstep(26.0, 37.0, vHall.y);
      lamps = max(lamps, 0.95 * (1.0 - up) * clamp(0.85 - 0.5 * n.y, 0.1, 1.0));
      lmWarm = up;
    }
    if (kind == 7) lamps = 0.0;
  } else if (vHall.z < -26.0) {
    // The steps, the statues and the walls round the square.
    vec3 to = vec3(clamp(vHall.x, -20.0, 20.0), 13.0, -29.0) - vHall;
    float away = length(to);
    float facing = max(0.12, dot(n, to / away));
    bool steps = abs(vHall.x) < 20.0 && vHall.z > -50.0;
    if (steps) lmWarm = 0.06;
    lamps = steps ? squareSpill(vHall.xz) * (0.42 + 0.5 * max(0.0, n.y)) : facing * 0.85 / (1.0 + away * away / 420.0);
    if (kind == 4 && n.z > -0.2) {
      // The dark glass of the Civic Offices shows the lit front a second time. Every pane hangs a little differently.
      vec3 eye = toHall(cameraPosition);
      vec2 tilt = vec2(lmHash(floor(vSurf.xy)), lmHash(floor(vSurf.xy) + 5.0)) - 0.5;
      vec3 ray = reflect(normalize(vHall - eye), normalize(n + vec3(tilt.x, tilt.y, tilt.x) * 0.016));
      if (ray.z > 0.02) {
        vec3 hit = vHall + ray * ((-28.0 - vHall.z) / ray.z);
        float seen = smoothstep(29.0, 25.0, abs(hit.x)) * smoothstep(3.0, 9.0, hit.y) * smoothstep(31.0, 24.0, hit.y + 0.36 * max(0.0, abs(hit.x) - 4.0));
        lmNight += frontHue(hit.x) * seen * hallColumns(hit.x, hit.y) * 0.4 * uLamps;
      }
    }
  }
  lmNight += diffuseColor.rgb * frontHue(vHall.x) * lamps * 1.5 * uLamps;
}
totalEmissiveRadiance += lmNight + diffuseColor.rgb * vGlow * uLamps * lmWarm;
`;

function patch(material: MeshLambertMaterial, far: boolean): MeshLambertMaterial {
  if (far) material.defines = { ...material.defines, FAR_MESH: '' };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared);
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', `${VERTEX_PARS}\nvoid main() {`)
      .replace('#include <color_vertex>', VERTEX_COLOUR)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERTEX_MOVE}`)
      .replace('#include <fog_vertex>', `#include <fog_vertex>\n${VERTEX_END}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `${FRAGMENT_PARS}\nvoid main() {`)
      .replace('#include <emissivemap_fragment>', `${FRAGMENT_PATTERN}\n${FRAGMENT_GLOW}`);
  };
  material.customProgramCacheKey = () => `landmark-${far ? 'far' : 'near'}`;
  return material;
}

export const nearMaterial = patch(new MeshLambertMaterial({ vertexColors: true }), false);
export const farMaterial = patch(new MeshLambertMaterial({ vertexColors: true }), true);
export const ropeMaterial = new LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.7, depthWrite: false });

/** Size of one metre on the screen at one metre distance, how fast mist hides a lamp, and canvas pixels for one pixel of the finished picture. */
export const lampView = { uScale: { value: 600 }, uHaze: { value: 0 }, uFine: { value: 1 } };

/** Lamps: soft round lights with a size in metres and never smaller than two pixels. */
const lamps = (far: boolean) => new ShaderMaterial({
  uniforms: { uLamps: shared.uLamps, uScale: lampView.uScale, uHaze: lampView.uHaze, uFine: lampView.uFine, uFar: shared.uFar },
  defines: far ? { FAR_MESH: '' } : {},
  vertexShader: /* glsl */ `
    attribute vec4 lamp;
    uniform float uScale;
    uniform float uHaze;
    uniform float uFine;
    #ifdef FAR_MESH
    attribute float owner;
    uniform vec2 uFar[${MAX_FAR}];
    #endif
    varying vec3 vLamp;
    void main() {
      vec3 at = position;
      #ifdef FAR_MESH
      vec2 state = uFar[int(owner + 0.5)];
      at.y += state.y;
      #endif
      vec4 mv = modelViewMatrix * vec4(at, 1.0);
      gl_Position = projectionMatrix * mv;
      float distance = max(1.0, -mv.z);
      float size = lamp.w * uScale / distance;
      gl_PointSize = clamp(size, 2.0 * uFine, 220.0);
      vLamp = lamp.rgb * min(1.0, 0.35 + size / uFine * 0.25) * exp(-distance * uHaze);
      #ifdef FAR_MESH
      // The detailed model brings its own lamps.
      if (state.x < 0.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      #endif
    }`,
  fragmentShader: /* glsl */ `
    uniform float uLamps;
    varying vec3 vLamp;
    void main() {
      float d = length(gl_PointCoord - 0.5) * 2.0;
      float a = max(0.0, 1.0 - d);
      // The step to screen colours lifts dark values, so the light must fall quickly or the halo looks like a disc.
      gl_FragColor = vec4(vLamp * (a * a * a * a * 0.8 + smoothstep(0.75, 1.0, a) * 1.2) * uLamps, 1.0);
      #include <colorspace_fragment>
    }`,
  transparent: true, depthWrite: false, blending: AdditiveBlending,
});
export const lampMaterial = lamps(false);
export const farLampMaterial = lamps(true);
