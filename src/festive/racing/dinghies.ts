/**
 * The dinghies, their crews and their wakes: one shape for near and one for far, each in a single draw call. The sails
 * turn round the mast, fill to leeward, and flap when nobody holds them. The boats are no real class, and have no numbers.
 */
import {
  BufferAttribute, Color, DoubleSide, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshBasicMaterial, MeshLambertMaterial, type Camera,
} from 'three';
import { hash2 } from '../../core/rng';
import { shared } from '../../world/atmosphere';
import { turn, type Boat, type Wind } from './fleet';

/** What a corner is made of, and how it moves. The numbers are used in the shader. */
const HULL = 0, DECK = 1, SPAR = 2, MAIN = 3, JIB = 4, SPIN = 5, JACKET = 6, SUIT = 7, SKIN = 8, CAP = 9;
/** Heights and places on the boat, metres. Front is -z. */
const MAST_Z = -0.55, MAST_TOP = 6.1, BOOM_Y = 0.95, BOOM = 2.45;

type P = readonly [number, number, number];

/** A small builder: corners with a normal, a material, and for sails the turning point and the belly. */
class Parts {
  readonly at: number[] = [];
  readonly normal: number[] = [];
  readonly part: number[] = [];
  readonly index: number[] = [];

  corner(p: P, n: P, what: number, pivot = 0, belly = 0, high = 0): number {
    this.at.push(...p);
    this.normal.push(...n);
    this.part.push(what, pivot, belly, high);
    return this.at.length / 3 - 1;
  }
  face(what: number, ...p: readonly P[]): this {
    const [a, b, c] = p as unknown as [P, P, P];
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const, v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]] as const;
    const n: [number, number, number] = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n) || 1;
    const ids = p.map((q) => this.corner(q, [n[0] / l, n[1] / l, n[2] / l], what));
    for (let i = 2; i < ids.length; i++) this.index.push(ids[0]!, ids[i - 1]!, ids[i]!);
    return this;
  }
  /** A tube with few sides. */
  tube(what: number, a: P, b: P, r0: number, r1: number, sides: number, pivot = 0): this {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const, l = Math.hypot(...d), up = Math.abs(d[1]) > l * 0.8;
    const e1: P = up ? [1, 0, 0] : [d[2] / Math.hypot(d[0], d[2]), 0, -d[0] / Math.hypot(d[0], d[2])];
    const e2: P = [(d[1] * e1[2] - d[2] * e1[1]) / l, (d[2] * e1[0] - d[0] * e1[2]) / l, (d[0] * e1[1] - d[1] * e1[0]) / l];
    const first = this.at.length / 3;
    for (let i = 0; i < sides; i++) {
      const k = (i / sides) * Math.PI * 2, c = Math.cos(k), s = Math.sin(k), n: P = [e1[0] * c + e2[0] * s, e1[1] * c + e2[1] * s, e1[2] * c + e2[2] * s];
      this.corner([a[0] + n[0] * r0, a[1] + n[1] * r0, a[2] + n[2] * r0], n, what, pivot);
      this.corner([b[0] + n[0] * r1, b[1] + n[1] * r1, b[2] + n[2] * r1], n, what, pivot);
    }
    for (let i = 0; i < sides; i++) {
      const p = first + i * 2, q = first + ((i + 1) % sides) * 2;
      this.index.push(p, p + 1, q, q, p + 1, q + 1);
    }
    return this;
  }
  ball(what: number, [x, y, z]: P, r: number, flat: number, n: number): this {
    const first = this.at.length / 3, rows = Math.max(2, n >> 1);
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= n; i++) {
      const a = (j / rows) * Math.PI, b = (i / n) * Math.PI * 2, nx = Math.sin(a) * Math.cos(b), ny = Math.cos(a), nz = Math.sin(a) * Math.sin(b);
      this.corner([x + nx * r, y + ny * r * flat, z + nz * r], [nx, ny, nz], what);
    }
    for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) {
      const p = first + j * (n + 1) + i;
      this.index.push(p, p + 1, p + n + 1, p + 1, p + n + 2, p + n + 1);
    }
    return this;
  }
  /** A sail from luff to leech: "edge" gives both ends of each row. Its belly goes to the right, and the shader turns it round. */
  sail(what: number, rows: number, across: number, edge: (k: number) => readonly [front: P, back: P], belly: number): this {
    const first = this.at.length / 3;
    for (let j = 0; j <= rows; j++) {
      const k = j / rows, [a, b] = edge(k);
      for (let i = 0; i <= across; i++) {
        const g = i / across, deep = Math.sin(Math.min(1, g * 1.25) ** 0.8 * Math.PI * 0.86) * Math.sin((1 - k) * 2.5 + 0.35);
        const slope = Math.cos(Math.min(1, g * 1.25) ** 0.8 * Math.PI * 0.86);
        this.corner([a[0] + (b[0] - a[0]) * g, a[1] + (b[1] - a[1]) * g, a[2] + (b[2] - a[2]) * g], [1, 0.12 * (k - 0.4), -slope * 0.5], what, a[2], deep * belly, k);
      }
    }
    for (let j = 0; j < rows; j++) for (let i = 0; i < across; i++) {
      const p = first + j * (across + 1) + i, q = p + across + 1;
      this.index.push(p, q, p + 1, p + 1, q, q + 1);
    }
    return this;
  }
  geometry(): InstancedBufferGeometry {
    const g = new InstancedBufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.at), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.normal), 3));
    g.setAttribute('aPart', new BufferAttribute(new Float32Array(this.part), 4));
    g.setIndex(this.index);
    g.instanceCount = 0;
    return g;
  }
}

