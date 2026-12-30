/** Flat pictures on the ground: soft shadows below vehicles and people, light from head lamps, and droppings. */
import { AdditiveBlending, CustomBlending, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, NormalBlending, OneMinusSrcAlphaFactor, PlaneGeometry, ShaderMaterial, UniformsLib, UniformsUtils, ZeroFactor } from 'three';
import { fogForShaders, shared } from '../../world/atmosphere';

const VERTEX = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
attribute vec4 aSpot;
attribute vec4 aSize;
varying vec2 vP;
varying vec4 vSize;
void main() {
  vP = position.xz * 2.0;
  vSize = aSize;
  float c = cos( aSpot.w ), s = sin( aSpot.w );
  vec2 q = position.xz * 2.0 * abs( aSize.xy );
  vec3 at = aSpot.xyz + vec3( q.x * c - q.y * s, LIFT, q.x * s + q.y * c );
  TILT
  vec4 mvPosition = viewMatrix * vec4( at, 1.0 );
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

function build(name: string, most: number, order: number, material: ShaderMaterial): { mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>; spot: InstancedBufferAttribute; size: InstancedBufferAttribute } {
  const quad = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const g = new InstancedBufferGeometry();
  g.setAttribute('position', quad.attributes.position!);
  g.setIndex(quad.index);
  const spot = new InstancedBufferAttribute(new Float32Array(most * 4), 4).setUsage(DynamicDrawUsage) as InstancedBufferAttribute;
  const size = new InstancedBufferAttribute(new Float32Array(most * 4), 4).setUsage(DynamicDrawUsage) as InstancedBufferAttribute;
  g.setAttribute('aSpot', spot);
  g.setAttribute('aSize', size);
  g.instanceCount = 0;
  const mesh = new Mesh(g, material);
  mesh.name = name;
  mesh.frustumCulled = false;
  mesh.renderOrder = order;
  return { mesh, spot, size };
}

/** List of flat pictures that is filled again in each frame. */
export class Decals {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private readonly spot: InstancedBufferAttribute;
  private readonly size: InstancedBufferAttribute;
  private n = 0;

  constructor(name: string, private readonly most: number, order: number, material: ShaderMaterial) {
    const b = build(name, most, order, material);
    this.mesh = b.mesh;
    this.spot = b.spot;
    this.size = b.size;
  }

  begin(): void {
    this.n = 0;
  }

  /** a and b are the half sizes; c and d mean something else for each material. */
  add(x: number, y: number, z: number, yaw: number, a: number, b: number, c: number, d: number): void {
    if (this.n >= this.most) return;
    const o = this.n++ * 4;
    const p = this.spot.array, s = this.size.array;
    p[o] = x; p[o + 1] = y; p[o + 2] = z; p[o + 3] = yaw;
    s[o] = a; s[o + 1] = b; s[o + 2] = c; s[o + 3] = d;
  }

  end(): void {
    const { geometry } = this.mesh;
    geometry.instanceCount = this.n;
    this.mesh.visible = this.n > 0;
    if (!this.n) return;
    for (const a of [this.spot, this.size]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.n * 4);
      a.needsUpdate = true;
    }
  }
}

/** Soft dark shape. c = strength, d = 1 for a box, 0 for an oval. */
export function shadowDecals(most: number): Decals {
  const m = new ShaderMaterial({
    transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
    // The ground is multiplied, so fog and light on it stay right.
    blending: CustomBlending, blendSrc: ZeroFactor, blendDst: OneMinusSrcAlphaFactor,
    uniforms: { uDaylight: shared.uDaylight },
    vertexShader: VERTEX.replace('LIFT', '0.02').replace('TILT', '').replace(/#include <fog.*>/g, ''),
    fragmentShader: /* glsl */ `
      varying vec2 vP; varying vec4 vSize; uniform float uDaylight;
      void main() {
        vec2 edge = min( vSize.xy * 0.75, vec2( 0.42 ) );
        vec2 box = smoothstep( vec2( 0.0 ), edge, ( 1.0 - abs( vP ) ) * vSize.xy );
        float oval = 1.0 - smoothstep( 0.25, 1.0, length( vP ) );
        float a = mix( oval, box.x * box.y, vSize.w ) * vSize.z;
        gl_FragColor = vec4( 0.0, 0.0, 0.0, a );
      }`,
  });
  return new Decals('soft shadows', most, 2, m);
}

/** Light of head lamps on the road. The spot is the front of the vehicle; c = brightness, d = distance between the lamps. */
export function beamDecals(most: number): Decals {
  const m = new ShaderMaterial({
    transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -3, blending: AdditiveBlending,
    uniforms: { uLamps: shared.uLamps, wFogShape: fogForShaders.wFogShape, uWet: shared.uWet },
    vertexShader: VERTEX.replace('LIFT', '0.035').replace('TILT', '').replace(/#include <fog.*>/g, ''),
    fragmentShader: /* glsl */ `
      varying vec2 vP; varying vec4 vSize; uniform float uWet;
      void main() {
        // x across, y from the bumper (0) to the end of the light (1).
        float y = 0.5 - vP.y * 0.5;
        float x = vP.x * vSize.x;
        float wide = 0.34 + y * vSize.y * 0.36;
        float two = exp( - pow( ( abs( x ) - vSize.w * 0.5 ) / wide, 2.0 ) );
        float a = two * smoothstep( 0.0, 0.1, y ) * pow( 1.0 - y, 1.6 ) * vSize.z;
        gl_FragColor = vec4( vec3( 1.0, 0.9, 0.7 ) * a * mix( 0.34, 0.2, uWet ), 1.0 );
      }`,
  });
  return new Decals('head lamp light', most, 3, m);
}

/** White splash. c = random number, d = how fresh it is, 0 to 1. A negative first size puts it on an upright or moving thing. */
export function splatDecals(most: number): Decals {
  const m = new ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6, blending: NormalBlending, fog: true,
    uniforms: UniformsUtils.merge([UniformsLib.fog]),
    vertexShader: VERTEX.replace('LIFT', '0.03').replace('TILT', ''),
    fragmentShader: /* glsl */ `
      #include <common>
      #include <fog_pars_fragment>
      uniform float uDaylight; uniform float uLamps;
      varying vec2 vP; varying vec4 vSize;
      void main() {
        float seed = vSize.z * 50.0;
        float q = atan( vP.y, vP.x );
        float r = length( vP );
        float edge = 0.46 + 0.16 * sin( q * 5.0 + seed ) + 0.12 * sin( q * 9.0 - seed * 2.0 ) + 0.1 * sin( q * 14.0 + seed * 3.0 );
        float a = smoothstep( edge, edge - 0.12, r );
        for ( int i = 0; i < 4; i ++ ) {
          float k = seed + float( i ) * 2.1;
          a = max( a, smoothstep( 0.11, 0.06, length( vP - vec2( cos( k ), sin( k ) ) * ( 0.68 + 0.16 * sin( k * 3.0 ) ) ) ) );
        }
        if ( a < 0.02 ) discard;
        float core = smoothstep( 0.2, 0.08, length( vP - vec2( 0.1 * sin( seed ), 0.08 ) ) );
        vec3 c = mix( vec3( 0.86, 0.87, 0.83 ), vec3( 0.26, 0.29, 0.2 ), core * 0.8 );
        c *= max( uDaylight, 0.22 + 0.2 * uLamps );
        gl_FragColor = vec4( c, a * vSize.w );
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  Object.assign(m.uniforms, { uDaylight: shared.uDaylight, uLamps: shared.uLamps });
  return new Decals('droppings', most, 4, m);
}
