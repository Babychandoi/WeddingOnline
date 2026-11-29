'use client';

import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { IS_HANDHELD } from '@/components/three/deviceTier';
import type { ChampagneBerth } from './ChampagneYacht3D';

const WATER_VERTEX = `
  uniform float uTime;
  uniform mat4 textureMatrix;
  varying vec3 vHarbor;
  varying vec4 vReflection;
  void main() {
    vReflection = textureMatrix * vec4(position, 1.0);
    vHarbor = (modelMatrix * vec4(position, 1.0)).xyz;
    float x = vHarbor.x, z = vHarbor.z;
    vHarbor.y += sin(z * 2.7 + x * 1.16 - uTime * 1.15) * 0.017;
    vHarbor.y += sin(z * 4.68 - x * 2.1 + uTime * 1.57) * 0.007;
    gl_Position = projectionMatrix * viewMatrix * vec4(vHarbor, 1.0);
  }
`;

const WATER_FRAGMENT = `
  uniform sampler2D tDiffuse;
  uniform float uTime;
  uniform vec4 uBerths[3];
  uniform vec3 uDockLights[DOCK_LIGHT_COUNT];
  varying vec3 vHarbor;
  varying vec4 vReflection;

  float harborNoise(vec2 p) {
    vec2 grid = floor(p), fraction = fract(p);
    fraction = fraction * fraction * (3.0 - 2.0 * fraction);
    vec4 corners = vec4(dot(grid, vec2(127.1, 48.7))) + vec4(0.0, 127.1, 48.7, 175.8);
    vec4 hashes = fract(sin(corners) * 43758.5453);
    return mix(mix(hashes.x, hashes.y, fraction.x), mix(hashes.z, hashes.w, fraction.x), fraction.y);
  }

  vec3 dockReflection(float swell, float wave, float chop, float fine, float eyeDistance) {
    vec3 light = vec3(0.0);
    float fade = 1.0 - smoothstep(24.0, 59.0, eyeDistance);
    for (int i = 0; i < DOCK_LIGHT_COUNT; i++) {
      vec3 lamp = uDockLights[i];
      float outward = (vHarbor.x - lamp.x) * sign(lamp.x);
      float lateral = vHarbor.z - lamp.z;
      if (outward < 0.02 || outward > 3.9 || abs(lateral) > 1.95) continue;

      // Give each lamp a stable footprint while the shared harbor swell moves through it.
      vec3 variation = fract(sin(float(i) * vec3(17.17, 39.71, 9.73) + vec3(0.91, 2.8, 5.2)) * 43758.5453);
      float reach = mix(2.25, 3.9, variation.x);
      float across = outward / reach;
      if (across >= 1.0) continue;

      float phase = variation.z * 6.283;
      float sheet = sin(swell * 0.74 + phase);
      float strands = sin(wave + phase) * fine;
      float flow = harborNoise(vec2(outward * 1.55 - uTime * 0.23, vHarbor.z * 0.61 + phase));
      float bend = (0.068 * sheet + 0.051 * strands + 0.29 * (flow - 0.5)) * (0.70 + 0.42 * outward);
      float skew = clamp((cameraPosition.z - lamp.z) * 0.023, -0.26, 0.26);
      float center = lateral - bend + (skew * 0.28 + (variation.y - 0.5) * 0.17) * outward;
      float width = mix(0.12, 0.22, variation.y) + across * mix(0.34, 0.63, variation.z) + chop * 0.07;
      float coreOffset = center / width;
      float spillOffset = coreOffset / 1.83;
      float core = exp(-coreOffset * coreOffset);
      float spill = exp(-spillOffset * spillOffset);

      float footprint = smoothstep(0.02, 0.23, outward) * (1.0 - smoothstep(1.28, 1.95, abs(lateral)));
      float coreFade = 1.0 - smoothstep(0.06, 0.89, across);
      float spillFade = (1.0 - across) * (1.0 - across);
      float facet = harborNoise(vec2(outward * mix(5.5, 8.4, variation.x) - uTime * 0.56,
        center * mix(10.5, 17.2, variation.y) + phase));
      float crest = sin(outward * mix(12.0, 23.0, variation.z) + center * mix(-4.0, 5.7, variation.y)
        - uTime * mix(1.60, 2.65, variation.x) + 1.32 * sheet + 5.3 * flow + phase);
      float gaps = smoothstep(-0.08, 0.80, crest * 0.64 + strands * 0.24 + (facet - 0.5) * 1.12);
      float glint = gaps * mix(0.20, 1.0, smoothstep(0.15, 0.83, facet));
      light += (vec3(0.85, 0.43, 0.106) * core * coreFade * (0.06 + 0.74 * glint)
        + vec3(0.39, 0.20, 0.056) * spill * spillFade * (0.07 + 0.11 * chop)) * footprint;
    }
    return light * fade;
  }

  void main() {
    float x = vHarbor.x, z = vHarbor.z;
    float drift = harborNoise(vec2(x * 0.83 + uTime * 0.11, z * 0.59));
    float broken = harborNoise(vec2(x * 2.06, z * 1.58 - uTime * 0.22));
    float swell = z * 8.15 + x * 1.16 + drift * 7.9 + 2.9 * sin(x * 0.74 + z * 0.61) - uTime * 1.7;
    float wave = z * 13.2 - x * 2.81 + broken * 4.3 + uTime * 1.34;
    float lowDetail = 1.0 - smoothstep(0.58, 2.30, fwidth(swell));
    float highDetail = 1.0 - smoothstep(0.48, 2.10, fwidth(wave));
    float ripple = sin(swell) * lowDetail + 0.40 * sin(wave) * highDetail;
    float flicker = pow(clamp(ripple * 0.50 + 0.40, 0.0, 1.0), 3.2);
    float distanceToEye = length(cameraPosition - vHarbor);
    float horizon = smoothstep(12.0, 90.0, distanceToEye);
    vec3 water = mix(vec3(0.022, 0.043, 0.071), vec3(0.065, 0.056, 0.081), horizon);
    water += (ripple * 0.004 + flicker * 0.007 + broken * 0.006) * vec3(0.64, 0.90, 1.0);

    // The moving slopes bend the view of the mirrored scene. Nearby glints stretch along the swell.
    vec3 view = normalize(cameraPosition - vHarbor);
    vec3 normal = normalize(vec3(0.032 * cos(wave) * highDetail + 0.055 * cos(swell) * lowDetail,
      1.0, 0.047 * cos(swell) * lowDetail - 0.025 * sin(wave) * highDetail));
    float fresnel = pow(1.0 - clamp(dot(normal, view), 0.0, 1.0), 2.8);
    vec2 projected = vReflection.xy / max(vReflection.w, 0.001);
    float nearWater = 1.0 - smoothstep(8.0, 35.0, distanceToEye);
    vec2 distortion = vec2(0.0061 * cos(swell) * lowDetail + 0.0035 * sin(wave) * highDetail,
      0.0043 * sin(swell + 0.7) * lowDetail + (broken - 0.5) * 0.0048) * (0.48 + 0.65 * nearWater);
    vec2 uv = clamp(projected + distortion, vec2(0.003), vec2(0.997));
    vec2 softness = vec2(0.0051, 0.0028) * (0.77 + 0.69 * broken);
    vec3 mirror = texture2D(tDiffuse, uv).rgb * 0.36;
    mirror += (texture2D(tDiffuse, uv + softness).rgb + texture2D(tDiffuse, uv - softness).rgb) * 0.17;
    mirror += (texture2D(tDiffuse, uv + vec2(softness.x, -softness.y)).rgb
      + texture2D(tDiffuse, uv + vec2(-softness.x, softness.y)).rgb) * 0.15;
    float clarity = (0.30 + fresnel * 0.43) * (0.88 + 0.12 * lowDetail);
    water = mix(water, mirror * vec3(0.86, 0.88, 0.92), clarity);
    water += vec3(0.042, 0.020, 0.013) * flicker * nearWater * (0.27 + 0.73 * broken);

    // Keep just a soft indentation at the waterline, separate from the reflection.
    float shadow = 0.0;
    for (int i = 0; i < 3; i++) {
      vec4 yacht = uBerths[i];
      vec2 offset = (vec2(x, z) - yacht.xy) / yacht.z;
      float c = cos(yacht.w), s = sin(yacht.w);
      vec2 local = vec2(offset.x * c - offset.y * s, offset.x * s + offset.y * c);
      shadow = max(shadow, exp(-local.x * local.x * 0.82 - local.y * local.y * 0.069));
    }
    water *= 1.0 - shadow * 0.16;
    water += dockReflection(swell, wave, broken, highDetail, distanceToEye);
    gl_FragColor = vec4(water, 1.0);
    #include <colorspace_fragment>
  }
`;

