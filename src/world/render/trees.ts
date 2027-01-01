/**
 * All trees. Close to the eye they are models with leaf cards, further away flat pictures of the same models that
 * turn to the camera. The pictures are taken once at the start. Both kinds follow the seasons and the wind.
 */
import {
  Color, DoubleSide, DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedBufferGeometry, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshDepthMaterial,
  MeshLambertMaterial, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial, WebGLRenderTarget, type BufferGeometry, type Texture, type WebGLRenderer,
} from 'three';
import type { GameContext } from '../../core/contracts';
import { LAMP_MAP_GLSL, shared } from '../atmosphere';
import { TREE_STRIDE, type TreeList } from '../build/trees';
import { broadleaf, conifer, leafPicture, palm } from './tree-shapes';

/** Models: two street trees, a tall park tree, a shrub, a conifer, a palm. */
const MODELS = 6;
const PICTURE = 256;
/** Between these distances the model gives way to the picture. */
const NEAR = 95;
const BLEND = 25;
const MAX_NEAR = 260;
/** The camera moves this far before the models are chosen again, and this far before the pictures are, metres. */
const NEAR_STEP = 5;
const FAR_STEP = 24;
/** Room for the pictures: the largest allowed number, and the trees of the ring outside it. */
const MAX_FAR = 11000;
const f1 = (v: number) => v.toFixed(1);

const LEAF_GLSL = /* glsl */ `
uniform float uSeason;
uniform float uAutumn;
uniform float uSnow;
varying float vTone;
/** Colour of bark, leaves, twigs, needles or palm leaves. r = random number of the leaf card. */
vec3 leafColour( float grey, float cell, float r ) {
  if ( cell < - 0.5 ) return vec3( 0.13, 0.105, 0.08 ) * ( 0.7 + 0.6 * vTone );
  if ( cell > 0.5 && cell < 1.5 ) return vec3( 0.112, 0.1, 0.086 ) * ( 0.45 + grey );
  vec3 c = mix( vec3( 0.075, 0.125, 0.028 ), vec3( 0.15, 0.2, 0.05 ), vTone );
  if ( cell > 1.5 ) c = cell > 2.5 ? vec3( 0.12, 0.17, 0.055 ) : vec3( 0.045, 0.085, 0.04 );
  vec3 fall = mix( vec3( 0.36, 0.2, 0.035 ), vec3( 0.32, 0.09, 0.03 ), fract( vTone * 7.0 + r * 0.6 ) );
  if ( cell < 0.5 ) c = mix( c, fall, smoothstep( r * 0.6, r * 0.6 + 0.4, uAutumn ) );
  return c * ( 0.35 + 1.05 * grey );
}
/** Screen pattern for the change between model and picture. */
float leafDither() { return fract( 52.9829189 * fract( dot( floor( gl_FragCoord.xy ), vec2( 0.06711056, 0.00583715 ) ) ) ); }
`;

/** The lamps shine from below: less light at the top of the crown and on leaves that look up. */
const LAMP_VERTEX = (height: string) => `vLamp = lampAt( transformed.xz ) * mix( 1.0, 0.28, smoothstep( 6.0, 16.0, ${height} ) ) * ( 0.75 - 0.3 * objectNormal.y );`;
const LAMP_FRAGMENT = 'totalEmissiveRadiance += ( diffuseColor.rgb + 0.004 ) * vec3( 1.0, 0.64, 0.32 ) * vLamp * uLamps * 1.3;';

