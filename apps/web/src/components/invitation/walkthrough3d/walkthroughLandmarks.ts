import * as THREE from 'three';
import { IS_HANDHELD } from '@/components/three/deviceTier';
import type { Walkthrough3DTheme } from './themes3d';
import type { Point, Shape } from './WalkthroughScenery3D';
import { WALKTHROUGH_ROUTES, type Landmark } from './walkthroughRoute';

interface SceneryPainter {
  add: (shape: Shape, position: Point, scale: Point, color: string, rotation?: Point) => void;
  line: (from: Point, to: Point, width: number, color: string) => void;
  rock: (x: number, y: number, z: number, width: number, height: number, depth: number, color: string) => void;
  tree: (x: number, base: number, z: number, height: number, style: 'pine' | 'palm' | 'blossom' | 'round' | 'cypress') => void;
  pavilion: (x: number, z: number, width: number, depth: number, height: number, wall: string, tile: string, yaw: number, solidBody: boolean) => void;
  random: () => number;
}

const TAU = Math.PI * 2;

function mix(from: string, to: string, amount: number) {
  return '#' + new THREE.Color(from).lerp(new THREE.Color(to), amount).getHexString();
}

export function dragonBodyCurve() {
  return new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 3.58, 0),
    new THREE.Vector3(-0.14, 3.02, -0.85),
    new THREE.Vector3(-0.22, 1.08, -2.45),
    new THREE.Vector3(0.15, 1.88, -4.62),
    new THREE.Vector3(0.19, 2.11, -6.46),
    new THREE.Vector3(-0.19, 1.05, -8.61),
    new THREE.Vector3(-0.24, 1.39, -10.36),
    new THREE.Vector3(0.06, 1.85, -12.4),
    new THREE.Vector3(0.15, 0.92, -14.9),
    new THREE.Vector3(-0.48, 1.24, -17.7),
  ]);
}

