/**
 * The coloured light of the night. World lights cannot do this, because the scene has only the sun and the sky as light
 * sources. The parts add display colours, like the lamps, so tone mapping does not grey them.
 *
 * TowerGlow: light that hangs in the air round the Spinnaker Tower, and the long broken image of it on the harbour.
 * SquareGlow: light from the front of the Guildhall on the paving of the square, and in the air before the columns.
 * Two draw calls each. The lit stone itself is the work of material.ts.
 */
import { AdditiveBlending, BufferAttribute, BufferGeometry, Mesh, PlaneGeometry, ShaderMaterial, Vector3, type Object3D } from 'three';
import type { GameContext } from '../core/contracts';
import { frontColour, LAG } from './hues';
import { shared, SQUARE_GLSL } from './material';

/** The light stands on this line. */
const AXIS = new Vector3(-69.35, 0, 64.43);
const FOOT = 6, HEAD = 128;

const uniforms = {
  uTime: shared.uTime,
  uAxis: { value: AXIS },
  uWater: { value: 0 },
  /** Strength of the cloud and of the image on the water. */
  uPower: { value: 0 },
  uMirror: { value: 0 },
  /** Light close to the steel. From far away it stands for the lit tower itself. */
  uCore: { value: 0.3 },
  /** 0 = clear air, 1 = thick mist. */
  uMist: { value: 0 },
  uWaves: { value: 0.5 },
};

const NOISE = /* glsl */ `
float gHash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float gNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(gHash(i), gHash(i + vec2(1.0, 0.0)), f.x), mix(gHash(i + vec2(0.0, 1.0)), gHash(i + 1.0), f.x), f.y);
}
`;

const quad = (points: number[]): BufferGeometry => {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(points), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
};

const look = { transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false, side: 2 } as const;

/** For each pixel: how close does the line of sight pass to the tower? So it is right from every side and from above. */
const cloudMaterial = new ShaderMaterial({
  ...look, uniforms,
  vertexShader: /* glsl */ `
    uniform vec3 uAxis;
    uniform float uMist;
    varying vec3 vRay;
    void main() {
      vec3 middle = vec3(uAxis.x, 62.0, uAxis.z);
      float away = distance(middle, cameraPosition);
      // Nearer to the eye than the tower, so the quay and the houses at the foot stand in the light too.
      vec3 centre = mix(middle, cameraPosition, min(0.6, 75.0 / away));
      vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
      vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
      vec3 world = centre + (right * position.x + up * position.y) * mix(250.0, 420.0, uMist);
      vRay = world - cameraPosition;
      gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform vec3 uAxis;
    uniform float uWater;
    uniform float uPower;
    uniform float uCore;
    uniform float uMist;
    varying vec3 vRay;
    ${NOISE}
    void main() {
      vec3 ray = normalize(vRay);
      vec3 from = cameraPosition - uAxis;
      // Nearest points of the line of sight and of the upright axis.
      float flatPart = max(1e-4, 1.0 - ray.y * ray.y);
      float t = max(0.0, -dot(from.xz, ray.xz) / flatPart);
      float y = clamp(from.y + ray.y * t, ${FOOT.toFixed(1)}, ${HEAD.toFixed(1)});
      t = max(0.0, dot(vec3(0.0, y, 0.0) - from, ray));
      float d = length(from + ray * t - vec3(0.0, y, 0.0));
      float tall = (y - ${FOOT.toFixed(1)}) / ${(HEAD - FOOT).toFixed(1)};
      float wide = mix(50.0, 90.0, uMist);
      float glow = uCore / (1.0 + d * d / 210.0) + mix(0.44, 0.62, uMist) * exp(-d / wide);
      glow *= mix(1.0, 0.36, smoothstep(0.0, 1.0, tall));
      // The ground cuts the lit air short. Fade it there, so the quad shows no edge.
      float drop = from.y - uWater;
      float ground = ray.y < -1e-3 ? drop / -ray.y : 1e6;
      glow *= smoothstep(-72.0, 6.0, ground - t);
      glow *= smoothstep(1.0, 0.55, d / mix(230.0, 390.0, uMist));
      glow = max(0.0, glow * uPower + (gHash(gl_FragCoord.xy) - 0.5) / 160.0 * step(0.004, glow));
      gl_FragColor = vec4(mix(vec3(0.36, 0.05, 0.95), vec3(0.72, 0.34, 1.0), smoothstep(0.3, 1.0, glow)) * glow, 1.0);
    }`,
});