/** Half width and height of the side of the hull from the bow (0) to the stern (1). */
const RIBS: readonly (readonly [z: number, half: number, keel: number, side: number])[] = [
  [-2.1, 0.05, 0.02, 0.56], [-1.5, 0.42, -0.1, 0.5], [-0.6, 0.72, -0.14, 0.45], [0.6, 0.84, -0.12, 0.42], [2.1, 0.74, -0.04, 0.42],
];

function dinghy(near: boolean): InstancedBufferGeometry {
  const s = new Parts(), ribs = near ? RIBS : [RIBS[0]!, RIBS[2]!, RIBS[4]!];
  for (let i = 1; i < ribs.length; i++) {
    const [z0, w0, k0, h0] = ribs[i - 1]!, [z1, w1, k1, h1] = ribs[i]!;
    for (const e of [1, -1]) {
      const a: P = [w0 * e, h0, z0], b: P = [w1 * e, h1, z1], c: P = [w1 * 0.8 * e, k1, z1], d: P = [w0 * 0.8 * e, k0, z0];
      if (e > 0) s.face(HULL, a, b, c, d);
      else s.face(HULL, d, c, b, a);
      if (!near) continue;
      // The side deck, and inside it the lower floor.
      const a1: P = [Math.max(0, w0 - 0.26) * e, h0, z0], b1: P = [(w1 - 0.26) * e, h1, z1];
      if (e > 0) s.face(HULL, a1, b1, b, a);
      else s.face(HULL, a, b, b1, a1);
      const a2: P = [a1[0], 0.16, z0], b2: P = [b1[0], 0.16, z1];
      if (i > 2) {
        if (e > 0) s.face(DECK, a1, a2, b2, b1).face(DECK, a2, [0, 0.16, z0], [0, 0.16, z1], b2);
        else s.face(DECK, b1, b2, a2, a1).face(DECK, b2, [0, 0.16, z1], [0, 0.16, z0], a2);
      } else if (e > 0) s.face(HULL, [0, h0 + 0.03, z0], [0, h1 + 0.05, z1], b1, a1);
      else s.face(HULL, a1, b1, [0, h1 + 0.05, z1], [0, h0 + 0.03, z0]);
    }
    if (!near) s.face(HULL, [-w0, h0, z0], [-w1, h1, z1], [w1, h1, z1], [w0, h0, z0]);
  }
  const [, sw, sk, sh] = RIBS[4]!;
  s.face(HULL, [sw, sh, 2.1], [-sw, sh, 2.1], [-sw * 0.8, sk, 2.1], [sw * 0.8, sk, 2.1]);
  s.tube(SPAR, [0, 0.4, MAST_Z], [0, MAST_TOP, MAST_Z + 0.08], 0.045, 0.028, near ? 5 : 3);
  s.sail(MAIN, near ? 7 : 3, near ? 5 : 2, (k) => {
    // A full leech, as on a modern dinghy.
    const out = BOOM * (1 - k) ** 0.72 * (1 - 0.04 * k) + 0.3 * k ** 2, y = BOOM_Y + (MAST_TOP - 0.12 - BOOM_Y) * k;
    return [[0, y, MAST_Z + 0.05], [0, y + 0.1 * (1 - k), MAST_Z + 0.05 + out]];
  }, 0.36);
  s.sail(JIB, near ? 5 : 2, near ? 4 : 1, (k) => [[0, 0.62 + 4 * k, -1.98 + 1.32 * k], [0, 0.66 + 3.96 * k, -1.98 + 1.32 * k + 1.72 * (1 - k)]], 0.24);
  // The big sail of the run: its belly is so deep that the whole sheet is given as it stands, on the right side.
  const rows = near ? 6 : 3, across = near ? 6 : 3, first = s.at.length / 3;
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= across; i++) {
    const k = j / rows, g = i / across, a = -0.35 + g * 2.35, wide = Math.sin(k * 2.55 + 0.5) ** 0.8 * (1 - k ** 5), y = 0.9 + 4.35 * k;
    const x = (0.55 - Math.cos(a) * 0.7 + 0.95 * g) * 1.25 * wide + 0.25 * (1 - k) * g, z = -2.75 + 2.2 * k ** 1.5 + (1.9 * g - Math.sin(a) * 1.35) * wide;
    s.corner([x, y, z], [-Math.sin(a) * 0.5 + 0.3, 0.45 * (k - 0.35), -Math.cos(a * 0.7)], SPIN, 0, 0, k);
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < across; i++) {
    const p = first + j * (across + 1) + i, q = p + across + 1;
    s.index.push(p, q, p + 1, p + 1, q, q + 1);
  }
  if (near) s.tube(SPAR, [0, BOOM_Y, MAST_Z + 0.05], [0, BOOM_Y + 0.08, MAST_Z + BOOM], 0.032, 0.028, 4, MAST_Z + 0.05).tube(SPAR, [0, 0.55, -2], [0, 0.72, -2.75], 0.03, 0.025, 4);
  // Two people on the windward side: legs inside, bodies leaning out. Drawn on the left, and the shader changes the side.
  for (const [z, big] of [[0.05, 1], [1.05, 0.96]] as const) {
    const q = (x: number, y: number, dz = 0): P => [x, 0.45 + y * big, z + dz];
    if (!near) {
      s.tube(JACKET, q(-0.6, 0.02), q(-0.92, 0.72), 0.17, 0.15, 4).ball(CAP, q(-0.98, 0.9), 0.14, 1, 4);
      continue;
    }
    s.tube(JACKET, q(-0.66, 0.05), q(-0.9, 0.6), 0.17, 0.19, 6).tube(JACKET, q(-0.9, 0.6), q(-0.94, 0.7), 0.19, 0.06, 6);
    for (const dz of [-0.1, 0.1]) s.tube(SUIT, q(-0.64, 0.05, dz), q(-0.22, 0.02, dz), 0.085, 0.07, 4).tube(SUIT, q(-0.22, 0.02, dz), q(-0.16, -0.27, dz), 0.065, 0.05, 4);
    s.tube(SUIT, q(-0.88, 0.55, -0.16), q(-0.5, 0.38, -0.2), 0.055, 0.045, 4).tube(SUIT, q(-0.88, 0.55, 0.16), q(-0.52, 0.36, 0.22), 0.055, 0.045, 4);
    s.ball(SKIN, q(-0.97, 0.86), 0.115, 1.1, 6).ball(CAP, q(-0.985, 0.9), 0.125, 0.8, 6);
  }
  return s.geometry();
}