const TURN = /* glsl */ `
  float wC = cos( aMore.x ), wS = sin( aMore.x );
  mat3 wRot = mat3( wC, 0.0, wS, 0.0, 1.0, 0.0, - wS, 0.0, wC );
`;
const MODEL_HEAD = 'attribute vec4 aTree; attribute vec2 aMore; attribute vec3 aLeaf; varying vec3 vLeaf; varying float vTone; varying vec2 vCard; varying float vRange; uniform vec3 uWind; uniform float uTime; uniform float uSeason;';
const LAMP_HEAD = `varying float vLamp;\n${LAMP_MAP_GLSL}`;
const MODEL_PLACE = /* glsl */ `
  vec3 transformed;
  {
    ${TURN}
    float breeze = length( uWind.xz );
    vec2 way = uWind.xz / ( breeze + 0.01 );
    float beat = sin( uTime * ( 1.1 + breeze * 0.06 ) + aTree.x * 0.13 + aTree.z * 0.17 );
    vec3 p = wRot * ( position * aTree.w );
    p.xz += way * aLeaf.z * breeze * 0.012 * ( 0.7 + 0.5 * beat ) * ( 0.3 + aTree.w * 0.09 );
    if ( aLeaf.x > - 0.5 ) p += 0.035 * min( breeze * 0.14, 1.6 ) * sin( uTime * vec3( 5.1, 6.3, 4.4 ) + position.yzx * 31.0 + aLeaf.y * 6.3 + aTree.x );
    transformed = p + aTree.xyz;
    vLeaf = aLeaf; vTone = aMore.y; vCard = uv; vRange = distance( aTree.xyz, cameraPosition );
    // A card that nobody can see shrinks to a point. To throw away its pixels one by one would cost much more.
    bool bare = aLeaf.x > - 0.5 && aLeaf.x < 0.5 && aLeaf.y < uSeason * 1.02;
    if ( bare && fract( aLeaf.y * 7.31 ) > 0.5 ) transformed = aTree.xyz;
  }`;
/**
 * A leaf card turns into a card with bare twigs when its time in autumn has come. Half of them go, so the branches can
 * be seen: MODEL_PLACE leaves them out, and the pictures of the trees do it here.
 */
const FALL = 'if ( cell > - 0.5 && cell < 0.5 && vLeaf.y < uSeason * 1.02 ) { cell = 1.0; card.x += 0.25; if ( fract( vLeaf.y * 7.31 ) > 0.5 ) discard; }';

/** Trees of one square, in one piece in the arrays of its list. */
interface Plot {
  tree: Float32Array;
  more: Float32Array;
  x0: number; x1: number; z0: number; z1: number;
  distance: number;
}

/** Side of these squares, metres. */
const PLOT = 125;

/**
 * Sorts a list into squares and works out the model and the tone of each tree. This is done once, so that a flight costs
 * only the choice of the squares.
 */
export function plots({ data, kind }: TreeList): Plot[] {
  const cells = new Map<number, number[]>();
  for (let i = 0, k = 0; k < data.length; i++, k += TREE_STRIDE) {
    const key = Math.floor(data[k]! / PLOT) * 65536 + Math.floor(data[k + 2]! / PLOT);
    const cell = cells.get(key);
    if (cell) cell.push(i);
    else cells.set(key, [i]);
  }
  const trees = new Float32Array(data.length), mores = new Float32Array(kind.length * 2);
  const out: Plot[] = [];
  let n = 0;
  for (const cell of cells.values()) {
    const from = n;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const i of cell) {
      const k = i * TREE_STRIDE;
      const x = data[k]!, z = data[k + 2]!, h = data[k + 3]!;
      trees.set(data.subarray(k, k + TREE_STRIDE), n * TREE_STRIDE);
      const r = Math.abs(Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1;
      mores[n * 2] = kind[i] === 1 ? 4 : kind[i] === 2 ? 5 : kind[i] === 3 || h < 3 ? 3 : h > 11 ? 2 : r < 0.5 ? 0 : 1;
      mores[n * 2 + 1] = r;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
      n++;
    }
    out.push({ tree: trees.subarray(from * TREE_STRIDE, n * TREE_STRIDE), more: mores.subarray(from * 2, n * 2), x0, x1, z0, z1, distance: 0 });
  }
  return out;
}

/** Half width of a crown, and the height where it begins, as shares of the height of the tree. */
const CROWN = { wide: 0.36, low: 0.18 };

