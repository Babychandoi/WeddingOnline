'use client';

import { useMemo } from 'react';
import * as THREE from 'three';
import { IS_HANDHELD } from './deviceTier';
import { InstancedSet } from './realProps';

type Segment = {
  position: [number, number, number];
  scale: [number, number, number];
  quaternion: THREE.Quaternion;
  color: string;
};

const TUBE = new THREE.CylinderGeometry(0.7, 1, 1, 6);
const STEEL = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.62, metalness: 0.31 });
const LIGHT = new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false });
const UP = new THREE.Vector3(0, 1, 0);
const TREES: [x: number, z: number, height: number, radius: number][] = [
  [-24, -32, 14.3, 4.5], [-7.5, -35, 18.6, 6.6], [12.7, -40, 15.8, 5.4],
];

function buildGrove() {
  const structure: Segment[] = [];
  const lighting: Segment[] = [];

  function connect(batch: Segment[], start: THREE.Vector3, end: THREE.Vector3, radius: number, color: string) {
    const direction = end.clone().sub(start);
    const length = direction.length();
    batch.push({
      position: start.clone().lerp(end, 0.5).toArray(),
      quaternion: new THREE.Quaternion().setFromUnitVectors(UP, direction.normalize()),
      scale: [radius, length * 1.027, radius],
      color,
    });
  }

  for (const [index, [x, z, height, crownRadius]] of TREES.entries()) {
    function point(angle: number, radius: number, elevation: number) {
      return new THREE.Vector3(x + Math.cos(angle) * radius, elevation, z + Math.sin(angle) * radius);
    }
    const count = IS_HANDHELD ? 13 : 20;
    const variant = index * 1.57;
    for (let i = 0; i < count; i++) {
      const angle = i / count * Math.PI * 2 + variant;
      const next = angle + Math.PI * 2 / count;
      const collar = point(angle + 0.13, 0.63, height * 0.52);
      const neck = point(angle, 0.97, height * 0.65);
      const shoulder = point(angle + 0.10, crownRadius * 0.57, height * 0.76);
      const tips = height * (0.94 + 0.055 * Math.sin(3 * angle + variant));
      const elbow = point(angle - 0.035, crownRadius * 0.80, height * 0.88);
      const tip = point(angle + 0.05, crownRadius * 0.98, tips);
      connect(structure, point(angle, 1.08, 0), collar, 0.077, '#596862');
      connect(structure, collar, point(next, 0.95, height * 0.65), 0.044, '#8872a4');
      connect(structure, collar, neck, 0.076, '#866783');
      connect(structure, neck, shoulder, 0.083, '#8770b1');
      connect(structure, shoulder, elbow, 0.060, '#644e7b');
      connect(structure, elbow, tip, 0.041, '#624c77');
      connect(structure, shoulder, point(next + 0.10, crownRadius * 0.57, height * 0.76), 0.044, '#766284');
      connect(structure, elbow, point(angle - 0.13, crownRadius, tips - 0.59), 0.032, '#7a5f8e');
      connect(structure, tip, point(angle + 0.09, crownRadius * 1.11, tips + 0.58), 0.025, '#67537c');
      // The light strips run along the outside of the ribs rather than inside the steel tubes.
      const litNeck = point(angle, 1.06, height * 0.65 - 0.045);
      const litShoulder = point(angle + 0.10, crownRadius * 0.57 + 0.075, height * 0.76 - 0.070);
      connect(lighting, litNeck, litShoulder, 0.044, i % 3 === 0 ? '#67ecc4' : '#95bfff');
      connect(lighting, litShoulder, point(next + 0.10, crownRadius * 0.57 + 0.075, height * 0.76 - 0.070), 0.033, '#b795df');
      if (i % 2 === 1) {
        const base = point(angle + 0.026, 1.11, height * 0.055);
        connect(lighting, base, base.clone().lerp(collar, 0.78), 0.024, i % 4 === 1 ? '#52c69c' : '#7d72dd');
      }
    }
  }

  function bridge(t: number, side: number) {
    return new THREE.Vector3(-24 + t * 36.7, 8.0 - Math.sin(t * Math.PI) * 0.39 + t * 0.22,
      -31.9 - 7.9 * t + Math.sin(t * Math.PI) * 2.35 + side * 0.55);
  }
  for (let i = 0; i < 28; i++) {
    const t = i / 28, next = (i + 1) / 28;
    for (const side of [-1, 1]) {
      const start = bridge(t, side), end = bridge(next, side);
      connect(structure, start, end, 0.11, '#464d71');
      connect(lighting, start.clone().addScaledVector(UP, 0.065), end.clone().addScaledVector(UP, 0.065), 0.043,
        side === 1 ? '#9b9cfb' : '#d09ae3');
      connect(structure, start, start.clone().addScaledVector(UP, 0.82), 0.035, '#676d94');
      connect(structure, start.clone().addScaledVector(UP, 0.82), end.clone().addScaledVector(UP, 0.82), 0.036, '#77779e');
    }
    connect(structure, bridge(t, -1), bridge(t, 1), 0.093, '#434057');
  }
  return { structure, lighting };
}

export function SingaporeSupertrees() {
  const { structure, lighting } = useMemo(buildGrove, []);
  return <group name="singapore-supertree-grove" dispose={null}>
    <InstancedSet geometry={TUBE} material={STEEL} items={structure} castShadow={false} />
    <InstancedSet geometry={TUBE} material={LIGHT} items={lighting} castShadow={false} />
  </group>;
}