const HULLS = [0xf3f4f2, 0xf3f4f2, 0xeef0ee, 0xe4e8ea, 0xf0ead8, 0x1d2f4f, 0xb8322c, 0x2a6a8e, 0x3c4146, 0xe0b23a] as const;
const SPINS = [0xd8352e, 0x1f62b5, 0xf2c02e, 0x2c9b5a, 0xf0f0ea, 0xe8702a, 0x6b3a8e, 0x19a0b0, 0xe0447c, 0x20263a] as const;
const JACKETS = [0xd8352e, 0x1f62b5, 0xf0c52e, 0x2b2f36, 0xe8702a, 0x3a9a63, 0x8f969c] as const;
const WATER_LIFT = 0.02;

/** All shaders of the boats turn a corner in the same way. Kept in one place for the boat and its wake. */
const TURN = /* glsl */ `
  float tc = cos( iAt.w ), ts = sin( iAt.w );
  mat3 toWorld = mat3( tc, 0.0, ts, 0.0, 1.0, 0.0, - ts, 0.0, tc );`;

function material(): MeshLambertMaterial {
  const m = new MeshLambertMaterial({ side: DoubleSide });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = shared.uTime;
    shader.uniforms.uDaylight = shared.uDaylight;
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', /* glsl */ `
        attribute vec4 aPart; attribute vec4 iAt; attribute vec4 iTrim; attribute vec4 iSet; attribute vec4 iLook; attribute vec3 iSpin; attribute vec3 iCrew;
        uniform float uTime;
        varying vec3 vPaint; varying float vSail; varying float vHere;
        void main() {
          ${TURN}
          // iTrim: lean to the right, bow up, angle of the boom (right is +), side of the sails. iSet: flapping, big sail, how far the crew leans out, how much of the boat is there.
          float what = aPart.x, side = iTrim.w, seed = iLook.w;
          float cr = cos( iTrim.x ), sr = sin( iTrim.x ), cp = cos( iTrim.y ), sp = sin( iTrim.y );
          mat3 lean = mat3( cr, - sr, 0.0, sr, cr, 0.0, 0.0, 0.0, 1.0 );
          mat3 nod = mat3( 1.0, 0.0, 0.0, 0.0, cp, sp, 0.0, - sp, cp );
          mat3 body = toWorld * nod * lean;
          bool boom = what == ${MAIN}.0 || ( what == ${SPAR}.0 && aPart.y != 0.0 ), jib = what == ${JIB}.0;
          vec3 own = position, face = normal;
          if ( boom || jib ) {
            float flap = iSet.x * sin( uTime * 11.0 + seed * 40.0 + position.z * 2.6 - aPart.w * 3.0 );
            float a = iTrim.z * ( jib ? 0.82 : 1.0 - 0.16 * aPart.w ) + flap * 0.06;
            float c = cos( a ), s = sin( a ), r = position.z - aPart.y, out_ = aPart.z * ( side * ( 1.0 - iSet.x ) + flap * 0.8 );
            own = vec3( s * r + c * out_, position.y, aPart.y + c * r - s * out_ );
            vec3 n = vec3( normal.x, normal.y * side, normal.z * side * ( 1.0 - iSet.x ) );
            face = vec3( c * n.x + s * n.z, n.y, c * n.z - s * n.x );
          } else if ( what == ${SPIN}.0 ) {
            float breathe = 1.0 + 0.035 * sin( uTime * 1.7 + seed * 50.0 + aPart.w * 3.0 );
            own = mix( vec3( 0.0, position.y * 0.3 + 0.5, - 1.9 ), vec3( position.x * side * breathe, position.y, position.z * breathe ), iSet.y );
            face = vec3( normal.x, normal.y * side, normal.z * side );
            if ( iSet.y < 0.03 ) own = vec3( 0.0, 0.5, - 1.9 );
          } else if ( what > ${SPIN}.5 ) {
            // In no wind the crew sits in the middle of the boat.
            float up = max( 0.0, own.y - 0.45 );
            own.x = ( own.x + ( 1.0 - iSet.z ) * ( 0.3 + up * 0.3 ) - iSet.z * up * 0.35 ) * side;
            own.y -= iSet.z * up * 0.16;
            face.x *= side;
          }
          vPaint = what == ${HULL}.0 ? iLook.rgb : what == ${DECK}.0 ? vec3( 0.42, 0.44, 0.45 ) : what == ${SPAR}.0 ? vec3( 0.1, 0.105, 0.11 )
            : what == ${SPIN}.0 ? ( aPart.w > 0.62 && seed > 0.45 ? vec3( 0.86 ) : iSpin ) : what == ${JACKET}.0 ? iCrew : what == ${SUIT}.0 ? vec3( 0.02, 0.022, 0.027 )
            : what == ${SKIN}.0 ? mix( vec3( 0.68, 0.42, 0.28 ), vec3( 0.2, 0.1, 0.05 ), step( 0.82, fract( seed * 13.0 + position.z ) ) ) : what == ${CAP}.0 ? mix( vec3( 0.75 ), vec3( 0.07, 0.05, 0.04 ), step( 0.4, fract( seed * 29.0 + step( 0.5, position.z ) * 0.37 ) ) )
            : vec3( 0.84, 0.85, 0.82 ) * ( 0.965 + 0.035 * step( 0.12, fract( aPart.w * 4.0 ) ) );
          vSail = boom && what != ${SPAR}.0 || jib || what == ${SPIN}.0 ? 1.0 : 0.0;
          vHere = iSet.w;`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = body * face;')
      .replace('#include <begin_vertex>', 'vec3 transformed = body * own + iAt.xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', /* glsl */ `
        uniform float uDaylight; varying vec3 vPaint; varying float vSail; varying float vHere;
        void main() {
          if ( vHere < 0.99 && fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) >= vHere ) discard;`)
      .replace('#include <color_fragment>', 'diffuseColor.rgb = vPaint;')
      // Thin cloth: the daylight on the other side comes through.
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vPaint * vSail * 0.3 * uDaylight;');
  };
  m.customProgramCacheKey = () => 'race-dinghy';
  return m;
}

/** A flat white trail behind each boat, thinner to the end. */
function wakes(at: InstancedBufferAttribute, set: InstancedBufferAttribute): Mesh<InstancedBufferGeometry, MeshBasicMaterial> {
  const g = new InstancedBufferGeometry(), rows = 5, p: number[] = [], index: number[] = [];
  for (let j = 0; j <= rows; j++) for (const x of [-1, 0, 1]) p.push(x, 0, j / rows);
  for (let j = 0; j < rows; j++) for (const i of [0, 1]) {
    const a = j * 3 + i;
    index.push(a, a + 3, a + 1, a + 1, a + 3, a + 4);
  }
  g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3));
  g.setIndex(index);
  g.setAttribute('iAt', at);
  g.setAttribute('iFoam', set);
  g.instanceCount = 0;
  const m = new MeshBasicMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = shared.uTime;
    shader.uniforms.uDaylight = shared.uDaylight;
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', `attribute vec4 iAt; attribute vec4 iFoam; varying vec3 vFoam;\nvoid main() {\n${TURN}\nfloat far = position.z;`)
      .replace('#include <begin_vertex>', /* glsl */ `
        vec3 transformed = toWorld * vec3( position.x * ( 0.45 + far * ( 0.7 + iFoam.x * 0.16 ) ), 0.0, 1.3 + far * ( 1.0 + iFoam.x * 2.1 ) ) + vec3( iAt.x, iFoam.y, iAt.z );
        vFoam = vec3( position.x, far, iFoam.z );`);
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', 'uniform float uTime; uniform float uDaylight; varying vec3 vFoam;\nvoid main() {')
      .replace('#include <color_fragment>', /* glsl */ `
        // Two lines at the sides and some foam in the middle.
        float edge = smoothstep( 0.45, 0.85, abs( vFoam.x ) ) * ( 1.0 - smoothstep( 0.85, 1.0, abs( vFoam.x ) ) );
        float middle = ( 1.0 - smoothstep( 0.1, 0.6, abs( vFoam.x ) ) ) * ( 1.0 - vFoam.y ) * ( 0.75 + 0.25 * sin( vFoam.y * 31.0 - uTime * 7.0 + vFoam.x * 9.0 ) );
        diffuseColor = vec4( vec3( 0.06 + 0.8 * uDaylight ), ( edge * 0.5 + middle * 0.75 ) * ( 1.0 - vFoam.y ) * vFoam.z );`);
  };
  m.customProgramCacheKey = () => 'race-wake';
  const mesh = new Mesh(g, m);
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  return mesh;
}

/** One list of boats for the graphics card. */
class List {
  readonly mesh: Mesh<InstancedBufferGeometry, MeshLambertMaterial>;
  count = 0;
  private readonly held: InstancedBufferAttribute[] = [];
  readonly at: Float32Array; readonly trim: Float32Array; readonly set: Float32Array; readonly look: Float32Array; readonly spin: Float32Array; readonly crew: Float32Array;

  constructor(g: InstancedBufferGeometry, m: MeshLambertMaterial, most: number) {
    const add = (name: string, size: number): Float32Array => {
      const a = new InstancedBufferAttribute(new Float32Array(most * size), size);
      a.setUsage(DynamicDrawUsage);
      g.setAttribute(name, a);
      this.held.push(a);
      return a.array as Float32Array;
    };
    this.at = add('iAt', 4);
    this.trim = add('iTrim', 4);
    this.set = add('iSet', 4);
    this.look = add('iLook', 4);
    this.spin = add('iSpin', 3);
    this.crew = add('iCrew', 3);
    this.mesh = new Mesh(g, m);
    this.mesh.frustumCulled = false;
  }
  send(): void {
    this.mesh.geometry.instanceCount = this.count;
    this.mesh.visible = this.count > 0;
    for (const a of this.held) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.count * a.itemSize);
      if (this.count) a.needsUpdate = true;
    }
  }
}

/** From here a boat has the simple shape, metres, for each level. */
const NEAR = { low: 45, medium: 110, high: 190 } as const;
/** Nobody sees the wake of a dinghy from further away. */
const WAKE_REACH = 900;

export class Dinghies {
  readonly meshes: readonly Mesh[];
  private readonly near: List;
  private readonly far: List;
  private readonly wake: Mesh<InstancedBufferGeometry, MeshBasicMaterial>;
  private readonly wakeAt: InstancedBufferAttribute;
  private readonly foam: InstancedBufferAttribute;
  private readonly colours: { hull: Color; spin: Color; crew: Color }[];
  /** For each boat: boom, side of the sails, big sail, heel and lean of the crew. They follow softly. */
  private readonly eased: Float32Array;

  constructor(most: number) {
    const m = material();
    this.near = new List(dinghy(true), m, most);
    this.far = new List(dinghy(false), m, most);
    this.wakeAt = new InstancedBufferAttribute(new Float32Array(most * 4), 4);
    this.foam = new InstancedBufferAttribute(new Float32Array(most * 4), 4);
    this.wakeAt.setUsage(DynamicDrawUsage);
    this.foam.setUsage(DynamicDrawUsage);
    this.wake = wakes(this.wakeAt, this.foam);
    this.meshes = [this.near.mesh, this.far.mesh, this.wake];
    this.near.mesh.name = 'dinghies';
    this.eased = new Float32Array(most * 5);
    const pick = (list: readonly number[], a: number, b: number) => new Color(list[Math.floor(hash2(a, b) * list.length)]!);
    this.colours = Array.from({ length: most }, (_, i) => ({ hull: pick(HULLS, i, 21), spin: pick(SPINS, i, 22), crew: pick(JACKETS, i, 23) }));
  }

  /** "open" is the share of the step that the race has not sailed yet. The boats stand between their last two places. */
  draw(boats: readonly Boat[], open: number, wind: Wind, dt: number, camera: Camera, level: 'low' | 'medium' | 'high', show: number, sea: (x: number, z: number, near: boolean) => number): void {
    const { near, far, eased } = this, p = camera.position, calm = Math.min(1, wind.force / 7), reach = NEAR[level];
    near.count = far.count = 0;
    let trails = 0;
    for (const b of boats) {
      if (b.mode === 'ashore' || b.here * show <= 0.01) continue;
      const x = b.lastX + (b.x - b.lastX) * open, z = b.lastZ + (b.z - b.lastZ) * open, yaw = b.lastYaw + turn(b.yaw - b.lastYaw) * open;
      const away = Math.hypot(x - p.x, p.y, z - p.z), close = away < 160;
      const h = turn(yaw - wind.from), angle = Math.abs(h), e = b.id * 5;
      // The boom goes as far out as the wind asks, and a loose sail points where the wind blows.
      const out = Math.min(1.38, Math.max(0.2, (angle - 0.4) * 0.68)), free = Math.min(1.5, angle);
      const boom = (out + (free - out) * b.loose) * b.side, run = b.mode === 'race' && (b.leg === 1 || b.leg === 3) && !b.turning && angle > 1.75 && b.since > 3 ? 1 : 0;
      const press = (1 - b.loose) * calm * (0.35 + 0.65 * Math.sin(Math.min(Math.PI - 0.35, angle)));
      const k = dt ? 1 - Math.exp(-dt * 3.2) : Number(eased[e + 1] === 0);
      const ease = (i: number, want: number, rate = k): number => (eased[e + i]! += (want - eased[e + i]!) * rate);
      const sail = ease(0, boom), side = ease(1, b.side), spin = ease(2, run, k * 0.45), heel = ease(3, (0.05 + 0.27 * press) * b.side), hike = ease(4, press * (angle < 2 ? 1 : 0.45));
      const list = away < reach ? near : far, n = list.count++, c = this.colours[b.id]!;
      const t = shared.uTime.value, wave = sea(x, z, close), bob = close ? 0.5 : 1;
      const pitch = (close ? (sea(x + Math.sin(yaw) * 1.7, z - Math.cos(yaw) * 1.7, true) - sea(x - Math.sin(yaw) * 1.7, z + Math.cos(yaw) * 1.7, true)) * 0.28 : 0) + 0.018 * bob * Math.sin(t * 1.9 + b.luck * 60) + 0.02 * Math.min(1, b.speed / 4);
      list.at.set([x, wave + WATER_LIFT, z, yaw], n * 4);
      list.trim.set([heel + 0.025 * Math.sin(t * 1.3 + b.luck * 90), pitch, sail, side < 0 ? -1 : 1], n * 4);
      list.set.set([b.loose, spin, Math.max(0, hike), b.here * show], n * 4);
      list.look.set([c.hull.r, c.hull.g, c.hull.b, b.luck], n * 4);
      c.spin.toArray(list.spin, n * 3);
      c.crew.toArray(list.crew, n * 3);
      if (b.speed > 0.5 && away < WAKE_REACH && level !== 'low') {
        this.wakeAt.setXYZW(trails, x, 0, z, yaw);
        this.foam.setXYZW(trails++, b.speed, wave + 0.03, Math.min(1, (b.speed - 0.5) / 2) * b.here * show * Math.min(1, (WAKE_REACH - away) / 250), 0);
      }
    }
    near.send();
    far.send();
    this.wake.geometry.instanceCount = trails;
    this.wake.visible = trails > 0;
    for (const a of [this.wakeAt, this.foam]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, trails * 4);
      if (trails) a.needsUpdate = true;
    }
  }

  /** The sails take their places at once, after a jump. */
  reset(): void {
    this.eased.fill(0);
  }

  dispose(): void {
    for (const m of this.meshes) {
      m.geometry.dispose();
      (m.material as MeshLambertMaterial).dispose();
    }
  }
}
