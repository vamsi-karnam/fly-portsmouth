/** Number and destination on the front of the buses near the player: one draw call. */
import { CanvasTexture, DoubleSide, ShaderMaterial, SRGBColorSpace, UniformsLib, UniformsUtils, Vector3 } from 'three';
import { fontsHere, fontsReady, PLAIN } from '../../ui/fonts';
import { HAYLING_ROUTES, ROUTES } from '../sim/routes';
import type { Vehicle } from '../sim/traffic';
import { Decals } from './decals';

const ALL = [...ROUTES, ...HAYLING_ROUTES];
const WIDE = 512, HIGH = 56;
const at = new Vector3();

export class Blinds extends Decals {
  constructor() {
    const canvas = document.createElement('canvas'), rows = ALL.length * 2;
    canvas.width = WIDE;
    canvas.height = HIGH * rows;
    const g = canvas.getContext('2d')!;
    g.fillStyle = '#fff';
    g.textBaseline = 'middle';
    const write = () => {
      g.clearRect(0, 0, WIDE, canvas.height);
      ALL.forEach((r, i) => r.ends.forEach((end, k) => {
        const y = (i * 2 + k + 0.54) * HIGH;
        g.font = `750 48px ${PLAIN}`;
        g.fillText(`${r.number}`, 8, y);
        g.font = `650 42px ${PLAIN}`;
        g.fillText(end, 96, y, WIDE - 104);
      }));
    };
    write();
    const map = new CanvasTexture(canvas);
    if (!fontsHere('plain')) void fontsReady('plain').then(() => (write(), (map.needsUpdate = true)));
    map.colorSpace = SRGBColorSpace;
    map.anisotropy = 4;
    const m = new ShaderMaterial({
      side: DoubleSide, fog: true, uniforms: UniformsUtils.merge([UniformsLib.fog]),
      vertexShader: /* glsl */ `
        #include <common>
        #include <fog_pars_vertex>
        attribute vec4 aSpot; attribute vec4 aSize;
        varying vec2 vP; varying float vRow;
        void main() {
          vP = vec2( 0.5 - position.x, 0.5 + position.z );
          vRow = aSize.z;
          vec3 at = aSpot.xyz + vec3( cos( aSpot.w ) * position.x * aSize.x, - position.z * aSize.y, sin( aSpot.w ) * position.x * aSize.x );
          vec4 mvPosition = viewMatrix * vec4( at, 1.0 );
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: /* glsl */ `
        #include <common>
        #include <fog_pars_fragment>
        uniform sampler2D tText;
        varying vec2 vP; varying float vRow;
        void main() {
          float a = texture2D( tText, vec2( vP.x, 1.0 - ( vRow + vP.y ) / ${rows}.0 ) ).a;
          gl_FragColor = vec4( mix( vec3( 0.006, 0.006, 0.007 ), vec3( 1.0, 0.42, 0.03 ), a ), 1.0 );
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    });
    m.uniforms.tText = { value: map };
    super('bus signs', 8, 0, m);
  }

  /** The sign of a bus that is drawn at a place. */
  put(v: Vehicle, front: (out: Vector3, up: number, back: number) => void, yaw: number): void {
    const { line, leg, info } = v;
    if (!line) return;
    front(at, 2.45, -info.length / 2 - 0.02);
    this.add(at.x, at.y, at.z, yaw, 1.8, 0.27, ALL.indexOf(line) * 2 + (leg < line.turn ? 0 : 1), 0);
  }
}