/** True when the crown of a tree stands between two points. Meant for a few questions, not for every frame. */
export function crownBetween(plots: readonly Plot[], [ax, ay, az]: readonly [number, number, number], [bx, by, bz]: readonly [number, number, number]): boolean {
  const dx = bx - ax, dz = bz - az, square = dx * dx + dz * dz || 1;
  const x0 = Math.min(ax, bx) - 9, x1 = Math.max(ax, bx) + 9, z0 = Math.min(az, bz) - 9, z1 = Math.max(az, bz) + 9;
  for (const p of plots) {
    if (p.x1 < x0 || p.x0 > x1 || p.z1 < z0 || p.z0 > z1) continue;
    for (let k = 0; k < p.tree.length; k += TREE_STRIDE) {
      const x = p.tree[k]!, z = p.tree[k + 2]!, h = p.tree[k + 3]!;
      const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / square));
      if (Math.hypot(ax + dx * t - x, az + dz * t - z) > h * CROWN.wide) continue;
      const above = ay + (by - ay) * t - p.tree[k + 1]!;
      if (above > h * CROWN.low && above < h) return true;
    }
  }
  return false;
}

/** Width of one step of the distance below, metres. */
const RING = 40;
const bins = new Uint32Array(256);

/**
 * Distance inside which fewer than "limit" trees stand, in whole steps of 40 m. The squares come with the nearest first,
 * so the count can end early: most of the 75,000 trees of the city are never looked at.
 */
export function reachOf(plots: readonly Plot[], x: number, z: number, limit: number): number {
  bins.fill(0);
  /** No later square has a tree in these steps, and this many trees stand there. */
  let closed = 0, sure = 0;
  for (const { tree, distance } of plots) {
    while (closed < 255 && (closed + 1) * RING <= distance) sure += bins[closed++]!;
    if (sure >= limit || distance > 256 * RING) break;
    for (let k = 0; k < tree.length; k += TREE_STRIDE) {
      const dx = tree[k]! - x, dz = tree[k + 2]! - z;
      const b = (Math.sqrt(dx * dx + dz * dz) / RING) | 0;
      if (b < 256) bins[b]!++;
    }
  }
  let total = 0;
  let last = 0;
  while (last < 255 && total + bins[last]! < limit) total += bins[last++]!;
  return Math.max(1, last) * RING;
}

interface Slot {
  mesh: Mesh<InstancedBufferGeometry, MeshLambertMaterial>;
  tree: InstancedBufferAttribute;
  more: InstancedBufferAttribute;
  count: number;
}

const instanced = (count: number, size: number) => new InstancedBufferAttribute(new Float32Array(count * size), size).setUsage(DynamicDrawUsage) as InstancedBufferAttribute;

function upload(a: InstancedBufferAttribute, count: number): void {
  a.clearUpdateRanges();
  a.addUpdateRange(0, Math.max(1, count) * a.itemSize);
  a.needsUpdate = true;
}

export class Trees {
  readonly group = new Group();
  private readonly plots: Plot[] = [];
  private readonly slots: Slot[] = [];
  private readonly shapes: BufferGeometry[];
  private readonly leaves: Texture;
  private readonly uAutumn = { value: 0 };
  /** Leaves nearer to the camera than this begin to melt away, metres. */
  private readonly uClear = { value: 4.5 };
  /** Distance where the last trees are drawn. */
  private readonly uReach = { value: 2000 };
  private readonly uStrength = { value: 0.4 };
  private readonly farTree = instanced(MAX_FAR, 4);
  /** Model number and tone. */
  private readonly farMore = instanced(MAX_FAR, 2);
  private readonly far: Mesh<InstancedBufferGeometry>;
  private readonly shade: Mesh<InstancedBufferGeometry>;
  private lastX = Infinity;
  private lastY = Infinity;
  private lastZ = Infinity;
  private farX = Infinity;
  private farZ = Infinity;
  private limit = 0;

