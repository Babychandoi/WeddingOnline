'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useLoader } from '@react-three/fiber';
import * as THREE from 'three';
import { IS_HANDHELD } from '@/components/three/deviceTier';
import { InstancedSet } from '@/components/three/realProps';
import { HOI_AN_SURFACES } from './hoianArtwork';

type Point = [number, number, number];
type Instance = { position: Point; scale: Point; color?: string; rotation?: Point; quaternion?: THREE.Quaternion };
type Surface = 'wall' | 'gable' | 'roof' | 'facade' | 'wood' | 'metal' | 'stone' | 'pot' | 'flowers' | 'hull';
type Shop = { x: number; z: number; width: number; height: number; depth: number; angle: number; trim: string };

const SHOPS: Shop[] = [
  { x: -7.5, z: -7.5, width: 5.0, height: 4.05, depth: 4.2, angle: 1.48, trim: '#e6cda4' },
  { x: -8.0, z: -13.3, width: 5.5, height: 5.00, depth: 4.7, angle: 1.62, trim: '#fff0c7' },
  { x: -7.9, z: -19.9, width: 6.15, height: 4.60, depth: 4.4, angle: 1.54, trim: '#f2cb9c' },
  { x: -8.1, z: -26.8, width: 6.0, height: 5.25, depth: 5.0, angle: 1.61, trim: '#efcf9b' },
  { x: -7.2, z: -33.2, width: 5.1, height: 4.40, depth: 3.4, angle: 1.49, trim: '#edd296' },
  { x: -8.1, z: -40.2, width: 6.2, height: 5.15, depth: 4.5, angle: 1.59, trim: '#ecc3a0' },
  { x: -8.0, z: -47.5, width: 6.75, height: 4.85, depth: 4.8, angle: 1.56, trim: '#efd09b' },
  { x: 12.9, z: -11.2, width: 5.2, height: 3.75, depth: 3.4, angle: -1.46, trim: '#d1b58e' },
  { x: 13.9, z: -17.9, width: 6.0, height: 4.10, depth: 4.5, angle: -1.64, trim: '#ccab82' },
  { x: 13.3, z: -24.6, width: 5.9, height: 3.56, depth: 4.2, angle: -1.5, trim: '#d7b997' },
  { x: 14.0, z: -31.4, width: 6.2, height: 4.36, depth: 4.1, angle: -1.56, trim: '#d8b696' },
  { x: 13.9, z: -39.1, width: 6.55, height: 3.95, depth: 4.6, angle: -1.48, trim: '#d1b393' },
  { x: 13.6, z: -47.0, width: 6.3, height: 4.6, depth: 4.35, angle: -1.63, trim: '#d6b793' },
];
const CROSSINGS = [-3.9, -11.7, -20.0, -28.2, -35.9];
const STEP_COLORS = ['#a38365', '#ae9273', '#967b65', '#a98f73'];
const SILK_COLORS = ['#c94932', '#e99936', '#efd18d', '#d96135'];

function polyline(positions: number[], points: Point[]) {
  for (let i = 1; i < points.length; i++) positions.push(...points[i - 1], ...points[i]);
}

function houseGables() {
  const gable = new THREE.Shape().moveTo(-0.5, 0).lineTo(0, 1).lineTo(0.5, 0).closePath();
  const geometry = new THREE.ExtrudeGeometry(gable, { depth: 1, bevelEnabled: false });
  geometry.translate(0, 0, -0.5);
  geometry.rotateY(Math.PI / 2);
  return geometry;
}

