/** Glow of vehicle lamps in the dark: one draw call of points. */
import { AdditiveBlending, BufferAttribute, BufferGeometry, DynamicDrawUsage, Points, ShaderMaterial } from 'three';
import { fogForShaders } from '../../world/atmosphere';
import { pointFine, pointLeast, pointScale } from '../../world/render/glow';

export class LampGlow {
  readonly points: Points<BufferGeometry, ShaderMaterial>;
  private readonly place: BufferAttribute;
  private readonly light: BufferAttribute;
  private n = 0;

  constructor(private readonly most: number) {
    const g = new BufferGeometry();
    this.place = new BufferAttribute(new Float32Array(most * 4), 4).setUsage(DynamicDrawUsage) as BufferAttribute;
    this.light = new BufferAttribute(new Float32Array(most * 4), 4).setUsage(DynamicDrawUsage) as BufferAttribute;
    g.setAttribute('position', this.place);
    g.setAttribute('aLight', this.light);
    const m = new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false,
      uniforms: { uScale: pointScale, uLeast: pointLeast, uFine: pointFine, wFogShape: fogForShaders.wFogShape },
      vertexShader: /* glsl */ `
        uniform float uScale; uniform float uLeast; uniform float uFine; uniform vec4 wFogShape;
        attribute vec4 position4; attribute vec4 aLight;
        varying vec4 vLight; varying float vSmall;
        void main() {
          // aLight: r, g, b and size in metres. The fourth number of the position is the direction of the lamp; 9 = all around.
          vec4 view = viewMatrix * vec4( position4.xyz, 1.0 );
          float far = max( 0.5, length( view.xyz ) );
          view.xyz *= 1.0 - min( 0.3 / far, 0.4 );
          gl_Position = projectionMatrix * view;
          float size = aLight.w * uScale / far;
          gl_PointSize = clamp( size, uLeast, 128.0 );
          vSmall = smoothstep( 6.0, 2.5, gl_PointSize / uFine );
          vec2 eye = normalize( cameraPosition.xz - position4.xz );
          float front = position4.w > 8.0 ? 1.0 : smoothstep( - 0.1, 0.75, dot( eye, vec2( sin( position4.w ), - cos( position4.w ) ) ) );
          vLight = vec4( aLight.rgb, front * min( 1.0, pow( size / uLeast, 0.5 ) ) * exp( - far * wFogShape.x * 0.8 ) * smoothstep( 1.0, 7.0, far ) );
          if ( vLight.a < 0.004 ) gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );
        }`.replace(/position4/g, 'aPlace'),
      fragmentShader: /* glsl */ `
        varying vec4 vLight; varying float vSmall;
        void main() {
          float a = max( 0.0, 1.0 - length( gl_PointCoord - 0.5 ) * 2.0 );
          float glow = a * a * a * 0.6 + a * 0.07;
          gl_FragColor = vec4( ( vLight.rgb * mix( glow, 0.85, vSmall ) + vec3( 0.7 ) * vLight.rgb * smoothstep( 0.75, 1.0, a ) * ( 1.0 - vSmall ) ) * vLight.a, 1.0 );
        }`,
    });
    g.setAttribute('aPlace', this.place);
    this.points = new Points(g, m);
    this.points.name = 'vehicle lamps';
    this.points.frustumCulled = false;
    this.points.renderOrder = 32;
  }

  begin(): void {
    this.n = 0;
  }

  add(x: number, y: number, z: number, yaw: number, r: number, g: number, b: number, size: number): void {
    if (this.n >= this.most) return;
    const o = this.n++ * 4;
    const p = this.place.array, l = this.light.array;
    p[o] = x; p[o + 1] = y; p[o + 2] = z; p[o + 3] = yaw;
    l[o] = r; l[o + 1] = g; l[o + 2] = b; l[o + 3] = size;
  }

  end(): void {
    this.points.geometry.setDrawRange(0, this.n);
    this.points.visible = this.n > 0;
    if (!this.n) return;
    for (const a of [this.place, this.light]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.n * 4);
      a.needsUpdate = true;
    }
  }
}
