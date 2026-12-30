/** Material patches for the gull: folded wings, flexible feathers, light through the feathers and separate undersides. */
import { DoubleSide, MeshDepthMaterial, MeshStandardMaterial, Vector2, type IUniform, type WebGLProgramParametersWithUniforms } from 'three';
import type { Plumage } from './plumage';

export interface GullUniforms {
  /** 0 = wing follows the bones, 1 = wing lies folded on the back. Left, right. */
  uFold: IUniform<Vector2>;
  /** Upwards bend of the flight feathers, relative to their length. Left, right. */
  uBend: IUniform<Vector2>;
  /** Above 0 = first-person view: only the bill and the wings are drawn, the wings through a lens this much wider. */
  uFirst: IUniform<number>;
  /** Light of the street lamps around the bird, 0 to about 1. */
  uLamp: IUniform<number>;
}

const PARS = /* glsl */ `
attribute vec3 aFold;
attribute vec4 aExtra;
attribute float aPart;
uniform vec2 uFold;
uniform vec2 uBend;
uniform float uFirst;
float birdFold() { return aExtra.x > 0.5 ? uFold.y : aExtra.x < -0.5 ? uFold.x : 0.0; }
float birdBend() { return aExtra.x > 0.5 ? uBend.y : aExtra.x < -0.5 ? uBend.x : 0.0; }
`;

const BEGIN = /* glsl */ `
vec3 transformed = position;
transformed.y += aExtra.y * birdBend() * (1.0 - birdFold());
`;

const FOLD = /* glsl */ `
#include <skinning_vertex>
float birdK = birdFold();
if (birdK > 0.0) transformed = mix(transformed, (getBoneMatrix(0.0) * vec4(aFold, 1.0)).xyz, birdK);
`;

const HIDE = /* glsl */ `
#include <project_vertex>
if (uFirst > 0.5) {
  if (aPart < 0.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  else {
    if (aPart > 1.5) gl_Position.xy /= vec2(uFirst, min(uFirst, 3.0));
    // Bill and wings are nearer than the near plane. Nothing can be in front of them, so their depth is set by hand.
    gl_Position.z = gl_Position.w * (0.01 * gl_Position.w - 0.999);
  }
}
`;

export function gullMaterials(plumage: Plumage, uniforms: GullUniforms): { colour: MeshStandardMaterial; depth: MeshDepthMaterial } {
  const colour = new MeshStandardMaterial({
    map: plumage.map, bumpMap: plumage.bump, bumpScale: 0.9, roughness: 0.78, metalness: 0, side: DoubleSide, vertexColors: true,
  });
  colour.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${PARS}\nattribute vec3 aFoldNormal;\nvarying float vGlow;\nvarying float vUnder;\nvarying float vPart;\n`)
      .replace('#include <skinnormal_vertex>', /* glsl */ `
        #include <skinnormal_vertex>
        float birdN = birdFold();
        if (birdN > 0.0) objectNormal = mix(objectNormal, mat3(getBoneMatrix(0.0)) * aFoldNormal, birdN);`)
      .replace('#include <begin_vertex>', `${BEGIN}\nvGlow = aExtra.z * (1.0 - 0.8 * birdFold());\nvUnder = aExtra.w;\nvPart = aPart;`)
      .replace('#include <skinning_vertex>', FOLD)
      .replace('#include <project_vertex>', HIDE);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vGlow;\nvarying float vUnder;\nvarying float vPart;\nuniform float uFirst;\nuniform float uLamp;\n')
      .replace('#include <map_fragment>', /* glsl */ `
        // The player looks over the bill from behind, where the hidden head leaves it open.
        if (uFirst > 0.5 && !gl_FrontFacing && abs(vPart - 1.0) < 0.5) discard;
        vec2 birdUv = gl_FrontFacing ? vMapUv : vMapUv + vec2(0.0, vUnder);
        diffuseColor *= texture2D(map, birdUv);`)
      .replace('#include <lights_fragment_end>', /* glsl */ `
        #include <lights_fragment_end>
        // Thin flight feathers let some sunlight through, tinted by the feather colour.
        #if NUM_DIR_LIGHTS > 0
        {
          float through = max(0.0, -dot(normal, directionalLights[0].direction));
          reflectedLight.directDiffuse += directionalLights[0].color * diffuseColor.rgb * through * vGlow * 0.17;
        }
        #endif`)
      .replace('#include <opaque_fragment>', /* glsl */ `
        // A small rim of sky light keeps the bird readable at night and against dark roofs.
        float rim = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.0);
        outgoingLight += diffuseColor.rgb * (0.012 + 0.05 * rim);
        // Warm light of the street lamps, mostly from above.
        outgoingLight += diffuseColor.rgb * vec3(1.0, 0.7, 0.4) * uLamp * (0.2 + 0.5 * saturate(0.35 + dot(normal, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz)));
        #include <opaque_fragment>`);
  };
  colour.customProgramCacheKey = () => 'gull';

  const depth = new MeshDepthMaterial({ side: DoubleSide });
  depth.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${PARS}`)
      .replace('#include <begin_vertex>', BEGIN)
      .replace('#include <skinning_vertex>', FOLD);
  };
  depth.customProgramCacheKey = () => 'gull-depth';
  return { colour, depth };
}