function lanternGeometry() {
  const outline = [[0.035, -0.50], [0.19, -0.46], [0.33, -0.32], [0.43, -0.13], [0.45, 0.07],
    [0.37, 0.28], [0.23, 0.44], [0.038, 0.50]].map(([x, y]) => new THREE.Vector2(x, y));
  const geometry = new THREE.LatheGeometry(outline, 48);
  const v = geometry.getAttribute('position');
  const colors = [];
  for (let i = 0; i < v.count; i++) {
    const x = v.getX(i), z = v.getZ(i);
    const silkRib = (1 + Math.cos(Math.atan2(x, z) * 12)) / 2;
    const scale = 1 - silkRib * 0.053;
    v.setX(i, x * scale);
    v.setZ(i, z * scale);
    const tint = 1 - silkRib * 0.29;
    colors.push(tint, tint, tint);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

const box = new THREE.BoxGeometry();
const panel = new THREE.PlaneGeometry();
const cableMaterial = new THREE.LineBasicMaterial({ color: '#594538' });
const roof = new THREE.BoxGeometry(1, 1, 0.085);
const gable = houseGables();
const lantern = lanternGeometry();
const pot = new THREE.LatheGeometry([[0, 0], [0.30, 0], [0.40, 0.22], [0.44, 0.63], [0.41, 0.86], [0.45, 0.92], [0.43, 1]].map(([x, y]) => new THREE.Vector2(x, y)), 16);
const hull = new THREE.ExtrudeGeometry(
  new THREE.Shape().moveTo(0, -0.63).quadraticCurveTo(0.55, -0.25, 0.47, 0.15)
    .quadraticCurveTo(0.42, 0.43, 0, 0.53).quadraticCurveTo(-0.42, 0.43, -0.47, 0.15)
    .quadraticCurveTo(-0.55, -0.25, 0, -0.63).closePath(),
  { depth: 0.16, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.04, bevelSegments: 2 },
).rotateX(Math.PI / 2);
const GEOMETRY: Record<Surface, THREE.BufferGeometry> = {
  wall: box, gable, roof, facade: panel, wood: box, metal: box, stone: box, pot, flowers: panel, hull,
};

function makeStreet(stageZ: number, compact: boolean) {
  const items: Record<Surface, Instance[]> = { wall: [], gable: [], roof: [], facade: [], wood: [], metal: [], stone: [], pot: [], flowers: [], hull: [] };
  const strands = new Map<number, Instance[]>();
  const cables: number[] = [];
  let seed = 41;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const add = (surface: Surface, position: Point, scale: Point, color?: string, rotation?: Point) =>
    items[surface].push({ position, scale, color, rotation });

  function roofPanel(position: Point, scale: Point, color: string, pitch: number, angle: number) {
    const quaternion = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2 + pitch, angle, 0, 'YXZ'));
    items.roof.push({ position, scale, color, quaternion });
  }

  function roofAt(absolute: (x: number, y: number, z: number) => Point, angle: number, width: number, depth: number, top: number, rise: number, tint: string) {
    add('gable', absolute(0, top, 0), [width, rise, depth], tint, [0, angle, 0]);
    const pitch = Math.atan2(rise, depth / 2);
    for (const side of [-1, 1]) {
      roofPanel(absolute(0, top + rise / 2, side * depth / 4),
        [width + 0.5, Math.hypot(rise, depth / 2) + 0.2, 1], tint, side * pitch, angle);
      add('wood', absolute(0, top - 0.03, side * (depth / 2 + 0.08)), [width + 0.53, 0.12, 0.13], '#9b7751', [0, angle, 0]);
    }
    add('wood', absolute(0, top + rise, 0), [width + 0.54, 0.105, 0.14], '#a3744e', [0, angle, 0]);
  }

  function placeLantern(x: number, y: number, z: number, size: number, beat: number, color: string) {
    const bottom = y - size * 0.51;
    const record = { position: [x, y, z] as Point, scale: [size, size * 1.06, size] as Point, color, rotation: [0.023, x, -0.045] as Point };
    const group = strands.get(beat);
    if (group) group.push(record);
    else strands.set(beat, [record]);
    add('metal', [x, y + size * 0.53, z], [size * 0.24, 0.045, size * 0.24], '#654d36');
    add('metal', [x, bottom - 0.045, z], [size * 0.22, 0.048, size * 0.22], '#66432f');
    polyline(cables, [[x, bottom - 0.03, z], [x - 0.026, bottom - 0.27, z], [x - 0.075, bottom - 0.35, z]]);
  }

  function planter(x: number, z: number, tall: number) {
    add('pot', [x, -0.02, z], [0.78, 0.50, 0.75], '#b98155');
    const rotation = random() * Math.PI;
    for (let i = 0; i < (compact ? 2 : 3); i++) {
      const angle = rotation + i * Math.PI / (compact ? 2 : 3);
      const reach = 0.83 + tall * 0.34;
      add('flowers', [x, 0.44 + reach / 2, z], [reach, reach, 1], i === 0 ? '#f3d2c8' : '#ced7bb', [0.03, angle, (i - 1) * 0.22]);
    }
  }

  SHOPS.forEach((shop, index) => {
    const { x, z, width, height, depth, angle, trim } = shop;
    const sin = Math.sin(angle), cos = Math.cos(angle);
    const absolute = (lx: number, y: number, lz: number): Point => [x + lx * cos + lz * sin, y, z - lx * sin + lz * cos];
    const yaw: Point = [0, angle, 0];
    add('wall', absolute(0, height / 2, 0), [width, height, depth], trim, yaw);
    add('facade', absolute(0, height / 2, depth / 2 + 0.012), [width * 0.996, height * 0.99, 1], trim, yaw);
    const rise = 1.02 + (index % 3) * 0.15;
    roofAt(absolute, angle, width, depth, height, rise, trim);
    const front = depth / 2;
    add('stone', absolute(0, 0.10, front + 0.27), [width + 0.12, 0.22, 0.78], '#99806a', yaw);
    add('wood', absolute(0, height * 0.52, front + 0.17), [width, 0.14, 0.31], '#ac8459', yaw);
    for (const edge of [-0.48, 0.48]) add('wood', absolute(width * edge, height * 0.5, front + 0.075), [0.13, height, 0.18], '#a78159', yaw);
    if (!compact || index < 7) for (const y of [height * 0.58, height * 0.79]) {
      const offset = (index % 2 ? -0.19 : 0.16) * width;
      add('wood', absolute(offset, y, front + 0.085), [width * 0.47, 0.076, 0.115], '#997254', yaw);
    }

    if (x > 0) return;
    add('wood', absolute(0, height * 0.555, front + 0.31), [width * 0.92, 0.13, 0.61], '#b18a68', yaw);
    add('wood', absolute(0, height * 0.68, front + 0.54), [width * 0.92, 0.085, 0.13], '#c39c72', yaw);
    for (let rail = 0; rail < 12; rail++) {
      add('wood', absolute((rail / 11 - 0.5) * width * 0.88, height * 0.618, front + 0.54),
        [0.053, height * 0.124, 0.063], '#b5926f', yaw);
    }
    if (index % 3 !== 2) {
      roofPanel(absolute(0, height * 0.49, front + 0.47), [width + 0.25, 1.13, 1], trim, 0.17, angle);
      add('wood', absolute(0, height * 0.46, front + 0.92), [width + 0.27, 0.13, 0.13], '#a37549', yaw);
    }

    for (const side of [-1, 1]) {
      const [px, , pz] = absolute(width * side * 0.34, 0, front + 0.69);
      planter(px, pz, 0.55 + random() * 0.54);
      if (index % 2 === 0 || side === -1) {
        const [, y] = absolute(0, height * 0.47 - 0.31, 0);
        placeLantern(px, y, pz, 0.46 + random() * 0.13, index % 5, SILK_COLORS[(index + (side > 0 ? 2 : 0)) % SILK_COLORS.length]);
        polyline(cables, [[px, y + 0.28, pz], [px, y + 0.58, pz]]);
      }
    }

    if (index === 0 || index === 2 || index === 4) {
      for (let k = 0; k < 5; k++) {
        const fraction = k / 4;
        const scale = 1.35 + random() * 0.52;
        add('flowers', absolute(-width * 0.40 + fraction * width * 0.40, 1.45 + fraction * height * 0.68, front + 0.41 + k % 2 * 0.13),
          [scale, scale * 0.91, 1], '#f9dfcd', [0.10, angle - 0.28 + (k % 2) * 0.42, 0.27 - k * 0.12]);
      }
    }
  });

  for (const z of CROSSINGS) {
    const shapeY = (t: number) => 3.81 - 0.52 * 4 * t * (1 - t);
    const xAt = (t: number) => -5.53 + t * 9.95;
    polyline(cables, Array.from({ length: 18 }, (_, i) => {
      const t = i / 17;
      return [xAt(t), shapeY(t), z + t * 0.48];
    }));
    add('wood', [4.44, 1.92, z + 0.48], [0.095, 3.84, 0.105], '#ad8d66');
    add('stone', [4.44, 0.16, z + 0.48], [0.28, 0.31, 0.27], '#8e7b65');
    const count = compact ? 5 : 6;
    for (let i = 0; i < count; i++) {
      const t = 0.105 + i / (count - 1) * 0.79;
      const x = xAt(t), y = shapeY(t), zz = z + t * 0.48;
      placeLantern(x, y - 0.30, zz, 0.46 + (i % 3) * 0.07, (i + CROSSINGS.indexOf(z)) % 5, SILK_COLORS[i % SILK_COLORS.length]);
      polyline(cables, [[x, y, zz], [x, y - 0.07, zz]]);
    }
  }

  for (let i = 0; i < 67; i++) {
    const z = 5.1 - i * 0.91;
    add('stone', [4.84, -0.10, z], [0.47, 0.42, 0.905], STEP_COLORS[i % STEP_COLORS.length]);
    if (i % 4 === 0) {
      add('stone', [4.71, 0.25, z], [0.23, 0.64, 0.22], '#9c866d', [0, i * 0.025, 0]);
      add('stone', [4.71, 0.59, z], [0.30, 0.10, 0.30], '#baa280');
    }
    if (i % 9 === 4) planter(4.00, z, 0.43 + random() * 0.45);
  }

  for (const [x, z, yaw] of [[6.3, -8.1, -0.17], [9.4, -24.5, 0.24], [6.6, -38.1, -0.38]]) {
    const at = (u: number, v: number, w: number): Point => [x + Math.cos(yaw) * u + Math.sin(yaw) * w, v, z - Math.sin(yaw) * u + Math.cos(yaw) * w];
    add('hull', at(0, -0.03, 0), [1.14, 1.5, 2.9], '#c69d75', [0, yaw, 0]);
    for (const side of [-1, 1]) {
      for (const step of [-1, 0, 1]) add('wood', at(side * (0.49 - Math.abs(step) * 0.07), 0.04, step * 0.76 - 0.12), [0.069, 0.15, 0.84], '#b39370', [0, yaw + side * step * 0.20, 0]);
      add('wood', at(side * 0.34, 0.43, 0.43), [0.048, 0.84, 0.054], '#b99267', [0, yaw, 0]);
    }
    for (const seat of [-0.65, 0.62]) add('wood', at(0, 0.09, seat), [0.66, 0.07, 0.29], '#c6a27a', [0, yaw, 0]);
    roofPanel(at(0, 0.86, 0.40), [0.76, 0.89, 1], '#d8bf93', 0.04, yaw);
  }

  for (const isEntrance of [true, false]) {
    const z = isEntrance ? -5.62 : stageZ - 0.72;
    const width = isEntrance ? 4.50 : 5.80;
    const h = isEntrance ? 3.92 : 4.96;
    const depth = isEntrance ? 1.28 : 1.95;
    const at = (x: number, y: number, localZ: number): Point => [x, y, z + localZ];
    roofAt(at, 0, width, depth, h, isEntrance ? 0.75 : 0.92, '#dfbb8a');
    for (const side of [-1, 1]) {
      const x = side * (width / 2 - 0.30);
      for (const back of [-1, 1]) add('wood', at(x, h / 2, back * depth * 0.36), [0.26, h, 0.26], '#9c754c');
      add('stone', at(x, 0.18, 0), [0.55, 0.35, depth * 0.88], '#b6916d');
      add('wood', at(x, h - 0.20, 0), [0.44, 0.17, depth], '#ac865e');
      placeLantern(side * (width / 2 - 0.84), h - 0.59, z + depth * 0.59, 0.66, isEntrance ? 0 : 3, '#eac877');
    }
    add('wood', at(0, h - 0.13, depth * 0.38), [width, 0.23, 0.23], '#a67f59');
    if (isEntrance) add('wood', at(0, h - 0.48, depth * 0.46), [1.39, 0.30, 0.075], '#aa7449');
    else {
      add('facade', at(0, 2.10, -depth * 0.50), [width - 0.48, 4.20, 1], '#dcbe91', [0, 0, 0]);
      planter(-2.01, z + 0.91, 0.78);
      planter(2.01, z + 0.86, 0.92);
    }
  }

  return { items, strands: Array.from({ length: 5 }, (_, i) => strands.get(i) ?? []), cables };
}

function makeGlowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const gradient = ctx.createRadialGradient(32, 32, 1, 32, 32, 31);
  gradient.addColorStop(0, 'rgba(255,222,167,0.88)');
  gradient.addColorStop(0.20, 'rgba(255,167,63,0.39)');
  gradient.addColorStop(0.60, 'rgba(225,101,23,0.08)');
  gradient.addColorStop(1, 'rgba(200,74,16,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function Canal({ opened, reduced }: { opened: boolean; reduced: boolean }) {
  const material = useMemo(() => new THREE.ShaderMaterial({
    uniforms: { clock: { value: 0 }, lit: { value: 0 } },
    vertexShader: `
      varying vec2 riverUV;
      void main() { riverUV = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: `
      uniform float clock;
      uniform float lit;
      varying vec2 riverUV;
      void main() {
        vec2 p = riverUV;
        float drift = sin(p.y * 182.0 + sin(p.x * 35.0 - clock * 0.4) * 4.0 + clock * 0.9);
        float ripples = sin(p.y * 438.0 - p.x * 14.0 + drift * 1.4 - clock * 1.2);
        float lights = sin(p.y * 79.0 + drift * 0.2 + p.x * 3.4);
        float falloff = exp(-p.x * 6.5) + exp(-(1.0 - p.x) * 5.5) * 0.44;
        float glint = pow(max(0.0, drift * 0.52 + ripples * 0.30 + lights * 0.38), 3.0);
        vec3 color = mix(vec3(0.008,0.028,0.034), vec3(0.043,0.086,0.092), 0.39 + ripples * 0.16);
        color += vec3(0.57,0.27,0.054) * glint * falloff * (lit * 0.88 + 0.11);
        gl_FragColor = vec4(color, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  }), []);
  useEffect(() => () => material.dispose(), [material]);
  useFrame(({ clock }, delta) => {
    material.uniforms.clock.value = reduced ? 0 : clock.elapsedTime;
    material.uniforms.lit.value = reduced ? Number(opened) : THREE.MathUtils.damp(material.uniforms.lit.value, Number(opened), 2.8, delta);
  });
  return <mesh rotation={[-Math.PI / 2, 0, 0]} position={[8.04, -0.22, -23.4]} scale={[6.49, 88, 1]} geometry={panel} material={material} />;
}

function silkMaterial() {
  const material = new THREE.MeshStandardMaterial({ roughness: 0.79, emissive: '#f9a55c', emissiveIntensity: 0, vertexColors: true });
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n totalEmissiveRadiance *= vColor.rgb;');
  };
  return material;
}

export function HoiAnPhotoScenery({ stageZ, opened }: { stageZ: number; opened: boolean }) {
  const [reduced] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [wall, tile, wood, paving, facade, flowers] = useLoader(THREE.TextureLoader, Object.values(HOI_AN_SURFACES));
  const street = useMemo(() => makeStreet(stageZ, IS_HANDHELD), [stageZ]);
  const [glowTexture] = useState(makeGlowTexture);
  const lamps = useRef<Array<THREE.PointLight | null>>([]);
  const elapsed = useRef(0);
  const cableGeometry = useMemo(() => new THREE.BufferGeometry()
    .setAttribute('position', new THREE.Float32BufferAttribute(street.cables, 3)), [street]);

  const { materials, floor, volumes, halos } = useMemo(() => {
    for (const texture of [wall, tile, wood, paving, facade, flowers]) {
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = IS_HANDHELD ? 2 : 6;
      texture.needsUpdate = true;
    }
    const surface = (map: THREE.Texture | null, color = '#ffffff') => new THREE.MeshStandardMaterial({ map, color, roughness: 0.91 });
    const ground = paving.clone();
    ground.wrapS = ground.wrapT = THREE.RepeatWrapping;
    ground.repeat.set(16, 59);
    ground.needsUpdate = true;
    const roofing = tile.clone();
    roofing.wrapS = roofing.wrapT = THREE.RepeatWrapping;
    roofing.repeat.set(2.04, 1.12);
    roofing.needsUpdate = true;
    const plaster = surface(wall);
    const timber = surface(wood);
    return {
      materials: {
        wall: plaster, gable: plaster, roof: surface(roofing), facade: surface(facade), wood: timber, hull: timber,
        metal: surface(null), stone: surface(wall, '#b4a59b'), pot: surface(wall, '#b77b65'),
        flowers: new THREE.MeshStandardMaterial({ map: flowers, roughness: 0.85, alphaTest: 0.39, side: THREE.DoubleSide }),
      },
      floor: surface(ground, '#8e928f'),
      volumes: Array.from({ length: 5 }, silkMaterial),
      halos: Array.from({ length: 5 }, () => new THREE.SpriteMaterial({ map: glowTexture, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })),
    };
  }, [wall, tile, wood, paving, facade, flowers, glowTexture]);

  useEffect(() => () => cableGeometry.dispose(), [cableGeometry]);
  useEffect(() => () => {
    new Set(Object.values(materials)).forEach(mat => mat.dispose());
    materials.roof.map?.dispose();
    volumes.forEach(mat => mat.dispose());
    halos.forEach(mat => mat.dispose());
    floor.map?.dispose();
    floor.dispose();
  }, [materials, volumes, halos, floor]);
  useEffect(() => () => glowTexture.dispose(), [glowTexture]);

  useFrame((_, delta) => {
    elapsed.current = opened ? elapsed.current + Math.min(delta, 0.05) : 0;
    volumes.forEach((mat, index) => {
      const light = reduced ? Number(opened) : THREE.MathUtils.smoothstep(elapsed.current - index * 0.19, 0.10, 0.75);
      mat.emissiveIntensity = light * 0.78;
      halos[index].opacity = light * 0.43;
    });
    lamps.current.forEach((lamp, index) => {
      if (lamp) lamp.intensity = (reduced ? Number(opened) : THREE.MathUtils.smoothstep(elapsed.current - index * 0.21, 0.12, 0.93)) * 16;
    });
  });

  return (
    <group name="Hội An · phố ven sông" dispose={null}>
      <mesh position={[-3.69, -0.025, -22]} rotation={[-Math.PI / 2, 0, 0]} scale={[16.71, 88, 1]} geometry={panel} material={floor} />
      <mesh position={[19.0, -0.07, -22]} rotation={[-Math.PI / 2, 0, 0]} scale={[15.6, 88, 1]} geometry={panel} material={floor} />
      <Canal opened={opened} reduced={reduced} />
      {(Object.keys(street.items) as Surface[]).map((surface) => (
        <InstancedSet key={surface} geometry={GEOMETRY[surface]} material={materials[surface]} items={street.items[surface]} castShadow={false} />
      ))}
      <lineSegments geometry={cableGeometry} material={cableMaterial} />
      {street.strands.map((items, index) => (
        <group key={index}>
          <InstancedSet geometry={lantern} material={volumes[index]} items={items} castShadow={false} />
          {items.filter((_, idx) => idx % (IS_HANDHELD ? 3 : 2) === 0).map(({ position, scale }) => (
            <sprite key={position.join(':')} position={position} scale={[scale[0] * 2.42, scale[1] * 2.5, 1]} material={halos[index]} />
          ))}
        </group>
      ))}
      {(IS_HANDHELD ? [-6, -23] : [-6, -15, -25, -37]).map((z, index) => (
        <pointLight key={z} ref={(lamp) => { lamps.current[index] = lamp; }} color="#ffb56d" intensity={0} distance={9.5} decay={2} position={[-2.9, 3.2, z]} />
      ))}
    </group>
  );
}
