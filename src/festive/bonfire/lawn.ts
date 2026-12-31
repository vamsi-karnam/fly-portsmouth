/**
 * Light of the display on the common, the beach and the promenade, seen from far away. (Close to the show the light of
 * the whole scene takes the colour, see bonfire.ts.) A net that lies on the ground, with light that falls from the four lamps.
 */
import { AdditiveBlending, BufferAttribute, BufferGeometry, Mesh, ShaderMaterial, type Texture } from 'three';
import type { WorldQuery } from '../../core/contracts';
import { LAMPS } from './light';
import { SITE } from './programme';
import type { SeaLight } from './sea';

const SIDE = 44, CELL = 28;
/** Middle of the net: more of the common than of the sea. */
const AT = { x: SITE.x + 130, z: SITE.z - 60 };

export class Lawn {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;

  constructor(noise: { value: Texture | null }, sea: SeaLight) {
    const { uLamp, uHue, uHaze } = sea.uniforms;
    this.mesh = new Mesh(new BufferGeometry(), new ShaderMaterial({
      uniforms: { uNoise: noise, uLamp, uHue, uHaze, uPower: sea.uniforms.uLand }, transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false,
      vertexShader: /* glsl */ `
        attribute float aLand;
        uniform vec4 uLamp[ ${LAMPS} ];
        uniform vec4 uHue[ ${LAMPS} ];
        uniform float uHaze;
        uniform float uPower;
        varying vec3 vLight;
        varying vec2 vPlace;
        void main() {
          float far = distance( position, cameraPosition );
          vec3 sum = vec3( 0.0 );
          for ( int i = 0; i < ${LAMPS}; i ++ ) {
            vec3 to = uLamp[ i ].xyz - position;
            float away = dot( to, to );
            sum += uHue[ i ].rgb * to.y / sqrt( away ) / ( 1.0 + away / 16000.0 );
          }
          vec2 rim = smoothstep( 1.0, 0.45, abs( position.xz - vec2( ${AT.x.toFixed(1)}, ${AT.z.toFixed(1)} ) ) / ${((SIDE * CELL) / 2).toFixed(1)} );
          vLight = sum * aLand * rim.x * rim.y * uPower * exp( - far * uHaze );
          vPlace = position.xz;
          gl_Position = projectionMatrix * viewMatrix * vec4( position + vec3( 0.0, 0.15 + 0.002 * far, 0.0 ), 1.0 );
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uNoise;
        varying vec3 vLight;
        varying vec2 vPlace;
        void main() {
          float patchy = 0.6 + 0.8 * texture2D( uNoise, vPlace * 0.011 ).r * ( 0.6 + 0.8 * texture2D( uNoise, vPlace * 0.07 ).g );
          gl_FragColor = vec4( vLight * vec3( 0.75, 0.9, 0.6 ) * patchy, 1.0 );
        }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.mesh.visible = false;
    this.mesh.name = 'fireworks on the common';
  }

  /** Reads the ground in small parts. */
  async lay(world: WorldQuery, pause: () => Promise<unknown>): Promise<void> {
    const n = SIDE + 1;
    const position = new Float32Array(n * n * 3), land = new Float32Array(n * n);
    for (let j = 0, k = 0; j < n; j++) {
      for (let i = 0; i < n; i++, k++) {
        const x = AT.x + (i - SIDE / 2) * CELL, z = AT.z + (j - SIDE / 2) * CELL;
        position.set([x, world.groundHeight(x, z), z], k * 3);
        land[k] = world.isWater(x, z) ? 0 : 1;
      }
      if (j % 6 === 5) await pause();
    }
    const index: number[] = [];
    for (let j = 0; j < SIDE; j++) for (let i = 0; i < SIDE; i++) {
      const k = j * n + i;
      if (land[k]! + land[k + 1]! + land[k + n]! + land[k + n + 1]!) index.push(k, k + n, k + 1, k + 1, k + n, k + n + 1);
    }
    const { geometry } = this.mesh;
    geometry.setAttribute('position', new BufferAttribute(position, 3));
    geometry.setAttribute('aLand', new BufferAttribute(land, 1));
    geometry.setIndex(index);
  }
}
