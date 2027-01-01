/** Small things that the wind and the sea move: flags on poles, and buoys. */
import {
  DoubleSide, DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedBufferGeometry, InstancedMesh, Matrix4, Mesh, MeshLambertMaterial, PlaneGeometry, Quaternion, Vector3, type BufferGeometry, type Material,
} from 'three';
import { PLACE, type PlaceData } from '../../core/city';
import { shared } from '../atmosphere';
import { SolidBuffer } from '../build/solid-buffer';
import { solidGeometry, bounds } from './meshes';
import { waterTime, waveHeight } from '../water';

const MAX_FLAGS = 64;

export class Flags {
  readonly mesh: Mesh<InstancedBufferGeometry, MeshLambertMaterial>;
  private readonly item = new InstancedBufferAttribute(new Float32Array(MAX_FLAGS * 4), 4).setUsage(DynamicDrawUsage) as InstancedBufferAttribute;
  private readonly sets = new Set<Float32Array>();

  constructor() {
    const plane = new PlaneGeometry(2.1, 1.15, 14, 3).translate(1.05, -0.62, 0);
    const g = new InstancedBufferGeometry();
    for (const [name, a] of Object.entries(plane.attributes)) g.setAttribute(name, a);
    g.setIndex(plane.index);
    g.setAttribute('aFlag', this.item);
    g.instanceCount = 0;
    const material = new MeshLambertMaterial({ side: DoubleSide });
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, shared);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 aFlag; varying vec2 vCloth; flat varying float vDesign; uniform vec3 uWind; uniform float uTime;')
        .replace('#include <beginnormal_vertex>', /* glsl */ `
          float force = length( uWind.xz );
          vec2 way = force > 0.1 ? uWind.xz / force : vec2( 1.0, 0.0 );
          float lift = smoothstep( 0.5, 9.0, force );
          float phase = position.x * 3.6 - uTime * ( 3.0 + force * 0.65 ) + aFlag.x;
          float swing = sin( phase ) * 0.17 * position.x * ( 0.25 + lift );
          vec3 objectNormal = normalize( vec3( - way.y, 0.0, way.x ) + vec3( way.x, 0.0, way.y ) * cos( phase ) * 0.55 );`)
        .replace('#include <begin_vertex>', /* glsl */ `
          vec3 transformed;
          {
            // In light air the cloth hangs down along the pole.
            float along = position.x * mix( 0.22, 1.0, lift );
            float drop = position.x * ( 1.0 - lift ) * 0.85;
            vec2 flat2 = way * along + vec2( - way.y, way.x ) * swing;
            transformed = aFlag.xyz + vec3( flat2.x, position.y - drop + sin( phase * 0.7 ) * 0.04 * position.x, flat2.y );
          }
          vCloth = uv; vDesign = aFlag.w;`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vCloth; flat varying float vDesign;')
        .replace('#include <color_fragment>', /* glsl */ `
          {
            vec2 q = vCloth;
            vec3 c;
            if ( vDesign < 0.5 ) c = q.x < 0.333 ? vec3( 0.02, 0.06, 0.3 ) : q.x < 0.667 ? vec3( 0.85 ) : vec3( 0.55, 0.02, 0.03 );
            else if ( vDesign < 1.5 ) c = mix( vec3( 0.01, 0.04, 0.22 ), vec3( 0.85, 0.6, 0.08 ), step( length( ( q - 0.5 ) * vec2( 1.8, 1.0 ) ), 0.26 ) );
            else if ( vDesign < 2.5 ) c = abs( q.x - 0.5 ) < 0.07 || abs( q.y - 0.5 ) < 0.12 ? vec3( 0.6, 0.02, 0.03 ) : vec3( 0.86 );
            else if ( vDesign < 3.5 ) c = q.y > 0.5 ? vec3( 0.03, 0.25, 0.42 ) : vec3( 0.86 );
            else c = mod( floor( q.y * 5.0 ), 2.0 ) < 0.5 ? vec3( 0.02, 0.09, 0.32 ) : vec3( 0.86 );
            diffuseColor.rgb = c;
          }`);
    };
    material.customProgramCacheKey = () => 'fp-flag';
    this.mesh = new Mesh(g, material);
    this.mesh.frustumCulled = false;
    this.mesh.name = 'flags';
    this.mesh.visible = false;
  }

  add(set: Float32Array): void {
    if (set.length) this.sets.add(set);
    this.rebuild();
  }

  remove(set: Float32Array): void {
    if (this.sets.delete(set)) this.rebuild();
  }

  private rebuild(): void {
    let n = 0;
    for (const set of this.sets) {
      for (let k = 0; k < set.length && n < MAX_FLAGS; k += 4) this.item.array.set(set.subarray(k, k + 4), n++ * 4);
    }
    this.item.needsUpdate = true;
    this.mesh.geometry.instanceCount = n;
    this.mesh.visible = n > 0;
  }
}

