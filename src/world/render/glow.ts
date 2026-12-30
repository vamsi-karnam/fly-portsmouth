/** Points of light: every street lamp of the city, and the coloured bulbs of the sea front. */
import { AdditiveBlending, BufferAttribute, BufferGeometry, CustomBlending, OneFactor, OneMinusSrcAlphaFactor, Points, ShaderMaterial, Sphere, Vector3 } from 'three';
import { fogForShaders, shared } from '../atmosphere';
import { LAMP_STRIDE, type LampList } from '../build/prepare';

/** Pixels for one metre at a distance of one metre. The world sets it each frame. */
export const pointScale = { value: 600 };
/** Smallest point on the screen, in pixels of the canvas. */
export const pointLeast = { value: 1.8 };

const PARS = /* glsl */ `
uniform float uScale;
uniform float uLeast;
uniform float uLamps;
uniform float uTime;
uniform vec4 wFogShape;
varying vec4 vLight;
/** Sets the size of the point and returns how bright it is. */
float place( vec3 at, float metres, float bias ) {
  vec4 view = viewMatrix * vec4( at, 1.0 );
  float far = max( 0.5, length( view.xyz ) );
  // Pull the point out of its own lamp housing.
  view.xyz *= 1.0 - min( bias / far, 0.5 );
  gl_Position = projectionMatrix * view;
  float size = metres * uScale / far;
  gl_PointSize = clamp( size, uLeast, 160.0 );
  return min( 1.0, pow( size / uLeast, 0.55 ) ) * exp( - far * wFogShape.x * 0.8 );
}
`;

const uniforms = { uScale: pointScale, uLeast: pointLeast, uLamps: shared.uLamps, uTime: shared.uTime, wFogShape: fogForShaders.wFogShape };

export function lampGlow(lamps: LampList): Points {
  const position = new Float32Array(lamps.count * 3);
  const kind = new Float32Array(lamps.count * 2);
  for (let i = 0; i < lamps.count; i++) {
    const q = i * LAMP_STRIDE;
    const k = lamps.kind[i]!;
    const yaw = lamps.data[q + 4]!;
    const reach = k === 1 ? 1.7 : k === 0 ? 0.95 : 0;
    position[i * 3] = lamps.data[q]! + Math.sin(yaw) * reach;
    position[i * 3 + 1] = lamps.data[q + 1]! + lamps.data[q + 3]! - 0.12;
    position[i * 3 + 2] = lamps.data[q + 2]! - Math.cos(yaw) * reach;
    kind[i * 2] = k;
    kind[i * 2 + 1] = Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1;
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(position, 3));
  g.setAttribute('aKind', new BufferAttribute(kind, 2));
  const material = new ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false,
    vertexShader: /* glsl */ `
      attribute vec2 aKind;
      ${PARS}
      void main() {
        // The lamps switch on one after the other at dusk.
        float on = smoothstep( aKind.y * 0.5, aKind.y * 0.5 + 0.2, uLamps );
        float bright = place( position, aKind.x > 0.5 && aKind.x < 1.5 ? 2.6 : 1.9, 0.5 );
        vec3 colour = aKind.x > 0.5 && aKind.x < 1.5 ? vec3( 1.0, 0.78, 0.5 ) : aKind.y > 0.86 ? vec3( 0.95, 0.93, 0.85 ) : vec3( 1.0, 0.66, 0.34 );
        vLight = vec4( colour, on * bright * smoothstep( 1.5, 14.0, gl_Position.w ) );
        if ( on <= 0.0 ) gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );
      }`,
    fragmentShader: /* glsl */ `
      varying vec4 vLight;
      void main() {
        float r = length( gl_PointCoord - 0.5 ) * 2.0;
        float a = max( 0.0, 1.0 - r );
        float core = smoothstep( 0.72, 0.95, a );
        gl_FragColor = vec4( ( vLight.rgb * ( a * a * a * 0.55 + a * 0.08 ) + vec3( 1.0, 0.93, 0.8 ) * core * 0.9 ) * vLight.a, 1.0 );
      }`,
  });
  const points = new Points(g, material);
  points.frustumCulled = false;
  points.renderOrder = 30;
  points.name = 'lamp glow';
  return points;
}

const bulbMaterial = new ShaderMaterial({
  uniforms, transparent: true, depthWrite: false, toneMapped: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
  vertexShader: /* glsl */ `
    attribute vec4 aBulb;
    ${PARS}
    varying float vSmall;
    void main() {
      float bright = place( aBulb.xyz, 0.42, 0.1 );
      vSmall = smoothstep( 5.0, 2.0, gl_PointSize );
      float c = aBulb.w;
      vec3 colour = c < 0.5 ? vec3( 1.0, 0.2, 0.12 ) : c < 1.5 ? vec3( 1.0, 0.75, 0.16 ) : c < 2.5 ? vec3( 0.2, 0.85, 0.35 ) : c < 3.5 ? vec3( 0.25, 0.5, 1.0 ) : vec3( 1.0, 0.9, 0.7 );
      vLight = vec4( colour, bright );
    }`,
  fragmentShader: /* glsl */ `
    varying vec4 vLight;
    varying float vSmall;
    uniform float uLamps;
    void main() {
      float r = length( gl_PointCoord - 0.5 ) * 2.0;
      float glass = smoothstep( 0.36, 0.24, r );
      float halo = pow( max( 0.0, 1.0 - r ), 2.5 );
      vec3 day = vLight.rgb * 0.62;
      vec3 night = mix( vLight.rgb, vec3( 1.0 ), 0.45 );
      float solid = glass * mix( 0.75, 1.0, uLamps ) * min( 1.0, vLight.a + 0.2 ) * ( 1.0 - vSmall );
      vec3 c = mix( day, night, uLamps ) * solid + vLight.rgb * ( halo * 0.75 + vSmall * 0.55 ) * uLamps * vLight.a;
      gl_FragColor = vec4( c, solid );
    }`,
});

/** Bulbs of one chunk: x, y, z, colour number. */
export function bulbs(data: Float32Array, x: number, z: number): Points {
  const g = new BufferGeometry();
  const a = new BufferAttribute(data, 4);
  g.setAttribute('aBulb', a);
  g.setAttribute('position', a);
  g.boundingSphere = new Sphere(new Vector3(x, 8, z), 380);
  const points = new Points(g, bulbMaterial);
  points.renderOrder = 31;
  points.name = 'bulbs';
  return points;
}
