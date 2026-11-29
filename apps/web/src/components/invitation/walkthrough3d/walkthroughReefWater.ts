import * as THREE from 'three';
import type { Walkthrough3DTemplateId } from '@dco/shared';
import type { ReefStone } from './walkthroughReef';
import { REEF_FOAM_END, REEF_FOAM_START, shoreX, SHORE_WATER_LEVEL, SHORE_WATER_START, SHORE_WATER_UV_WIDTH } from './walkthroughShore';

const fieldBounds = { xMin: -0.52, xSpan: 3.62, zMin: -38, zSpan: 40 };
const distanceMin = -0.25;
const distanceSpan = 0.80;

export function makeReefRockField(id: Walkthrough3DTemplateId, stones: readonly ReefStone[]) {
  const width = 112;
  const height = 512;
  const data = new Uint8Array(width * height * 4);
  const clamping = (value: number) => Math.round(255 * THREE.MathUtils.clamp(value, 0, 1));
  const footprints = stones.flatMap(({ position: [x, y, z], scale: [w, h, d], rotation: [, yaw] }) => {
    const waterline = (SHORE_WATER_LEVEL + 0.012 - y) / (h * 0.55);
    if (waterline >= 0.96) return [];
    const slice = Math.sqrt(1 - Math.min(0.85, Math.abs(waterline)) ** 2);
    const rx = 0.64 * w * slice;
    const rz = 0.64 * d * slice;
    return [{ x, z, rx, rz, radius: Math.max(rx, rz), cos: Math.cos(yaw), sin: Math.sin(yaw) }];
  });
  for (let row = 0; row < height; row++) {
    const z = fieldBounds.zMin + (row + 0.5) / height * fieldBounds.zSpan;
    const bank = shoreX(id, z);
    const nearby = footprints.filter(rock => Math.abs(z - rock.z) < rock.radius + 0.37);
    for (let col = 0; col < width; col++) {
      const x = bank + fieldBounds.xMin + (col + 0.5) / width * fieldBounds.xSpan;
      let distance = distanceMin + distanceSpan;
      let normalX = 0;
      let normalZ = 0;
      for (const rock of nearby) {
        const dx = x - rock.x, dz = z - rock.z;
        if (Math.abs(dx) > rock.radius + 0.37) continue;
        const along = (dx * rock.cos - dz * rock.sin) / rock.rx;
        const across = (dx * rock.sin + dz * rock.cos) / rock.rz;
        const edge = (Math.hypot(along, across) - 1) * Math.min(rock.rx, rock.rz);
        if (edge >= distance) continue;
        distance = edge;
        const nx = along / rock.rx, nz = across / rock.rz;
        const normalLength = Math.hypot(nx, nz) || 1;
        normalX = (nx * rock.cos + nz * rock.sin) / normalLength;
        normalZ = (-nx * rock.sin + nz * rock.cos) / normalLength;
      }
      const index = (row * width + col) * 4;
      data[index] = clamping((distance - distanceMin) / distanceSpan);
      data[index + 1] = clamping(0.5 + normalX * 0.5);
      data[index + 2] = clamping(0.5 + normalZ * 0.5);
      data[index + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

const waveSurfaceGLSL = `
  float reefWaveHeight(float shoreDistance, float z, float time) {
    float bank = smoothstep(-0.48, -0.10, shoreDistance);
    float nearShore = 1.0 - smoothstep(2.8, 6.8, shoreDistance);
    float crest = sin(shoreDistance * 6.3 + z * 0.53 + sin(z * 0.82) * 0.81 + time * 3.0);
    float ripples = sin(shoreDistance * 10.4 - z * 1.76 + time * 3.62);
    return (crest * 0.025 + ripples * 0.009) * nearShore * bank;
  }
`;

export function applyReefWaterMotion(shader: Parameters<THREE.Material['onBeforeCompile']>[0], time: THREE.Uniform<number>) {
  shader.uniforms.uReefTime = time;
  shader.vertexShader = `uniform float uReefTime;
    ${waveSurfaceGLSL}
    ${shader.vertexShader.replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
      float reefDistance = uv.x * ${SHORE_WATER_UV_WIDTH.toFixed(1)} + (${SHORE_WATER_START});
      float wave = reefWaveHeight(reefDistance, position.z, uReefTime);
      float slopeX = (reefWaveHeight(reefDistance + 0.065, position.z, uReefTime) - wave) / 0.065;
      float slopeZ = (reefWaveHeight(reefDistance, position.z + 0.065, uReefTime) - wave) / 0.065;
      objectNormal = normalize(vec3(-slopeX, 1.0, -slopeZ));
    `).replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.y += wave;')}`;
}

export function makeReefFoamMaterial(field: THREE.Texture, time: THREE.Uniform<number>) {
  return new THREE.ShaderMaterial({
    uniforms: { uReefTime: time, uRockField: { value: field } },
    vertexShader: `
      uniform float uReefTime;
      varying vec2 vReef;
      ${waveSurfaceGLSL}
      void main() {
        float shoreDistance = mix(${REEF_FOAM_START}, ${REEF_FOAM_END}, uv.x);
        vReef = vec2(shoreDistance, position.z);
        vec3 surface = position;
        surface.y += reefWaveHeight(shoreDistance, position.z, uReefTime);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(surface, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uReefTime;
      uniform sampler2D uRockField;
      varying vec2 vReef;
      void main() {
        float x = vReef.x;
        float z = vReef.y;
        float t = uReefTime;
        vec2 fieldUV = (vReef - vec2(${fieldBounds.xMin}, ${fieldBounds.zMin.toFixed(1)}))
          / vec2(${fieldBounds.xSpan}, ${fieldBounds.zSpan.toFixed(1)});
        vec3 rock = texture2D(uRockField, fieldUV).rgb;
        float rockEdge = rock.r * ${distanceSpan} + (${distanceMin});
        float fieldValid = step(0.0, fieldUV.y) * step(fieldUV.y, 1.0);
        rockEdge = mix(0.55, rockEdge, fieldValid);
        vec2 facing = (rock.gb - 0.5) * 2.0;
        float around = exp(-max(rockEdge, 0.0) * 9.6);

        // Water slows on the seaward face and bends sideways into the gaps.
        float across = x - around * (0.11 + 0.11 * facing.x)
          + around * facing.y * 0.096 * sin(z * 3.3 + t * 2.4);
        float swash = 0.39 + 0.25 * sin(t * 2.08 + z * 0.51 + 0.46 * sin(z * 1.92))
          + 0.09 * sin(t * 2.87 - z * 1.33);
        float wisps = sin(z * 10.3 + across * 17.6 - t * 3.6) * 0.027
          + sin(z * 23.0 - across * 44.0 + t * 5.8) * 0.012;
        float front = across - swash + wisps;
        float rim = exp(-abs(front) * 32.0);
        float trail = exp(-abs(front - 0.14 + 0.045 * sin(z * 4.1 - t * 1.5)) * 16.0);
        float chop = exp(-abs(front - 0.54 + 0.11 * sin(z * 1.57 + t * 1.9)) * 24.0);
        float holes = 0.48 + 0.29 * sin(z * 13.1 + x * 37.2 + t * 2.3)
          + 0.23 * cos(z * 19.3 - x * 64.0 - t * 3.5);
        float lace = smoothstep(0.03, 0.62, holes);
        float broken = 0.56 + 0.44 * sin(z * 5.28 + cos(z * 3.43) * 1.23 - t * 0.79);
        float lip = rim * (0.32 + 0.42 * lace) * (0.51 + 0.49 * broken);
        float bubbles = trail * lace * (0.23 + 0.09 * broken) + chop * broken * lace * 0.27;
        float eddy = exp(-max(rockEdge, 0.0) * 14.5)
          * (1.0 - smoothstep(0.29, 0.84, abs(front - 0.06)))
          * (0.36 + 0.64 * lace)
          * (0.58 + 0.42 * sin(t * 2.08 + z * 2.5 + facing.y * 2.4))
          * (0.47 + 0.53 * smoothstep(-0.7, 0.72, facing.x));
        float trickle = exp(-max(rockEdge - 0.028, 0.0) * 6.7)
          * exp(-abs(front + 0.045 + 0.16 * sin(z * 3.13 + t * 2.4)) * 11.5)
          * lace * (0.13 + 0.19 * broken);
        float openWater = smoothstep(-0.028, 0.030, rockEdge);
        float alpha = (lip + bubbles + eddy * 0.82 + trickle) * openWater;
        alpha *= smoothstep(-0.27, 0.04, x) * (1.0 - smoothstep(1.85, 2.82, x));
        gl_FragColor = vec4(0.76, 0.94, 0.88, min(0.87, alpha));
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
  });
}