/** A strip of water from the tower to the eye. Waves draw the image of the tower out along this strip. */
const mirrorMaterial = new ShaderMaterial({
  ...look, uniforms,
  vertexShader: /* glsl */ `
    uniform vec3 uAxis;
    uniform float uWater;
    varying vec4 vAt;
    void main() {
      vec2 way = cameraPosition.xz - uAxis.xz;
      float far = max(1.0, length(way));
      way /= far;
      float half_ = 34.0 + 0.05 * min(far, 1500.0);
      vec2 p = uAxis.xz + way * position.y * far + vec2(-way.y, way.x) * position.x * half_;
      vAt = vec4(position.x * half_, position.y * far, far, cameraPosition.y - uWater);
      // The depth buffer is coarse far away, so the strip floats a little higher there.
      gl_Position = projectionMatrix * viewMatrix * vec4(p.x, uWater + 0.25 + 0.0016 * distance(p, cameraPosition.xz), p.y, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform float uTime;
    uniform float uMirror;
    uniform float uWaves;
    varying vec4 vAt;
    ${NOISE}
    void main() {
      float out_ = vAt.y;
      float back = max(0.5, vAt.z - out_);
      float eye = max(0.3, vAt.w);
      // Height on the tower that a calm sea would show here.
      float seen = eye * out_ / back;
      float light = 1.9 * exp(-seen / 85.0) * smoothstep(420.0, 120.0, seen);
      // Ripples keep about the same size on the screen, so they are counted by the logarithm of the distance.
      float row = log(back) * 34.0;
      float shift = (gNoise(vec2(row * 0.55, uTime * 0.8)) - 0.5) * (0.5 + 0.8 * uWaves);
      float half_ = 6.0 + 9.0 * smoothstep(0.0, 60.0, seen) * (1.0 - smoothstep(90.0, 150.0, seen)) * back / vAt.z + 0.007 * back + 0.012 * out_;
      float side = abs(vAt.x / half_ + shift);
      float body = exp(-side * side * 1.6);
      float ripple = gNoise(vec2(vAt.x * 14.0 / half_ * 0.12 + uTime * 0.25, row - uTime * 1.6));
      ripple = mix(1.0, smoothstep(0.28, 0.78, ripple) * 1.7, 0.55 + 0.35 * uWaves);
      float steep = eye / length(vec2(eye, back));
      float gloss = 0.12 + 0.88 * pow(1.0 - steep, 3.0);
      float glow = light * body * ripple * gloss * uMirror * smoothstep(0.0, 14.0, back);
      gl_FragColor = vec4(mix(vec3(0.4, 0.07, 0.95), vec3(0.74, 0.4, 1.0), smoothstep(0.35, 0.95, glow)) * glow, 1.0);
    }`,
});

