'use client';

import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { IS_HANDHELD } from '@/components/three/deviceTier';
import { InstancedSet } from '@/components/three/realProps';
import type { Walkthrough3DTheme } from './themes3d';
import { WALKTHROUGH_SCENERY, type WalkthroughScenery } from './walkthroughScenery';
import { WALKTHROUGH_ROUTES } from './walkthroughRoute';
import { usesCompactMobileScenery } from './walkthroughMobile';
import { addWalkthroughLandmarks, dragonBodyCurve } from './walkthroughLandmarks';
import { applyWalkthroughArtwork } from './walkthroughArtMaterial';
import { makeConiferBough, makeFlowerHead, type FlowerForm } from './walkthroughBotanical';
import { shoreX } from './walkthroughShore';
import { makeReefGeometries, type ReefShape, type ShoreReefLayout } from './walkthroughReef';

export type Point = [number, number, number];
type Instance = { position: Point; scale: Point; color: string; rotation?: Point; quaternion?: THREE.Quaternion };
export type Shape = 'box' | 'floor' | 'rock' | 'cliff' | 'karst-spire' | 'dune' | 'cascade' | 'spray' | 'dragon-body' | 'leaf' | 'palm-frond' | 'blossom' | 'petals' | 'hull' | 'shaft' | 'spike' | 'shard' | 'bough' | 'roof' | 'arch' | 'lamp' | 'paper-lantern' | 'window' | 'panel' | 'orbit' | FlowerForm | ReefShape;

function roofGeometry() {
  const profile = new THREE.Shape().moveTo(-0.5, 0).lineTo(0, 1).lineTo(0.5, 0).closePath();
  return new THREE.ExtrudeGeometry(profile, { depth: 1, bevelEnabled: false }).translate(0, 0, -0.5);
}

function archGeometry() {
  const shape = new THREE.Shape();
  shape.moveTo(-0.5, 0).lineTo(-0.5, 0.47);
  shape.absarc(0, 0.47, 0.5, Math.PI, 0, true);
  shape.lineTo(0.5, 0).lineTo(0.39, 0).lineTo(0.39, 0.46);
  shape.absarc(0, 0.46, 0.39, 0, Math.PI, false);
  shape.lineTo(-0.39, 0).closePath();
  return new THREE.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false, curveSegments: 13 }).translate(0, 0, -0.5);
}

