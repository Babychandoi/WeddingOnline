import * as THREE from 'three';
import type { Walkthrough3DTemplateId } from '@dco/shared';

export type ShoreSurface = 'land' | 'water' | 'wet-sand' | 'foam';
export const SHORE_WATER_LEVEL = -0.145;
export const SHORE_WATER_START = -0.40;
export const SHORE_WATER_UV_WIDTH = 76;
export const REEF_FOAM_START = -0.34;
export const REEF_FOAM_END = 2.85;

const beaches = {
  '3d-bai-bien-hoang-hon': { center: 5.65, bend: 0.90, ripple: 0.38, sea: '#385c77', shoal: '#829e9c' },
  '3d-phu-quoc-ngoc-trai': { center: 5.10, bend: 1.04, ripple: 0.22, sea: '#207880', shoal: '#80cbc0' },
  '3d-dao-san-ho-nang-vang': { center: 4.32, bend: 0.78, ripple: 0.45, sea: '#24828d', shoal: '#9be2c3' },
} as const satisfies Partial<Record<Walkthrough3DTemplateId, {
  center: number; bend: number; ripple: number; sea: string; shoal: string;
}>>;
const defaultBeach = beaches['3d-phu-quoc-ngoc-trai'];

export function getShoreStyle(id: Walkthrough3DTemplateId) {
  return beaches[id as keyof typeof beaches] ?? defaultBeach;
}

export function shoreX(id: Walkthrough3DTemplateId, z: number) {
  const { center, bend, ripple } = getShoreStyle(id);
  const coast = center + Math.sin(z * 0.19) * ripple + Math.sin(z * 0.071 + 1.31) * bend;
  if (id !== '3d-dao-san-ho-nang-vang') return coast;
  return coast + Math.sin(z * 0.91 + 0.5) * 0.19 + Math.sin(z * 1.87 - 0.26) * 0.064;
}

const strips: Record<ShoreSurface, { start: number; end: number; height: number; startAtShore: boolean; endAtShore: boolean }> = {
  land: { start: -65, end: 0.14, height: -0.02, startAtShore: false, endAtShore: true },
  water: { start: SHORE_WATER_START, end: 75, height: SHORE_WATER_LEVEL, startAtShore: true, endAtShore: false },
  'wet-sand': { start: -1.08, end: 0.13, height: -0.014, startAtShore: true, endAtShore: true },
  foam: { start: -0.17, end: 1.72, height: -0.132, startAtShore: true, endAtShore: true },
};

export function makeShoreSurface(surface: ShoreSurface, id: Walkthrough3DTemplateId, reefWaves = false) {
  const { start, end, height, startAtShore, endAtShore } = strips[surface];
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const reefWater = reefWaves && surface === 'water';
  const reefFoam = reefWaves && surface === 'foam';
  const segments = reefWaves ? 384 : 176;
  const columns = reefWater ? 43 : reefFoam ? 19 : 2;
  const surfaceHeight = reefFoam ? SHORE_WATER_LEVEL + 0.018 : height;
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const z = 28 - t * 136;
    const coast = shoreX(id, z);
    const left = start + (startAtShore ? coast : 0);
    const right = end + (endAtShore ? coast : 0);
    for (let column = 0; column < columns; column++) {
      const across = column / (columns - 1);
      let x = THREE.MathUtils.lerp(left, right, across);
      if (reefWater && column < columns - 1) {
        x = coast + THREE.MathUtils.lerp(SHORE_WATER_START, 7.0, column / (columns - 2));
      } else if (reefFoam) {
        x = coast + THREE.MathUtils.lerp(REEF_FOAM_START, REEF_FOAM_END, across);
      }
      positions.push(x, surfaceHeight, z);
      if (surface === 'foam' || surface === 'wet-sand') uvs.push(across, t);
      else if (surface === 'water') uvs.push((x - left) / SHORE_WATER_UV_WIDTH, t);
      else uvs.push((x + 68) / 144, t);
      if (i < segments && column < columns - 1) {
        const base = i * columns + column;
        indices.push(base, base + 1, base + columns, base + 1, base + columns + 1, base + columns);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