export function addWalkthroughLandmarks(
  theme: Walkthrough3DTheme,
  stageZ: number,
  edge: number,
  { add, line, rock, tree, pavilion, random }: SceneryPainter,
) {
  const [, , , landmark, landmarkColor] = WALKTHROUGH_ROUTES[theme.id];
  const leaves = theme.foliageColor;
  const lighter = (color: string, amount: number) => mix(color, '#f7e9d3', amount);
  const dark = (color: string, amount: number) => mix(color, '#252a33', amount);
  const near = theme.galleryLayout === 'rotunda-circle' ? 5.40 : 4.85;
  const warmStone = lighter(landmarkColor, 0.35);
  const metal = dark(landmarkColor, 0.47);
  const timber = mix(landmarkColor, '#624b3b', 0.58);
  const family = (...choices: Landmark[]) => choices.includes(landmark);

  function cylindrical(x: number, y: number, z: number, size: number, height: number, color: string) {
    add('shaft', [x, y, z], [size, height, size], color);
  }

  function flowerBed(x: number, z: number, count: number, tall: number, spread: number) {
    for (let k = 0; k < count; k++) {
      const px = x + (random() - 0.5) * spread, pz = z + (random() - 0.5) * 2.1;
      const height = tall * (0.56 + random() * 0.58);
      line([px, 0, pz], [px + 0.07, height, pz], 0.044, '#54704d');
      add('leaf', [px - 0.09, height * 0.54, pz], [0.25, 0.067, 0.13], leaves, [0, 0.4, 0.38]);
      add(tall > 0.85 ? 'petals' : 'blossom', [px + 0.07, height, pz],
        [0.16, tall > 0.85 ? 0.28 : 0.08, 0.16], lighter(landmarkColor, random() * 0.30));
      if (theme.id === '3d-doi-huong-duong') add('blossom', [px + 0.07, height + 0.07, pz], [0.14, 0.06, 0.14], '#745335');
    }
  }

  function inkCircle(x: number, y: number, z: number, radius: number, color: string) {
    add('blossom', [x, y, z], [radius * 2, radius * 2, 0.078], color);
  }

  if (family('flower-rows', 'orchard', 'low-hedges', 'roof-garden')) {
    const lavender = theme.id === '3d-oai-huong';
    const hydrangea = theme.id === '3d-thung-lung-cam-tu-cau';
    const sunflower = theme.id === '3d-doi-huong-duong';
    for (const side of [-1, 1]) {
      for (let i = 0; i < (lavender ? 7 : 5); i++) {
        const z = -9.4 - i * (lavender ? 3.4 : 5.1) + side * 0.85;
        const x = side * (near + (i % 2) * 1.75);
        if (landmark === 'orchard') {
          tree(x, 0, z, 3.0, 'round');
          for (let fruit = 0; fruit < 8; fruit++) add('blossom',
            [x + Math.cos(fruit * 2.4) * 0.76, 1.98 + random() * 0.74, z + Math.sin(fruit * 2.4) * 0.78],
            [0.20, 0.19, 0.20], lighter(landmarkColor, random() * 0.26));
        } else if (landmark === 'low-hedges' || landmark === 'roof-garden') {
          add('box', [x, 0.22, z], [1.33, 0.44, 2.67], landmark === 'roof-garden' ? '#565562' : '#bcafa1');
          for (let bush = 0; bush < 5; bush++) add('leaf', [x, 0.68, z + (bush - 2) * 0.49], [1.08, 0.58, 0.85], landmarkColor);
          if (landmark === 'roof-garden' && i % 2 === 0) tree(x, 0.42, z, 2.02, 'round');
        } else {
          flowerBed(x, z, IS_HANDHELD ? 8 : 16, lavender ? 0.94 : sunflower ? 1.26 : hydrangea ? 0.58 : 0.39, hydrangea ? 2.3 : 1.15);
          if (hydrangea) for (let head = 0; head < 7; head++) add('petals',
            [x + (random() - 0.5) * 2.12, 0.56 + random() * 0.34, z + (random() - 0.5) * 1.85],
            [0.36, 0.38, 0.36], lighter(landmarkColor, random() * 0.44));
        }
      }
    }
  } else if (family('arbor', 'canopy', 'hanging-lamps', 'awning')) {
    const vineyard = theme.id === '3d-thung-lung-ruou-vang';
    for (let i = 0; i < 4; i++) {
      const z = -12.5 - i * 5.25;
      const span = landmark === 'hanging-lamps' ? 10.2 : 7.7;
      const y = landmark === 'awning' ? 3.88 : 4.21;
      for (const side of [-1, 1]) {
        line([side * span * 0.55, 0, z], [side * span * 0.55, y, z], 0.13, timber);
        if (landmark === 'awning') {
          add('box', [side * (span / 2 + 0.85), y, z - 0.85], [1.94, 0.15, 2.65], landmarkColor, [0, 0, side * 0.19]);
          add('box', [side * (span / 2 + 1.1), 1.05, z - 0.77], [1.10, 0.20, 2.2], timber);
        }
      }
      if (landmark === 'hanging-lamps') {
        line([-span * 0.55, y, z], [0, y - 0.46, z], 0.048, timber);
        line([0, y - 0.46, z], [span * 0.55, y, z], 0.048, timber);
      } else if (landmark !== 'awning') {
        line([-span * 0.54, y, z], [span * 0.54, y, z], 0.16, timber);
      }
      for (let k = -4; k <= 4; k++) {
        const x = k * span / 10, py = y + Math.abs(k) * 0.1;
        if (landmark === 'hanging-lamps') {
          const lower = y - 0.51 - (4 - Math.abs(k)) * 0.17 - (k % 2) * 0.12;
          line([x, py - 0.76, z], [x, lower, z], 0.021, timber);
          add('lamp', [x, lower - 0.10, z], [0.32, 0.38, 0.32], k % 3 ? landmarkColor : '#ffd68d');
        } else if (landmark === 'canopy') {
          const color = i % 2 === 0 || k % 2 === 0 ? landmarkColor : warmStone;
          add('leaf', [x, y + 0.035, z - 0.8], [1.3, 0.20, 1.55], color, [0.07, Math.abs(k) * 0.11, 0]);
        } else if (landmark === 'arbor') {
          for (const depth of [-0.23, 0.23]) {
            add('leaf', [x, y + 0.06, z + depth], [0.55, 0.25, 0.38], leaves);
            add('petals', [x + (k % 2) * 0.14, y - 0.055, z + depth], [0.26, vineyard ? 0.36 : 0.21, 0.24], landmarkColor);
          }
        }
      }
    }
  } else if (family('specimen-tree', 'split-fence', 'cabin', 'cedar-island', 'bamboo-screen')) {
    if (landmark === 'specimen-tree') {
      const x = theme.id === '3d-dinh-lang-cay-da' ? -5.65 : 5.22;
      const z = -15.2;
      const native = theme.id === '3d-dinh-lang-cay-da';
      const trunkH = native ? 3.6 : 3.0;
      line([x, 0, z], [x + 0.31, trunkH, z], 0.64, timber);
      for (let k = 0; k < 10; k++) {
        const a = k * TAU / 10 + 0.17;
        const px = x + Math.cos(a) * (1.9 + random() * 0.5), pz = z + Math.sin(a) * 2.0;
        const h = trunkH + 0.5 + random() * 0.74;
        line([x + 0.1, trunkH * 0.60, z], [px, h, pz], 0.16, timber);
        add(native ? 'leaf' : 'petals', [px, h, pz], [1.46, native ? 0.76 : 0.99, 1.41], lighter(landmarkColor, random() * 0.34));
        if (native && k % 2) line([px, h, pz], [px + 0.11, 0.09, pz], 0.052, timber);
      }
      if (native) {
        cylindrical(x, 0.18, z, 3.18, 0.36, '#a7a091');
        cylindrical(x, 0.38, z, 2.78, 0.12, '#9b7d64');
      }
    } else if (landmark === 'cabin') {
      pavilion(-near - 0.8, -17.5, 4.5, 5.5, 2.78, timber, '#65594c', 0.10, true);
      add('box', [-near - 0.68, 1.25, -15.15], [1.0, 2.32, 0.12], '#583f35');
      add('window', [-near - 1.97, 1.51, -15.15], [0.74, 0.67, 0.13], '#d0a268');
      add('box', [-near - 2.05, 3.81, -18.14], [0.49, 1.35, 0.52], '#7b7067');
    } else if (landmark === 'split-fence') {
      for (const side of [-1, 1]) for (let j = 0; j < 11; j++) {
        const x = side * (3.64 + (side > 0 ? 0.48 : 0)), z = -8.3 - j * 2.55;
        add('box', [x, 0.43, z], [0.145, 0.86, 0.16], timber, [0.025 * Math.sin(j), 0, 0]);
        if (j !== 10) for (const y of [0.28, 0.64]) add('box', [x, y, z - 1.27], [0.10, 0.13, 2.54], landmarkColor);
        if (theme.id === '3d-thao-nguyen-xanh' && j % 4 === 1) cylindrical(x + side * 0.72, 0.30, z, 0.68, 0.60, '#b7a074');
      }
    } else if (landmark === 'cedar-island') {
      for (const side of [-1, 1]) {
        rock(side * (near + 0.65), 0.04, -19, 3.0, 0.85, 4.2, '#777a66');
        for (let k = 0; k < 4; k++) tree(side * (near + k * 0.49), 0.43, -16.9 - k * 1.21, 3.75 + k * 0.36, 'pine');
      }
    } else {
      for (let row = 0; row < 15; row++) {
        const z = -11.6 - row * 0.78, x = -4.82 - random() * 1.75, height = 4.2 + random() * 1.7;
        line([x, 0, z], [x + 0.43, height, z], 0.10, landmarkColor);
        for (let k = 1; k < 6; k++) cylindrical(x + 0.43 * k / 7, height * k / 7, z, 0.126, 0.026, '#879662');
        add('leaf', [x + 0.37, height * 0.79, z + 0.23], [0.58, 0.18, 0.41], '#74924e');
      }
    }
  } else if (family('pavilions', 'courtyard-wall', 'pagoda', 'turrets')) {
    for (const side of [-1, 1]) {
      const x = side * (near + 1.0), z = side === -1 ? -14.9 : -23.2;
      if (landmark === 'pavilions') {
        pavilion(x, z, 3.85, 3.45, 2.29, landmarkColor, dark(landmarkColor, 0.43), side * 0.16, false);
        add('roof', [x, 3.03, z], [2.33, 0.69, 2.68], dark(landmarkColor, 0.31), [0, side * 0.16, 0]);
        for (const s of [-1, 1]) add('lamp', [x + s * 1.45, 2.05, z + 1.15], [0.20, 0.27, 0.20], '#ffde9b');
      } else if (landmark === 'courtyard-wall') {
        add('box', [x, 1.17, z], [0.38, 2.34, 6.05], landmarkColor);
        add('roof', [x, 2.34, z], [0.79, 0.38, 6.25], metal);
        for (let k = -1; k <= 1; k++) {
          add('box', [x - side * 0.28, 1.34, z + k * 1.62], [0.22, 1.36, 1.13], warmStone);
          inkCircle(x - side * 0.43, 1.55, z + k * 1.62, 0.35, timber);
        }
      } else if (landmark === 'pagoda') {
        for (let t = 0; t < 4; t++) {
          const width = 2.57 - t * 0.43;
          add('box', [x, 0.5 + t * 1.05, z], [width * 0.72, 1.0, width * 0.72], warmStone);
          add('roof', [x, 1.0 + t * 1.05, z], [width, 0.47, width], metal, [0, Math.PI / 4, 0]);
        }
        add('lamp', [x, 4.58, z], [0.17, 0.27, 0.17], '#f6d99c');
      } else {
        const island = theme.id === '3d-santorini-vom-xanh';
        const winter = theme.id === '3d-vuong-quoc-bang-gia';
        const height = winter ? 4.25 : island ? 2.63 : 4.8;
        cylindrical(x, height / 2, z, 2.9, height, island ? '#f0ece0' : warmStone);
        add(island ? 'blossom' : 'spike', [x, height + 0.55, z], [1.62, island ? 1.37 : 2.26, 1.64], landmarkColor);
        for (let n = 0; n < (island ? 1 : 3); n++) {
          add('box', [x - side * 1.42, 1.21 + n * 0.99, z], [0.08, 0.61, 0.40], metal);
        }
      }
    }
  } else if (family('shells', 'breakwater', 'sheer-rocks', 'karst', 'sand-ridges', 'terraces', 'cascade', 'snowdrift', 'summit', 'ice-spires', 'rock-garden')) {
    const keyZ = -13.3;
    for (const side of [-1, 1]) {
      if (landmark === 'terraces') {
        for (let n = 0; n < 5; n++) {
          const x = side * (near + 1.30 + n * 0.92);
          const z = keyZ - 4.1 - n * 1.03;
          const terrain = theme.id === '3d-hoa-ban-tay-bac' ? '#899376' : landmarkColor;
          rock(x, 0.12 + n * 0.17, z, 2.45, 0.64 + n * 0.46, 7.9, terrain);
          if (theme.id === '3d-hoa-ban-tay-bac') flowerBed(x, z - 0.65, 6, 0.59, 1.33);
        }
      } else if (landmark === 'cascade') {
        const x = side * (near + 0.33), z = keyZ - 0.25;
        for (let n = 0; n < 3; n++) {
          const px = x + side * n * 0.74, h = 1.75 - n * 0.37;
          rock(px, h * 0.47, z - n * 0.44, 1.44, h * 1.32, 1.44, '#768479');
          add('cascade', [px, h * 0.47, z + 0.93 - n * 0.44], [0.61 + n * 0.12, h, 0.61], landmarkColor);
          add('spray', [px, -0.10, z + 1.18 - n * 0.44], [1.75, 1, 1.25], '#dcefe5');
        }
      } else if (landmark === 'rock-garden') {
        for (let k = 0; k < 4; k++) {
          const x = side * (near + k * 0.67), z = keyZ - k * 2.65;
          add('box', [x, 0.015, z], [2.95, 0.043, 2.42], '#b1aa96');
          for (let n = 1; n < 4; n++) add('orbit', [x, 0.071, z], [n * 0.49, n * 0.35, 0.23], '#dcd1b5', [Math.PI / 2, 0, 0]);
          rock(x + 0.32, 0.14, z, 0.81, 0.80, 0.63, landmarkColor);
        }
      } else for (let n = 0; n < 6; n++) {
        const z = keyZ - n * 3.45 - side * 0.74;
        const x = side * (near - 0.18 + random() * 2.9);
        if (landmark === 'shells') {
          for (let k = 0; k < 6; k++) {
            const px = x + Math.cos(k * 1.2) * 0.59, pz = z + Math.sin(k * 1.2) * 0.78;
            add('leaf', [px, 0.03, pz], [0.21, 0.046, 0.14], lighter(landmarkColor, random() * 0.24));
          }
        } else if (landmark === 'ice-spires') {
          for (let k = 0; k < 3; k++) add('spike', [x + k * 0.52, 0.32 + (2 - k) * 0.71, z - k * 0.37],
            [0.51, 0.79 + (2 - k) * 1.63, 0.57], lighter(landmarkColor, k * 0.13), [0.09, 0, side * 0.15]);
        } else if (landmark === 'sand-ridges') {
          add('dune', [x + side * 0.8, -0.01, z], [3.3, 0.25 + random() * 0.25, 5.5], warmStone, [0, -side * 0.19, 0]);
        } else {
          const sheer = landmark === 'sheer-rocks' || landmark === 'karst';
          const summit = landmark === 'summit';
          const snow = landmark === 'snowdrift';
          const height = sheer ? 2.6 + random() * 2.9 : summit ? 4.5 + random() * 3.8 : snow ? 0.34 : 0.95;
          const width = sheer ? 2.05 : summit ? 3.64 : snow ? 2.53 : 0.92;
          const px = x + side * (summit ? 6.4 : sheer ? 1.65 : 0);
          rock(px, height * 0.35 - 0.12, z, width, height, width * 1.35, summit ? '#8797a4' : landmarkColor);
          if (summit) rock(px, height * 0.85, z - 0.04, width * 0.48, height * 0.28, width * 0.51, landmarkColor);
        }
      }
    }
  } else if (family('water-lights', 'floating-blooms', 'nesting-birds', 'outrigger', 'reed-boats', 'moorings', 'river-deck', 'reflecting-pool', 'footbridge')) {
    for (const side of [-1, 1]) for (let i = 0; i < (landmark === 'water-lights' || landmark === 'floating-blooms' ? 9 : 3); i++) {
      const x = side * (near - 0.20 + i % 2 * 1.16), z = -10.4 - i * 3 + side * 0.61;
      if (landmark === 'water-lights' || landmark === 'floating-blooms') {
        const height = theme.id === '3d-rung-dom-dom' ? 0.65 + random() * 2.1 : 0.02 + random() * 0.022;
        if (landmark === 'water-lights') {
          add('lamp', [x, height + 0.12, z], [0.18, 0.16, 0.18], landmarkColor);
          if (height < 0.12) add('blossom', [x, height - 0.03, z], [0.40, 0.095, 0.36], timber);
        } else {
          add('leaf', [x, -0.063, z], [0.45, 0.080, 0.44], '#496d58');
          add('petals', [x, 0.045, z], [0.21, 0.19, 0.21], landmarkColor);
        }
      } else if (landmark === 'nesting-birds') {
        add('blossom', [x, 0.14, z], [0.34, 0.29, 0.65], landmarkColor, [0, side * 0.36, 0]);
        line([x, 0.16, z - 0.22], [x - 0.11, 0.55, z - 0.40], 0.16, landmarkColor);
        add('blossom', [x - 0.12, 0.55, z - 0.42], [0.16, 0.16, 0.19], landmarkColor);
        add('blossom', [x - 0.13, 0.53, z - 0.52], [0.077, 0.052, 0.11], '#b68158');
      } else if (landmark === 'outrigger' || landmark === 'reed-boats' || landmark === 'moorings') {
        add('hull', [x, 0.035, z], [0.91, 1.45, landmark === 'moorings' ? 2.9 : 2.15], landmarkColor, [0, side * 0.17, 0]);
        if (landmark === 'moorings') {
          line([x, 0.1, z], [x, 2.65, z], 0.053, '#e0dbce');
          add('roof', [x + side * 0.35, 0.62, z], [0.63, 1.63, 0.078], '#f2e8d9', [0, 0.05, 0]);
          line([x, 0.2, z + 0.95], [x - side * 0.82, 0.08, z + 0.79], 0.034, '#ac8b5e');
        } else {
          line([x + side * 0.49, 0.16, z - 0.35], [x - side * 0.86, 0.16, z - 0.35], 0.061, timber);
          if (landmark === 'outrigger') add('hull', [x - side * 0.81, 0.02, z], [0.25, 0.48, 1.65], timber);
          else add('roof', [x, 0.29, z - 0.31], [0.85, 0.28, 1.12], '#b39464');
        }
      } else if (landmark === 'reflecting-pool') {
        const waterY = theme.id === '3d-penthouse-vo-cuc' ? 0.21 : 0.02;
        add('box', [x, waterY - 0.04, z - 1.15], [2.44, 0.20, 2.58], warmStone);
        add('box', [x, waterY + 0.071, z - 1.15], [2.22, 0.031, 2.36], landmarkColor);
        add('panel', [x, waterY + 0.095, z - 1.15], [2.18, 0.013, 2.32], '#b6d3d8');
        for (let k = 0; k < 4; k++) add('lamp', [x, waterY + 0.089, z - k * 0.46], [0.62 + k * 0.19, 0.010, 0.017], '#c3d2ce');
      } else if (landmark === 'footbridge') {
        if (i === 0) {
          add('arch', [x, -0.65, z - 2.75], [3.6, 1.74, 1.23], landmarkColor);
          add('box', [x, 0.86, z - 2.75], [3.45, 0.14, 1.28], warmStone);
          for (let k = -2; k <= 2; k++) add('box', [x + k * 0.63, 1.13, z - 2.18], [0.099, 0.45, 0.105], landmarkColor);
          add('box', [x, 1.37, z - 2.18], [3.19, 0.095, 0.13], landmarkColor);
        }
      } else {
        add('box', [x, 0.091, z], [2.2, 0.17, 2.89], landmarkColor);
        for (const dz of [-0.9, 0.9]) cylindrical(x + side * 1.12, 0.40, z + dz, 0.17, 1.12, timber);
      }
    }
  } else if (family('cloud-bank', 'cloud-stairs', 'floating-isle', 'crystal-columns', 'star-trails', 'lunar-arch', 'moon', 'planet', 'coach')) {
    if (landmark === 'moon' || landmark === 'planet' || landmark === 'lunar-arch') {
      const isPlanet = landmark === 'planet';
      const x = landmark === 'moon' ? 6.6 : -7.35, y = isPlanet ? 4.65 : 3.74, z = -18.6;
      if (landmark === 'lunar-arch' && !theme.hasWaterSurface) {
        add('arch', [x, 0.02, z], [4.1, 4.42, 0.32], landmarkColor, [0, 0.22, 0]);
        flowerBed(x, z + 0.4, 12, 0.54, 3.4);
      } else {
        add(landmark === 'moon' ? 'lamp' : 'blossom', [x, y, z], [2.17, 2.17, 2.17], landmarkColor);
        if (isPlanet) for (let i = 0; i < 3; i++) add('orbit', [x, y, z], [2.32 + i * 0.36, 2.11 + i * 0.36, 1.15], warmStone, [1.13, 0.12, 0.31]);
        else if (landmark === 'lunar-arch') add('arch', [x, -0.05, z - 0.58], [4.4, 5.30, 0.18], warmStone, [0, 0.28, 0]);
      }
    } else if (landmark === 'coach') {
      const x = near + 0.66, z = -15.6;
      add('hull', [x, 0.88, z], [1.56, 2.26, 2.01], landmarkColor);
      add('blossom', [x, 1.86, z], [1.54, 1.69, 2.22], warmStone);
      add('panel', [x - 0.53, 1.87, z], [0.15, 0.80, 0.94], '#d0b5cc');
      add('box', [x - 0.61, 0.72, z], [0.44, 0.13, 1.68], metal);
      for (const offset of [-0.72, 0.73]) for (const side of [-1, 1]) {
        add('orbit', [x + side * 0.72, 0.57, z + offset], [0.70, 0.70, 2.30], timber, [0, Math.PI / 2, 0]);
        for (const spoke of [-0.83, 0, 0.83]) add('box', [x + side * 0.72, 0.57, z + offset], [0.054, 1.0, 0.045], metal, [spoke, 0, 0]);
      }
    } else for (const side of [-1, 1]) for (let i = 0; i < 5; i++) {
      const x = side * (near + i * 0.68), z = -10.8 - i * 4.17;
      if (landmark === 'cloud-bank') {
        for (let k = 0; k < 5; k++) add('blossom', [x + side * k * 0.51, 0.24 + (k % 3) * 0.44, z - k * 0.21],
          [1.78, 0.85, 1.58], lighter(landmarkColor, k * 0.10));
      } else if (landmark === 'cloud-stairs') {
        for (let stair = 0; stair < 7; stair++) add('box', [x + side * stair * 0.29, 0.22 + stair * 0.26, z - stair * 0.56],
          [2.18, 0.25, 0.79], lighter(landmarkColor, stair * 0.055));
      } else if (landmark === 'floating-isle') {
        const y = 0.95 + (i % 3) * 0.61;
        rock(x + side * 1.10, y, z, 2.12, 1.91, 2.04, landmarkColor);
        tree(x + side * 1.10, y + 0.84, z, 1.74, 'blossom');
      } else if (landmark === 'crystal-columns') {
        const h = 2.08 + (i % 3) * 0.72;
        add('shard', [x, h / 2, z], [0.88, h, 0.92], landmarkColor, [0.08, side * 0.17, side * 0.14]);
        add('shard', [x + side * 0.42, h * 0.25, z + 0.34], [0.53, h * 0.54, 0.60], '#979acc', [0.11, 0.32, side * -0.27]);
      } else {
        const y = 4.58 + i % 3 * 0.81;
        line([x - side * 0.9, y + 0.45, z - 0.48], [x, y, z], 0.048, landmarkColor);
        add('lamp', [x, y, z], [0.22, 0.17, 0.19], '#fff0dc');
      }
    }
  } else if (family('chandeliers', 'art-deco', 'light-frames', 'bent-frames', 'glass-bays', 'rose-window', 'bridge-lights', 'dragon')) {
    if (landmark === 'dragon') {
      const x = -4.38, z = -16.9;
      const curve = dragonBodyCurve();
      add('dragon-body', [x, 0, z], [1, 1, 1], landmarkColor);
      for (let n = 1; n < 28; n++) {
        const fraction = n / 30;
        const p = curve.getPointAt(fraction);
        const tail = 1 - fraction * 0.73;
        add('spike', [x + p.x, p.y + tail * 0.35, z + p.z], [0.21 * tail, 0.41 * tail, 0.39 * tail],
          n % 3 ? landmarkColor : warmStone, [0.35, 0, 0]);
      }
      const head = curve.getPoint(0);
      const px = x + head.x, py = head.y, pz = z + head.z;
      add('blossom', [px, py + 0.09, pz + 0.04], [0.79, 0.68, 1.07], landmarkColor, [-0.18, 0.24, 0]);
      add('blossom', [px + 0.17, py - 0.08, pz + 0.49], [0.71, 0.22, 0.80], warmStone, [0.15, 0.24, 0]);
      add('blossom', [px + 0.16, py - 0.23, pz + 0.40], [0.53, 0.14, 0.66], metal, [0.20, 0.24, 0]);
      add('lamp', [px + 0.34, py + 0.17, pz + 0.18], [0.093, 0.086, 0.11], '#fff2ce');
      for (const dx of [-0.28, 0.28]) {
        add('spike', [px + dx, py + 0.64, pz - 0.21], [0.18, 0.74, 0.22], warmStone, [0.57, 0, -dx]);
      }
    } else if (landmark === 'rose-window') {
      const [x, y, z] = [0, 5.73, stageZ - 0.81];
      add('orbit', [x, y, z], [2.17, 2.17, 2.5], warmStone);
      for (let i = 0; i < 11; i++) {
        const theta = i * TAU / 11;
        const px = Math.cos(theta) * 0.92, py = y + Math.sin(theta) * 0.92;
        inkCircle(px, py, z + 0.025, 0.33, mix(landmarkColor, i % 2 ? '#6075a0' : '#a64a56', 0.53));
        line([0, y, z], [px * 1.59, y + (py - y) * 1.59, z], 0.069, warmStone);
      }
      inkCircle(0, y, z + 0.064, 0.27, '#d1ad64');
    } else for (let i = 0; i < 6; i++) {
      const z = -9.2 - i * 4.65;
      if (landmark === 'chandeliers') {
        line([0, 4.57, z], [0, 5.93, z], 0.095, warmStone);
        for (const r of [0.56, 1.02, 1.40]) add('orbit', [0, 4.38 + r * 0.29, z], [r, r, 1.1], landmarkColor, [Math.PI / 2, 0, 0]);
        for (let n = 0; n < 10; n++) add('lamp', [Math.cos(n * TAU / 10) * 0.96, 4.60, z + Math.sin(n * TAU / 10) * 0.96],
          [0.084, 0.27, 0.084], '#ffefce');
      } else if (landmark === 'bridge-lights') {
        for (const side of [-1, 1]) {
          const x = side * 2.75;
          cylindrical(x, 0.68, z, 0.105, 1.36, metal);
          add('lamp', [x, 0.48, z - 1.9], [0.15, 0.11, 4.6], landmarkColor);
          add('lamp', [x, 1.38, z], [0.19, 0.14, 0.19], '#e3f7eb');
        }
      } else {
        const width = landmark === 'glass-bays' ? 8.1 : landmark === 'art-deco' ? 7.9 : 7.1;
        const top = landmark === 'bent-frames' ? 4.52 + Math.sin(i * 0.75) * 0.48 : 4.55;
        const inset = landmark === 'bent-frames' ? Math.sin(i * 0.62) * 0.8 : 0;
        for (const side of [-1, 1]) {
          const x = side * width / 2;
          line([x, 0, z], [x + inset + side * -0.24, top, z], 0.14, landmarkColor);
          if (landmark === 'art-deco') {
            for (let n = 0; n < 5; n++) line([x, 3.16, z], [x - side * (0.28 + n * 0.17), 4.58 - n * 0.12, z], 0.043, warmStone);
          } else if (landmark === 'glass-bays') {
            add('panel', [x + side * 0.22, 1.56, z - 0.71], [0.07, 2.99, 1.99], '#bdd5c4');
            flowerBed(x + side * 0.46, z - 0.67, 7, 0.58, 0.60);
          }
        }
        line([-width / 2 + inset + 0.24, top, z], [width / 2 + inset - 0.24, top, z], 0.17, landmarkColor);
        if (landmark === 'light-frames') add('lamp', [inset, top - 0.08, z], [width - 0.5, 0.081, 0.082], warmStone);
      }
    }
  } else if (family('fountains', 'statues', 'sculptures', 'monochrome', 'canvases', 'bookcase')) {
    for (const side of [-1, 1]) for (let i = 0; i < 4; i++) {
      const x = side * (near - 0.24 + (i % 2) * 0.60), z = -12.1 - i * 5.53;
      if (landmark === 'fountains') {
        cylindrical(x, 0.28, z, 2.21, 0.56, warmStone);
        cylindrical(x, 0.60, z, 1.85, 0.14, '#779998');
        cylindrical(x, 0.96, z, 0.23, 0.97, landmarkColor);
        for (let n = 0; n < 6; n++) {
          const a = n * TAU / 6;
          line([x, 1.56, z], [x + Math.cos(a) * 0.54, 1.26, z + Math.sin(a) * 0.54], 0.043, '#b6d6d2');
          line([x + Math.cos(a) * 0.54, 1.26, z + Math.sin(a) * 0.54], [x + Math.cos(a) * 0.72, 0.69, z + Math.sin(a) * 0.72], 0.037, '#b8d3cb');
        }
      } else if (landmark === 'canvases') {
        const width = 1.43;
        const angle = -side * 0.38;
        for (const dx of [-0.42, 0.42]) line([x + dx, 0, z + 0.29], [x + dx * 0.47, 1.98, z], 0.079, timber);
        add('box', [x, 1.43, z], [width, 1.36, 0.097], '#e4d7c7', [0, angle, 0]);
        for (let k = 0; k < 5; k++) add('blossom', [x + Math.cos(k * 1.33) * 0.39, 1.43 + Math.sin(k * 1.33) * 0.34, z + 0.115],
          [0.36, 0.18, 0.043], mix(landmarkColor, leaves, random() * 0.45), [0, angle, 0.30 * k]);
      } else if (landmark === 'bookcase') {
        const xx = side * (edge - 0.16);
        add('box', [xx, 0.17, z], [0.78, 0.34, 2.7], timber);
        for (let n = 0; n < 5; n++) cylindrical(xx - side * 0.52, 0.152, z - 1.0 + n * 0.44, 0.26, 0.30, landmarkColor);
        if (i % 2 === 1) {
          line([xx, 0.56, z], [xx + side * 0.76, 3.6, z], 0.105, warmStone);
          line([xx, 0.56, z + 0.60], [xx + side * 0.76, 3.6, z + 0.60], 0.105, warmStone);
          for (let rung = 0; rung < 8; rung++) add('box', [xx + side * 0.76 * rung / 8, 0.56 + rung * 0.38, z + 0.30], [0.095, 0.063, 0.65], timber);
        }
      } else {
        add('box', [x, 0.31, z], [1.18, 0.62, 1.03], landmark === 'monochrome' ? '#ece8e0' : warmStone);
        if (landmark === 'statues') {
          cylindrical(x, 1.22, z, 0.57, 1.14, landmarkColor);
          add('blossom', [x, 1.91, z], [0.37, 0.45, 0.36], warmStone);
          line([x, 1.51, z], [x + side * 0.29, 1.02, z + 0.17], 0.14, warmStone);
        } else if (landmark === 'monochrome') {
          add('box', [x, 1.28, z], [0.59, 1.34, 0.24], landmarkColor, [0.24, side * 0.47, side * 0.26]);
          add('box', [x - side * 0.29, 1.30, z + 0.23], [0.34, 1.23, 0.15], '#b0ada7', [0.05, 0.13, -side * 0.23]);
        } else {
          add('orbit', [x, 1.43, z], [0.89, 0.93, 3.2], landmarkColor, [0.42, 0.68, side * 0.33]);
          add('orbit', [x, 1.43, z], [0.73, 1.06, 3.2], warmStone, [-0.78, -0.78, 0.22]);
          cylindrical(x, 0.82, z, 0.12, 0.39, warmStone);
        }
      }
    }
  } else if (family('velvet-booths', 'balconies', 'cinema-seats', 'jazz-tables', 'marquee', 'train-platform', 'station-clock', 'record-shop', 'post-office', 'city-cafe', 'neon-signs')) {
    if (landmark === 'station-clock' || landmark === 'post-office') {
      const x = landmark === 'station-clock' ? 4.34 : -4.98;
      const z = -16.23;
      const height = landmark === 'station-clock' ? 3.83 : 3.48;
      line([x, 0, z], [x, height + 0.13, z], 0.23, metal);
      inkCircle(x, height, z, 0.73, metal);
      inkCircle(x, height, z + 0.045, 0.62, '#eadfca');
      for (let h = 0; h < 12; h++) {
        const a = h * TAU / 12;
        add('box', [x + Math.sin(a) * 0.51, height + Math.cos(a) * 0.51, z + 0.099], [0.028, 0.08, 0.026], metal, [0, 0, -a]);
      }
      line([x, height, z + 0.105], [x - 0.16, height + 0.3, z + 0.105], 0.039, metal);
      line([x, height, z + 0.114], [x + 0.36, height + 0.11, z + 0.114], 0.030, metal);
      if (landmark === 'post-office') {
        pavilion(x - 2.0, z - 5.7, 5.52, 7.10, 4.2, warmStone, metal, 0, true);
        for (let k = -1; k <= 1; k++) {
          add('arch', [x - 2 + k * 1.46, 0.1, z - 1.97], [1.38, 2.94, 0.16], '#d8c092');
          add('box', [x - 2 + k * 1.46, 1.12, z - 2.04], [0.96, 2.22, 0.14], '#697875');
        }
      }
    } else if (landmark === 'marquee') {
      for (let i = 0; i < 4; i++) {
        const z = -11 - i * 6.3;
        add('box', [0, 4.56, z], [7.03, 0.34, 0.20], metal);
        for (let k = -8; k <= 8; k++) add('lamp', [k * 0.393, 4.52, z + 0.13], [0.12, 0.13, 0.12], k % 2 ? warmStone : landmarkColor);
        add('shaft', [-3.36, 2.26, z], [0.20, 4.48, 0.20], metal);
        add('shaft', [3.36, 2.26, z], [0.20, 4.48, 0.20], metal);
      }
    } else for (const side of [-1, 1]) for (let i = 0; i < 5; i++) {
      const x = side * (near - 0.37), z = -10.9 - i * 4.9;
      if (landmark === 'velvet-booths' || landmark === 'cinema-seats') {
        const booth = landmark === 'velvet-booths';
        const count = booth ? 1 : 3;
        for (let k = 0; k < count; k++) {
          const px = x + side * k * 0.63;
          const width = booth ? 1.23 : 0.57;
          add('box', [px, 0.36, z], [width, 0.27, 0.65], landmarkColor);
          add('box', [px, 0.74, z - 0.34], [width, booth ? 0.92 : 0.73, 0.21], landmarkColor, [0.12, 0, 0]);
          for (const s of [-1, 1]) add('box', [px + s * width * 0.48, 0.52, z], [0.086, 0.10, 0.63], metal);
        }
      } else if (landmark === 'jazz-tables' || landmark === 'city-cafe') {
        const cafe = landmark === 'city-cafe';
        cylindrical(x, 0.46, z, 0.13, 0.92, metal);
        cylindrical(x, 0.93, z, 1.17, 0.08, timber);
        for (const k of [-1, 1]) {
          cylindrical(x + k * 0.70, 0.37, z + 0.28, 0.53, 0.085, landmarkColor);
          line([x + k * 0.70, 0, z + 0.28], [x + k * 0.70, 0.34, z + 0.28], 0.11, metal);
        }
        if (cafe && i % 2 === 0) {
          line([x, 0.96, z], [x, 2.49, z], 0.080, timber);
          add('spike', [x, 2.43, z], [1.50, 0.55, 1.50], landmarkColor);
        } else {
          cylindrical(x, 1.01, z, 0.094, 0.19, warmStone);
          add('lamp', [x, 1.15, z], [0.076, 0.17, 0.078], '#f9b870');
        }
      } else if (landmark === 'balconies') {
        const width = theme.id === '3d-nha-hat-opera' ? 3.44 : 4.02;
        add('box', [x + side * 0.41, 2.71, z], [1.24, 0.62, width], landmarkColor);
        for (let n = -4; n <= 4; n++) add('shaft', [x - side * 0.20, 3.22, z + n * (width - 0.24) / 9], [0.077, 0.64, 0.08], warmStone);
        add('box', [x - side * 0.20, 3.57, z], [0.14, 0.12, width], warmStone);
        for (const dz of [-width / 2 + 0.18, width / 2 - 0.18]) cylindrical(x + side * 0.54, 1.27, z + dz, 0.23, 2.54, warmStone);
      } else if (landmark === 'train-platform') {
        add('box', [x, 0.12, z - 0.43], [1.70, 0.26, 4.99], timber);
        add('box', [x - side * 0.79, 0.27, z - 0.43], [0.13, 0.025, 4.82], landmarkColor);
        add('box', [x, 0.62, z], [0.49, 0.12, 1.72], warmStone);
        for (const dz of [-0.64, 0.64]) cylindrical(x, 0.37, z + dz, 0.105, 0.52, metal);
      } else if (landmark === 'record-shop') {
        add('box', [x, 1.03, z], [1.47, 0.37, 0.60], timber);
        for (let k = 0; k < 5; k++) {
          const px = x - 0.58 + k * 0.29;
          add('box', [px, 1.38, z], [0.29, 0.31, 0.032], mix(landmarkColor, warmStone, random()), [-0.09, 0, 0]);
          inkCircle(px, 1.38, z + 0.03, 0.106, metal);
          inkCircle(px, 1.38, z + 0.075, 0.035, warmStone);
        }
        if (i % 2 === 0) {
          add('box', [x, 2.53, z - 0.27], [1.15, 1.13, 0.16], warmStone);
          inkCircle(x, 2.53, z - 0.17, 0.45, '#352e39');
          inkCircle(x, 2.53, z - 0.12, 0.16, landmarkColor);
        }
      } else {
        const y = 2.1 + i % 3 * 0.45;
        const px = x + side * 0.13, signColor = i % 2 ? '#68d9e1' : landmarkColor;
        add('box', [px, y, z], [1.02, 0.83, 0.12], '#514658');
        add('orbit', [px, y, z + 0.09], [0.55, 0.40, 1.8], signColor, [0, 0, 0.12 * side]);
        add('lamp', [px, y - 0.13, z + 0.115], [0.53, 0.07, 0.045], signColor);
        add('lamp', [px, y + 0.14, z + 0.115], [0.37, 0.062, 0.045], warmStone);
      }
    }
  }

}
