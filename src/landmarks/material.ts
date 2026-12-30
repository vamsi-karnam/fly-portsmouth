/**
 * One shared material for all landmarks. Windows, brick, stone, clocks and night light are drawn by the shader, so a
 * landmark needs no texture files and only one draw call.
 *
 * surf = (u, v, pattern): u and v count pattern cells. glow.rgb = lamp light that falls on the surface at night,
 * glow.a = number of the landmark in the merged far mesh.
 */
import { AdditiveBlending, Color, LineBasicMaterial, MeshLambertMaterial, ShaderMaterial, SpriteMaterial, CanvasTexture, Vector2 } from 'three';

export const MAX_FAR = 56;

/** Values that every landmark shares. The Landmarks system sets them each frame. */
export const shared = {
  uTime: { value: 0 },
  /** 0 to 1, follows env.lamps. */
  uLamps: { value: 0 },
  uHours: { value: 12 },
  /** Share of the windows that are lit. */
  uLit: { value: 0.5 },
  uWind: { value: 0.5 },
  /** For each landmark in the far mesh: x = shown, y = height offset. */
  uFar: { value: Array.from({ length: MAX_FAR }, () => new Vector2(1, 0)) },
};

const VERTEX_PARS = /* glsl */ `
attribute vec3 surf;
attribute vec4 glow;
varying vec3 vSurf;
varying vec3 vGlow;
varying float vSeed;
uniform float uTime;
uniform float uWind;
#ifdef FAR_MESH
uniform vec2 uFar[${MAX_FAR}];
#endif
`;

const VERTEX_COLOUR = /* glsl */ `
vColor = vec4(pow(color.rgb, vec3(2.2)), 1.0);
vSurf = surf;
// Floodlights stand low on one side, so the light must fall off around the shape.
vGlow = glow.rgb * glow.rgb * 4.0 * (0.6 + 0.55 * dot(normalize(mat3(modelMatrix) * normal), vec3(0.42, -0.5, 0.757)));
vSeed = glow.a * 255.0;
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
vec3 lmNight;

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
totalEmissiveRadiance += lmNight + diffuseColor.rgb * vGlow * uLamps;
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

/** Lamps: soft round lights with a size in metres and never smaller than two pixels. */
export const lampMaterial = new ShaderMaterial({
  uniforms: { uLamps: shared.uLamps, uScale: { value: 600 }, uHaze: { value: 0 } },
  vertexShader: /* glsl */ `
    attribute vec4 lamp;
    uniform float uScale;
    uniform float uHaze;
    varying vec3 vLamp;
    void main() {
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * mv;
      float distance = max(1.0, -mv.z);
      float size = lamp.w * uScale / distance;
      gl_PointSize = clamp(size, 2.0, 220.0);
      vLamp = lamp.rgb * min(1.0, 0.35 + size * 0.25) * exp(-distance * uHaze);
    }`,
  fragmentShader: /* glsl */ `
    uniform float uLamps;
    varying vec3 vLamp;
    void main() {
      float d = length(gl_PointCoord - 0.5) * 2.0;
      float a = max(0.0, 1.0 - d);
      gl_FragColor = vec4(vLamp * (a * a * 0.7 + smoothstep(0.75, 1.0, a) * 1.2) * uLamps, 1.0);
      #include <colorspace_fragment>
    }`,
  transparent: true, depthWrite: false, blending: AdditiveBlending,
});

/** Tall soft cloud of light around a floodlit tower. The texture is painted here, so there is no file to load. */
export function haloMaterial(hex: number): SpriteMaterial {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const c = canvas.getContext('2d')!;
  const tint = new Color(hex).getStyle().replace('rgb', 'rgba');
  const gradient = c.createRadialGradient(64, 64, 2, 64, 64, 64);
  for (const [stop, alpha] of [[0, 0.9], [0.18, 0.5], [0.42, 0.2], [0.7, 0.06], [1, 0]] as const) gradient.addColorStop(stop, tint.replace(')', `,${alpha})`));
  c.fillStyle = gradient;
  c.fillRect(0, 0, 128, 128);
  return new SpriteMaterial({ map: new CanvasTexture(canvas), transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false, opacity: 0 });
}