export class TowerGlow {
  private readonly cloud = new Mesh(quad([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), cloudMaterial);
  private readonly mirror = new Mesh(quad([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), mirrorMaterial);

  constructor(root: Object3D) {
    for (const mesh of [this.cloud, this.mirror]) {
      mesh.frustumCulled = false;
      mesh.visible = false;
      root.add(mesh);
    }
    // After the water and the houses, before the lamps of the streets.
    this.mirror.renderOrder = 2;
    this.cloud.renderOrder = 25;
  }

  /** warm: draw also without light, so that the first evening does not wait for the graphics driver. */
  update({ env, camera }: GameContext, _dt: number, warm: boolean): void {
    const on = env.lamps > 0.02 || warm;
    this.cloud.visible = this.mirror.visible = on;
    if (!on) return;
    const p = camera.position;
    const plan = Math.hypot(p.x - AXIS.x, p.z - AXIS.z);
    const away = Math.hypot(plan, Math.max(0, p.y - HEAD));
    const clear = Math.exp((-1.5 * away) / Math.max(300, env.visibilityM));
    const mist = Math.min(1, Math.max(0, (6000 - env.visibilityM) / 5500));
    // Close to the tower the lit steel does the work. Too much light in the air would hide it.
    const outside = 0.18 + 0.82 * Math.min(1, Math.max(0, (away - 25) / 260));
    uniforms.uPower.value = env.lamps * clear * outside * (0.85 + 0.35 * mist);
    uniforms.uMirror.value = env.lamps * clear * Math.min(1, away / 60);
    uniforms.uMist.value = mist;
    uniforms.uCore.value = 0.16 + 0.5 * Math.min(1, away / 1600);
    uniforms.uWater.value = env.tide;
    uniforms.uWaves.value = shared.uWind.value;
  }
}

// ---------------------------------------------------------------- Guildhall Square

/** Middle of the lit front, 15 m above the paving. */
const FRONT = new Vector3(1053, 19, -167.5);
/** Paving that takes light: along the front, and out from it, metres. */
const REACH = 66, FROM = 25, TO = 82;

const squareUniforms = {
  uFrontMiddle: shared.uFrontMiddle,
  uFrontSide: shared.uFrontSide,
  uPower: { value: 0 },
  uAir: { value: 0 },
  uMist: { value: 0 },
  uHaze: { value: 0 },
  /** From this distance the city draws its coarser ground. Must match the second number of "ground" in limits(), src/world/stream.ts. */
  uCoarse: { value: 650 },
};
const COARSE_GROUND = { low: 130, medium: 480, high: 650 } as const;

const pavingMaterial = new ShaderMaterial({
  ...look, uniforms: squareUniforms,
  vertexShader: /* glsl */ `
    ${SQUARE_GLSL}
    uniform float uCoarse;
    varying vec3 vHall;
    varying float vAway;
    void main() {
      vec3 world = (modelMatrix * vec4(position, 1.0)).xyz;
      vHall = toHall(world);
      vAway = distance(world, cameraPosition);
      // The depth buffer is coarse far away, so the light floats a little higher there.
      world.y += 0.06 + 0.0014 * vAway;
      vec4 seen = viewMatrix * vec4(world, 1.0);
      gl_Position = projectionMatrix * seen;
      // Far away the city draws a coarser ground, which can lie above this net. So the net tests its depth nearer to the
      // eye there, and its place in the picture stays the same.
      float pull = min(12.0, 0.45 * vAway / max(1.0, cameraPosition.y - world.y)) * smoothstep(0.85, 1.0, vAway / uCoarse);
      vec4 front = projectionMatrix * vec4(seen.xyz * (1.0 - pull / vAway), 1.0);
      gl_Position.z = front.z / front.w * gl_Position.w;
    }`,
  fragmentShader: /* glsl */ `
    ${SQUARE_GLSL}
    ${NOISE}
    uniform float uPower;
    uniform float uHaze;
    varying vec3 vHall;
    varying float vAway;
    void main() {
      vec2 p = vHall.xz;
      float light = squareSpill(p) * smoothstep(66.0, 40.0, abs(p.x));
      // Worn paving: patches, and close to the eye the single stones.
      float close = smoothstep(60.0, 12.0, vAway);
      light *= 0.86 + 0.28 * (gNoise(p * 0.32) - 0.5) + close * 0.1 * (gHash(floor(p * vec2(2.6, 5.2) + vec2(0.5 * mod(floor(p.y * 5.2), 2.0), 0.0))) - 0.5);
      // The square root brings the linear light near to display colours.
      vec3 hue = sqrt(frontHue(p.x));
      vec3 colour = mix(hue, vec3(0.8), 0.18 * light * light) * light * 0.66;
      gl_FragColor = vec4(max(vec3(0.0), colour * uPower * exp(-vAway * uHaze) + (gHash(gl_FragCoord.xy) - 0.5) / 200.0 * step(0.01, light)), 1.0);
    }`,
});

/** Lit air. The front is a long flat lamp, so distances along it count less. */
const airMaterial = new ShaderMaterial({
  ...look, uniforms: squareUniforms,
  vertexShader: /* glsl */ `
    ${SQUARE_GLSL}
    uniform float uMist;
    varying vec3 vFrom;
    varying vec3 vRay;
    void main() {
      vec3 middle = vec3(${FRONT.x.toFixed(1)}, ${FRONT.y.toFixed(1)}, ${FRONT.z.toFixed(1)});
      // A few metres before the columns, so the light does not lie on houses that stand in front.
      vec3 centre = mix(middle, cameraPosition, min(0.5, 14.0 / distance(middle, cameraPosition)));
      vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
      vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
      vec3 world = centre + (right * position.x + up * position.y) * mix(62.0, 120.0, uMist);
      vFrom = toHall(cameraPosition) - vec3(0.0, ${FRONT.y.toFixed(1)}, -30.0);
      vRay = toHall(world) - toHall(cameraPosition);
      gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    ${SQUARE_GLSL}
    ${NOISE}
    uniform float uAir;
    uniform float uMist;
    varying vec3 vFrom;
    varying vec3 vRay;
    void main() {
      vec3 flat_ = vec3(0.4, 1.0, 1.0);
      vec3 from = vFrom * flat_, ray = normalize(vRay * flat_);
      float t = max(0.0, -dot(from, ray));
      float d = length(from + ray * t);
      float wide = mix(9.0, 22.0, uMist);
      float glow = mix(0.17, 0.5, uMist) * exp(-d / wide) * smoothstep(1.0, 0.4, d / mix(56.0, 110.0, uMist));
      // The paving is 14.5 m below the middle.
      float ground = ray.y < -1e-3 ? (from.y + 14.5) / -ray.y : 1e6;
      glow *= smoothstep(-18.0, 4.0, ground - t);
      glow = max(0.0, glow * uAir + (gHash(gl_FragCoord.xy) - 0.5) / 180.0 * step(0.004, glow));
      gl_FragColor = vec4(sqrt(uFrontMiddle) * glow, 1.0);
    }`,
});

export class SquareGlow {
  private readonly paving: Mesh;
  private readonly air = new Mesh(quad([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), airMaterial);
  /** The net lies on the ground of the city, which is ready some seconds after the start. */
  private laid = false;
  /** Seconds of play since the lamps came on. A fast day does not hurry the colours, and a pause holds them. */
  private clock = 0;

  constructor(root: Object3D) {
    const net = new PlaneGeometry(REACH * 2, TO - FROM, 44, 19);
    // Turn the plane into the frame of the building: its front looks along 110 degrees.
    net.rotateX(-Math.PI / 2).translate(0, 0, -(FROM + TO) / 2).rotateY((-110 * Math.PI) / 180).translate(1025, 0, -178);
    this.paving = new Mesh(net, pavingMaterial);
    for (const mesh of [this.paving, this.air]) {
      mesh.frustumCulled = false;
      mesh.visible = false;
      root.add(mesh);
    }
    // After the water and the houses, before the lamps of the streets.
    this.paving.renderOrder = 2;
    this.air.renderOrder = 25;
  }

  private lay(world: GameContext['world']): void {
    const at = this.paving.geometry.getAttribute('position');
    for (let i = 0; i < at.count; i++) at.setY(i, world.groundHeight(at.getX(i), at.getZ(i)));
    at.needsUpdate = true;
    this.laid = true;
  }

  update({ env, camera, world, quality }: GameContext, dt: number, warm: boolean): void {
    this.clock = env.lamps > 0.02 ? this.clock + dt : 0;
    frontColour(this.clock, shared.uFrontMiddle.value);
    frontColour(this.clock - LAG, shared.uFrontSide.value);
    const away = camera.position.distanceTo(FRONT);
    const on = (env.lamps > 0.02 && away < 5000) || warm;
    if (on && !this.laid && world.ready) this.lay(world);
    this.air.visible = on;
    this.paving.visible = (on && this.laid && away < 1800) || warm;
    if (!on) return;
    const mist = Math.min(1, Math.max(0, (6000 - env.visibilityM) / 5500));
    squareUniforms.uHaze.value = 1.5 / Math.max(300, env.visibilityM);
    squareUniforms.uPower.value = env.lamps;
    squareUniforms.uCoarse.value = COARSE_GROUND[quality.level];
    // Between the columns the stone does the work. Too much light in the air would hide it.
    squareUniforms.uAir.value = env.lamps * Math.exp(-away * squareUniforms.uHaze.value) * (0.25 + 0.75 * Math.min(1, Math.max(0, (away - 15) / 120)));
    squareUniforms.uMist.value = mist;
  }
}