  constructor(renderer: WebGLRenderer) {
    this.group.name = 'trees';
    this.leaves = leafPicture();
    this.shapes = [broadleaf(5, 0.22, 0.36, 74), broadleaf(12, 0.3, 0.3, 66), broadleaf(31, 0.16, 0.42, 88), broadleaf(8, 0.04, 0.5, 40), conifer(3), palm(9)];
    for (let m = 0; m < MODELS; m++) this.slots.push(this.model(m));
    this.far = this.pictures(this.photograph(renderer), renderer.getContext().getContextAttributes()?.antialias === true);
    this.shade = this.shadows();
    this.group.add(...this.slots.map((s) => s.mesh), this.far, this.shade);
  }

  /** Is a tree in the way from a to b? */
  between(a: readonly [number, number, number], b: readonly [number, number, number]): boolean {
    return crownBetween(this.plots, a, b);
  }

  private model(m: number): Slot {
    const g = new InstancedBufferGeometry();
    const shape = this.shapes[m]!;
    for (const [name, a] of Object.entries(shape.attributes)) g.setAttribute(name, a);
    g.setIndex(shape.index);
    const tree = instanced(MAX_NEAR, 4), more = instanced(MAX_NEAR, 2);
    g.setAttribute('aTree', tree);
    g.setAttribute('aMore', more);
    g.instanceCount = 0;
    const uniforms = { ...shared, tLeaf: { value: this.leaves }, uAutumn: this.uAutumn, uClear: this.uClear };

    const material = new MeshLambertMaterial({ side: DoubleSide });
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\n${MODEL_HEAD}\n${LAMP_HEAD}`)
        .replace('#include <beginnormal_vertex>', `vec3 objectNormal;\n{ ${TURN} objectNormal = normalize( wRot * normal ); }`)
        .replace('#include <begin_vertex>', `${MODEL_PLACE}\n${LAMP_VERTEX('transformed.y - aTree.y')}`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${LEAF_GLSL}\nvarying vec3 vLeaf; varying vec2 vCard; varying float vRange; uniform sampler2D tLeaf; uniform vec3 uKeyDir; uniform vec3 uKeyColour; uniform float uLamps; uniform float uClear; varying float vLamp;`)
        .replace('#include <color_fragment>', /* glsl */ `
          float cell = vLeaf.x;
          vec2 card = vCard;
          ${FALL}
          vec4 leaf = texture2D( tLeaf, card );
          if ( cell > - 0.5 ) {
            // Small pictures lose their thin parts, so the limit falls with the distance.
            vec2 size = fwidth( card * vec2( 1024.0, 256.0 ) );
            float thin = cell > 0.5 && cell < 1.5 ? 0.52 : 0.32;
            if ( leaf.a * ( 1.0 + thin * max( 0.0, log2( max( size.x, size.y ) ) ) ) < 0.42 ) discard;
          }
          // Leaves and branches right in front of the camera melt away, so a tree never hides the bird.
          float melt = 1.0 - smoothstep( 0.55, 1.0, length( vViewPosition ) / uClear );
          if ( leafDither() < max( ( vRange - ${f1(NEAR)} ) / ${f1(BLEND)}, melt ) ) discard;
          diffuseColor.rgb = leafColour( leaf.r, cell, vLeaf.y );
          if ( cell > 0.5 && cell < 1.5 ) diffuseColor.rgb *= 1.7;
          if ( uSnow > 0.0 ) diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.8, 0.84, 0.9 ), uSnow * smoothstep( 0.35, 0.8, leaf.r ) * 0.75 );`)
        // The card is lit by the shape of the crown on both sides, so its normal must not flip.
        .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize( vNormal ); vec3 nonPerturbedNormal = normal;')
        .replace('#include <emissivemap_fragment>', /* glsl */ `
          ${LAMP_FRAGMENT}
          // Sun light that shines through the leaves.
          if ( cell > - 0.5 && cell < 0.5 ) totalEmissiveRadiance += diffuseColor.rgb * uKeyColour * 0.1 * pow( clamp( dot( normalize( - vViewPosition ), ( viewMatrix * vec4( uKeyDir, 0.0 ) ).xyz ), 0.0, 1.0 ), 3.0 );`);
    };
    material.customProgramCacheKey = () => 'fp-tree';

    const depth = new MeshDepthMaterial({ side: DoubleSide });
    depth.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${MODEL_HEAD}`).replace('#include <begin_vertex>', MODEL_PLACE);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vCard; varying vec3 vLeaf; uniform sampler2D tLeaf; uniform float uSeason;')
        .replace('#include <map_fragment>', `float cell = vLeaf.x; vec2 card = vCard; ${FALL} if ( cell > - 0.5 && texture2D( tLeaf, card ).a < 0.3 ) discard;`);
    };
    depth.customProgramCacheKey = () => 'fp-tree-depth';

    const mesh = new Mesh(g, material);
    mesh.customDepthMaterial = depth;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.renderOrder = 2;
    mesh.name = `tree model ${m}`;
    return { mesh, tree, more, count: 0 };
  }

  /**
   * Takes a picture of each model with leaves (lower row) and bare (upper row). Red = brightness, green = part of the
   * tree, blue = random number of the card.
   */
  private photograph(renderer: WebGLRenderer): Texture {
    const target = new WebGLRenderTarget(PICTURE * MODELS, PICTURE * 2, { generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter });
    target.texture.anisotropy = 2;
    const material = new ShaderMaterial({
      side: DoubleSide, toneMapped: false, fog: false,
      uniforms: { tLeaf: { value: this.leaves }, uSeason: { value: 0 } },
      vertexShader: 'attribute vec3 aLeaf; varying vec3 vLeaf; varying vec2 vCard; varying vec3 vN; void main() { vLeaf = aLeaf; vCard = uv; vN = normal; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
      fragmentShader: /* glsl */ `
        varying vec3 vLeaf; varying vec2 vCard; varying vec3 vN; uniform sampler2D tLeaf; uniform float uSeason;
        void main() {
          float cell = vLeaf.x; vec2 card = vCard;
          ${FALL}
          vec4 t = texture2D( tLeaf, card );
          if ( cell > - 0.5 && t.a < 0.35 ) discard;
          // The brightness holds the soft shape of the crown, so the flat picture looks round.
          float round = 0.62 + 0.3 * vN.y + 0.18 * vN.x;
          gl_FragColor = vec4( clamp( ( cell < - 0.5 ? 0.6 : t.r ) * round, 0.0, 1.0 ), ( cell + 1.0 ) / 4.0, vLeaf.y, 1.0 );
        }`,
    });
    const scene = new Scene();
    const camera = new OrthographicCamera(-0.52, 0.52, 1.02, -0.02, -2, 2);
    const mesh = new Mesh(this.shapes[0], material);
    mesh.frustumCulled = false;
    scene.add(mesh);
    const colour = renderer.getClearColor(new Color()).clone();
    const alpha = renderer.getClearAlpha();
    const { autoClear } = renderer;
    const { autoUpdate } = renderer.shadowMap;
    renderer.setClearColor(0x000000, 0);
    renderer.autoClear = false;
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(target);
    renderer.clear();
    target.scissorTest = true;
    for (let row = 0; row < 2; row++) {
      material.uniforms.uSeason!.value = row;
      for (let m = 0; m < MODELS; m++) {
        mesh.geometry = this.shapes[m]!;
        target.viewport.set(m * PICTURE, row * PICTURE, PICTURE, PICTURE);
        target.scissor.copy(target.viewport);
        renderer.setRenderTarget(target);
        renderer.render(scene, camera);
      }
    }
    renderer.setRenderTarget(null);
    renderer.setClearColor(colour, alpha);
    renderer.autoClear = autoClear;
    renderer.shadowMap.autoUpdate = autoUpdate;
    material.dispose();
    return target.texture;
  }

  private pictures(album: Texture, smooth: boolean): Mesh<InstancedBufferGeometry> {
    const quad = new PlaneGeometry(1.04, 1.04).translate(0, 0.5, 0);
    const g = new InstancedBufferGeometry();
    // The shader makes its own normals, but without this attribute Three.js would switch to flat shading.
    for (const name of ['position', 'uv', 'normal']) g.setAttribute(name, quad.attributes[name]!);
    g.setIndex(quad.index);
    g.setAttribute('aTree', this.farTree);
    g.setAttribute('aMore', this.farMore);
    g.instanceCount = 0;
    // With multisampling the edges and the bare twigs can be partly see-through without any sorting.
    const material = new MeshLambertMaterial({ side: DoubleSide, alphaToCoverage: smooth });
    if (smooth) material.defines = { SMOOTH_EDGES: '' };
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, shared, { tTrees: { value: album }, uAutumn: this.uAutumn, uReach: this.uReach });
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 aTree; attribute vec2 aMore; varying float vTone; varying vec3 vCard; varying float vRange; uniform float uReach;\n' + LAMP_HEAD)
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal;')
        .replace('#include <defaultnormal_vertex>', '')
        .replace('#include <normal_vertex>', '')
        .replace('#include <begin_vertex>', /* glsl */ `
          vec3 transformed;
          {
            vec2 way = cameraPosition.xz - aTree.xz;
            float range = length( way );
            way /= range + 1e-3;
            vRange = distance( aTree.xyz, cameraPosition );
            vec3 right = vec3( way.y, 0.0, - way.x );
            // Seen from above the card leans back, so trees never become thin lines.
            float steep = clamp( ( cameraPosition.y - aTree.y ) / ( range + 1.0 ), 0.0, 1.6 );
            vec3 up = normalize( vec3( - way.x * steep * 0.6, 1.0, - way.y * steep * 0.6 ) );
            // A tree that the model shows alone has no picture.
            float size = vRange < ${f1(NEAR)} ? 0.0 : aTree.w * ( 1.0 - smoothstep( uReach * 0.86, uReach, range ) );
            transformed = aTree.xyz + ( right * position.x + up * position.y ) * size;
            objectNormal = normalize( right * position.x * 1.1 + up * ( position.y - 0.35 ) + vec3( way.x, 0.25, way.y ) * 0.5 );
            vTone = aMore.y; vCard = vec3( uv, aMore.x );
            ${LAMP_VERTEX('position.y * size')}
          }`)
        .replace('#include <project_vertex>', '#include <project_vertex>\n vec3 transformedNormal = normalize( ( viewMatrix * vec4( objectNormal, 0.0 ) ).xyz );\n vNormal = transformedNormal;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${LEAF_GLSL}\nvarying vec3 vCard; varying float vRange; uniform sampler2D tTrees; uniform float uLamps; varying float vLamp;`)
        .replace('#include <emissivemap_fragment>', LAMP_FRAGMENT)
        .replace('#include <color_fragment>', /* glsl */ `
          vec2 at = vec2( ( vCard.z + clamp( vCard.x, 0.01, 0.99 ) ) / ${f1(MODELS)}, clamp( vCard.y, 0.01, 0.99 ) * 0.5 );
          vec4 t = texture2D( tTrees, at );
          vec4 bare = texture2D( tTrees, at + vec2( 0.0, 0.5 ) );
          // Leaves fall one card after the other, as on the models. Conifers and palms stay green.
          bool fallen = vCard.z < 3.5 && t.b < uSeason * 1.02 * max( t.a, 0.01 );
          if ( fallen || t.a < 0.05 ) t = bare;
          if ( leafDither() > ( vRange - ${f1(NEAR)} ) / ${f1(BLEND)} ) discard;
          float solid = max( t.a, 0.01 );
          t.rgb /= solid;
          float cell = floor( t.g * 4.0 + 0.5 ) - 1.0;
          float a;
          if ( fallen ) {
            // The sky shows through the twigs, but not through the branches.
            float twigs = clamp( t.g * 2.0, 0.0, 1.0 );
            a = solid * mix( 1.15, 0.5 - clamp( vRange / 6000.0, 0.0, 0.12 ), twigs );
            if ( cell > - 0.5 ) cell = 1.0;
          } else {
            // Small pictures lose their thin parts, so the limit falls with the distance.
            a = ( t.a - 0.4 / ( 1.0 + 0.4 * clamp( vRange / 500.0, 0.0, 1.4 ) ) ) * 4.0 + 0.5;
          }
          #ifdef SMOOTH_EDGES
            if ( a < 0.06 ) discard;
            diffuseColor.a = min( a, 1.0 );
          #else
            if ( a < leafDither() ) discard;
          #endif
          diffuseColor.rgb = leafColour( t.r * 1.25, cell, t.b ) * ( fallen ? 0.72 : 1.0 );
          if ( uSnow > 0.0 ) diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.8, 0.84, 0.9 ), uSnow * 0.55 * smoothstep( 0.3, 0.7, t.r ) );`)
        .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize( vNormal ); vec3 nonPerturbedNormal = normal;');
    };
    material.customProgramCacheKey = () => 'fp-tree-far';
    const mesh = new Mesh(g, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = 66;
    mesh.name = 'tree pictures';
    return mesh;
  }

  /** Soft shade on the ground, stretched away from the sun. It holds the far trees on the ground. */
  private shadows(): Mesh<InstancedBufferGeometry> {
    const flat = new PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    const g = new InstancedBufferGeometry();
    g.setAttribute('position', flat.attributes.position!);
    g.setIndex(flat.index);
    g.setAttribute('aTree', this.farTree);
    g.setAttribute('aMore', this.farMore);
    g.instanceCount = 0;
    const material = new ShaderMaterial({
      transparent: true, depthWrite: false, toneMapped: false,
      uniforms: { uKeyDir: shared.uKeyDir, uReach: this.uReach, uSeason: shared.uSeason, uStrength: this.uStrength },
      vertexShader: /* glsl */ `
        attribute vec4 aTree; varying vec2 vP; varying float vA; uniform vec3 uKeyDir; uniform float uReach; uniform float uSeason; uniform float uStrength;
        void main() {
          float range = distance( aTree.xyz, cameraPosition );
          float flatLength = length( uKeyDir.xz );
          vec2 sun = uKeyDir.xz / max( flatLength, 1e-3 );
          float reach = clamp( flatLength / max( uKeyDir.y, 0.12 ), 0.0, 3.0 );
          // Close trees throw a real shadow.
          vec2 p = position.xz * aTree.w * ( range < ${f1(NEAR)} ? 0.0 : 0.34 );
          p += sun * dot( p, sun ) * reach * 0.55 - sun * reach * aTree.w * 0.4;
          vP = position.xz;
          vA = uStrength * smoothstep( ${f1(NEAR)}, ${f1(NEAR + BLEND * 2)}, range ) * ( 1.0 - smoothstep( uReach * 0.7, uReach * 0.95, range ) ) * mix( 1.0, 0.45, uSeason );
          vec4 view = viewMatrix * vec4( aTree.x + p.x, aTree.y + 0.3, aTree.z + p.y, 1.0 );
          // A little nearer to the eye, so the slope of the ground does not cut the shade.
          view.xyz *= 1.0 - min( 0.9 / range, 0.02 );
          gl_Position = projectionMatrix * view;
        }`,
      fragmentShader: 'varying vec2 vP; varying float vA; void main() { float a = vA * ( 1.0 - smoothstep( 0.45, 1.0, length( vP ) ) ); if ( a < 0.004 ) discard; gl_FragColor = vec4( 0.03, 0.04, 0.07, a ); }',
    });
    const mesh = new Mesh(g, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = -19;
    mesh.name = 'tree shade';
    return mesh;
  }

  /** One tree mesh, to compile the shadow shader of the trees. */
  get sample(): Mesh {
    return this.slots[0]!.mesh;
  }

  /** "owns" keeps only the trees in the squares of one area. */
  add(list: TreeList, owns: (x: number, z: number) => boolean = () => true): void {
    this.plots.push(...plots(list).filter((p) => owns(p.x0, p.z0)));
    this.lastX = this.farX = Infinity;
  }

  /** Another area brings its own trees for these places. */
  drop(gone: (x: number, z: number) => boolean): void {
    for (let i = this.plots.length - 1; i >= 0; i--) if (gone(this.plots[i]!.x0, this.plots[i]!.z0)) this.plots.splice(i, 1);
    this.lastX = this.farX = Infinity;
  }

  /** autumn: 0 green, 1 all leaves coloured. sun: 0 to 1, strength of the direct light. */
  update(ctx: GameContext, autumn: number, sun: number): void {
    this.uAutumn.value = autumn;
    this.uStrength.value = 0.1 + 0.36 * sun;
    const { x, y, z } = ctx.camera.position;
    // As far as the bird, so it can always be seen, but no wide hole in the tree.
    this.uClear.value = Math.min(7, Math.max(4.5, ctx.camera.position.distanceTo(ctx.player.position) + 0.6));
    const { maxTrees } = ctx.quality;
    if (this.limit !== maxTrees || Math.hypot(x - this.farX, z - this.farZ) > FAR_STEP) {
      this.limit = maxTrees;
      this.farX = x;
      this.farZ = z;
      this.pickFar(x, z);
    }
    if (Math.abs(x - this.lastX) + Math.abs(y - this.lastY) + Math.abs(z - this.lastZ) < NEAR_STEP) return;
    this.lastX = x;
    this.lastY = y;
    this.lastZ = z;
    this.pickNear(x, y, z);
  }

  /** The trees that get a picture. The furthest distance follows from the allowed number of trees. */
  private pickFar(x: number, z: number): void {
    const { plots } = this;
    for (const p of plots) p.distance = Math.hypot(Math.max(0, p.x0 - x, x - p.x1), Math.max(0, p.z0 - z, z - p.z1));
    // Whole squares, the nearest first. The shader hides what is outside the limits, so the picture is exact.
    plots.sort((a, b) => a.distance - b.distance);
    const reach = (this.uReach.value = reachOf(plots, x, z, this.limit));
    const far = this.farTree.array, more = this.farMore.array;
    let n = 0;
    for (const p of plots) {
      const count = p.more.length / 2;
      if (p.distance > reach + FAR_STEP || n + count > MAX_FAR) break;
      far.set(p.tree, n * 4);
      more.set(p.more, n * 2);
      n += count;
    }
    this.far.geometry.instanceCount = this.shade.geometry.instanceCount = n;
    this.far.visible = this.shade.visible = n > 0;
    if (!n) return;
    upload(this.farTree, n);
    upload(this.farMore, n);
  }

  /** The trees that get a model. */
  private pickNear(x: number, y: number, z: number): void {
    // The choice is right until the camera has moved by one step.
    const most = NEAR + BLEND + NEAR_STEP;
    for (const s of this.slots) s.count = 0;
    for (const p of this.plots) {
      // The squares stay in the order of the last long step, so no early end here.
      if (x < p.x0 - most || x > p.x1 + most || z < p.z0 - most || z > p.z1 + most) continue;
      const { tree, more } = p;
      for (let i = 0, k = 0; k < tree.length; i += 2, k += TREE_STRIDE) {
        const dx = tree[k]! - x, dy = tree[k + 1]! - y, dz = tree[k + 2]! - z;
        if (dx * dx + dy * dy + dz * dz >= most * most) continue;
        const s = this.slots[more[i]!]!;
        if (s.count >= MAX_NEAR) continue;
        const a = s.tree.array, b = s.more.array, c = s.count++;
        a[c * 4] = tree[k]!;
        a[c * 4 + 1] = tree[k + 1]!;
        a[c * 4 + 2] = tree[k + 2]!;
        a[c * 4 + 3] = tree[k + 3]!;
        b[c * 2] = more[i + 1]! * 6.283;
        b[c * 2 + 1] = more[i + 1]!;
      }
    }
    for (const s of this.slots) {
      s.mesh.geometry.instanceCount = s.count;
      s.mesh.visible = s.count > 0;
      if (!s.count) continue;
      upload(s.tree, s.count);
      upload(s.more, s.count);
    }
  }
}