export function ChampagneWater3D({ berths, dockLights, time }: {
  berths: readonly ChampagneBerth[];
  dockLights: THREE.Vector3[];
  time: THREE.Uniform<number>;
}) {
  const reflector = useMemo(() => {
    const geometry = new THREE.PlaneGeometry(181, 166, 110, 96);
    const mirror = new Reflector(geometry, {
      textureWidth: IS_HANDHELD ? 448 : 800,
      textureHeight: IS_HANDHELD ? 320 : 544,
      multisample: 0,
      clipBias: 0.003,
      shader: {
        uniforms: {
          color: { value: null },
          tDiffuse: { value: null },
          textureMatrix: { value: null },
          uTime: { value: 0 },
          uBerths: { value: berths.map(({ position: [x, , z], scale, yaw }) => new THREE.Vector4(x, z, scale, yaw)) },
          uDockLights: { value: dockLights },
        },
        vertexShader: WATER_VERTEX,
        fragmentShader: `#define DOCK_LIGHT_COUNT ${dockLights.length}\n${WATER_FRAGMENT}`,
      },
    });
    mirror.rotateX(-Math.PI / 2);
    mirror.position.set(0, -0.40, -22);
    mirror.getRenderTarget().texture.type = THREE.UnsignedByteType;
    (mirror.material as THREE.ShaderMaterial).uniforms.uTime = time;
    return mirror;
  }, [berths, dockLights, time]);
  useEffect(() => () => {
    reflector.dispose();
    reflector.geometry.dispose();
  }, [reflector]);
  return <primitive object={reflector} />;
}
