import * as THREE from 'three';
import type { Walkthrough3DTemplateId } from '@dco/shared';
import type { Point } from './WalkthroughScenery3D';
import { shoreX } from './walkthroughShore';

export type ReefShape = 'staghorn-coral' | 'sea-fan' | 'plate-coral' | 'brain-coral';

/** Build the stems and finer branches as one mesh per colony. */
function makeCoralBranches(fan: boolean) {
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const normal = new THREE.Vector3();
  const radial = new THREE.Vector3();
  const sides = 6;

  function stem(points: Point[], base: number, tip: number, steps = 6) {
    const curve = new THREE.CatmullRomCurve3(points.map(point => new THREE.Vector3(...point)));
    const frame = curve.computeFrenetFrames(steps, false);
    const first = positions.length / 3;
    for (let row = 0; row <= steps; row++) {
      const t = row / steps;
      const along = curve.getPointAt(t);
      const radius = THREE.MathUtils.lerp(base, tip, t ** 0.82);
      for (let col = 0; col < sides; col++) {
        const theta = col / sides * Math.PI * 2;
        const rib = 1 + 0.10 * Math.sin(row * 2.34 + col * 1.71);
        normal.copy(frame.normals[row]).multiplyScalar(Math.cos(theta));
        normal.addScaledVector(frame.binormals[row], Math.sin(theta));
        radial.copy(along).addScaledVector(normal, radius * rib);
        positions.push(...radial.toArray());
        const shade = Math.min(1, 0.67 + 0.28 * t + 0.055 * Math.sin(col * 4.6 + row * 2.1));
        colors.push(shade, shade, shade);
        if (row < steps) {
          const a = first + row * sides + col;
          const b = first + row * sides + (col + 1) % sides;
          indices.push(a, b, a + sides, b, b + sides, a + sides);
        }
      }
    }
  }

  if (fan) {
    const frond = (spoke: number, reach: number): Point => {
      const theta = (spoke / 10 - 0.5) * 2.64 + 0.085 * Math.sin(spoke * 2.23);
      const outline = 0.82 + 0.085 * Math.cos(spoke * 1.67);
      return [
        Math.sin(theta) * reach * outline * 0.87 + reach * reach * 0.08,
        (0.29 + Math.cos(theta) * 0.72) * outline * reach + 0.10,
        reach * reach * (0.15 * Math.sin(theta * 2.4) + 0.071 * Math.sin(spoke * 1.4)),
      ];
    };
    stem([[0, 0, 0], [0.02, 0.12, 0.014], frond(5, 0.40)], 0.041, 0.013);
    for (let spoke = 0; spoke <= 10; spoke++) {
      stem([[0.01, 0.10, 0], frond(spoke, 0.39), frond(spoke, 0.72), frond(spoke, 1.08)], 0.022, 0.003);
      if (spoke === 10) continue;
      for (let row = 0; row < 5; row++) {
        const t = 0.33 + row * 0.14;
        const reach = t + 0.021 * Math.sin(spoke * 2.73 + row * 1.24);
        stem([frond(spoke, reach), frond(spoke + 0.53, reach + 0.026), frond(spoke + 1, reach - 0.026)], 0.009, 0.0045, 3);
        if ((spoke + row) % 2 === 0) {
          stem([frond(spoke + 0.25, reach + 0.018), frond(spoke + 0.51, reach + 0.087),
            frond(spoke + 0.72, reach + 0.11)], 0.006, 0.0023, 3);
        }
      }
      stem([frond(spoke, 0.64), frond(spoke + 0.40, 0.86), frond(spoke + 0.56, 1.01)], 0.010, 0.0025, 5);
    }
  } else {
    stem([[0, 0, 0], [0.035, 0.22, 0], [0.015, 0.48, 0.025], [0.07, 0.83, -0.09]], 0.068, 0.018, 10);
    for (let arm = 0; arm < 7; arm++) {
      const theta = arm * 2.39996;
      const reach = 0.24 + 0.17 * (0.5 + 0.5 * Math.sin(arm * 2.7));
      const x = Math.cos(theta) * reach;
      const z = Math.sin(theta) * reach;
      const y = 0.50 + 0.24 * (0.5 + 0.5 * Math.cos(arm * 2.13));
      const fork: Point = [x * 0.72, y * 0.68, z * 0.77];
      stem([[0.005, 0.08 + arm * 0.019, 0], [x * 0.37, y * 0.39, z * 0.43], fork, [x, y, z]], 0.045, 0.014, 8);
      for (const side of [-1, 1]) {
        const bend = side * (0.073 + 0.044 * Math.sin(arm * 2.35 + side));
        stem([fork, [x * 0.83 + z * bend, y * 0.82, z * 0.88 - x * bend],
          [x * 0.87 + Math.sin(theta) * bend, y + side * 0.055, z * 0.97 - Math.cos(theta) * bend]],
        0.023, 0.009, 5);
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function makePlateCoral() {
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const steps = 64;
  const rings = 10;
  for (let col = 0; col < steps; col++) {
    const theta = col * Math.PI * 2 / steps;
    positions.push(0.067 * Math.cos(theta), -0.025, 0.067 * Math.sin(theta) + 0.069);
    colors.push(0.54, 0.54, 0.54);
  }
  let stem = 0;
  for (let plate = 0; plate < 3; plate++) {
    const tier = positions.length / 3;
    const radius = 0.56 - plate * 0.104;
    const lift = 0.055 + plate * 0.162;
    const upper = tier + steps;
    for (let col = 0; col < steps; col++) {
      const next = (col + 1) % steps;
      indices.push(stem + col, stem + next, upper + col, stem + next, upper + next, upper + col);
    }
    stem = upper;
    for (let ring = 0; ring <= rings + 1; ring++) for (let col = 0; col < steps; col++) {
      const rim = ring > rings;
      const t = Math.min(1, ring / rings);
      const theta = col * Math.PI * 2 / steps;
      const edge = 0.96 + 0.091 * Math.cos(theta * 5 + plate * 1.70) + 0.034 * Math.sin(theta * 9 + plate);
      const r = Math.max(0.005, t) * edge * radius * (rim ? 0.963 : 1);
      const x = r * Math.cos(theta), z = r * Math.sin(theta);
      const crease = Math.sin(theta * 11 + t * 5) * t ** 1.65;
      const wave = t * t * (0.081 + 0.043 * Math.sin(theta * 5 + plate));
      positions.push(x + 0.046 * Math.sin(plate * 2.68),
        lift + wave + crease * 0.014 + x * 0.10 - (rim ? 0.035 : 0),
        z + 0.047 * Math.cos(plate * 2.35));
      const shade = rim ? 0.78 : Math.min(1, 0.61 + 0.34 * t ** 0.70 + crease * 0.056);
      colors.push(shade, shade, shade);
      if (!rim) {
        const a = tier + ring * steps + col;
        const b = tier + ring * steps + (col + 1) % steps;
        indices.push(a, b, a + steps, b, b + steps, a + steps);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function makeBrainCoral() {
  const geometry = new THREE.SphereGeometry(0.52, 40, 28);
  const positions = geometry.getAttribute('position');
  const colors: number[] = [];
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i), y = positions.getY(i), z = positions.getZ(i);
    const folds = Math.sin(39 * x + 4.3 * Math.sin(10 * z + 8 * y) + 2.6 * Math.cos(12 * y - 7 * x));
    const ridge = (0.5 + 0.5 * folds) ** 2;
    const scale = 0.94 + ridge * 0.12 + 0.049 * Math.cos(9 * z - 5 * x) * Math.sin(y * 8);
    positions.setXYZ(i, x * scale, Math.max(0, 0.305 + y * scale * 0.73), z * scale);
    const shade = 0.58 + ridge * 0.34 + (y + 0.52) * 0.065;
    colors.push(shade, shade, shade);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

export function makeReefGeometries(): Record<ReefShape, THREE.BufferGeometry> {
  return {
    'staghorn-coral': makeCoralBranches(false),
    'sea-fan': makeCoralBranches(true),
    'plate-coral': makePlateCoral(),
    'brain-coral': makeBrainCoral(),
  };
}

const colonies = [
  { z: -4.6, bank: 0.31, scale: 0.77, coral: 'brain-coral', color: '#d9ac76' },
  { z: -7.6, bank: 0.53, scale: 1.04, coral: 'sea-fan', color: '#d77791' },
  { z: -10.7, bank: 0.98, scale: 1.08, coral: 'staghorn-coral', color: '#f38867' },
  { z: -14.1, bank: 0.56, scale: 0.96, coral: 'plate-coral', color: '#a58bc2' },
  { z: -17.6, bank: 1.27, scale: 0.83, coral: 'sea-fan', color: '#bf7199' },
  { z: -21.3, bank: 0.43, scale: 0.78, coral: 'brain-coral', color: '#d4b08a' },
  { z: -25.9, bank: 0.82, scale: 0.93, coral: 'staghorn-coral', color: '#df856e' },
  { z: -30.8, bank: 1.10, scale: 0.88, coral: 'plate-coral', color: '#d5929f' },
] as const;
const companions: readonly [ReefShape, string][] = [
  ['plate-coral', '#da9f84'], ['brain-coral', '#8bb5aa'], ['staghorn-coral', '#cf786e'], ['sea-fan', '#ac82b7'],
];
const stoneColors = ['#6e7971', '#8e8b7c', '#a89179', '#677674', '#b2a18d'];

export interface ReefStone {
  position: Point;
  scale: Point;
  color: string;
  rotation: Point;
}

export interface ShoreReefLayout {
  stones: ReefStone[];
  corals: (ReefStone & { form: ReefShape })[];
}

export function makeShoreReefLayout(id: Walkthrough3DTemplateId, handheld: boolean): ShoreReefLayout {
  const stones: ShoreReefLayout['stones'] = [];
  const corals: ShoreReefLayout['corals'] = [];
  let seed = 0x34ae9261;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const rock = (x: number, y: number, z: number, width: number, height: number, depth: number, color: string) => {
    stones.push({
      position: [x, y, z], scale: [width, height, depth], color,
      rotation: [random() * 0.14, random() * Math.PI * 2, (random() - 0.5) * 0.22],
    });
  };
  const add = (form: ReefShape, position: Point, scale: Point, color: string, rotation: Point) => {
    corals.push({ form, position, scale, color, rotation });
  };
  for (const [index, { z, bank, scale, coral, color }] of colonies.entries()) {
    const x = shoreX(id, z) + bank;
    rock(x, -0.12, z, 0.99 * scale, 0.40 * scale, 1.15 * scale, stoneColors[index % stoneColors.length]);
    add(coral, [x, 0.065 * scale, z], [scale, scale, scale], color, [0.08, 0.93 + index * 0.48, -0.09]);
    for (let i = 0; i < 3; i++) {
      const offset = (i * 2.33) + index * 0.61;
      const px = x + Math.cos(offset) * (0.39 + random() * 0.27) * scale;
      const pz = z + Math.sin(offset) * (0.47 + random() * 0.40) * scale;
      const size = scale * (0.34 + random() * 0.31);
      const [form, tint] = companions[(index + i) % companions.length];
      rock(px, -0.125, pz, 0.51 * scale, 0.25 * scale, 0.63 * scale, stoneColors[(index + i + 1) % stoneColors.length]);
      add(form, [px, 0.0, pz], [size, size, size], tint, [random() * 0.14, offset, -0.12 + random() * 0.24]);
    }
  }

  const count = handheld ? 75 : 126;
  for (let i = 0; i < count; i++) {
    const z = -2.7 - ((i + random()) / count) * 32;
    const offset = -0.94 + random() ** 1.52 * 2.05;
    const x = shoreX(id, z) + offset;
    const size = 0.095 + random() ** 2.25 * 0.39;
    const y = (offset < 0.13 ? -0.032 : -0.145) + size * 0.09;
    rock(x, y, z, size, size * (0.38 + random() * 0.37), size * (0.64 + random() * 0.82),
      stoneColors[Math.floor(random() * stoneColors.length)]);
  }
  return { stones, corals };
}