/** Navigation buoys: red cans and green cones. They ride on the waves. */
export class Buoys {
  readonly group = new Group();
  private readonly meshes: { mesh: InstancedMesh<BufferGeometry, Material>; at: [number, number][] }[] = [];
  private readonly matrix = new Matrix4();
  private readonly position = new Vector3();
  private readonly turn = new Quaternion();
  private readonly up = new Vector3(0, 1, 0);
  private readonly slope = new Vector3();
  private readonly size = new Vector3(1, 1, 1);

  /** "like" are the buoys of the area that was here first: one that both areas know keeps its colour. */
  constructor(places: PlaceData, material: Material, owns: (x: number, z: number) => boolean = () => true, like: PlaceData | null = null) {
    const sides: [number, number][][] = [[], []];
    for (let i = 0; i < places.count; i++) {
      const x = places.x[i]!, z = places.z[i]!;
      if (places.type[i] !== PLACE.buoy || !owns(x, z)) continue;
      let side = i;
      for (let k = 0; like && k < like.count; k++) if (like.type[k] === PLACE.buoy && Math.hypot(like.x[k]! - x, like.z[k]! - z) < 5) side = k;
      sides[side & 1]!.push([x, z]);
    }
    for (const [k, at] of sides.entries()) {
      if (!at.length) continue;
      const out = new SolidBuffer();
      const colour = k ? 0x1d7a45 : 0xc22a22;
      out.at(0, 0, 0).paint(0x24282a).tube(0, 0, -0.6, 0.05, 0.95, 1.05, 12, true);
      out.paint(colour).tube(0, 0, 0.05, 0.75, 1.05, 0.9, 12, true);
      for (const [x, z] of [[0.55, 0.55], [-0.55, 0.55], [0.55, -0.55], [-0.55, -0.55]] as const) out.bar(x, 0.7, z, x * 0.35, 2.5, z * 0.35, 0.05);
      out.tube(0, 0, 1.3, 2.2, 0.42, 0.3, 8, true);
      if (k) out.tube(0, 0, 2.6, 3.2, 0.32, 0.02, 8, true);
      else out.tube(0, 0, 2.6, 3.15, 0.26, 0.26, 8, true);
      out.paint(k ? 0x8dffb5 : 0xff8a70, 1).box(0, 2.55, 0, 0.16, 0.16, 0.16, true);
      const built = out.build();
      const mesh = new InstancedMesh(solidGeometry(built, bounds(-2, -2, 4, built.yMin, built.yMax, 0)), material, at.length);
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.name = 'buoys';
      this.meshes.push({ mesh, at });
      this.group.add(mesh);
    }
  }

  /** Another area brings its own buoys for these places. */
  drop(gone: (x: number, z: number) => boolean): void {
    for (const m of this.meshes) m.at = m.at.filter(([x, z]) => !gone(x, z));
  }

  update(tide: number, eye: Vector3): void {
    const t = waterTime();
    for (const { mesh, at } of this.meshes) {
      let shown = 0;
      for (let i = 0; i < at.length; i++) {
        const [x, z] = at[i]!;
        // Further away a buoy is smaller than a pixel.
        if (Math.hypot(x - eye.x, z - eye.z) > 1500) continue;
        const y = waveHeight(x, z, t);
        this.slope.set(waveHeight(x - 1, z, t) - waveHeight(x + 1, z, t), 1.6, waveHeight(x, z - 1, t) - waveHeight(x, z + 1, t)).normalize();
        this.turn.setFromUnitVectors(this.up, this.slope);
        mesh.setMatrixAt(shown++, this.matrix.compose(this.position.set(x, tide + y - 0.1, z), this.turn, this.size));
      }
      mesh.count = shown;
      mesh.visible = shown > 0;
      mesh.instanceMatrix.needsUpdate = true;
    }
  }
}
