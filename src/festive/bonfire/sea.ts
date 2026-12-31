/**
 * The display in the sea. Each of the four lamps throws a path of broken light: every place on the water shows a lamp
 * when a wave there leans the right way, so the path is long and narrow from the beach and short and wide from above.
 */
import { AdditiveBlending, DataTexture, LinearFilter, Mesh, PlaneGeometry, RedFormat, ShaderMaterial, Vector2, Vector4, type Texture } from 'three';
import type { WorldQuery } from '../../core/contracts';
import { LAMPS, type Lamp } from './light';
import { SITE } from './programme';

/** The lit piece of sea: its middle, half its side in metres, and the points on one side of the map of the water. */
export interface Sea { x: number; z: number; reach: number; map: number }
const SOUTHSEA: Sea = { x: SITE.x - 200, z: SITE.z + 500, reach: 1500, map: 128 };

export class SeaLight {
  readonly mesh: Mesh<PlaneGeometry, ShaderMaterial>;
  readonly uniforms;
  private readonly water: DataTexture;

  constructor(noise: { value: Texture | null }, time: { value: number }, private readonly area: Sea = SOUTHSEA) {
    const { x, z, reach, map } = area;
    this.water = new DataTexture(new Uint8Array(map * map), map, map, RedFormat);
    this.water.minFilter = this.water.magFilter = LinearFilter;
    this.uniforms = {
      uWater: { value: this.water },
      uNoise: noise, uTime: time, uTide: { value: 0 }, uWind: { value: new Vector2() }, uHaze: { value: 0 },
      /** For lawn.ts, which shares the lamps: strength of the light on the ground. */
      uLand: { value: 0 },
      uLamp: { value: Array.from({ length: LAMPS }, () => new Vector4()) }, uHue: { value: Array.from({ length: LAMPS }, () => new Vector4()) },
    };
    const net = new PlaneGeometry(reach * 2, reach * 2, 40, 40).rotateX(-Math.PI / 2).translate(x, 0, z);
    this.mesh = new Mesh(net, new ShaderMaterial({
      uniforms: this.uniforms, transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false,
      vertexShader: /* glsl */ `
        uniform float uTide;
        varying vec3 vWorld;
        void main() {
          vWorld = vec3( position.x, uTide, position.z );
          // The depth buffer is coarse far away, so the light floats a little higher there.
          float up = 0.16 + 0.0014 * distance( vWorld, cameraPosition );
          gl_Position = projectionMatrix * viewMatrix * vec4( vWorld + vec3( 0.0, up, 0.0 ), 1.0 );
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uNoise;
        uniform sampler2D uWater;
        uniform float uTime;
        uniform vec2 uWind;
        uniform float uHaze;
        uniform vec4 uLamp[ ${LAMPS} ];
        uniform vec4 uHue[ ${LAMPS} ];
        varying vec3 vWorld;
        void main() {
          vec3 eye = cameraPosition - vWorld;
          float far = length( eye );
          eye /= far;
          float blow = length( uWind );
          vec2 p = vWorld.xz;
          vec2 drift = uWind * 0.05 + vec2( 0.05, 0.03 );
          // Three sizes of waves. A size that is finer than some pixels would only flicker, so it fades out.
          vec4 a = texture2D( uNoise, vec2( p.x * 0.87 + p.y * 0.5, p.y * 0.87 - p.x * 0.5 ) * 0.012 - drift * uTime * 0.05 );
          vec4 b = texture2D( uNoise, vec2( p.x * 0.42 - p.y * 0.9, p.x * 0.9 + p.y * 0.42 ) * 0.043 + drift.yx * uTime * 0.1 );
          vec4 c = texture2D( uNoise, p * 0.19 - drift * uTime * 0.3 );
          float close = exp( - far * 0.006 ), middle = exp( - far * 0.0016 );
          vec2 lean = ( ( a.rg - 0.5 ) * 0.5 + ( b.gr - 0.5 ) * 0.75 * middle + ( c.rg - 0.5 ) * 0.6 * close ) * ( 0.16 + 0.018 * blow );
          float wide = 0.0052 + 0.0011 * blow + 0.012 * ( 1.0 - middle );
          float grazing = 1.0 - clamp( eye.y, 0.0, 1.0 );
          float mirror = 0.05 + 0.95 * grazing * grazing * grazing;
          vec3 sum = vec3( 0.0 );
          for ( int i = 0; i < ${LAMPS}; i ++ ) {
            vec3 to = uLamp[ i ].xyz - vWorld;
            float away = length( to );
            to /= away;
            vec3 h = to + eye;
            vec2 slope = h.xz / h.y - lean;
            float path = exp( - dot( slope, slope ) / wide ) + 0.16 * exp( - dot( slope, slope ) / ( wide * 7.0 ) );
            // The sea under the show takes a little of the colour everywhere.
            float wash = 0.03 * to.y / ( 1.0 + away * away / 40000.0 ) * ( 0.5 + a.r );
            sum += uHue[ i ].rgb * ( path * mirror * uLamp[ i ].w + wash );
          }
          vec2 part = ( p - vec2( ${x.toFixed(1)}, ${z.toFixed(1)} ) ) / ${reach.toFixed(1)};
          vec2 rim = smoothstep( 1.0, 0.7, abs( part ) );
          // From far away the light floats above the lowest land, so there the map of the water decides.
          float wet = mix( 1.0, smoothstep( 0.4, 0.8, texture2D( uWater, part * 0.5 + 0.5 ).r ), smoothstep( 200.0, 500.0, far ) );
          gl_FragColor = vec4( sum * exp( - far * uHaze ) * rim.x * rim.y * wet, 1.0 );
        }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.mesh.name = 'fireworks in the sea';
  }

  /** Draws the map of the water in small parts. */
  async lay(world: WorldQuery, pause: () => Promise<unknown>): Promise<void> {
    const data = this.water.image.data as Uint8Array, { x, z, reach, map } = this.area;
    for (let j = 0, k = 0; j < map; j++) {
      for (let i = 0; i < map; i++, k++) data[k] = world.isWater(x + ((i + 0.5) / map - 0.5) * 2 * reach, z + ((j + 0.5) / map - 0.5) * 2 * reach) ? 255 : 0;
      if (j % 8 === 7) await pause();
    }
    this.water.needsUpdate = true;
  }

  update(lamps: readonly Lamp[], level: number, power: number): void {
    this.mesh.visible = level * power > 0.004;
    lamps.forEach((l, i) => {
      this.uniforms.uLamp.value[i]!.set(l.x, l.y, l.z, l.power ? 1 : 0);
      const k = l.power * power * 2.4;
      this.uniforms.uHue.value[i]!.set(l.r * k, l.g * k, l.b * k, 0);
    });
  }
}