function rockGeometry() {
  const base = new THREE.IcosahedronGeometry(0.66, 4);
  base.deleteAttribute('normal');
  base.deleteAttribute('uv');
  const geometry = mergeVertices(base);
  base.dispose();
  const p = geometry.getAttribute('position');
  const colors = [];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const flutes = Math.sin(x * 36 + z * 21) * 0.049 + Math.sin(z * 48 - x * 19) * 0.020;
    const strata = 1 + Math.cos(y * 27 + x * 2) * 0.037;
    p.setXYZ(i, x * strata * (1 + flutes) + 0.11 * y, y * (0.87 + flutes), z * strata * (1 + flutes));
    const seam = Math.sin(y * 47 + x * 12 + z * 3) * 0.12;
    const tone = 0.82 + seam + 0.13 * Math.sin(x * 39 - z * 21 + y * 5);
    colors.push(tone, tone, tone);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function cliffGeometry() {
  const face = new THREE.Shape();
  face.moveTo(-0.65, -0.39).lineTo(-0.23, -0.59).lineTo(0.26, -0.51)
    .lineTo(0.63, -0.27).lineTo(0.57, 0.32).lineTo(0.18, 0.59)
    .lineTo(-0.46, 0.46).lineTo(-0.63, 0.18).closePath();
  const geometry = new THREE.ExtrudeGeometry(face, { depth: 0.96, bevelEnabled: true, bevelSize: 0.10,
    bevelThickness: 0.09, bevelSegments: 1, steps: 3 }).rotateX(Math.PI / 2).translate(0, 0.38, 0);
  const position = geometry.getAttribute('position');
  const colors: number[] = [];
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    const top = Math.max(0, y + 0.51);
    const layer = Math.sin(y * 23 + x * 2.8 + z * 1.9);
    position.setXYZ(i, x * (1 - top * 0.14) + y * 0.14 + layer * 0.035,
      y + top * (x * 0.20 + Math.sin(z * 8) * 0.095), z * (1 + layer * 0.035));
    const shade = 0.83 + layer * 0.10 - 0.07 * Math.cos(x * 9 - z * 13);
    colors.push(shade, shade, shade);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function karstGeometry(radialSegments = 28, heightSegments = 15) {
  const geometry = new THREE.CylinderGeometry(0.44, 0.62, 1, radialSegments, heightSegments);
  const pos = geometry.getAttribute('position');
  const tint: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i) + 0.5, z = pos.getZ(i);
    const a = Math.atan2(z, x);
    const ribs = 0.09 * Math.cos(a * 5 + 1.7 * y) + 0.074 * Math.sin(a * 11 - 3.6 * y);
    const ledges = Math.cos(y * 38 + Math.cos(a * 3) * 2.3);
    const taper = 1 + ribs + ledges * 0.035 - 0.39 * y ** 5;
    const crown = y ** 6 * (0.085 * Math.sin(a * 2) + 0.033 * Math.cos(a * 3));
    const ring = Math.min(1, Math.hypot(x, z) / 0.44);
    pos.setXYZ(i, x * taper + y * 0.16, y - 0.5 + crown * ring, z * taper - y * 0.12);
    const green = THREE.MathUtils.smoothstep(y + 0.12 * Math.sin(a * 6), 0.62, 0.95);
    const shade = 0.83 + ledges * 0.09 + ribs * 0.48;
    tint.push(shade * (1 - green * 0.32), shade * (1 - green * 0.14), shade * (1 - green * 0.36));
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(tint, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function crystalGeometry() {
  const vertices: number[] = [];
  const colors: number[] = [];
  const face = (a: Point, b: Point, c: Point, tint: number) => {
    vertices.push(...a, ...b, ...c);
    for (let i = 0; i < 3; i++) colors.push(tint, tint, Math.min(1, tint + 0.04));
  };
  const sides = 6;
  const rim = (i: number, y: number, r: number): Point => {
    const angle = i * Math.PI * 2 / sides;
    return [Math.cos(angle) * r, y, Math.sin(angle) * r];
  };
  const crown: Point = [0.12, 0.57, -0.055];
  for (let i = 0; i < sides; i++) {
    const y = 0.11 + 0.17 * Math.cos(i * Math.PI / 3);
    const nextY = 0.11 + 0.17 * Math.cos((i + 1) * Math.PI / 3);
    const a = rim(i, -0.51, 0.47), b = rim(i + 1, -0.51, 0.47);
    const c = rim(i + 1, nextY, 0.52), d = rim(i, y, 0.52);
    const shade = 0.66 + 0.075 * (i % 4);
    face(b, a, d, shade);
    face(b, d, c, shade);
    face(c, d, crown, 0.83 + 0.04 * (i % 3));
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function boatGeometry() {
  const outline = new THREE.Shape().moveTo(0, -0.72).quadraticCurveTo(0.55, -0.33, 0.57, 0.10)
    .lineTo(0.43, 0.48).quadraticCurveTo(0, 0.58, -0.43, 0.48).lineTo(-0.57, 0.10)
    .quadraticCurveTo(-0.54, -0.33, 0, -0.72).closePath();
  return new THREE.ExtrudeGeometry(outline, { depth: 0.18, bevelEnabled: true, bevelSize: 0.046, bevelThickness: 0.045, bevelSegments: 2 })
    .rotateX(Math.PI / 2);
}

function petalSprayGeometry(petalCount = 55) {
  const vertices: number[] = [];
  const colors: number[] = [];
  for (let i = 0; i < petalCount; i++) {
    const angle = i * 2.39996;
    const y = (i % 17) / 8.0 - 1.0;
    const u = Math.sqrt(Math.max(0, 1 - y * y)) * (0.42 + 0.53 * ((i * 19) % 31) / 31);
    const x = Math.cos(angle) * u, z = Math.sin(angle) * u;
    const length = 0.10 + 0.15 * ((i * 7) % 29) / 29;
    const mid: Point = [x, y * 0.57 + 0.062, z];
    const wing: Point = [x - length * 0.58 * Math.sin(angle), y * 0.57 - 0.033, z + length * 0.58 * Math.cos(angle)];
    const other: Point = [2 * x - wing[0], mid[1] - 0.047, 2 * z - wing[2]];
    const tip: Point = [x + Math.cos(angle) * length, mid[1] - length * 0.30, z + Math.sin(angle) * length];
    const base: Point = [x - Math.cos(angle) * length * 0.62, mid[1] - 0.056, z - Math.sin(angle) * length * 0.62];
    vertices.push(...base, ...wing, ...mid, ...wing, ...tip, ...mid, ...tip, ...other, ...mid, ...other, ...base, ...mid);
    const shade = 0.62 + 0.36 * ((i * 17) % 41) / 41;
    for (let v = 0; v < 12; v++) colors.push(shade, shade, shade);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function palmFrondGeometry() {
  const vertices: number[] = [];
  const colors: number[] = [];
  const height = (x: number) => 1.01 * x - 1.36 * x * x;
  const triangle = (a: Point, b: Point, c: Point, [sa, sb, sc]: Point) => {
    vertices.push(...a, ...b, ...c);
    colors.push(sa, sa, sa, sb, sb, sb, sc, sc, sc);
  };
  const count = IS_HANDHELD ? 10 : 15;
  for (let i = 0; i < count; i++) {
    const x = (i + 0.6) * 0.91 / count;
    const width = 0.24 * Math.sin(Math.PI * x) ** 0.81;
    for (const side of [-1, 1]) {
      const sweep = width * (0.97 + 0.11 * Math.cos(i * 2.2 + side));
      const a: Point = [x, height(x), 0];
      const ridge: Point = [x + width * 0.31, height(x + width * 0.31) - width * 0.13, side * sweep * 0.53];
      const front: Point = [ridge[0] - width * 0.13, ridge[1] - width * 0.11, ridge[2] * 0.87];
      const back: Point = [ridge[0] + width * 0.16, ridge[1] - width * 0.14, ridge[2] * 1.10];
      const tip: Point = [x + sweep * 0.62, height(x + sweep * 0.62) - sweep * 0.56, side * sweep];
      triangle(a, front, ridge, [0.80, 0.72, 0.98]);
      triangle(front, tip, ridge, [0.72, 0.64, 0.98]);
      triangle(tip, back, ridge, [0.64, 0.59, 0.98]);
      triangle(back, a, ridge, [0.59, 0.80, 0.98]);
    }
  }
  for (let i = 0; i < count; i++) {
    const x = i / count, next = (i + 1) / count;
    const width = 0.013 * (1 - 0.81 * x);
    const a: Point = [x, height(x) - 0.003, -width];
    const b: Point = [x, height(x) - 0.003, width];
    const c: Point = [next, height(next) - 0.003, width];
    const d: Point = [next, height(next) - 0.003, -width];
    triangle(a, b, c, [0.74, 0.90, 0.90]);
    triangle(c, d, a, [0.90, 0.74, 0.74]);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function windSculptedSand() {
  const geometry = new THREE.PlaneGeometry(1, 1, IS_HANDHELD ? 26 : 44, IS_HANDHELD ? 35 : 66).rotateX(-Math.PI / 2);
  const p = geometry.getAttribute('position');
  const color = [];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) + 0.5, z = p.getZ(i);
    const crest = 0.43 + 0.10 * Math.sin(z * 12.7) + 0.062 * Math.sin(z * 26.1);
    const spread = x < crest ? crest : 1 - crest;
    const profile = Math.max(0, 1 - Math.abs(x - crest) / spread);
    const edge = Math.sin(Math.PI * (z + 0.5)) ** 0.62;
    const grain = Math.sin(233 * x + 73 * z + 4 * Math.sin(z * 17)) * 0.0045;
    const y = profile ** (x < crest ? 1.88 : 0.86) * edge * (0.75 + 0.21 * Math.sin(z * 9.3)) + grain * edge * profile;
    p.setXYZ(i, x - 0.5, y, z);
    const tone = 0.94 + grain * 7 + 0.053 * Math.sin(x * 7 - z * 12);
    color.push(tone, tone, tone);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function fallingWaterGeometry() {
  const geometry = new THREE.PlaneGeometry(1, 1, 16, 18);
  const p = geometry.getAttribute('position');
  const color: number[] = [];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i);
    const fall = 0.50 - y;
    p.setXYZ(i, x * (0.82 + 0.26 * fall), y, fall * fall * 0.25 + Math.sin(32 * x + 3.7 * fall) * 0.019);
    const tone = 0.67 + 0.23 * Math.sin(x * 46 + Math.sin(fall * 8) * 0.85) ** 2 + 0.12 * fall;
    color.push(tone, tone, tone);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function dragonBodyGeometry() {
  const sections = 80;
  const sides = 12;
  const curve = dragonBodyCurve();
  const geometry = new THREE.TubeGeometry(curve, sections, 0.37, sides, false);
  const positions = geometry.getAttribute('position');
  const colors: number[] = [];
  for (let k = 0; k <= sections; k++) {
    const distance = k / sections;
    const centre = curve.getPointAt(distance);
    const taper = 1 - 0.73 * distance ** 1.21;
    for (let side = 0; side <= sides; side++) {
      const index = k * (sides + 1) + side;
      const ripple = Math.sin(k * 2.91 + side * Math.PI / 3) * 0.028;
      const scale = taper + ripple;
      positions.setXYZ(index,
        centre.x + (positions.getX(index) - centre.x) * scale,
        centre.y + (positions.getY(index) - centre.y) * scale,
        centre.z + (positions.getZ(index) - centre.z) * scale);
      const shade = 0.83 + ripple * 3.3 + 0.10 * Math.cos(side * Math.PI / 6);
      colors.push(shade, shade, shade);
    }
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function paperLantern() {
  const geometry = new THREE.SphereGeometry(0.5, 24, 16);
  const position = geometry.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    const fold = 1 + 0.032 * Math.cos(Math.PI * 39 * y);
    position.setXYZ(i, x * fold, y, z * fold);
  }
  geometry.computeVertexNormals();
  return geometry;
}

const sculptureBox = new THREE.BoxGeometry();
const distantGeometry = {
  box: sculptureBox,
  leaf: new THREE.IcosahedronGeometry(0.6, 1),
  blossom: new THREE.SphereGeometry(0.52, 6, 4),
};
const distantPeachGardenGeometry = { ...distantGeometry, petals: petalSprayGeometry(30) };

const GEOMETRIES: Record<Exclude<Shape, ReefShape>, THREE.BufferGeometry> = {
  box: new RoundedBoxGeometry(1, 1, 1, 1, 0.025),
  floor: sculptureBox,
  rock: rockGeometry(),
  cliff: cliffGeometry(),
  'karst-spire': karstGeometry(),
  dune: windSculptedSand(),
  cascade: fallingWaterGeometry(),
  spray: new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
  'dragon-body': dragonBodyGeometry(),
  leaf: new THREE.IcosahedronGeometry(0.6, 2),
  'palm-frond': palmFrondGeometry(),
  blossom: new THREE.SphereGeometry(0.52, 8, 5),
  petals: petalSprayGeometry(),
  daisy: makeFlowerHead('daisy'),
  sunflower: makeFlowerHead('sunflower'),
  rosette: makeFlowerHead('rosette'),
  spire: makeFlowerHead('spire'),
  hull: boatGeometry(),
  shaft: new THREE.CylinderGeometry(0.38, 0.5, 1, 7),
  spike: new THREE.ConeGeometry(0.58, 1, 9),
  shard: crystalGeometry(),
  bough: makeConiferBough(),
  roof: roofGeometry(),
  arch: archGeometry(),
  lamp: new THREE.SphereGeometry(0.5, 16, 12),
  'paper-lantern': paperLantern(),
  window: new THREE.BoxGeometry(),
  panel: new THREE.BoxGeometry(),
  orbit: new THREE.TorusGeometry(0.73, 0.022, 6, 64),
};

const solid = new THREE.MeshStandardMaterial({ color: 'white', roughness: 0.88 });
const lamp = new THREE.MeshBasicMaterial({ color: 'white', toneMapped: false });
function lampShell(paper: boolean) {
  const glass = new THREE.MeshBasicMaterial({ toneMapped: false });
  glass.onBeforeCompile = (shader) => {
    const varying = 'varying vec3 vSceneryLamp; varying vec2 vSceneryLampUV;\n';
    shader.vertexShader = varying + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vSceneryLamp = normal;
      vSceneryLampUV = uv;
    `);
    shader.fragmentShader = varying + shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      float centre = pow(clamp(1.0 - abs(normalize(vSceneryLamp).y) * 0.86, 0.0, 1.0), 2.0);
      ${paper ? `
        float ridge = 18.0 * vSceneryLampUV.y;
        float threads = 0.5 + 0.5 * cos(ridge * 6.2831853);
        centre *= mix(1.0, 0.84 + 0.16 * threads, 1.0 - smoothstep(0.27, 0.68, fwidth(ridge)));
      ` : ''}
      diffuseColor.rgb = mix(diffuseColor.rgb * 0.54, mix(diffuseColor.rgb, vec3(1.0, 0.94, 0.76), 0.31), centre);
    `);
  };
  glass.customProgramCacheKey = () => paper ? 'walkthrough-lantern-paper' : 'walkthrough-lantern-glass';
  return glass;
}
const thinGlass = new THREE.MeshStandardMaterial({ color: 'white', roughness: 0.25, transparent: true, opacity: 0.31, depthWrite: false });
const botanical = new THREE.MeshStandardMaterial({ roughness: 0.87, vertexColors: true, side: THREE.DoubleSide });
const coral = new THREE.MeshStandardMaterial({ roughness: 0.80, vertexColors: true, side: THREE.DoubleSide });
const cascade = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, transparent: true, opacity: 0.86, depthWrite: false });
cascade.onBeforeCompile = (shader) => {
  shader.vertexShader = 'varying vec2 vCascade;\n' + shader.vertexShader.replace('#include <begin_vertex>',
    '#include <begin_vertex>\nvCascade = uv;');
  shader.fragmentShader = 'varying vec2 vCascade;\n' + shader.fragmentShader.replace('#include <color_fragment>', `
    #include <color_fragment>
    float fringe = smoothstep(0.015, 0.24, min(vCascade.x, 1.0 - vCascade.x));
    float veil = 0.62 + 0.13 * sin(vCascade.x * 94.0 + 1.25 * sin(vCascade.y * 22.0))
      + 0.19 * sin(vCascade.x * 47.0 - 2.3 * cos(vCascade.y * 9.0));
    diffuseColor.a *= fringe * veil * smoothstep(0.0, 0.08, vCascade.y);
  `);
};
const spray = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.68, depthWrite: false });
spray.onBeforeCompile = (shader) => {
  shader.vertexShader = 'varying vec2 vFoam;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvFoam = uv;');
  shader.fragmentShader = 'varying vec2 vFoam;\n' + shader.fragmentShader.replace('#include <color_fragment>', `
    #include <color_fragment>
    vec2 p = 2.0 * vFoam - 1.0;
    float radius = length(p);
    float grain = sin(p.x * 41.0 + sin(p.y * 18.0) * 2.0) * sin(p.y * 27.0 - 1.2 * p.x);
    float ring = 0.52 + 0.25 * cos(radius * 26.0 + grain);
    diffuseColor.a *= (1.0 - smoothstep(0.14, 0.99, radius)) * (ring + 0.18 * grain);
  `);
};
const materials: Partial<Record<Shape, THREE.Material>> = {
  lamp: lampShell(false), 'paper-lantern': lampShell(true), window: lamp, panel: thinGlass,
  rock: new THREE.MeshStandardMaterial({ roughness: 0.96, vertexColors: true }),
  cliff: new THREE.MeshStandardMaterial({ roughness: 0.95, vertexColors: true }),
  'karst-spire': new THREE.MeshStandardMaterial({ roughness: 0.96, vertexColors: true }),
  dune: new THREE.MeshStandardMaterial({ roughness: 0.98, vertexColors: true }),
  cascade, spray,
  'dragon-body': new THREE.MeshStandardMaterial({ roughness: 0.61, metalness: 0.16, vertexColors: true }),
  petals: new THREE.MeshStandardMaterial({ roughness: 0.91, side: THREE.DoubleSide, vertexColors: true }),
  'palm-frond': new THREE.MeshStandardMaterial({ roughness: 0.76, side: THREE.DoubleSide, vertexColors: true }),
  bough: botanical, daisy: botanical, sunflower: botanical, rosette: botanical, spire: botanical,
  'staghorn-coral': coral, 'sea-fan': coral, 'plate-coral': coral, 'brain-coral': coral,
  shard: new THREE.MeshStandardMaterial({ roughness: 0.34, metalness: 0.16, vertexColors: true, side: THREE.DoubleSide }),
};
const vertical = new THREE.Vector3(0, 1, 0);
const TAU = Math.PI * 2;

function mix(a: string, b: string, amount: number) {
  return '#' + new THREE.Color(a).lerp(new THREE.Color(b), amount).getHexString();
}

function randomFor(id: string) {
  let state = 1779033703;
  for (const letter of id) state = Math.imul(state ^ letter.charCodeAt(0), 3432918353) >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

const GROUND_WORLDS = new Set<WalkthroughScenery>(['dunes', 'coast', 'cliff', 'island-village']);
const ROOMS = new Set<WalkthroughScenery>(['ballroom', 'cathedral', 'stage', 'art-gallery', 'library']);
const FLOWERS = new Set<WalkthroughScenery>(['field', 'blossom', 'orchard']);
const HIGHLANDS = new Set<WalkthroughScenery>(['woodland', 'alpine', 'highlands', 'farmland', 'waterfall']);
const SHORE = new Set<WalkthroughScenery>(['coast', 'cliff', 'island-village', 'dunes', 'marina', 'karst', 'coconut']);
const WATER_GARDEN = new Set<WalkthroughScenery>(['lake', 'pond', 'river-bridge', 'canal', 'zen']);
const FANTASY = new Set<WalkthroughScenery>(['celestial', 'sky-islands', 'crystal', 'fairytale']);

const COAST_PALMS = {
  '3d-bai-bien-hoang-hon': [3.65, 7, -0.1],
  '3d-phu-quoc-ngoc-trai': [4.25, 11, 0.55],
  '3d-dao-san-ho-nang-vang': [2.90, 5, -1.1],
} as const;

const COURTYARD_STYLES = {
  '3d-co-truyen':       { plaster: '#845648', tile: '#7f3934', trim: '#da9463', width: 3.8, height: 2.49, spacing: 5.65, setback: 0.45, enclosed: true, posts: 2 },
  '3d-hoang-thanh-hue': { plaster: '#9e6852', tile: '#826047', trim: '#deb177', width: 5.2, height: 2.98, spacing: 5.75, setback: 0.79, enclosed: false, posts: 3 },
  '3d-dinh-lang-cay-da': { plaster: '#9d8c69', tile: '#696c4e', trim: '#beb08b', width: 4.7, height: 2.29, spacing: 9.2, setback: 1.90, enclosed: false, posts: 2 },
  '3d-nhat-binh-cung-dinh': { plaster: '#ab7359', tile: '#446764', trim: '#e4bb73', width: 4.1, height: 2.87, spacing: 6.96, setback: 0.69, enclosed: false, posts: 4 },
  '3d-hang-thuan-chua-vang': { plaster: '#b5a689', tile: '#636052', trim: '#968469', width: 3.1, height: 2.42, spacing: 7.65, setback: 1.40, enclosed: true, posts: 2 },
  '3d-thang-long-hoang-kim': { plaster: '#b49670', tile: '#876448', trim: '#4c6654', width: 4.6, height: 3.05, spacing: 6.6, setback: 1.00, enclosed: true, posts: 3 },
} as const;

function makeScenery(theme: Walkthrough3DTheme, stageZ: number, reefLayout: ShoreReefLayout | null) {
  const world = WALKTHROUGH_SCENERY[theme.id];
  const [, , , landmark, landmarkColor] = WALKTHROUGH_ROUTES[theme.id];
  const random = randomFor(theme.id);
  const batches: Partial<Record<Shape, Instance[]>> = {};
  const practicalLights: Array<{ position: Point; color: string }> = [];
  const edge = theme.galleryLayout === 'rotunda-circle' ? 8.0 : theme.galleryLayout === 'paired-alcoves' ? 6.70 : 5.40;
  const end = Math.min(-42, stageZ - 5.8);
  const lighter = (color: string, amount: number) => mix(color, '#f7e9d3', amount);
  const dark = (color: string, amount: number) => mix(color, '#252a33', amount);
  const paint = theme.accentColor;
  const gold = theme.accentGold;
  const leaves = theme.foliageColor;
  const add = (shape: Shape, position: Point, scale: Point, color: string, rotation?: Point) => {
    (batches[shape] ??= []).push({ position, scale, color, rotation });
  };
  const line = (from: Point, to: Point, width: number, color: string) => {
    const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to);
    const axis = b.clone().sub(a), length = axis.length();
    if (length < 0.002) return;
    const quaternion = new THREE.Quaternion().setFromUnitVectors(vertical, axis.normalize());
    (batches.shaft ??= []).push({ position: a.lerp(b, 0.5).toArray(), scale: [width, length, width], color, quaternion });
  };
  const rock = (x: number, y: number, z: number, width: number, height: number, depth: number, color: string) => {
    const shape = height > 1.8 && world === 'karst' ? 'karst-spire' : world === 'cliff' && height > 0.9 ? 'cliff' : 'rock';
    add(shape, [x, y, z], [width, height, depth],
      color, [random() * 0.20, random() * TAU, (random() - 0.5) * 0.30]);
  };
  const lineOfTrees = (style: 'pine' | 'palm' | 'blossom' | 'round' | 'cypress', tall: number, density: number, inward = 0, bankSide?: -1 | 1) => {
    const count = IS_HANDHELD ? Math.ceil(density * 0.64) : density;
    for (let i = 0; i < count; i++) {
      const side = bankSide ?? (i % 2 ? 1 : -1);
      const z = -5.9 - (i / Math.max(1, count - 1)) * (-end - 3) + (random() - 0.50) * 3.25;
      const x = side * (edge - inward + random() * 4.3);
      tree(x, 0, z, tall * (0.67 + random() * 0.69), style);
    }
  };

  function tree(x: number, base: number, z: number, height: number, style: 'pine' | 'palm' | 'blossom' | 'round' | 'cypress') {
    const bend = (random() - 0.5) * height * (style === 'palm' ? 0.43 : 0.20);
    const bark = style === 'palm' ? '#9b8064' : '#69564b';
    line([x, base, z], [x + bend * 0.36, base + height * 0.48, z + 0.09], height * 0.069, bark);
    line([x + bend * 0.36, base + height * 0.48, z + 0.09], [x + bend, base + height * 0.92, z], height * 0.047, bark);
    if (style === 'palm') {
      const head: Point = [x + bend, base + height * 0.92, z];
      for (let i = 0; i < 9; i++) {
        const angle = i * 2.39996 + height;
        const span = height * (i < 5 ? 0.51 : 0.37) * (0.87 + random() * 0.28);
        const lift = i < 5 ? -0.10 : 0.43;
        add('palm-frond', head, [span, span, span],
          mix(i < 5 ? '#5d853c' : '#91a95d', leaves, 0.26), [0, -angle, lift]);
      }
      add('blossom', [head[0], head[1] - height * 0.035, z], [height * 0.14, height * 0.12, height * 0.14], '#7f7141');
      return;
    }
    if (style === 'pine' || style === 'cypress') {
      for (let j = 0; j < 6; j++) {
        const y = base + height * (0.35 + j * 0.109);
        const outline = style === 'cypress' ? 0.20 - j * 0.026 : 0.37 - j * 0.058;
        const width = height * outline * (0.92 + 0.16 * random());
        const tint = world === 'alpine' && style === 'pine' && j > 1
          ? mix('#60747b', '#c8d6df', j * 0.078)
          : mix(j % 2 ? '#56765a' : '#3f5c48', leaves, 0.31);
        add('bough', [x + bend * (0.33 + j * 0.12), y, z], [width, height * 0.37, width * (0.88 + random() * 0.19)],
          tint, [0.025, random() * TAU, -bend * 0.045]);
      }
      return;
    }
    for (let i = 0; i < 5; i++) {
      const angle = i * 2.4 + height;
      const reach = height * (0.18 + random() * 0.13);
      const tip: Point = [x + bend + Math.cos(angle) * reach, base + height * (0.70 + random() * 0.23), z + Math.sin(angle) * reach];
      line([x + bend * 0.43, base + height * 0.52, z], tip, height * 0.028, bark);
      for (let k = 0; k < (style === 'blossom' ? 7 : 3); k++) {
        const radius = height * (style === 'blossom' ? 0.13 : 0.24) * (0.60 + random() * 0.70);
        const dot: Point = [tip[0] + (random() - 0.5) * reach, tip[1] + random() * reach * 0.61, tip[2] + (random() - 0.5) * reach];
        add(style === 'blossom' ? 'petals' : 'leaf', dot, [radius * 1.4, radius * (style === 'blossom' ? 0.86 + random() * 0.49 : 0.61 + random() * 0.42), radius * 1.2],
          style === 'blossom' ? mix('#ffd2d9', paint, 0.25 + random() * 0.36) : mix('#526d43', leaves, 0.30 + random() * 0.53),
          [0.11, random() * TAU, (random() - 0.5) * 0.36]);
        if (style === 'blossom' && k % 3 === 1) add('petals', [dot[0] - 0.08, dot[1] - radius * 0.51, dot[2] + 0.09],
          [radius * 0.85, radius * 1.01, radius * 0.80], mix('#f5c9d4', paint, 0.31), [0.43, k, -0.26]);
      }
    }
  }

  function pavilion(x: number, z: number, width: number, depth: number, h: number, wall: string, tile: string, yaw: number, solidBody: boolean) {
    add('box', [x, 0.13, z], [width + 0.6, 0.25, depth + 0.65], dark(wall, 0.21), [0, yaw, 0]);
    if (solidBody) add('box', [x, h * 0.505, z], [width * 0.91, h, depth * 0.84], wall, [0, yaw, 0]);
    const cos = Math.cos(yaw), sin = Math.sin(yaw);
    const slot = (lx: number, ly: number, lz: number): Point => [x + lx * cos + lz * sin, ly, z - lx * sin + lz * cos];
    for (const front of [-1, 1]) for (const side of [-1, 0, 1]) {
      add('shaft', slot(side * width * 0.44, h * 0.51, front * depth * 0.47), [0.19, h, 0.19], dark(tile, 0.22));
      if (solidBody && side !== 0) add('box', slot(side * width * 0.26, h * 0.62, front * depth * 0.43), [width * 0.115, h * 0.33, 0.054], dark(tile, 0.53), [0, yaw, 0]);
    }
    add('box', [x, h + 0.03, z], [width + 0.48, 0.12, depth + 0.48], dark(tile, 0.31), [0, yaw, 0]);
    add('roof', [x, h + 0.075, z], [width + 0.64, h * 0.25, depth + 0.74], tile, [0, yaw, 0]);
  }

  function lanterns(zPositions: number[], kind: 'paper' | 'bollard' | 'stone' | 'torch') {
    for (const z of zPositions) for (const side of [-1, 1]) {
      const offset = (theme.galleryLayout === 'rotunda-circle' ? 6.85 : 2.95) + random() * 0.26;
      const x = side * offset;
      const h = kind === 'paper' ? 2.48 : kind === 'torch' ? 1.18 : kind === 'stone' ? 0.58 : 0.77;
      add('shaft', [x, h * 0.5, z], [kind === 'stone' ? 0.22 : 0.074, h, kind === 'stone' ? 0.22 : 0.074], kind === 'stone' ? '#a09d8b' : '#615944');
      if (kind === 'paper') line([x, h, z], [x - side * 0.36, h, z], 0.047, '#6f4a35');
      const shift = kind === 'paper' ? side * 0.36 : 0;
      const color = kind === 'paper' ? mix('#ffd2a2', paint, 0.36 + random() * 0.29) : mix('#ffe1a2', gold, 0.18);
      const bulb: Point = [x - shift, h - (kind === 'paper' ? 0.13 : -0.04), z];
      add(kind === 'paper' ? 'paper-lantern' : 'lamp', bulb, kind === 'paper' ? [0.26, 0.35, 0.26] : [0.18, 0.18, 0.18], color);
      add('shaft', [bulb[0], bulb[1] - (kind === 'paper' ? 0.147 : 0.092), z], [0.141, 0.030, 0.141], '#8d6a47');
      if (side === (zPositions.indexOf(z) % 2 ? -1 : 1)) practicalLights.push({ position: bulb, color });
      if (kind === 'stone') add('roof', [x, h + 0.14, z], [0.34, 0.13, 0.30], '#9a988a');
    }
  }

  function hills(color: string, height: number, sheer: boolean) {
    for (const side of [-1, 1]) for (let i = 0; i < 7; i++) {
      const z = -10 - i * 7.1 + random() * 4.5;
      const x = side * (edge + 5 + random() * 10);
      const high = height * (0.45 + random() * 0.88);
      rock(x, high * (sheer ? 0.16 : -0.04), z, (sheer ? 2.7 : 6.6) + random() * 6, high,
        (sheer ? 3.0 : 6.5) + random() * 4, mix(color, theme.fogColor, i * 0.052));
      if (sheer) rock(x + side * 0.46, high * 0.33, z + 0.03, 2.35, high * 0.61, 2.42, mix('#6e795d', leaves, 0.27));
    }
  }

  if (FLOWERS.has(world)) {
    if (world !== 'field') lineOfTrees(world === 'blossom' ? 'blossom' : 'round', world === 'blossom' ? 3.6 : 2.85, world === 'blossom' ? 19 : 13);
    const palette = theme.id === '3d-doi-huong-duong' ? ['#e4a42f', '#f0bf50', '#ffe083'] :
      theme.id === '3d-canh-dong-cuc-hoa-mi' ? ['#fff2dc', '#fffaed'] : [paint, lighter(paint, 0.38), lighter(paint, 0.67)];
    const form: FlowerForm | 'petals' = theme.id === '3d-oai-huong' ? 'spire'
      : theme.id === '3d-doi-huong-duong' ? 'sunflower'
        : theme.id === '3d-canh-dong-cuc-hoa-mi' ? 'daisy'
          : theme.id === '3d-thung-lung-cam-tu-cau' ? 'petals' : 'rosette';
    const rounds = IS_HANDHELD ? 104 : 245;
    if (form === 'spire') for (const side of [-1, 1]) for (let row = 0; row < 8; row++) {
      const x = side * (edge + 0.10 + row * 1.19);
      for (let stem = 0; stem < (IS_HANDHELD ? 11 : 22); stem++) {
        const z = -4.2 - stem * 2.12 + Math.sin(row + stem) * 0.52;
        const spread = Math.sin(z * 0.83 + row) * 0.32;
        add('leaf', [x + spread, 0.12, z], [0.60, 0.27, 1.20], mix('#454b37', leaves, 0.31), [0, side * 0.11, 0]);
        add('petals', [x + spread, 0.29 + (stem % 4) * 0.038, z], [0.58, 0.44, 1.22], mix('#9780bc', '#593766', (stem % 4) * 0.16), [0, side * 0.11, 0]);
      }
    }
    for (let i = 0; i < rounds; i++) {
      const side = i % 2 ? -1 : 1;
      const row = Math.floor(i / 2) % 5;
      const r = random();
      const pattern = form === 'spire' ? row * 0.49 + Math.sin(r * 6) * 0.19
        : row * 0.55 + Math.sin(r * 11 + row * 0.74) * 0.49;
      const x = side * (edge - 1.59 + pattern + random() * (form === 'spire' ? 0.21 : 0.50));
      const z = -4.5 - r * (-end - 3.0);
      const tall = (form === 'sunflower' ? 0.75 : form === 'daisy' ? 0.19 : 0.34) + random() * (form === 'spire' ? 0.36 : 0.61);
      line([x, 0, z], [x + 0.04, tall, z], 0.030, '#64744a');
      add('leaf', [x - 0.05, tall * 0.55, z], [0.20, 0.058, 0.11], mix('#4d6945', leaves, 0.4), [0.17, random() * TAU, 0.32]);
      const size = (form === 'sunflower' ? 0.26 : form === 'petals' ? 0.21 : 0.14) + random() * 0.16;
      const head: Point = [x + 0.04, tall + 0.03, z];
      const tilt = form === 'sunflower' ? 0.64 : 0.16;
      add(form, head, [size, size * (form === 'spire' ? 2.2 : 1.15), size], palette[i % palette.length],
        [tilt + random() * 0.20, random() * TAU, (random() - 0.5) * 0.22]);
      if (form === 'daisy' || form === 'sunflower') {
        add('blossom', [head[0], head[1] + 0.015, head[2]], [size * 0.50, size * 0.25, size * 0.50],
          form === 'sunflower' ? '#71482a' : '#e3b448', [tilt, 0, 0]);
      }
    }
  }

  if (SHORE.has(world) || HIGHLANDS.has(world) || WATER_GARDEN.has(world)) {
    const color = world === 'alpine' ? '#aabbd0' : world === 'dunes' ? '#ca977e' : world === 'cliff' ? '#7e817f' :
      GROUND_WORLDS.has(world) || world === 'marina' ? '#c2aa7e' : mix('#727a67', leaves, 0.24);
    const landY = theme.hasWaterSurface ? -0.13 : -0.09;
    if (world === 'dunes') {
      for (const side of [-1, 1]) {
        add('dune', [side * (edge + 5.4), -0.012, -18.4], [10.6, 2.95, 55], '#ba866c', [0, side < 0 ? Math.PI : 0, 0]);
        add('dune', [side * (edge + 14.5), -0.025, -19.1], [14.3, 4.30, 62], '#b8836f', [0, side < 0 ? Math.PI : 0, 0]);
        for (let i = 0; i < 12; i++) {
          const z = -5.8 - random() * 29.6, x = side * (edge - 0.45 + random() * 1.2);
          const height = 0.11 + random() * 0.23;
          for (const offset of [-0.10, 0.02, 0.14]) line([x, 0, z], [x + side * offset, height, z + offset], 0.016, '#9f8866');
        }
      }
    }
    else if (world === 'karst') {
      const coastal = theme.id === '3d-ha-long-du-thuyen';
      for (const side of [-1, 1]) for (let i = 0; i < 9; i++) {
        const height = (coastal ? 7.9 : 4.2) + random() * (coastal ? 9.6 : 6.8);
        const x = side * (edge + 7.5 + i % 3 * 3.9 + random() * 4.0);
        const z = -9.7 - i * 6.7 + side * (i % 2 ? 2.6 : 0.7);
        const width = (coastal ? 2.1 : 3.4) + random() * 3.1;
        rock(x, height * 0.36 - 0.58, z, width, height, 3.3 + random() * 3.2, mix('#727b67', theme.fogColor, i * 0.049));
        rock(x + side * 1.42, height * 0.20, z + 1.7, width * 0.75, height * 0.64, 2.5, mix(color, '#536e49', 0.30));
      }
    }
    else if (world === 'cliff') hills(color, 6.4, true);
    else if (HIGHLANDS.has(world) || world === 'lake') {
      const height = landmark === 'summit' ? 13.2 : landmark === 'ice-spires' ? 4.6 : landmark === 'turrets' ? 6.1 :
        world === 'alpine' ? 6.6 : world === 'highlands' ? 7.4 : 5.5;
      hills(landmark === 'ice-spires' ? '#697c98' : color, height, landmark === 'summit' || landmark === 'turrets');
    }
    else if (world === 'coast' && !theme.hasWaterSurface) {
      const [palmHeight, palmCount, setback] = COAST_PALMS[theme.id as keyof typeof COAST_PALMS] ?? COAST_PALMS['3d-phu-quoc-ngoc-trai'];
      lineOfTrees('palm', palmHeight, palmCount, setback, -1);
      if (reefLayout) {
        batches.rock = [...reefLayout.stones];
        for (const { form, position, scale, color, rotation } of reefLayout.corals) {
          add(form, position, scale, color, rotation);
        }
      } else for (let i = 0; i < 5; i++) {
        const z = -3.6 - i * 8.3;
        const x = -edge - 1.30 - random() * 2.15;
        if (landmark === 'shells') {
          add('dune', [x, -0.023, z], [4.4 + random() * 2.2, 0.23 + random() * 0.28, 7.4], '#c5a373', [0, 0.16, 0]);
          for (let blade = 0; blade < 7; blade++) {
            const foot = x + 1.55 + (random() - 0.50) * 1.65;
            const pz = z + (random() - 0.50) * 3.2;
            line([foot, 0.04, pz], [foot - 0.12, 0.15 + random() * 0.23, pz + 0.11], 0.019, '#83865a');
          }
        } else {
          const bank = shoreX(theme.id, z);
          rock(bank + 0.20 + random() * 0.65, -0.19, z, 0.74, 0.34 + random() * 0.19, 0.86, '#b5b999');
          rock(bank - 0.45, -0.11, z - 0.62, 0.36, 0.25, 0.46, '#b5b999');
        }
      }
    }
    else for (const side of [-1, 1]) for (let i = 0; i < 5; i++) {
      const z = -4.8 - i * 10.0;
      const x = side * (edge + 0.50 + random() * 4.1);
      rock(x, landY - 0.14, z, 3.4 + random() * 3.0, 0.44 + random() * 0.40, 5.5 + random() * 3.1, color);
    }

    if (world === 'coconut' || world === 'marina' || (world === 'coast' && theme.hasWaterSurface && landmark !== 'breakwater')) {
      lineOfTrees('palm', world === 'coconut' ? 5.0 : 3.5, world === 'coconut' ? 24 : 10, 0.4);
    }
    if (world === 'woodland' || world === 'lake' || world === 'highlands' || world === 'alpine') {
      const opensOntoLake = landmark === 'nesting-birds' || landmark === 'outrigger' || landmark === 'lunar-arch';
      const farTrees = opensOntoLake || landmark === 'cabin' || landmark === 'snowdrift' ? -2.2 : 0;
      const density = landmark === 'ice-spires' || landmark === 'turrets' ? 4 : opensOntoLake || landmark === 'summit' ? 8 :
        world === 'highlands' || landmark === 'cabin' ? 13 : 23;
      lineOfTrees(theme.id === '3d-mua-thu' ? 'round' : 'pine', world === 'alpine' ? 3.28 : 5.1, density, farTrees);
    }

    if (world === 'farmland') {
      for (const side of [-1, 1]) for (let band = 0; band < 6; band++) {
        for (let k = 0; k < 8; k++) {
          const z = -7.5 - k * 5.5;
          const x = side * (edge + 0.52 + band * 1.08 + Math.sin(k * 0.72) * 0.68);
          add('leaf', [x, 0.26 + band * 0.075, z], [0.85, 0.56, 4.5], mix('#506c40', leaves, 0.19 + band * 0.095), [0, side * 0.16 * Math.cos(k), 0]);
          if (theme.id === '3d-thung-lung-ruou-vang' && k % 2 === 0) line([x, 0, z], [x, 1.06, z], 0.059, '#8d6d54');
        }
      }
    }

    if (world === 'waterfall') {
      for (const side of [-1, 1]) {
        const x = side * (edge + (side > 0 ? 1.65 : 4.8));
        for (let i = 0; i < 4; i++) {
          const width = 0.65 + random() * 1.13, high = (4.25 - i * 0.71) * (side > 0 ? 1.0 : 0.74);
          const px = x + i * side * 1.14, pz = -20.8 - i * 1.03 - (side < 0 ? 2.7 : 0);
          rock(px, high * 0.51, pz, 2.45, high * 0.88, 2.52, '#727d71');
          rock(px, high - 0.19, pz + 1.18, width * 1.15, 0.38, 1.65, '#6f7d72');
          add('cascade', [px, high * 0.49 - 0.09, pz + 2.12], [width, high * 0.96, 1.38], '#c3dfd8', [0.07, -side * 0.11, side * 0.018]);
          add('spray', [px, -0.1, pz + 2.61], [width * 2.35, 1, 1.85], '#d4e9df', [0, 0.26, 0]);
        }
      }
    }

    if (world === 'marina' || world === 'canal' || world === 'river-bridge' || world === 'karst') {
      for (const side of [-1, 1]) for (let i = 0; i < (world === 'karst' || world === 'marina' ? 3 : 4); i++) {
        const x = side * (edge + 0.50 + random() * 2.8);
        const z = -12 - i * 9.1 + random() * 4.4;
        const width = world === 'karst' ? 1.27 + random() * 0.44 : 0.73 + random() * 0.30;
        const length = 1.81 + random() * 1.52;
        const angle = side * (0.48 + random() * 0.37);
        const slot = (localX: number, y: number, localZ: number): Point => [
          x + localX * Math.cos(angle) + localZ * Math.sin(angle), y,
          z - localX * Math.sin(angle) + localZ * Math.cos(angle),
        ];
        add('hull', [x, 0.02, z], [width, 1.20, length], world === 'marina' ? '#e4dfd4' : '#604738', [0, angle, 0]);
        if (world === 'karst' || world === 'marina') {
          add('box', [x, 0.36, z], [width * 0.70, 0.61, length * 0.51], '#c7c1ac', [0, angle, 0]);
          add('box', [x, 0.70, z], [width * 0.81, 0.10, length * 0.59], '#c2afa0', [0, angle, 0]);
          for (const s of [-1, 1]) {
            for (let w = -1; w <= 1; w++) {
              add('box', [x + s * width * 0.355 * Math.cos(angle) + w * length * 0.16 * Math.sin(angle), 0.43,
                z - s * width * 0.355 * Math.sin(angle) + w * length * 0.16 * Math.cos(angle)],
              [0.03, 0.22, length * 0.095], '#5d716e', [0, angle, 0]);
            }
            const gunwale = s * width * 0.44;
            line(slot(gunwale, 0.29, -length * 0.28), slot(gunwale, 0.29, length * 0.35), 0.045, '#be9b68');
            for (const railZ of [-0.29, -0.05, 0.19, 0.35]) {
              line(slot(gunwale, 0.12, length * railZ), slot(gunwale, 0.30, length * railZ), 0.033, '#a78259');
            }
          }
          if (theme.id === '3d-ha-long-du-thuyen') {
            add('box', slot(0, 0.83, length * 0.09), [width * 0.58, 0.16, length * 0.41], '#876246', [0, angle, 0]);
            if (i !== 1) {
              line(slot(0, 0.18, -length * 0.35), slot(0, 2.27, -length * 0.35), 0.053, '#795b3a');
              add('roof', slot(width * 0.21, 1.02, -length * 0.36), [width * 0.71, 1.14, 0.055], '#c58b52', [0, angle, 0.29]);
            }
          } else if (theme.id === '3d-maldives-cau-go') {
            line(slot(0, 0.64, 0), slot(0, 2.83, 0), 0.045, '#ede0c9');
            add('roof', slot(width * 0.19, 0.91, -length * 0.10), [width * 0.73, 1.64, 0.055], '#f2e2bf', [0, angle, -0.17]);
          }
        } else if (theme.id === '3d-venice-gondola') {
          line(slot(0, 0.04, -length * 0.59), slot(0, 0.61, -length * 0.61), 0.052, '#bead92');
          add('box', slot(0, 0.18, length * 0.10), [width * 0.64, 0.15, length * 0.32], '#752e42', [0, angle, 0]);
        }
      }
    }

    if (world === 'island-village' || world === 'canal') {
      for (const side of [-1, 1]) for (let i = 0; i < 6; i++) {
        const x = side * (edge + 1.1 + (i % 3) * 0.39), z = -8.3 - i * 6.10, y = 1.15 + random() * 1.31;
        const wall = world === 'island-village' ? '#f0e6db' : mix('#c39779', paint, (i % 4) * 0.13);
        pavilion(x, z, 3.25, 3.8, y, wall, world === 'island-village' ? '#5e83ab' : '#8f5647', -side * 1.1, true);
        if (world === 'island-village' && i % 2 === 0) add('blossom', [x, y + 0.68, z], [1.1, 1.06, 1.05], '#477aa6');
      }
    }

    if (world === 'river-bridge') {
      const red = theme.id === '3d-ho-guom-the-huc' ? '#9a332d' : '#865943';
      for (const side of [-1, 1]) {
        for (let n = 0; n < 23; n++) {
          const z = 0.2 - n * 1.25, y = Math.sin(n / 22 * Math.PI) * 0.08;
          add('box', [side * 1.44, 0.35 + y, z], [0.085, 0.74, 0.085], red);
          if (n < 22) add('box', [side * 1.44, 0.69 + y, z - 0.62], [0.09, 0.08, 1.25], red);
        }
        pavilion(side * (edge + 2), -19.2, 3.65, 4.1, 2.1, '#cabca1', red, side * 0.24, false);
      }
    }
    if (world === 'pond') {
      for (let i = 0; i < (IS_HANDHELD ? 24 : 52); i++) {
        const side = i % 2 ? -1 : 1;
        const x = side * (2.2 + random() * edge), z = -4.2 - random() * (-end - 1.5);
        const size = 0.19 + random() * 0.33;
        add('leaf', [x, -0.10, z], [size * 1.43, 0.095, size], mix('#365d4c', leaves, 0.25));
        if (i % 2 === 0) add('blossom', [x + 0.07, -0.03, z + 0.028], [size * 0.67, size * 0.72, size * 0.67], mix('#f8a7bd', paint, 0.31));
        if (i % 4 === 0) add('lamp', [x + 0.08, 0.052, z + 0.02], [0.11, 0.092, 0.11], '#ffe8a9');
      }
    }

    if (world === 'zen') {
      const bambooCount = landmark === 'rock-garden' ? 0 : landmark === 'reflecting-pool' ? 8 : 20;
      for (const side of [-1, 1]) for (let i = 0; i < bambooCount; i++) {
        const x = side * (edge + random() * 3), z = -5 - i * 1.77 + random() * 1.1, h = 2.6 + random() * 1.63;
        const bend = (random() - 0.5) * 0.94;
        line([x, 0, z], [x + bend, h, z], 0.085, mix('#638345', leaves, 0.26));
        for (let s = 0; s < 4; s++) {
          const f = (s + 2) / 7;
          add('leaf', [x + bend * f + (s % 2 ? 0.22 : -0.22), h * f, z],
            [0.48, 0.12, 0.21], mix('#679050', leaves, s / 8), [0.29, random() * TAU, s % 2 ? 0.24 : -0.24]);
        }
      }
      lanterns([-5, -13, -24, -32], 'stone');
    } else if (world === 'coast' || world === 'marina') {
      lanterns([-4, -12.3, -20.2, -29.1], landmark === 'breakwater' ? 'stone' : landmark === 'reef' ? 'bollard' : 'torch');
    }
    else if (world === 'canal' || world === 'lake' || world === 'river-bridge') lanterns([-4.7, -12.6, -20.3, -28.8], 'bollard');
  }

  if (world === 'citadel') {
    const style = COURTYARD_STYLES[theme.id as keyof typeof COURTYARD_STYLES] ?? COURTYARD_STYLES['3d-co-truyen'];
    for (const side of [-1, 1]) for (let i = 0; i < 6; i++) {
      const z = -6.4 - i * style.spacing - (theme.id === '3d-co-truyen' ? side * 0.65 : 0);
      const x = side * (edge + style.setback + 1.2);
      const y = style.height + (random() - 0.5) * 0.16;
      const depth = theme.id === '3d-dinh-lang-cay-da' ? 4.8 : 3.28;
      const facade = x - side * (depth * 0.47 + 0.10);
      pavilion(x, z, style.width, depth, y, style.plaster, style.tile, -side * Math.PI / 2, style.enclosed);
      for (let bay = 0; bay < style.posts; bay++) {
        const offset = (bay - (style.posts - 1) * 0.5) * style.width / style.posts;
        const post = z + offset;
        add('box', [facade, 0.21, post], [0.29, 0.27, 0.31], style.plaster);
        add('box', [facade, y * 0.53, post], [0.117, y * 0.81, 0.14], style.trim);
        if (style.enclosed) {
          add('box', [facade + side * 0.06, y * 0.60, post], [0.10, y * 0.47, 0.59], dark(style.tile, 0.28));
          for (const rung of [-0.17, 0, 0.17]) add('box', [facade - side * 0.015, y * 0.60, post + rung], [0.061, y * 0.45, 0.037], style.trim);
        } else if (i % 2 === 0) add('lamp', [facade - side * 0.12, y * 0.75, post], [0.22, 0.33, 0.21], '#f2c877');
      }
      add('box', [facade, y * 0.88, z], [0.13, 0.13, style.width * 0.97], style.trim);
      if (theme.id === '3d-hoang-thanh-hue') {
        add('roof', [x + side * 0.15, y + 0.80, z], [style.width * 0.86, 0.43, depth * 0.63], '#9c7852', [0, -side * Math.PI / 2, 0]);
      }
    }
    lanterns([-6.7, -16.6, -27.7], theme.id === '3d-hang-thuan-chua-vang' ? 'stone' : 'paper');
  }

  if (world === 'river-village') {
    const thatch = landmark === 'canopy';
    const betel = landmark === 'arbor';
    const spacing = thatch ? 6.30 : betel ? 8.90 : 7.20;
    lineOfTrees('palm', betel ? 4.6 : 4.0, betel ? 20 : 9, betel ? 0.69 : -0.26);
    for (const side of [-1, 1]) for (let i = 0; i < (betel ? 3 : 6); i++) {
      if (betel && side > 0 && i === 0) continue;
      const z = -6.9 - i * spacing - (betel ? 1.8 : 0);
      const x = side * (edge + (betel ? 2.28 : 1.28) + random() * 0.62);
      const width = thatch ? 4.56 : betel ? 3.15 : 3.61;
      const h = thatch ? 2.57 : 2.39;
      const roofColor = thatch ? '#70804a' : betel ? '#846150' : '#807153';
      const yaw = thatch ? 0 : side * -0.38;
      pavilion(x, z, width, 4.35, h, '#a18d69', roofColor, yaw, false);
      if (thatch) {
        for (let row = 0; row < 8; row++) for (const slope of [-1, 1]) {
          const pz = z + (row - 3.5) * 0.56;
          const crest: Point = [x, h * 1.25 + 0.105, pz];
          const eave: Point = [x + slope * (width * 0.55), h + 0.119 - (row % 3) * 0.012, pz + 0.17];
          line(crest, eave, 0.09, row % 2 ? '#9f9c5c' : '#657d48');
        }
      } else if (betel) {
        add('box', [x - side * 1.12, 0.73, z], [0.41, 0.21, 1.64], '#9f724d', [0, yaw, 0]);
        tree(x - side * 1.9, 0, z - 2.53, 3.18, 'round');
      }
    }
    lanterns(thatch ? [-6.4, -12.8, -19.2, -25.6] : [-6.7, -16.6, -27.7], thatch ? 'paper' : 'stone');
  }

  if (world === 'lantern-street') {
    const main = mix('#b3905f', landmarkColor, 0.24);
    const tile = mix('#814537', paint, 0.12);
    for (const side of [-1, 1]) for (let i = 0; i < 7; i++) {
      const z = -6.8 - i * 5.0, x = side * (edge + 0.96 + random() * 1.21);
      const h = 2.05 + random() * 2.0;
      pavilion(x, z, 3.65, 4.3, h, main, tile, -side * 1.33, true);
    }
    lanterns([-5, -9.5, -15.5, -20, -25.7, -32.2], 'paper');
  }

  if (FANTASY.has(world)) {
    if (theme.id === '3d-khu-vuon-anh-trang') lineOfTrees('round', 3.48, 15);
    for (const side of [-1, 1]) for (let i = 0; i < 8; i++) {
      const x = side * (edge + 1.3 + random() * 13), z = -7.4 - i * 5.2 - random() * 2.5;
      if (world === 'sky-islands' || world === 'fairytale') {
        const elevation = (world === 'fairytale' ? 0.23 : 0.9) + random() * (world === 'fairytale' ? 1.0 : 3.6);
        rock(x, elevation, z, 2.8 + random() * 3.6, 1.45 + random() * 2.28, 3.6, mix('#c1a6b7', theme.fogColor, 0.38));
        add('leaf', [x, elevation + 0.63, z], [2.60, 0.52, 2.70], mix('#9c9696', leaves, 0.34));
        if (i < 5) tree(x, elevation + 0.86, z, 1.78 + random() * 0.72, world === 'sky-islands' ? 'blossom' : 'cypress');
      } else if (world === 'crystal') {
        if (landmark === 'light-frames') {
          const post = side * (edge + 0.48 + i % 2 * 1.65);
          add('box', [post, 0.04, z], [1.35, 0.15, 1.36], '#9f826d');
          add('box', [post, 1.14, z], [0.42, 2.28, 0.42], '#ad8c75');
          add('window', [post - side * 0.20, 1.22, z], [0.065, 1.52, 0.15], '#ffda9d');
          add('lamp', [post, 2.42, z], [0.30, 0.34, 0.30], '#fff2c6');
        } else {
          const h = 1.37 + random() * 2.83;
          add('shard', [x, h * 0.5, z], [0.62 + random() * 0.45, h, 0.86], mix('#d1c1de', paint, 0.34), [0.12, side * 0.26, -0.24 * side]);
          add('shard', [x + 0.43, h * 0.23, z + 0.50], [0.45, h * 0.49, 0.49], '#929acb', [0.14, 0.20, 0.25 * side]);
        }
      } else {
        const altitude = 1.3 + random() * 7.6;
        add('lamp', [x, altitude, z], [0.16 + random() * 0.48, 0.17, 0.17], mix('#f4dab9', paint, 0.31), [0, 0, -0.24]);
        if (i % 2 === 0) rock(x * 0.90, -0.08, z, 2.16, 0.82 + random() * 0.91, 3.3, mix('#625978', theme.groundColor, 0.39));
      }
    }
  }

  if (world === 'city-bridge') {
    const railX = landmark === 'dragon' ? 3.45 : 3.05;
    const railColor = landmark === 'dragon' ? '#86694e' : '#688c96';
    for (const side of [-1, 1]) {
      add('box', [side * 2.42, -0.11, (end + 4) / 2], [2.62, 0.24, 4 - end], '#68717a');
      add('box', [side * railX, 0.81, (end + 4) / 2], [0.11, 0.13, 4 - end], railColor);
      for (let n = 0; n < 22; n++) {
        const z = 2.2 - n * 2.10;
        add('box', [side * railX, 0.39, z], [0.083, 0.80, 0.12], railColor);
      }
    }
    if (landmark === 'dragon') {
      add('box', [31.1, -0.08, -23.0], [4.2, 0.47, 76.0], '#474552');
      for (let i = 0; i < 15; i++) {
        const z = 10.5 - i * 4.5;
        const x = 32.7 + (i % 4) * 0.6;
        const height = 1.65 + ((i * 19) % 11) * 0.64;
        const width = 2.9 + ((i * 13) % 5) * 0.21;
        add('box', [x, height * 0.5, z], [3.1, height, width], i % 3 ? '#485069' : '#5b586b');
        for (let floor = 0; floor < Math.floor(height / 0.75); floor++) {
          for (const column of [-1, 0, 1]) if ((floor + column + i) % 5 !== 1) {
            add('window', [x - 1.56, 0.62 + floor * 0.75, z + 0.64 * column], [0.035, 0.26, 0.32],
              i % 4 ? '#d8a370' : '#b4cce7');
          }
        }
        add('lamp', [29.25, 0.48, z - 1.2], [0.10, 0.10, 0.10], '#ffcf92');
      }
    }
  }

  if (world === 'glasshouse' || world === 'colonnade') {
    const surface = world === 'glasshouse' ? '#768983' : mix('#c0b49d', landmarkColor, 0.26);
    for (let n = 0; n < 9; n++) {
      const z = -6 - n * 4.35;
      for (const side of [-1, 1]) {
        const x = side * (edge + 0.12);
        add('shaft', [x, 1.92, z], [world === 'colonnade' ? 0.26 : 0.106, 3.86, world === 'colonnade' ? 0.26 : 0.106], surface);
        if (world === 'colonnade') {
          add('box', [x, 3.78, z], [0.52, 0.22, 0.52], '#d2c5b0');
          add('box', [x, 0.16, z], [0.58, 0.32, 0.58], '#b7ab95');
        }
        if (world === 'glasshouse' && n < 8) add('panel', [x, 1.94, z - 2.16], [0.12, 3.62, 4.16], '#c4e0d6');
      }
      if (world === 'glasshouse') {
        line([-edge - 0.12, 3.83, z], [0, 5.9, z], 0.105, surface);
        line([0, 5.9, z], [edge + 0.12, 3.83, z], 0.105, surface);
      }
    }
    if (landmark !== 'bent-frames') lineOfTrees(world === 'glasshouse' ? 'round' : 'cypress', 2.5, 12);
  }

  if (ROOMS.has(world)) {
    const wall = world === 'library' ? '#655044' : world === 'cathedral' ? '#8e877f' :
      landmark === 'art-deco' ? '#48413b' : landmark === 'velvet-booths' ? '#693e53' :
      landmark === 'canopy' ? '#b5a69b' : landmark === 'chandeliers' ? '#bfb4ac' :
      landmark === 'cinema-seats' ? '#34334d' : landmark === 'jazz-tables' ? '#483638' :
      landmark === 'marquee' ? '#5d3240' : landmark === 'balconies' ? '#704654' :
      landmark === 'monochrome' ? '#bbb9b5' : landmark === 'canvases' ? '#c8b8a7' :
      landmark === 'light-frames' ? '#625d73' : landmark === 'bent-frames' ? '#aaa8a0' : '#c8bfb1';
    const frame = world === 'library' ? '#6a4937' : mix('#c2a789', landmarkColor, 0.36);
    const galleryDisplays = landmark === 'light-frames' || landmark === 'bent-frames' ? 2 : 8;
    const roomEdge = edge + 0.8;
    const roomLength = 11 - end;
    const centerZ = (8 + end) / 2;
    add('floor', [0, -0.043, centerZ], [roomEdge * 2 + 0.15, 0.064, roomLength], dark(wall, 0.30));
    for (const side of [-1, 1]) {
      add('box', [side * roomEdge, 2.92, centerZ], [0.26, 5.85, roomLength], wall);
      add('box', [side * (roomEdge - 0.22), 0.28, centerZ], [0.19, 0.56, roomLength], dark(frame, 0.18));
    }
    add('box', [0, 2.93, end - 1.1], [roomEdge * 2 + 0.25, 5.86, 0.23], dark(wall, 0.12));
    if (world !== 'cathedral') add('box', [0, 5.97, centerZ], [roomEdge * 2 + 0.3, 0.17, roomLength], lighter(wall, 0.10));
    for (let n = 0; n < 8; n++) {
      const z = -3.0 - n * ((-end - 2) / 8);
      if (world === 'cathedral') {
        add('arch', [0, -0.045, z], [roomEdge * 2.0, 7.24, 0.32], '#b0a79b');
        line([-roomEdge, 5.86, z], [0, 7.8, z], 0.17, '#b0a79b');
        line([0, 7.8, z], [roomEdge, 5.86, z], 0.17, '#b0a79b');
      } else {
        add('box', [0, 5.53, z], [roomEdge * 2, 0.18, 0.29], frame);
        add('lamp', [0, 5.34, z], [world === 'art-gallery' ? 1.4 : 0.44, 0.14, 0.34], world === 'art-gallery' ? '#efecda' : '#ffdaa2');
      }
      for (const side of [-1, 1]) {
        const x = side * (roomEdge - 0.31);
        if (world === 'library') {
          const shelf = ['#a26c54', '#845f58', '#b08a53', '#64776b', '#92705f', '#8d846c'];
          add('box', [x - side * 0.16, 2.38, z], [0.55, 4.68, 3.75], '#4e372e');
          for (let level = 0; level < 5; level++) {
            const y = 0.47 + level * 0.76;
            add('box', [x - side * 0.42, y, z], [0.45, 0.077, 3.59], '#987455');
            for (let k = 0; k < (IS_HANDHELD ? 8 : 13); k++) {
              const size = 0.26 + random() * 0.34;
              add('box', [x - side * 0.50, y + size / 2 + 0.035, z - 1.6 + k * (IS_HANDHELD ? 0.41 : 0.25)],
                [0.26, size, 0.14 + random() * 0.081], shelf[Math.floor(random() * shelf.length)], [0, 0, 0.035 * (k % 3)]);
            }
          }
        } else if (world === 'art-gallery') {
          if (n >= galleryDisplays || landmark === 'canvases' && n % 2 === 0) continue;
          add('box', [x - side * 0.11, 2.9, z], [0.10, 2.32, 2.73], '#d9d4cc');
          add('box', [x - side * 0.16, 2.92, z], [0.033, 1.85, 2.22], mix('#888080', paint, 0.26 + random() * 0.36));

        } else if (world === 'stage') {
          if (landmark === 'cinema-seats') {
            add('box', [x - side * 0.06, 2.73, z], [0.11, 2.74, 2.93], '#4a445d');
            add('window', [x - side * 0.14, 1.32, z], [0.09, 0.043, 2.84], '#c596ad');
          } else if (landmark !== 'jazz-tables') {
            add('box', [x, 2.76, z], [0.18, 5.11, 3.01], dark(wall, 0.25));
            for (let fold = 0; fold < 6; fold++) add('shaft', [x - side * 0.12, 2.70, z - 1.3 + fold * 0.50], [0.20, 4.99, 0.20], lighter(wall, (fold % 2) * 0.12));
          }
          for (let k = 0; k < (landmark === 'balconies' ? 2 : 0); k++) {
            add('box', [x - side * (0.98 + k * 0.66), 0.39, z], [0.54, 0.22, 0.54], '#713e45');
            add('box', [x - side * (0.98 + k * 0.66), 0.69, z - 0.24], [0.54, 0.73, 0.10], '#864852', [0.13, 0, 0]);
          }
        } else if (world === 'cathedral') {
          const sideAngle = -side * Math.PI / 2;
          add('arch', [x, 1.22, z], [2.78, 3.72, 0.13], '#b0a99d', [0, sideAngle, 0]);
          for (let pane = -1; pane < 2; pane++) add('lamp', [x - side * 0.046, 2.66, z + pane * 0.64],
            [0.044, 2.15 - Math.abs(pane) * 0.15, 0.46], mix('#9e95bb', paint, 0.22 + (pane + 1) * 0.18));
        } else {
          const deco = landmark === 'art-deco';
          const velvet = landmark === 'velvet-booths';
          const panelX = x - side * 0.19;
          const panelZ = z - 2.20;
          const trim = deco ? '#bb874b' : velvet ? '#c28b75' : '#d6b991';
          const panel = deco ? '#292737' : velvet ? '#642b48' : mix('#d2c5c2', paint, 0.28);
          add(deco ? 'box' : 'shaft', [x, 2.63, z], [0.42, 5.21, 0.42], deco ? '#32303a' : '#d6c3ac');
          add('box', [x, 0.18, z], [0.55, 0.35, 0.55], frame);
          add('box', [panelX, 2.57, panelZ], [0.071, 2.72, 2.36], panel);
          for (const dz of [-1.18, 1.18]) add('box', [panelX - side * 0.061, 2.57, panelZ + dz], [0.052, 2.80, 0.051], trim);
          for (const y of [1.20, 3.94]) add('box', [panelX - side * 0.061, y, panelZ], [0.052, 0.046, 2.39], trim);
          if (deco) {
            for (let ray = -2; ray <= 2; ray++) {
              line([panelX - side * 0.078, 1.56, panelZ], [panelX - side * 0.078, 3.48 + 0.12 * (2 - Math.abs(ray)), panelZ + ray * 0.48], 0.052, trim);
            }
          } else if (velvet) {
            for (let stud = 0; stud < 9; stud++) {
              add('blossom', [panelX - side * 0.07, 1.89 + Math.floor(stud / 3) * 0.59, panelZ + (stud % 3 - 1) * 0.61],
                [0.067, 0.085, 0.085], '#bc866a');
            }
          } else {
            const archX = panelX - side * 0.075;
            add('arch', [archX, 1.39, panelZ], [1.57, 2.32, 0.052], '#f0dfcc', [0, -side * Math.PI / 2, 0]);
          }
          add('lamp', [x - side * 0.25, 3.24, z], [0.27, deco ? 0.41 : 0.30, 0.26], deco ? '#edbb73' : '#ffe1a7');
        }
      }
    }
  }

  if (world === 'rail' || world === 'skyline' || world === 'city-street') {
    for (const side of [-1, 1]) {
      if (world === 'rail') {
        const winter = landmark === 'station-clock';
        for (let j = 0; j < (winter ? 2 : 3); j++) {
          if (winter && side < 0) continue;
          const x = side * (edge + 0.65), z = -8.2 - j * 12.2;
          const trim = mix('#9c6d45', gold, 0.40);
          add('box', [x, 1.33, z], [2.52, 2.55, 10.84], mix('#5e4237', paint, 0.29));
          add('roof', [x, 2.62, z], [2.70, 0.61, 10.97], '#524b43');
          add('box', [x - side * 1.29, 0.83, z], [0.075, 0.13, 10.72], trim);
          for (let k = 0; k < 6; k++) add('box', [x - side * 1.30, 1.80, z + (k - 2.5) * 1.60],
            [0.07, 0.69, 1.16], k % 2 ? '#a28570' : '#677775');
          for (const lineX of [-0.78, 0.78]) add('box', [x + lineX, -0.02, z], [0.060, 0.056, 12.1], '#8d8580');
        }
      } else for (let i = 0; i < 10; i++) {
        const x = side * (edge + (world === 'skyline' ? 4.8 : 1.25) + random() * (world === 'skyline' ? 8 : 1.18));
        const z = -6.8 - i * 4.8 + random() * 2.1;
        const height = world === 'skyline' ? 3.8 + random() * 6.2 + (i === 4 && side > 0 ? 3.0 : 0) : 2.7 + random() * 2.94;
        const depth = 2.65 + random() * 1.70;
        const width = 2.7 + random() * 1.35;
        const facade = world === 'skyline' ? '#3c435e' : landmark === 'post-office' ? '#cab284' :
          landmark === 'neon-signs' ? '#474356' : landmark === 'city-cafe' ? '#a27865' : '#85645a';
        const tone = mix(facade, theme.fogColor, 0.14 + random() * 0.28);
        add('box', [x, height * 0.5 - (world === 'skyline' ? 1.3 : 0), z], [width, height, depth], tone);
        add('box', [x, height - (world === 'skyline' ? 1.19 : -0.08), z], [width * 1.04, 0.18, depth * 1.03], lighter(tone, 0.22));
        if (world === 'skyline' && i % 3 !== 0) {
          const cap = 0.45 + i % 4 * 0.29;
          add('box', [x - side * 0.13, height - 1.27 + cap * 0.5, z], [width * 0.61, cap, depth * 0.64], lighter(tone, 0.12));
          if (i % 4 === 0) line([x, height - 1.23 + cap, z], [x, height - 0.32 + cap, z], 0.04, '#7b8295');
        }
        for (let floor = 0; floor < Math.floor(height / 0.78); floor++) {
          const y = (world === 'skyline' ? -0.56 : 0.55) + floor * 0.78;
          for (let k = 0; k < 3; k++) {
            const windowColor = random() < 0.67 ? mix('#edc495', paint, 0.22) : '#52607a';
            add(world === 'skyline' ? 'window' : 'box', [x - side * (width / 2 + 0.015), y, z + (k - 1) * depth * 0.25],
              [0.062, 0.32, depth * 0.17], windowColor);
          }
        }
        if (world === 'city-street') add('box', [x - side * (width / 2 + 0.30), 2.24, z], [0.72, 0.13, depth * 0.80], mix('#77575e', paint, 0.33));
      }
      if (world === 'skyline') {
        add('box', [side * (edge - 0.32), 0.45, (end + 4) / 2], [0.14, 0.92, 4 - end], '#485369');
        add('box', [side * (edge - 0.32), 0.95, (end + 4) / 2], [0.19, 0.14, 4 - end], '#a59ca9');
      }
    }
    if (world === 'city-street' || world === 'rail') lanterns([-3.9, -13.9, -23.7, -34.2], 'bollard');
  }

  addWalkthroughLandmarks(theme, stageZ, edge, { add, line, rock, tree, pavilion, random });
  return { batches, practicalLights: practicalLights.slice(0, 3) };
}

export function WalkthroughScenery3D({ theme, stageZ, ground, architecture, terrain, reefLayout }: {
  theme: Walkthrough3DTheme;
  stageZ: number;
  ground: THREE.Texture | null;
  architecture: THREE.Texture | null;
  terrain: THREE.Texture | null;
  reefLayout: ShoreReefLayout | null;
}) {
  const { batches, practicalLights } = useMemo(() => makeScenery(theme, stageZ, reefLayout), [theme, stageZ, reefLayout]);
  const world = WALKTHROUGH_SCENERY[theme.id];
  const hasReef = !!reefLayout;
  const compact = usesCompactMobileScenery(theme.id);
  const useDistantPeachBlossoms = theme.id === '3d-vuon-hoa-dao';
  const useMobileKarst = compact && world === 'karst';
  const mobileKarst = useMemo(() => useMobileKarst ? karstGeometry(20, 10) : null, [useMobileKarst]);
  const distantBatches = useMemo(() => {
    const result: Partial<Record<Shape, { geometry: THREE.BufferGeometry; near: Instance[]; far: Instance[] }>> = {};
    if (!compact) return result;
    const distantShapes = useDistantPeachBlossoms ? distantPeachGardenGeometry : distantGeometry;
    for (const [shape, geometry] of Object.entries(distantShapes) as [Shape, THREE.BufferGeometry][]) {
      const items = batches[shape];
      if (!items || items.length < 96) continue;
      const near: Instance[] = [];
      const far: Instance[] = [];
      for (const item of items) {
        const [x, , z] = item.position;
        const reach = Math.max(item.scale[0], item.scale[2]);
        // Keep full geometry along the walkable route, including large props that extend into it.
        const distant = Math.abs(x) - reach > 7.5 || z + reach < stageZ - 5;
        (distant ? far : near).push(item);
      }
      if (far.length >= 32) result[shape] = { geometry, near, far };
    }
    return result;
  }, [batches, compact, stageZ, useDistantPeachBlossoms]);
  const reef = useMemo(() => hasReef ? makeReefGeometries() : null, [hasReef]);
  const geometries: Partial<Record<Shape, THREE.BufferGeometry>> = useMemo(() => reef ? { ...GEOMETRIES, ...reef } : GEOMETRIES, [reef]);
  useEffect(() => () => {
    if (reef) Object.values(reef).forEach((geometry) => geometry.dispose());
  }, [reef]);
  useEffect(() => () => mobileKarst?.dispose(), [mobileKarst]);
  const painted = useMemo(() => {
    const result: Partial<Record<Shape, THREE.Material>> = {};
    function blend(shape: Shape, texture: THREE.Texture | null, scale: number | readonly [number, number], strength: number, colorMix: number, relief = 0) {
      if (!batches[shape]?.length || !texture) return;
      const base = (materials[shape] ?? solid) as THREE.MeshStandardMaterial;
      result[shape] = applyWalkthroughArtwork(base.clone(), texture, { scale, strength, colorMix, relief });
    }
    blend('floor', ground, 0.61, 0.81, 0.36, 0.012);
    blend('box', architecture, 0.56, 0.58, 0.23, 0.010);
    blend('roof', architecture, 0.67, 0.78, 0.32, 0.014);
    blend('arch', architecture, 0.62, 0.72, 0.27, 0.009);
    blend('hull', architecture, 0.92, 0.67, 0.19, 0.008);
    blend('shaft', architecture, 0.69, 0.41, 0.13, 0.007);
    blend('palm-frond', ground, 1.52, 0.32, 0.05);
    blend('rock', terrain, 0.57, 0.85, 0.28, 0.019);
    blend('cliff', terrain, 0.46, 0.84, 0.24, 0.026);
    blend('karst-spire', terrain, 0.41, 0.79, 0.22, 0.024);
    blend('shard', terrain, 0.53, 0.59, 0.23);
    blend('dune', terrain, 0.63, 0.63, 0.29);
    if (world === 'celestial') blend('blossom', terrain, [1.6, 1], 0.78, 0.56);
    if (world === 'alpine' || world === 'crystal') blend('spike', terrain, 0.67, 0.61, 0.28);
    return result;
  }, [ground, architecture, terrain, world, batches]);
  useEffect(() => () => Object.values(painted).forEach((material) => material.dispose()), [painted]);
  return (
    <group name={'walkthrough-scenery-' + WALKTHROUGH_SCENERY[theme.id]} dispose={null}>
      {practicalLights.map(({ position, color }, index) => (
        <pointLight key={index} position={position} color={color} intensity={1.3} distance={2.4} />
      ))}
      {(Object.entries(batches) as [Shape, Instance[]][]).map(([shape, items]) => {
        const geometry = shape === 'karst-spire' && mobileKarst ? mobileKarst : geometries[shape];
        if (!geometry) return null;
        const material = painted[shape] ?? materials[shape] ?? solid;
        const distant = distantBatches[shape];
        if (!distant) return <InstancedSet key={shape} geometry={geometry} material={material} items={items} castShadow={false} />;
        return (
          <group key={shape}>
            {distant.near.length > 0 && <InstancedSet geometry={geometry} material={material} items={distant.near} castShadow={false} />}
            <InstancedSet geometry={distant.geometry} material={material} items={distant.far} castShadow={false} />
          </group>
        );
      })}
    </group>
  );
}
