'use client';

import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { AndalusiaFountain } from './AndalusiaFountain';
import { IS_HANDHELD } from './deviceTier';
import { detailNormal, detailRoughness } from './pbr';
import { PhScatter, usePhSurface, type ScatterItem } from './phAssets';
import { flutedColumn, pleatedCurtain } from './realGeometry';
import { fabric, painted, wood } from './realMaterials';
import { InstancedSet } from './realProps';

export type ArchitectureStyle = 'ballroom' | 'shrine' | 'courtyard' | 'old-town' | 'canal' | 'palace' | 'villa' | 'chapel' | 'barn' | 'skyline' | 'pavilion' | 'heritage';
type Palette = { primary: string; secondary: string; accent: string; shadow: string };
type Vec3 = [number, number, number];
type Piece = { position: Vec3; rotation?: Vec3; scale: Vec3; color: string };
type Geometry = 'block' | 'masonry' | 'timber' | 'arch' | 'hip' | 'gable' | 'asian' | 'tile' | 'column' | 'spire' | 'dome' | 'glass' | 'light' | 'cloth' | 'sail' | 'plaster' | 'plasterArch' | 'plasterGable' | 'lancet' | 'lancetGlass' | 'glazedDome' | 'basin' | 'ivy';
type Point = { x: number; z: number; yaw?: number; elevation?: number };
type Batch = Partial<Record<Geometry, Piece[]>>;
type Builder = { parts: Batch; pick: () => number; palette: Palette };

type Finish = { wall: string; trim: string; roof: string; frame: string; window?: string; lit?: boolean; paintedFrames?: boolean };

const BOX = new THREE.BoxGeometry(1, 1, 1);
const COLUMN = flutedColumn(1, 0.5);
const TILE = new THREE.CylinderGeometry(0.5, 0.53, 1, 7);
const SPIRE = new THREE.ConeGeometry(0.5, 1, 12).translate(0, 0.5, 0);
const DOME = new THREE.SphereGeometry(0.5, 20, 10, 0, 2 * Math.PI, 0, Math.PI * 0.5);
const CURTAIN = pleatedCurtain(1, 1, 13);
const WINDOW = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.39, metalness: 0.23 });
const LIT_WINDOW = new THREE.MeshBasicMaterial({ color: '#fff3dc', toneMapped: false });

function roundedArch() {
  const shape = new THREE.Shape();
  shape.moveTo(-0.5, 0);
  shape.lineTo(-0.5, 0.48);
  shape.absarc(0, 0.48, 0.5, Math.PI, 0, true);
  shape.lineTo(0.5, 0);
  shape.lineTo(0.39, 0);
  shape.lineTo(0.39, 0.48);
  shape.absarc(0, 0.48, 0.39, 0, Math.PI, false);
  shape.lineTo(-0.39, 0);
  shape.closePath();
  return new THREE.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false, curveSegments: 16 });
}

const ARCH = roundedArch();

const lancetShape = new THREE.Shape().moveTo(-0.5, 0).lineTo(-0.5, 0.63)
  .quadraticCurveTo(-0.44, 0.83, 0, 1).quadraticCurveTo(0.44, 0.83, 0.5, 0.63).lineTo(0.5, 0).closePath();
const LANCET = new THREE.ExtrudeGeometry(lancetShape, { depth: 1, bevelEnabled: false, curveSegments: 12 });

function roofGeometry(tipo: 'gable' | 'hip' | 'asian') {
  const wide = tipo === 'gable' ? 0.5 : 0.32;
  if (tipo !== 'asian') {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([
      -0.5, 0, 0.5, 0.5, 0, 0.5, 0.5, 0, -0.5, -0.5, 0, -0.5, -wide, 1, 0, wide, 1, 0,
    ], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1, 0.15, 0.5, 0.85, 0.5], 2));
    g.setIndex([0, 1, 5, 0, 5, 4, 1, 2, 5, 2, 3, 4, 2, 4, 5, 3, 0, 4, 3, 2, 1, 3, 1, 0]);
    const flat = g.toNonIndexed();
    g.dispose();
    flat.computeVertexNormals();
    return flat;
  }
  const g = new THREE.PlaneGeometry(1, 1, 22, 14);
  const pos = g.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = -pos.getY(i);
    const ridge = 1 - Math.abs(z) * 2;
    const upsweep = 0.17 * (2 * Math.abs(x)) ** 5;
    const corrugation = 0.016 * Math.cos(x * Math.PI * 46) * (0.62 + ridge * 0.38);
    pos.setXYZ(i, x * (1 - ridge * 0.17), ridge ** 1.52 + upsweep + corrugation, z);
  }
  g.computeVertexNormals();
  return g;
}

const HIP = roofGeometry('hip');
const GABLE = roofGeometry('gable');
const ASIAN = roofGeometry('asian');

function sailGeometry() {
  const mesh = new THREE.PlaneGeometry(1, 1, 22, 18);
  const pos = mesh.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const across = pos.getX(i) * 2;
    const length = pos.getY(i) + 0.5;
    const span = (0.41 + 0.59 * Math.sin(length * Math.PI * 0.86)) * (1 - length ** 5);
    const ridge = Math.sin(length * Math.PI * 0.52) ** 0.85;
    const crown = Math.max(0, 1 - across * across) ** 0.58;
    const seam = 0.006 * Math.sin(66 * across) * span * crown;
    pos.setXYZ(i, length - 0.5 - Math.abs(across) * 0.17 * length, ridge * (0.18 * across ** 2 + crown * 0.88) + seam, across * span * 0.51);
  }
  mesh.computeVertexNormals();
  return mesh;
}

const SAIL = sailGeometry();

function shade(hex: string, gain: number) {
  return `#${new THREE.Color(hex).multiplyScalar(gain).getHexString()}`;
}

function tint(base: string, source: string, influence = 0.28) {
  return `#${new THREE.Color(base).lerp(new THREE.Color(source), influence).getHexString()}`;
}

function seeded(seed: number) {
  let state = (seed || 175) >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function at(builder: Builder, point: Point = { x: 0, z: 0 }) {
  const yaw = point.yaw ?? 0;
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  return (kind: Geometry, x: number, y: number, z: number, scale: Vec3, color: string, tilt = 0, roll = 0) => {
    const piece: Piece = {
      position: [point.x + x * cos + z * sin, (point.elevation ?? 0) + y, point.z - x * sin + z * cos],
      scale, color, rotation: [tilt, yaw, roll],
    };
    (builder.parts[kind] ??= []).push(piece);
    return piece;
  };
}

type Add = ReturnType<typeof at>;

function plinth(add: Add, width: number, depth: number, y: number, color: string) {
  add('block', 0, y * 0.45, 0, [width, y * 0.9, depth], shade(color, 0.79));
  add('block', 0, y * 0.93, 0, [width + 0.12, y * 0.14, depth + 0.13], shade(color, 1.15));
}

function lintel(add: Add, x: number, y: number, z: number, width: number, material: 'block' | 'timber', color: string) {
  add(material, x, y - 0.09, z, [width * 1.14, 0.09, 0.25], shade(color, 0.70));
  add(material, x, y, z, [width * 1.22, 0.09, 0.33], color);
}

function casement(add: Add, x: number, y: number, z: number, width: number, height: number, finish: Finish, shutter = false) {
  const frame = finish.paintedFrames ? 'plaster' : 'timber';
  add(frame, x, y, z, [width + 0.17, height + 0.17, 0.14], finish.frame);
  add(finish.lit ? 'light' : 'glass', x, y, z + 0.075, [width, height, 0.045], finish.window ?? '#677372');
  add(frame, x, y, z + 0.116, [0.05, height + 0.02, 0.06], finish.frame);
  add(frame, x, y + height * 0.17, z + 0.116, [width + 0.025, 0.055, 0.06], finish.frame);
  lintel(add, x, y - height * 0.5 - 0.14, z + 0.03, width, 'block', finish.trim);
  if (!shutter) return;
  for (const side of [-1, 1]) {
    const wing = x + side * width * 0.71;
    add(frame, wing, y, z + 0.09, [width * 0.35, height * 1.10, 0.11], shade(finish.frame, 1.12));
    for (let i = 1; i < 7; i++) add(frame, wing, y + (i / 7 - 0.5) * height, z + 0.157, [width * 0.29, 0.04, 0.025], shade(finish.frame, 0.62));
  }
}

function roof(add: Add, y: number, width: number, depth: number, rise: number, kind: 'hip' | 'gable' | 'asian', color: string, close: boolean) {
  add('timber', 0, y - 0.12, 0, [width * 0.98, 0.18, depth * 0.99], shade(color, 0.52));
  add(kind, 0, y, 0, [width, rise, depth], color);
  add('tile', 0, y + rise + 0.04, 0, [0.16, width * (kind === 'gable' ? 1.02 : 0.74), 0.16], shade(color, 0.82), 0, Math.PI / 2);
  if (!close) return;
  const count = Math.min(IS_HANDHELD ? 24 : 54, Math.ceil(width / 0.22));
  const length = Math.hypot(depth * 0.5, rise);
  const pitch = Math.acos(rise / length);
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count - 0.5;
    const rib = shade(color, 0.72 + ((i * 71) % 17) * 0.026);
    for (const side of [-1, 1]) {
      const len = kind === 'asian' ? Math.min(0.45, length * 0.3) : length * (kind === 'hip' ? 0.84 - Math.abs(t) * 0.8 : 0.98);
      const yEave = kind === 'asian' ? (Math.abs(t * 2) ** 5 * 0.17 + 0.06) * rise : 0.04;
      const tilt = kind === 'asian' ? Math.PI * 0.5 - 0.12 : pitch;
      add('tile', t * width, y + yEave + (kind === 'asian' ? 0.015 : rise * len / length * 0.5), side * (depth * 0.5 - len * Math.sin(tilt) * 0.5), [0.11, len, 0.11], rib, -side * tilt);
    }
  }
}

function blockHouse(add: Add, width: number, height: number, depth: number, finish: Finish, top: 'hip' | 'gable' | 'asian' | 'flat', seed: number, close: boolean, shutters = false) {
  const front = depth * 0.5;
  const roofHeight = top === 'flat' ? 0.21 : height * (top === 'asian' ? 0.25 : 0.31);
  plinth(add, width + 0.14, depth + 0.11, 0.28, finish.trim);
  add('block', 0, 0.25 + height * 0.5, 0, [width, height, depth], finish.wall);
  if (top === 'flat') {
    add('block', 0, height + 0.31, 0, [width + 0.25, 0.18, depth + 0.25], shade(finish.trim, 0.94));
    add('block', 0, height + 0.57, front + 0.02, [width + 0.20, 0.4, 0.22], finish.wall);
    for (const sign of [-1, 1]) add('block', sign * width * 0.5, height + 0.53, 0, [0.22, 0.36, depth + 0.12], finish.wall);
  } else roof(add, height + 0.24, width + 0.44, depth + 0.5, roofHeight, top, finish.roof, close);
  for (const y of [0.38, height * 0.51 + 0.25]) {
    add('block', 0, y, 0, [width + 0.11, 0.15, depth + 0.13], shade(finish.trim, 0.90));
  }
  const count = width > 7.25 ? 4 : 3;
  for (let i = 0; i < count; i++) {
    const winX = ((i + 0.5) / count - 0.5) * width * 0.97;
    const door = i === Math.floor(count / 2);
    const lit = finish.lit && (i + seed) % 3 !== 1;
    casement(add, winX, height * 0.73 + 0.23, front + 0.07, Math.min(width / count * 0.48, 1.42), height * 0.24, { ...finish, lit }, shutters);
    casement(add, winX, door ? height * 0.24 : height * 0.30, front + 0.07, Math.min(width / count * (door ? 0.66 : 0.44), 1.64), height * (door ? 0.41 : 0.25), { ...finish, lit }, shutters && !door);
  }
}

function porchHouse(add: Add, width: number, depth: number, height: number, finish: Finish, eastAsia: boolean, bays = 3, flat = false) {
  const near = depth * 0.48;
  const gable = eastAsia ? 'asian' : 'hip';
  plinth(add, width + 0.7, depth + 0.36, 0.40, finish.trim);
  add('block', 0, height * 0.5 + 0.32, -depth * 0.27, [width, height, depth * 0.5], finish.wall);
  add('block', 0, 0.30, near + 0.44, [width * 0.82, 0.22, 0.55], finish.trim);
  add('block', 0, 0.11, near + 0.81, [width * 0.87, 0.18, 0.6], shade(finish.trim, 0.89));
  for (let i = 0; i <= bays; i++) {
    const px = (i / bays - 0.5) * width * 0.94;
    for (const z of [near, -near]) {
      add(eastAsia ? 'timber' : 'column', px, eastAsia ? 0.37 + height / 2 : 0.38, z, [0.36, height, 0.39], finish.frame);
      add('block', px, 0.48, z, [0.60, 0.26, 0.58], finish.trim);
      add('timber', px, height + 0.21, z, [0.71, 0.22, 0.57], shade(finish.frame, 1.16));
    }
    if (i === bays) continue;
    const gap = (i / bays - 0.5 + 0.5 / bays) * width * 0.94;
    casement(add, gap, height * 0.49 + 0.36, 0.08, width * 0.62 / bays, height * 0.74, finish);
    if (eastAsia) {
      for (let t = 0; t < 4; t++) {
        add('timber', gap + (t - 1.5) * width * 0.14 / bays, height * 0.55 + 0.26, 0.2,
          [0.09, height * 0.62, 0.1], shade(finish.frame, t % 2 ? 1.02 : 0.83));
      }
    }
  }
  add('timber', 0, height + 0.39, near - 0.14, [width + 0.18, 0.28, 0.51], finish.frame);
  if (flat) add('block', 0, height + 0.57, 0, [width + 0.36, 0.27, depth + 0.41], finish.trim);
  else roof(add, height + 0.48, width + 0.98, depth + 0.9, height * (eastAsia ? 0.51 : 0.42), gable, finish.roof, true);
}

function arcade(add: Add, width: number, height: number, depth: number, count: number, finish: Finish, band: 'plain' | 'tile' | 'tudor' = 'plain') {
  const cell = width / count;
  const face = depth / 2 - 0.14;
  const cap = height * 0.92;
  const centerY = height * 0.59;
  add('block', 0, 0.12, 0, [width, 0.24, depth], shade(finish.trim, 0.84));
  add('block', 0, height / 2, -depth / 2, [width, height, 0.38], shade(finish.wall, 0.73));
  add('block', 0, height - 0.02, 0, [width + 0.14, 0.24, depth], finish.wall);
  add('block', 0, cap, face, [width + 0.2, 0.15, 0.58], finish.trim);
  add('block', 0, height + 0.17, 0, [width + 0.36, 0.2, depth + 0.54], finish.roof);
  for (let i = 0; i < count; i++) {
    const x = (i - (count - 1) * 0.5) * cell;
    const archW = cell * 0.91;
    const head = Math.min(height * 0.86, cell * 1.25);
    add('arch', x, 0.20, face - 0.33, [archW, head, 0.47], finish.trim);
    add('arch', x, 0.20, face + 0.15, [archW * 1.03, head * 1.015, 0.15], shade(finish.trim, 1.08));
    add('block', x - cell * 0.5, height * 0.5, face, [cell * 0.125, height, 0.70], finish.wall);
    add('column', x - cell * 0.5, 0.22, face + 0.25, [cell * 0.17, centerY, 0.55], shade(finish.trim, 0.94));
    casement(add, x, centerY, -depth / 2 + 0.23, cell * 0.325, height * 0.31, finish);
    if (band === 'plain') continue;
    const rows = band === 'tile' ? 4 : 2;
    for (let r = 0; r < rows; r++) {
      for (let j = 0; j < 8; j++) {
        const step = cell / 8;
        const grout = band === 'tile' ? (r + j) % 3 : (r * 3 + j) % 3;
        const color = [finish.frame, finish.trim, shade(finish.roof, 1.33)][grout];
        add('block', x + (j - 3.5) * step, cap + 0.17 + r * 0.111, face + 0.34,
          [step * 0.72, 0.083, 0.034], color, 0, band === 'tile' ? Math.PI * 0.25 : 0);
      }
    }
  }
  add('block', width * 0.5, height * 0.5, face, [cell * 0.125, height, 0.70], finish.wall);
}

function ballroom(builder: Builder, variant: string) {
  const rococo = variant === 'luxury_ballroom';
  const linen = tint('#e9d9c3', builder.palette.primary, 0.24);
  const trim = tint('#f0e5cd', builder.palette.secondary, 0.18);
  const walnut = tint('#684a39', builder.palette.shadow, 0.30);
  const curtain = tint(variant === 'ar_tango' ? '#722932' : '#53413c', builder.palette.accent, 0.38);
  const finish: Finish = { wall: linen, trim, roof: walnut, frame: walnut, window: '#cbb296', lit: false };
  const width = 33.7;
  const ceiling = rococo ? 10.5 : 9.8;
  const frames = [
    { x: 0, z: -16.42 }, { x: 0, z: 16.42, yaw: Math.PI },
    { x: -16.42, z: 0, yaw: Math.PI / 2 }, { x: 16.42, z: 0, yaw: -Math.PI / 2 },
  ];
  for (const [face, point] of frames.entries()) {
    const add = at(builder, point);
    add('block', 0, ceiling * 0.5, -0.02, [width, ceiling, 0.47], finish.wall);
    add('timber', 0, 0.24, 0.28, [width, 0.49, 0.14], shade(walnut, 0.82));
    add('block', 0, 1.3, 0.27, [width, 0.10, 0.18], shade(trim, 0.66));
    add('block', 0, ceiling - 0.3, 0.28, [width, 0.31, 0.59], trim);
    add('block', 0, ceiling - 0.61, 0.29, [width, 0.12, 0.49], shade(trim, 0.91));
    for (let i = 0; i < 6; i++) {
      const x = (i - 2.5) * width / 6;
      add('timber', x, 0.82, 0.27, [4.51, 0.89, 0.136], shade(walnut, 0.76));
      add('timber', x, 0.82, 0.36, [4.21, 0.66, 0.035], shade(walnut, 1.13));
      add('block', x, 4.9, 0.22, [4.46, 6.1, 0.18], shade(trim, i % 2 ? 0.81 : 0.97));
      add('block', x, 4.9, 0.32, [4.14, 5.81, 0.039], shade(linen, i % 2 ? 0.88 : 1.08));
      if ((i + face) % 2 === 0) {
        const height = 5.55;
        add('arch', x, 1.89, 0.36, [3.49, height, 0.12], trim);
        add('cloth', x, 4.56, 0.55, [2.86, 5.25, 0.84], shade(curtain, 0.76 + builder.pick() * 0.26));
        add('timber', x, 7.21, 0.56, [3.28, 0.15, 0.18], walnut);
      } else {
        add('block', x, 4.39, 0.43, [0.10, 0.48, 0.12], shade(walnut, 0.76));
        add('light', x, 4.62, 0.50, [0.30, 0.40, 0.13], '#ffdfae');
        add('block', x, 4.84, 0.50, [0.35, 0.07, 0.19], '#89714e');
      }
      add('column', x - 2.75, 0.05, 0.47, [0.48, ceiling - 0.36, 0.38], trim);
    }
  }
  const add = at(builder);
  add('block', 0, ceiling + 0.17, 0, [33.45, 0.3, 33.45], shade(linen, 0.95));
  for (let row = -3; row <= 3; row++) {
    add('block', row * 4.48, ceiling - 0.09, 0, [0.28, 0.27, 33.3], trim);
    add('block', 0, ceiling - 0.09, row * 4.48, [33.3, 0.27, 0.28], trim);
    for (const offset of [-0.21, 0.21]) {
      add('block', row * 4.48 + offset, ceiling - 0.015, 0, [0.048, 0.11, 33.3], shade(walnut, 1.20));
      add('block', 0, ceiling - 0.012, row * 4.48 + offset, [33.3, 0.11, 0.048], shade(walnut, 1.20));
    }
  }
}

function courtyard(builder: Builder, variant: string) {
  const { palette } = builder;
  if (variant === 'es_andalusia') {
    andalusia(builder);
    return;
  }
  if (variant === 'jp_sakura' || variant === 'il_chuppah') {
    const temple = variant === 'jp_sakura';
    const plaster = tint(temple ? '#cabb9b' : '#bba789', palette.primary, 0.23);
    const footing = '#928a76';
    const cap = temple ? '#514e46' : '#c8b596';
    const frames: Point[] = [{ x: 0, z: -20.9 }, { x: -19.2, z: -12.8, yaw: Math.PI / 2 }];
    for (const [face, point] of frames.entries()) {
      const add = at(builder, point);
      const w = face === 0 ? 35.5 : 14.8;
      const y = temple ? 2.03 : 1.13;
      add('block', 0, 0.24, 0, [w, 0.48, 0.73], footing);
      add('block', 0, y * 0.5 + 0.39, -0.04, [w - 0.08, y - 0.13, 0.58], plaster);
      for (let i = 1; i < Math.ceil(w / 1.06); i++) {
        const x = i * 1.06 - w * 0.5;
        add('block', x, 0.26, 0.35, [1.021, 0.33, 0.082], shade(footing, 0.72 + builder.pick() * 0.45));
        if (temple) add('tile', x, y + 0.37, 0, [0.17, 0.94, 0.2], shade(cap, 0.82 + builder.pick() * 0.26), Math.PI / 2);
      }
      add('block', 0, y + 0.31, 0, [w + 0.16, 0.21, 0.88], cap);
    }
    return;
  }
  const eastAsia = ['cn_courtyard', 'kr_hanok', 'vn_gia_tien'].includes(variant);
  if (eastAsia || variant === 'ng_yoruba') {
    const vietnam = variant === 'vn_gia_tien';
    const korea = variant === 'kr_hanok';
    const china = variant === 'cn_courtyard';
    const finish: Finish = {
      wall: tint(vietnam ? '#8e7c64' : korea ? '#d6c9a6' : china ? '#8c8678' : '#9a6441', palette.primary),
      trim: tint(korea ? '#9a8d71' : '#81715f', palette.secondary),
      roof: tint(vietnam ? '#805a45' : korea ? '#3d4545' : china ? '#454140' : '#745141', palette.shadow),
      frame: tint(vietnam ? '#523525' : korea ? '#4a3524' : china ? '#734334' : '#553720', palette.accent, 0.18),
      window: '#556159',
    };
    porchHouse(at(builder, { x: 0, z: -22.4 }), vietnam ? 16.0 : 17.6, 7, vietnam ? 3.9 : 4.8, finish, eastAsia, china ? 5 : 3);
    for (const side of [-1, 1]) {
      porchHouse(at(builder, { x: side * 21.4, z: -8.7, yaw: -side * Math.PI / 2 }), 12, 6.4, 3.45, finish, eastAsia, 3);
      const wall = at(builder, { x: side * 16.87, z: -24.2 });
      wall('block', 0, 1.12, 0, [13.8, 2.23, 0.49], shade(finish.trim, 0.95));
      wall('timber', 0, 2.25, 0, [13.89, 0.14, 0.58], finish.roof);
    }
    return;
  }
  const morocco = variant === 'ma_riad';
  const iran = variant === 'ir_persian_garden';
  const wall = morocco ? '#d7c8aa' : iran ? '#c5a778' : '#c58d66';
  const accent = morocco ? '#326e72' : iran ? '#29628a' : '#78533a';
  const finish: Finish = {
    wall: tint(wall, palette.primary), trim: tint('#e3d2ad', palette.secondary, 0.19),
    roof: tint(iran ? '#8e7857' : '#804f37', palette.shadow, 0.19),
    frame: tint(accent, palette.accent, 0.19), window: '#475555',
  };
  arcade(at(builder, { x: 0, z: -22.6 }), 32.5, iran ? 7.4 : 6.1, 5.2, iran ? 7 : 8, finish, morocco || iran ? 'tile' : 'plain');
  for (const side of [-1, 1]) {
    arcade(at(builder, { x: side * 19.6, z: -9.7, yaw: -side * Math.PI / 2 }), 13.4, 4.9, 4.5, 4, finish, morocco ? 'tile' : 'plain');
    if (morocco) {
      const pots = at(builder, { x: side * 18.34, z: -19.77 });
      for (let i = 0; i < 5; i++) {
        pots('tile', 0, 0.37, -3.8 + i * 1.65, [0.53, 0.63, 0.53], shade('#a65f40', 0.78 + builder.pick() * 0.24));
        pots('tile', 0, 0.60, -3.8 + i * 1.65, [0.59, 0.13, 0.59], '#a96341');
      }
    }
  }
  if (iran) {
    const add = at(builder, { x: 0, z: -19.82 });
    add('arch', 0, 0.1, 0, [5.65, 8.78, 0.56], '#2f687b');
    add('arch', 0, 0.16, 0.59, [5.96, 9.0, 0.22], '#d7c4a0');
    for (const side of [-1, 1]) add('column', side * 3.06, 0.13, 0.83, [0.47, 6.68, 0.45], '#b2b999');
  }
}

function terraceHouse(add: Add, width: number, depth: number, height: number, plaster: string, blue: string, lit: boolean, shutters: boolean) {
  const front = depth * 0.5;
  add('plaster', 0, (height - 2.8) * 0.5, 0, [width, height + 2.8, depth], plaster);
  add('plaster', 0, height - 0.12, 0, [width + 0.20, 0.24, depth + 0.21], shade(plaster, 0.93));
  add('plaster', 0, height + 0.13, front + 0.03, [width + 0.12, 0.33, 0.20], plaster);
  const finish: Finish = { wall: plaster, trim: shade(plaster, 0.85), roof: plaster, frame: blue, window: lit ? '#ffc27d' : '#487993', lit, paintedFrames: true };
  add('plasterArch', -width * 0.23, 0.08, front - 0.02, [1.54, 2.61, 0.16], shade(plaster, 0.79));
  add('plaster', -width * 0.23, 1.15, front + 0.12, [0.91, 2.14, 0.09], shade(blue, 1.12));
  for (const side of [-1, 1]) {
    casement(add, side * width * 0.24, height * 0.74, front + 0.02, 0.79, 1.16, finish, shutters);
    add('plaster', side * width * 0.5, height + 0.13, 0, [0.18, 0.33, depth], plaster);
  }
  if (shutters) {
    const y = height * 0.74 - 0.63;
    add('plaster', width * 0.24, y, front + 0.26, [1.72, 0.15, 0.68], shade(plaster, 0.93));
    add('plaster', width * 0.24, y + 0.53, front + 0.59, [1.70, 0.045, 0.048], blue);
    for (let rail = -4; rail <= 4; rail++) {
      add('plaster', width * 0.24 + rail * 0.18, y + 0.27, front + 0.58, [0.034, 0.53, 0.035], blue);
    }
  }
  if (lit) add('light', width * 0.18, 2.11, front + 0.06, [0.32, 0.42, 0.05], '#ffd294');
}

function andalusia(builder: Builder) {
  const wall = '#f1e8d1';
  const foliage = ['#556d35', '#6e7a42', '#4b6832', '#5e7639'];
  const backdrop = at(builder, { x: 0, z: -23.5 });
  backdrop('plaster', 0, 4.04, -1.2, [32, 8.08, 4.5], wall);
  backdrop('plaster', 0, 8.12, -0.78, [32.55, 0.22, 5.7], '#e0d0ad');
  for (let bay = -3; bay <= 3; bay++) {
    const x = bay * 4.29;
    backdrop('plasterArch', x, 5.1, 1.02, [1.66, 2.72, 0.18], '#627f71');
    casement(backdrop, x, 6.39, 1.15, 1.15, 1.99, { wall, frame: '#61817b', roof: wall, trim: wall, window: '#a1b9b7' });
    backdrop('plaster', x, 5.08, 1.38, [1.79, 0.16, 0.86], '#dfcba5');
    for (let n = -3; n <= 3; n++) backdrop('timber', x + n * 0.22, 5.49, 1.79, [0.035, 0.65, 0.048], '#465f58');
    backdrop('timber', x, 5.81, 1.80, [1.56, 0.056, 0.07], '#4b6055');
    backdrop('plasterArch', x, 0.16, 1.03, [2.63, 3.62, 0.34], '#d2be95');
    backdrop('glass', x, 1.48, 1.12, [1.82, 2.70, 0.08], '#4b6255');
  }
  for (let i = 0; i < (IS_HANDHELD ? 150 : 324); i++) {
    const x = (builder.pick() - 0.5) * 31.7;
    const edge = 4.55 + 0.37 * Math.cos(x * 0.69) + 0.32 * Math.sin(x * 1.27);
    const y = 1.7 + builder.pick() * (edge - 1.4);
    const archCenter = Math.abs(x - Math.round(x / 4.29) * 4.29);
    if (archCenter < 0.92 && y < 2.94) continue;
    const spread = 0.28 + builder.pick() * 0.40;
    backdrop('ivy', x, y, 1.24 + builder.pick() * 0.15, [spread, spread * 0.86, spread * 0.37], foliage[i % foliage.length], 0, builder.pick());
  }
  for (const side of [-1, 1]) {
    const wing = at(builder, { x: side * 22.6, z: -11.75, yaw: -side * Math.PI / 2 });
    wing('plaster', 0, 2.52, -0.16, [18.7, 5.04, 0.55], '#eadcc1');
    wing('plaster', 0, 5.08, -0.10, [19.1, 0.20, 0.80], '#ccb78f');
    const pots = at(builder, { x: side * 18.34, z: -19.77 });
    for (let i = 0; i < 5; i++) {
      const z = -3.8 + i * 1.65;
      pots('basin', 0, 0.34, z, [0.72, 0.69, 0.72], '#a36344');
      pots('basin', 0, 0.64, z, [0.78, 0.11, 0.78], '#b77b58');
      for (let cluster = 0; cluster < 8; cluster++) {
        wing('ivy', -8.2 + i * 3.95 + (builder.pick() - 0.5) * 3.5, 1.65 + builder.pick() * 2.37, 0.16 + builder.pick() * 0.17,
          [0.56, 0.66, 0.4], foliage[cluster % foliage.length]);
      }
    }
  }
}

function mediterraneanTown(builder: Builder, santorini: boolean) {
  const white = ['#eee9e0', '#f6f0df', '#e3e3dc', '#efdfca', '#f3eee5'];
  const blue = ['#125d9c', '#206caa', '#16578f'];
  for (let i = 0; i < (santorini ? 17 : 10); i++) {
    const tier = santorini ? Math.floor(i / 7) : 0;
    const side = i >= 7 && !santorini;
    const x = side ? 19.9 + builder.pick() : (i % 7 - 3) * (santorini ? 5.3 : 6.1) + tier * 9;
    const z = side ? -12.4 + (i - 7) * 6.5 : -23 - tier * 7.3 - builder.pick() * 2.0;
    const elevation = santorini ? tier * 2.26 + Math.max(0, x) * 0.08 : 0;
    const add = at(builder, { x, z, elevation, yaw: side ? -Math.PI / 2 : (builder.pick() - 0.5) * 0.18 });
    terraceHouse(add, 4.6 + builder.pick() * 0.96, 4.38 + builder.pick() * 1.04, 4.45 + builder.pick() * (santorini ? 1.7 : 1.4),
      white[i % white.length], blue[i % blue.length], santorini && i % 3 !== 1, !santorini);
  }
  if (!santorini) {
    const gate = at(builder, { x: -13.2, z: -18.2 });
    gate('plasterArch', 0, 0.01, 0, [4.33, 5.11, 0.66], '#d6ba8c');
    gate('plasterArch', 0, 0.10, 0.67, [4.17, 4.96, 0.24], '#d1b483');
    return;
  }
  for (const [x, z, height] of [[0.8, -25.2, 4.8], [16.2, -36.2, 7.2]]) {
    const church = at(builder, { x, z });
    church('plaster', 0, (height - 2) * 0.5, 0, [5.1, height + 2, 5.3], '#f7ede0');
    church('basin', 0, height + 0.09, 0, [4.33, 0.60, 4.33], '#e9e2d8');
    church('glazedDome', 0, height + 0.34, 0, [4.6, 3.93, 4.6], '#245e9a');
    church('plasterArch', 0, 0.14, 2.61, [1.65, 3.47, 0.24], '#e6d4b6');
    church('light', 0, 2.0, 2.87, [0.72, 1.34, 0.04], '#ffcb83');
    church('plaster', 0, height + 2.54, 0, [0.11, 0.68, 0.11], '#e5dfc9');
    church('plaster', 0, height + 2.63, 0, [0.54, 0.11, 0.11], '#e5dfc9');
  }
  const mill = at(builder, { x: -8.6, z: -30.3, elevation: 1.2 });
  mill('basin', 0, 3.1, 0, [3.36, 6.20, 3.36], '#e4d8c5');
  mill('spire', 0, 6.02, 0, [4.0, 1.43, 4.0], '#65554b');
  for (let i = 0; i < 8; i++) {
    const angle = i * Math.PI / 4;
    mill('timber', -Math.sin(angle) * 1.47, 5.14 + Math.cos(angle) * 1.47, 1.83, [0.063, 2.94, 0.063], '#68584a', 0, angle);
  }
}

type OldTownHouse = [x: number, z: number, grade: number, width: number, depth: number, height: number, pitch: number, yaw?: number];

const DUBROVNIK_HOUSES: OldTownHouse[] = [
  // Lower town behind the sea wall. The wide harbour buildings interrupt the narrower houses.
  [-22.3, -62.6, 2.0, 6.2, 5.6, 4.6, 1.0, 0.08], [-15.6, -60.3, 2.5, 5.9, 5.7, 4.8, 1.4],
  [-10.5, -61.8, 2.1, 3.9, 5.5, 4.0, 1.1, 0.15], [-5.3, -58.7, 1.85, 5.3, 5.6, 4.15, 0.94, -0.09],
  [2.1, -57.4, 1.6, 7.4, 5.3, 3.65, 0.86, -0.10], [8.6, -56.9, 1.8, 4.7, 4.6, 3.8, 0.87, -0.15],
  [14.0, -57.0, 2.3, 4.2, 6.0, 3.9, 1.22], [19.9, -54.7, 1.8, 6.1, 5.9, 4.1, 1.05, -0.16],
  [27.5, -54.1, 2.2, 7.4, 5.2, 3.45, 0.94, -0.20], [34.8, -55.2, 2.65, 5.6, 4.7, 4.45, 1.06],
  [40.9, -56.9, 2.75, 5.6, 6.0, 4.3, 1.05, 0.12], [48.2, -55.5, 3.0, 6.0, 4.8, 4.0, 0.90],
  // Middle terraces alternate shallow blocks and narrow buildings with a gable turned to the bay.
  [-18.8, -69.7, 2.9, 8.0, 6.3, 4.15, 0.85, 0.12], [-11.5, -69.2, 3.0, 4.6, 6.0, 4.5, 1.10],
  [-5.2, -67.6, 3.4, 7.1, 6.0, 4.3, 1.17, -0.16], [2.8, -68.3, 3.1, 6.0, 6.4, 4.6, 1.02],
  [9.4, -65.6, 3.16, 5.9, 5.46, 4.9, 1.08, -0.07], [15.8, -65.6, 3.35, 5.1, 5.46, 4.75, 1.3],
  [22.9, -64.4, 3.45, 6.5, 5.9, 4.35, 1.18, -0.12], [31.0, -63.6, 3.65, 7.0, 5.3, 4.82, 1.10],
  [38.9, -65.1, 3.74, 6.0, 5.75, 4.9, 1.1, 0.17], [46.0, -64.3, 3.95, 5.1, 5.3, 4.4, 0.92],
  // Broad roofs and a low ridge close the silhouette.
  [-16.4, -79.0, 3.55, 9.9, 6.75, 4.7, 1.1], [-4.3, -76.6, 4.15, 10.8, 7.4, 4.65, 1.21, -0.10],
  [6.7, -78.9, 4.3, 8.9, 6.65, 4.58, 1.13], [18.2, -74.9, 4.55, 10.1, 5.95, 4.8, 0.91, -0.08],
  [27.0, -74.4, 4.65, 6.1, 6.4, 4.4, 0.91], [35.7, -76.0, 4.9, 9.2, 6.8, 4.65, 1.02, 0.07],
  [45.9, -73.4, 5.2, 7.6, 5.2, 4.35, 1.07, -0.17],
];

function dubrovnikOldTown(builder: Builder) {
  const random = seeded(83421);
  const facades = ['#a7a19b', '#b4aa9f', '#aba39b', '#c0b6ab', '#9b9894', '#b2a298'];
  const tiles = ['#996254', '#855950', '#9e6b5d', '#8e5a50', '#a06d5c'];
  DUBROVNIK_HOUSES.forEach(([x, z, grade, width, depth, height, pitch, yaw = 0], index) => {
    const facade = facades[(index * 7) % facades.length];
    const trim = shade(facade, 1.16);
    const roofColor = index === 22 || index === 23 ? '#6b6264' : tiles[(index * 3) % tiles.length];
    const add = at(builder, { x, z, elevation: grade, yaw });
    add('masonry', 0, -grade * 0.54, 0, [width + 0.14, grade * 1.13, depth + 0.15], shade(facade, 0.82));
    add('masonry', 0, height / 2, 0, [width, height, depth], facade);
    add('plaster', 0, height - 0.075, 0, [width + 0.14, 0.098, depth + 0.13], shade(facade, 0.92));
    const turned = index % 5 === 2 || index === 6;
    const roofAdd = turned ? at(builder, { x, z, elevation: grade, yaw: yaw + Math.PI / 2 }) : add;
    const roofW = turned ? depth : width;
    const roofD = turned ? width : depth;
    const gabled = turned || index % 4 === 0;
    roof(roofAdd, height + 0.04, roofW + 0.20, roofD + 0.30, pitch, gabled ? 'gable' : 'hip', roofColor, false);
    if (gabled) for (const side of [-1, 1]) {
      roofAdd('plasterGable', side * (roofW * 0.5 + 0.111), height + 0.04, 0, [0.042, pitch * 0.94, roofD + 0.16], facade);
    }
    if (index % 4 !== 0) {
      const chimneyX = width * (0.14 + random() * 0.25);
      const chimneyZ = -depth * 0.18;
      const chimneyY = height + pitch * 0.80;
      add('masonry', chimneyX, chimneyY, chimneyZ, [0.39, 1.02, 0.45], shade(facade, 0.94));
      add('plaster', chimneyX, chimneyY + 0.54, chimneyZ, [0.51, 0.08, 0.54], trim);
    }

    const fronts = [
      { dx: 0, dz: depth / 2, facing: 0, length: width, rear: false },
      { dx: width / 2, dz: 0, facing: Math.PI / 2, length: depth, rear: true },
      { dx: 0, dz: -depth / 2, facing: Math.PI, length: width, rear: true },
      { dx: -width / 2, dz: 0, facing: -Math.PI / 2, length: depth, rear: true },
    ];
    for (const { dx, dz, facing, length, rear } of fronts) {
      const face = at(builder, { x: x + dx * Math.cos(yaw) + dz * Math.sin(yaw),
        z: z - dx * Math.sin(yaw) + dz * Math.cos(yaw), elevation: grade, yaw: yaw + facing });
      for (const edge of [-1, 1]) {
        const courses = Math.ceil(height / 0.32);
        for (let course = 0; course < courses; course++) {
          const corner = course % 2 ? 0.29 : 0.19;
          const y = (course + 0.50) * height / courses;
          face('masonry', edge * (length * 0.50 - corner * 0.5 - 0.022), y, 0.022,
            [corner, height / courses - 0.016, 0.050], shade(facade, course % 3 ? 1.055 : 1.12));
        }
      }
      const bays = Math.max(1, Math.floor(length / (rear ? 2.9 : 1.62)));
      const floors = height > 4.3 && index % 4 !== 0 ? 2 : 1;
      for (let floor = 0; floor < floors; floor++) for (let bay = 0; bay < bays; bay++) {
        const px = ((bay + 0.5) / bays - 0.5) * length * (rear ? 0.82 : 0.88);
        const py = height - 0.96 - (floors - floor - 1) * 1.57 + random() * 0.16;
        const w = (0.38 + random() * 0.22) * (rear ? 0.79 : 1);
        const h = 0.69 + random() * 0.32;
        face('plaster', px, py, 0.024, [w + 0.14, h + 0.12, 0.072], trim);
        const warm = !rear && index % 6 === 3 && bay === 0;
        face(warm ? 'light' : 'glass', px, py, 0.071, [w, h, 0.032], warm ? '#cc9d77' : '#505259');
        face('plaster', px, py - h * 0.53, 0.085, [w + 0.19, 0.075, 0.15], trim);
        if (!rear && index % 3 !== 0) for (const side of [-1, 1]) {
          face('timber', px + side * (w * 0.64 + 0.043), py, 0.073, [w * 0.32, h * 0.98, 0.078], index % 4 === 0 ? '#676e65' : '#675c52');
        }
      }
      if (!rear) {
        face('timber', width * (index % 2 ? 0.095 : -0.14), 0.82, 0.042, [0.76, 1.62, 0.075], '#636059');
        face('masonry', width * (index % 2 ? 0.095 : -0.14), 0.10, 0.12, [0.98, 0.19, 0.25], trim);
      }
    }
  });

  for (const [x, z, grade, height, width] of [[20.4, -70.9, 3.7, 6.8, 1.32], [42.6, -68.9, 4.35, 10.35, 1.78]]) {
    const add = at(builder, { x, z, elevation: grade });
    const paleStone = '#b0aaa1';
    const bell = height - 1.5;
    add('masonry', 0, (bell - grade) * 0.5, 0, [width, grade + bell, width], paleStone);
    add('plaster', 0, bell - 0.08, 0, [width * 1.14, 0.16, width * 1.14], '#c1b8a9');
    for (const a of [-1, 1]) for (const b of [-1, 1]) {
      add('masonry', a * width * 0.39, bell + 0.56, b * width * 0.39, [width * 0.22, 1.15, width * 0.22], paleStone);
    }
    add('plasterArch', 0, bell + 0.06, width * 0.48, [width * 0.64, 1.05, 0.17], paleStone);
    add('plaster', 0, height - 0.23, 0, [width * 1.11, 0.28, width * 1.11], '#bcb1a4');
    add('glazedDome', 0, height - 0.1, 0, [width * 0.89, 1.67, width * 0.89], '#695d57');
    add('spire', 0, height + 0.67, 0, [0.19, 0.55, 0.19], '#777068');
  }
}

function dubrovnikWaterfront(builder: Builder) {
  const { pick } = builder;
  const limestone = '#a6a098';
  const coping = '#bcb3a4';
  const mortar = '#777573';
  const walls = [
    { x: -24.4, z: -53.8, yaw: 0.13, width: 15.6, depth: 13.4, height: 7.3 },
    { x: -12.0, z: -52.2, yaw: 0.04, width: 10.8, depth: 11.2, height: 6.3 },
    { x: 2.2, z: -50.2, yaw: -0.15, width: 16.1, depth: 12.6, height: 4.9 },
    { x: 10.15, z: -45.6, yaw: -0.22, width: 3.8, depth: 5.6, height: 4.2 },
    { x: 20.0, z: -43.7, yaw: -0.28, width: 16.0, depth: 7.9, height: 4.3 },
  ];
  for (const { x, z, yaw, width, depth, height } of walls) {
    const add = at(builder, { x, z, yaw, elevation: -0.9 });
    const face = depth * 0.5;
    add('plaster', 0, height * 0.5, 0, [width, height, depth], mortar);
    add('masonry', 0, 0.86, 0, [width + 0.75, 1.9, depth + 0.75], '#817e79');
    add('plaster', 0, height + 0.06, 0, [width + 0.30, 0.27, depth + 0.32], coping);
    const courses = Math.ceil(height / (IS_HANDHELD ? 0.34 : 0.26));
    const horizontal = Math.ceil(width / (IS_HANDHELD ? 0.77 : 0.55));
    const lateral = Math.ceil(depth / (IS_HANDHELD ? 0.78 : 0.66));
    for (let row = 0; row < courses; row++) {
      const y = (row + 0.5) / courses * height;
      const rise = height / courses;
      for (const side of [-1, 1]) {
        let from = -width * 0.5;
        for (let j = 0; from < width * 0.5 - 0.04; j++) {
          const span = width / horizontal * (j === 0 && row % 2 ? 0.47 : 0.63 + pick() * 0.71);
          const to = Math.min(width * 0.5, from + span);
          const tint = shade(limestone, 0.77 + pick() * 0.31 - (y < 1.3 ? 0.12 : 0));
          const relief = 0.026 + pick() * 0.030;
          add('masonry', (from + to) / 2, y + (pick() - 0.5) * 0.016, side * (face + relief),
            [to - from - 0.017, rise - 0.022 - pick() * 0.014, 0.084], tint);
          from = to;
        }
        for (let j = 0; j < lateral; j++) {
          const w = depth / lateral;
          const center = (j + 0.5) * w - face + (row % 2 ? w * 0.17 : -w * 0.17);
          add('masonry', side * (width * 0.5 + 0.032), y, center, [0.089, rise - 0.028, w - 0.028], shade(limestone, 0.76 + pick() * 0.31));
        }
      }
    }
    for (const side of [-1, 1]) {
      const n = Math.floor(width / 1.43);
      for (let j = 0; j < n; j++) {
        add('plaster', (j - (n - 1) / 2) * 1.43, height + 0.30, side * (face - 0.10), [0.82, 0.39, 0.57], shade(coping, 0.84 + pick() * 0.30));
      }
    }
    for (let j = 0; j < 5; j++) {
      const wx = (j - 2) * width * 0.175;
      const wy = height * (j % 2 ? 0.69 : 0.52);
      add('masonry', wx, wy, face + 0.098, [0.52, 0.88, 0.13], '#746c64');
      add('plaster', wx, wy + 0.04, face + 0.174, [0.29, 0.60, 0.026], '#44484d');
    }
  }

  dubrovnikOldTown(builder);

  const watchHouse = at(builder, { x: 25.8, z: -27.3, elevation: 0.32, yaw: -0.42 });
  blockHouse(watchHouse, 11.8, 4.9, 7.4, { wall: '#9e9489', trim: coping, roof: '#a05e4d', frame: '#5e564d' }, 'hip', 4, false);
  const breakwater = at(builder, { x: -22.6, z: -43.8, yaw: -0.13, elevation: -0.13 });
  breakwater('plaster', 0, 0.23, 0, [19.2, 0.64, 2.15], '#666468');
  breakwater('plaster', 0, 0.60, 0.16, [19.4, 0.15, 1.70], '#aaa298');
  for (let i = 0; i < 32; i++) {
    const x = -10.9 + i * 0.67;
    breakwater('block', x, 0.13 * pick(), 1 + pick() * 0.60, [0.6 + pick() * 0.50, 0.43, 0.52], shade('#817d78', 0.66 + pick() * 0.45), 0.12 * pick(), pick() * 0.22);
  }
  breakwater('plaster', -8.8, 1.25, 0.20, [0.23, 1.24, 0.24], '#8f5749');
  breakwater('light', -8.8, 1.89, 0.20, [0.20, 0.10, 0.20], '#b88563');
}

function housing(builder: Builder, variant: string, canal: boolean) {
  if (variant === 'hr_dubrovnik') {
    dubrovnikWaterfront(builder);
    return;
  }
  if (variant === 'tn_sidi_bou_said' || variant === 'gr_santorini') {
    mediterraneanTown(builder, variant === 'gr_santorini');
    return;
  }
  if (variant === 'vn_gia_tien' || variant === 'kr_hanok' || variant === 'cn_courtyard') {
    courtyard(builder, variant);
    return;
  }
  const { palette, pick } = builder;
  const china = variant === 'cn_jiangnan';
  const venice = variant === 'it_venice';
  const pastel = variant === 'cu_havana' || variant === 'it_amalfi';
  const lisbon = variant === 'pt_lisbon';
  const night = variant === 'fr_paris' || variant === 'cz_prague';
  const varied = pastel ? ['#bd886b', '#d5b97a', '#88a283', '#c7909c', '#b7bba6'] : ['#bda484', '#cfbfa6', '#c19a89', '#b9aa91'];
  const facade = china ? '#e2ddc8' : '#c8b594';
  const row: Point[] = [];
  for (let i = 0; i < 8; i++) row.push({ x: (i - 3.5) * 6.3, z: (canal ? -30.4 : -23.0) - pick() * 2.4 });
  if (!canal) for (const side of [-1, 1]) {
    for (let i = 0; i < 2; i++) row.push({ x: side * (21.2 + pick() * 1.1), z: -8.8 + i * 7.2, yaw: -side * Math.PI / 2 });
  }
  for (const [i, point] of row.entries()) {
    const width = 4.6 + pick() * 1.55;
    const height = (china ? 4.3 : 5.35) + pick() * (pastel ? 3.2 : 2.45);
    const depth = 4.5 + pick() * 0.98;
    const add = at(builder, point);
    const finish: Finish = {
      wall: tint(china ? facade : varied[i % varied.length], palette.primary, 0.23),
      trim: tint('#d1c4aa', palette.secondary, 0.20),
      roof: tint(china ? '#55534d' : '#975645', palette.shadow, 0.28),
      frame: tint(lisbon ? '#25657d' : china ? '#4e3e30' : '#584232', palette.accent, 0.16),
      window: night ? '#f5c597' : '#6f8182', lit: night,
    };
    const roofKind = variant === 'cu_havana' ? 'flat' : china ? 'asian' : 'hip';
    blockHouse(add, width, height, depth, finish, roofKind, i, true, !china);
    if (venice || pastel || lisbon) {
      const y = height * 0.48;
      const face = depth * 0.5 + 0.34;
      const balW = width * 0.8;
      const railing = shade(finish.frame, 0.55);
      add('block', 0, y, face, [balW, 0.17, 0.85], finish.trim);
      add('timber', 0, y + 0.83, face + 0.42, [balW, 0.08, 0.07], railing);
      for (let n = 0; n <= 13; n++) {
        const x = (n / 13 - 0.5) * balW;
        add('timber', x, y + 0.43, face + 0.41, [0.035, 0.78, 0.065], railing);
      }
      for (const side of [-1, 1]) {
        add('timber', side * balW * 0.495, y + 0.83, face + 0.085, [0.07, 0.08, 0.72], railing);
      }
    }
    if (lisbon) for (let j = 0; j < 14; j++) {
      const x = (j / 13 - 0.5) * width * 0.87;
      add('block', x, height * 0.51 + 0.39, depth * 0.5 + 0.11, [0.08, 0.08, 0.03], finish.frame, 0, Math.PI / 4);
    }
  }
  if (!canal) return;
  const bank = at(builder, { x: 0, z: -27.4 });
  const wall = china ? '#a09c88' : '#b0a288';
  bank('block', 0, -1.48, -7.75, [53.4, 2.98, 14.9], shade(wall, 0.89));
  bank('block', 0, -0.04, 0, [53.4, 1.21, 1.03], shade(wall, 0.77));
  bank('block', 0, 0.62, 0.0, [53.6, 0.24, 1.29], shade(wall, 1.07));
  for (let row = 0; row < 4; row++) for (let i = 0; i < 65; i++) {
    const x = (i - 32) * 0.78 + (row % 2) * 0.39;
    bank('block', x, 0.38 - row * 0.28, 0.53, [0.75, 0.26, 0.055], shade(wall, 0.79 + pick() * 0.29));
  }
  const bridge = at(builder, { x: variant === 'it_venice' ? 12.6 : -12.6, z: -23.44, yaw: variant === 'it_venice' ? -0.27 : 0.42 });
  bridge('arch', 0, 0.0, -1.13, [10.35, 3.62, 2.7], shade(wall, 1.11));
  bridge('arch', 0, 0.0, 1.62, [10.52, 3.72, 0.26], wall);
  for (let k = -10; k <= 10; k++) {
    const f = k / 10;
    const y = 0.45 + (1 - f * f) * 3.14;
    bridge('block', f * 5.18, y + 0.19, 0.27, [0.54, 0.26, 3.05], shade(wall, 1.12));
    for (const side of [-1, 1]) bridge('block', f * 5.18, y + 0.48, side * 1.55, [0.52, 0.55, 0.22], wall);
  }
}

function masonryTower(add: Add, height: number, width: number, wall: string, roofColor: string, pinnacle: 'khmer' | 'pagoda' | 'gothic') {
  const stages = pinnacle === 'khmer' ? 6 : pinnacle === 'pagoda' ? 5 : 4;
  const tiers = pinnacle === 'gothic' ? height * 0.49 : height * 0.67;
  add('block', 0, height * 0.15, 0, [width, height * 0.30, width], wall);
  for (let i = 0; i < stages; i++) {
    const f = i / stages;
    const w = width * (1 - f * (pinnacle === 'gothic' ? 0.24 : 0.76));
    const high = tiers * (0.24 + f) * 0.79;
    add('block', 0, height * 0.22 + high, 0, [w, tiers * 0.22, w], shade(wall, 0.92 + f * 0.17));
    add(pinnacle === 'pagoda' ? 'hip' : 'block', 0, height * 0.26 + high, 0, [w * 1.12, tiers * 0.083, w * 1.12], shade(wall, 0.78));
    if (pinnacle === 'pagoda') continue;
    for (const side of [-1, 1]) {
      add('block', side * w * 0.28, height * 0.25 + high, w * 0.48, [w * 0.12, tiers * 0.21, w * 0.14], shade(wall, 0.89));
    }
  }
  const top = pinnacle === 'gothic' ? width * 0.78 : width * 0.47;
  add(pinnacle === 'gothic' ? 'hip' : 'dome', 0, height * (pinnacle === 'gothic' ? 0.72 : 0.89), 0, [top, height * 0.24, top], roofColor);
  add('spire', 0, height * 0.96, 0, [top * 0.36, height * 0.14, top * 0.36], roofColor);
}

function shrine(builder: Builder, variant: string) {
  if (variant === 'id_bali') {
    const body = tint('#8b8574', builder.palette.primary, 0.22);
    const base = at(builder, { x: 0, z: -23.9 });
    base('block', 0, 0.22, 0, [14.7, 0.44, 6.4], shade(body, 0.81));
    for (let i = 0; i < 4; i++) {
      base('block', 0, 0.12 + i * 0.20, 3.36 - i * 0.38, [9.7 - i * 0.5, 0.23, 0.64], shade(body, 0.87 + i * 0.03));
    }
    for (const side of [-1, 1]) {
      const add = at(builder, { x: side * 3.20, z: -23.9 });
      for (let i = 0; i < 12; i++) {
        const f = i / 11;
        const w = 3.18 * (1 - f * 0.81);
        const x = -side * f * 1.06;
        const y = 0.65 + i * 0.67;
        add('block', x, y, 0, [w, 0.72, 1.91 * (1 - f * 0.55)], shade(body, 0.81 + builder.pick() * 0.30));
        add('block', x, y + 0.32, 0, [w + 0.29, 0.13, 2.11 * (1 - f * 0.51)], shade(body, 0.93 + builder.pick() * 0.28));
        add('block', x + side * w * 0.33, y, 1.01 * (1 - f * 0.50), [w * 0.30, 0.51, 0.16], shade(body, 0.74 + builder.pick() * 0.15));
      }
      add('spire', -side * 1.06, 8.32, 0, [0.62, 1.12, 0.72], shade(body, 0.75));
    }
    return;
  }
  if (variant === 'kh_temple_ruins' || variant === 'mm_bagan') {
    const khmer = variant === 'kh_temple_ruins';
    const body = tint(khmer ? '#827862' : '#996c55', builder.palette.primary, 0.23);
    const top = khmer ? '#74654f' : '#9d7351';
    const finish = { wall: body, trim: shade(body, 1.12), roof: shade(body, 0.8), frame: '#48392f', window: '#37352d' };
    arcade(at(builder, { x: 0, z: -24.0 }), 29.2, 4.8, 4.8, khmer ? 9 : 7, finish);
    for (const [i, x] of [-14.2, -9.9, 0, 9.9, 14.2].entries()) {
      const height = i === 2 ? (khmer ? 12.7 : 13.6) : i === 1 || i === 3 ? 9.63 : 6.31;
      masonryTower(at(builder, { x, z: i === 2 ? -26.7 : -28.5 }), height, i === 2 ? 6.15 : 4.2, body, top, khmer ? 'khmer' : 'pagoda');
    }
    const step = at(builder, { x: 0, z: -19.2 });
    for (let i = 0; i < 6; i++) {
      step('block', 0, 0.12 + 0.20 * i, -i * 0.36, [12.3 - i * 0.25, 0.23, 0.69], shade(body, 0.89 + i * 0.018));
      for (const side of [-1, 1]) step('block', side * 6.39, 0.21 + i * 0.19, -i * 0.36, [0.49, 0.45, 0.63], body);
    }
    return;
  }
  const laos = variant === 'la_baci';
  const thai = variant === 'th_sala';
  const finish: Finish = {
    wall: tint(laos || thai ? '#b1a175' : '#b2a791', builder.palette.primary),
    trim: tint(laos || thai ? '#b5a573' : '#91897b', builder.palette.secondary),
    roof: tint(laos ? '#774c36' : thai ? '#6a5f43' : '#56594f', builder.palette.shadow, 0.24),
    frame: tint(laos || thai ? '#926544' : '#493428', builder.palette.accent, 0.16),
    window: '#4d4e43',
  };
  const add = at(builder, { x: 0, z: -22.5 });
  porchHouse(add, laos ? 15.8 : 13.7, 7.1, laos ? 4.25 : 4.45, finish, true, 4);
  if (laos || thai) {
    roof(add, 6.32, 11.7, 5.8, 1.84, 'asian', shade(finish.roof, 1.12), true);
    roof(add, 7.67, 7.9, 4.23, 1.5, 'asian', shade(finish.roof, 1.15), true);
    add('spire', 0, 8.84, 0.0, [0.47, 1.8, 0.47], '#b99d51');
    for (const side of [-1, 1]) add('spire', side * 3.43, 8.38, 0, [0.23, 0.95, 0.23], '#b9a161');
  }
  if (variant === 'jp_shinto') for (const side of [-1, 1]) {
    const lamp = at(builder, { x: side * 7.4, z: -17.83 });
    lamp('block', 0, 0.18, 0, [0.79, 0.36, 0.72], '#8c8774');
    lamp('column', 0, 0.26, 0, [0.34, 1.05, 0.34], '#9b927f');
    lamp('block', 0, 1.37, 0, [0.64, 0.18, 0.68], '#9d9380');
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) lamp('block', sx * 0.216, 1.60, sz * 0.22, [0.11, 0.39, 0.10], '#8e8674');
    roof(lamp, 1.78, 0.79, 0.76, 0.24, 'hip', '#8b8876', false);
    lamp('tile', 0, 2.06, 0, [0.18, 0.18, 0.18], '#8d8a79');
  }
}

function palace(builder: Builder, variant: string) {
  if (variant === 'ir_persian_garden') {
    courtyard(builder, variant);
    return;
  }
  if (variant === 'vn_hue_imperial') {
    const base = tint('#9f7f60', builder.palette.primary, 0.22);
    const finish: Finish = { wall: base, trim: shade(base, 1.05), roof: '#8a6448', frame: '#803b2f', window: '#393430' };
    arcade(at(builder, { x: 0, z: -25.2 }), 39.8, 4.75, 7.9, 7, finish);
    const add = at(builder, { x: 0, z: -25.0 });
    add('block', 0, 4.75, 0, [41.2, 0.42, 8.8], shade(base, 0.89));
    add('block', 0, 6.17, 0, [16.6, 2.5, 5.1], '#b4a168');
    for (let i = 0; i < 8; i++) {
      const x = (i - 3.5) * 2.17;
      add('timber', x, 6.17, 2.68, [0.27, 2.68, 0.28], '#813e30');
      casement(add, x + 0.65, 6.24, 2.59, 0.70, 1.39, finish);
    }
    roof(add, 7.44, 18.2, 6.78, 1.75, 'asian', '#9d733a', true);
    for (const side of [-1, 1]) {
      add('block', side * 13.43, 5.22, 0.07, [9.8, 0.88, 5.13], '#a7916a');
      const wing = at(builder, { x: side * 13.43, z: -24.93 });
      roof(wing, 5.73, 10.48, 5.93, 1.17, 'asian', '#a27c42', true);
    }
    return;
  }
  const u = variant === 'in_udaipur';
  const fr = variant === 'fr_chateau';
  const germany = variant === 'de_bavaria';
  const scotland = variant === 'sc_highlands';
  const prague = variant === 'cz_prague';
  const budapest = variant === 'hu_budapest';
  const stone = tint(u ? '#eadac0' : scotland ? '#9c8b75' : '#d3c9b6', builder.palette.primary, 0.24);
  const roofColor = tint(u ? '#bca379' : fr || germany || prague ? '#4a5560' : '#7b6353', builder.palette.shadow, 0.19);
  const finish = { wall: stone, trim: shade(stone, 1.13), roof: roofColor, frame: '#665648', window: u ? '#617778' : '#6d7773', lit: prague || budapest };
  const z = u ? -31.7 : -26.5;
  const wide = u || fr || budapest ? 37.0 : 25.4;
  const withTowers = fr || germany || prague || budapest;
  arcade(at(builder, { x: 0, z }), wide, 6.12, 5.5, Math.round(wide / 4.0), finish);
  for (let i = 0; i < 3; i++) {
    const x = (i - 1) * wide / 3.03;
    const add = at(builder, { x, z: z - 2.8 });
    blockHouse(add, wide / 3.03 + 0.37, (i === 1 ? 9.2 : 7.13), 4.9 + (i % 2) * 0.57, finish, u || budapest ? 'flat' : 'hip', i, true);
    if (u || budapest) {
      const w = i === 1 ? 5.0 : 3.19;
      const y = i === 1 ? 9.4 : 7.25;
      add('tile', 0, y + 0.43, 0, [w, 0.88, w], stone);
      add('dome', 0, y + 0.89, 0, [w * 1.08, w * (budapest ? 1.45 : 0.91), w * 1.08], budapest ? '#a66454' : '#e1caa5');
      add('spire', 0, y + 0.9 + w * (budapest ? 0.70 : 0.44), 0, [0.42, 1.07, 0.42], budapest ? '#875444' : '#b79a5e');
    }
  }
  for (const side of [-1, 1]) {
    const x = side * wide * 0.51;
    const add = at(builder, { x, z: z - 0.55 });
    if (withTowers) {
      const height = fr ? 10.9 : germany ? 15.1 : 11.6;
      add('tile', 0, height * 0.42, 0, [4.85, height * 0.84, 4.85], stone);
      add('tile', 0, height * 0.83, 0, [5.03, 0.4, 5.03], shade(stone, 1.08));
      add('spire', 0, height * 0.84, 0, [5.18, fr ? 3.77 : 4.85, 5.18], roofColor);
      add('spire', 0, height * 0.84 + (fr ? 3.66 : 4.69), 0, [0.42, 0.74, 0.42], '#a18960');
      casement(add, 0, height * 0.58, 2.47, 0.66, 1.48, finish);
    } else if (scotland) {
      const wall = at(builder, { x: side * 8.4, z: z + 5.7 });
      wall('block', 0, 0.66, 0, [7.6, 1.34, 0.63], shade(stone, 0.76));
      for (let i = 0; i < 6; i++) wall('block', (i - 2.5) * 1.22, 1.62, 0, [0.57, 0.55, 0.66], stone);
    }
  }
}

function villa(builder: Builder, variant: string) {
  const ghana = variant === 'gh_kente';
  const french = variant === 'fr_provence' || variant === 'uk_garden';
  const spanish = variant === 'it_amalfi' || variant === 'mx_hacienda';
  const finish: Finish = {
    wall: tint(ghana ? '#dfd7bd' : french ? '#c0ad8a' : '#d9ccb1', builder.palette.primary, 0.24),
    trim: tint('#d0bfa3', builder.palette.secondary, 0.28),
    roof: tint(ghana ? '#8a473f' : '#985e47', builder.palette.shadow, 0.20),
    frame: tint('#514536', builder.palette.accent, 0.21),
    window: '#53625b',
  };
  const add = at(builder, { x: french ? -11.65 : 0, z: french ? -29.6 : -25.2, yaw: french ? 0.17 : 0 });
  blockHouse(add, ghana ? 15.1 : 16.8, 6.86, 8.34, finish, 'hip', 2, true, true);
  if (ghana || spanish) {
    const loggia = at(builder, { x: 0, z: -20.32 });
    arcade(loggia, spanish ? 13.3 : 7.3, 3.45, 2.75, spanish ? 6 : 3, finish);
  }
  for (const side of [-1, 1]) {
    const px = side * (ghana ? 12.9 : 16.1);
    blockHouse(at(builder, { x: px, z: -28.2, yaw: -side * 0.10 }), 7.35, 4.73, 6.4, finish, 'hip', 4, true, true);
    if (french || spanish) {
      const wall = at(builder, { x: px, z: -18.68 - builder.pick() * 0.7 });
      wall('block', 0, 0.49, 0, [7.6, 0.98, 0.56], shade(finish.trim, 0.77));
      wall('block', 0, 0.92, 0, [7.68, 0.18, 0.72], shade(finish.trim, 1.03));
    }
  }
}

function vegasStreetContext(builder: Builder) {
  const street = at(builder);
  street('plaster', 25.8, -0.033, -61.65, [13.8, 0.032, 27.0], '#5c6065');
  street('plaster', 33.83, 0.02, -43.7, [2.19, 0.135, 65.0], '#969599');
  street('plaster', 32.86, 0.041, -43.7, [0.22, 0.155, 65.0], '#aca9a8');
  street('plaster', 12.25, -0.026, -36.1, [16.1, 0.03, 12.9], '#626369');
  for (let i = 0; i < 14; i++) {
    const z = -14.8 - i * 4.28;
    street('plaster', 33.85, 0.091, z, [2.07, 0.004, 0.022], '#77777c');
    if (z < -46) street('plaster', 25.63, -0.013, z, [0.12, 0.007, 1.91], '#cbb18a');
  }
  for (let i = 0; i <= 5; i++) street('plaster', 5.4 + i * 2.42, -0.008, -38.70, [0.075, 0.009, 4.66], '#aaa89e');

  // Low roadside buildings, with deeper recesses on the commercial frontage and plain service sides.
  const rows = [
    { x: -15.0, z: -42.3, yaw: -0.03, w: 12.2, d: 8.1, h: 4.9, wall: '#a5a4a0', trim: '#518c84', frontage: 'awning' },
    { x: -1.4, z: -44.7, yaw: 0.01, w: 12.0, d: 8.9, h: 3.7, wall: '#b7aca0', trim: '#85837b', frontage: 'service' },
    { x: 11.6, z: -47.0, yaw: 0, w: 10.8, d: 7.4, h: 4.05, wall: '#a4a198', trim: '#ccc1b2', frontage: 'office' },
    { x: 40.2, z: -28.3, yaw: -Math.PI / 2, w: 8.4, d: 9.1, h: 3.75, wall: '#a39a8b', trim: '#7b837d', frontage: 'office' },
    { x: 39.3, z: -39.5, yaw: -Math.PI / 2, w: 11.85, d: 7.7, h: 4.25, wall: '#ad9f8e', trim: '#6d7874', frontage: 'awning' },
    { x: 42.05, z: -51.05, yaw: -Math.PI / 2, w: 9.25, d: 8.4, h: 3.35, wall: '#b0aaa1', trim: '#8a8a82', frontage: 'service' },
    { x: 39.8, z: -63.1, yaw: -Math.PI / 2, w: 12.5, d: 8.1, h: 4.45, wall: '#7c6d65', trim: '#a39a8d', frontage: 'office' },
  ] as const;
  for (const { x, z, yaw, w, d, h, wall, trim, frontage } of rows) {
    const add = at(builder, { x, z, yaw });
    const front = d * 0.5;
    add('masonry', 0, h / 2, 0, [w, h, d], wall);
    add('plaster', 0, 0.13, 0, [w + 0.10, 0.24, d + 0.10], shade(wall, 0.77));
    add('plaster', 0, h + 0.04, 0, [w + 0.20, 0.14, d + 0.19], shade(wall, 0.78));
    add('masonry', 0, h + 0.29, front - 0.02, [w + 0.02, 0.49, 0.18], wall);
    add('plaster', 0, h + 0.55, front + 0.015, [w + 0.17, 0.092, 0.27], trim);
    for (const side of [-1, 1]) {
      add('masonry', side * (w / 2 - 0.04), h + 0.17, 0, [0.14, 0.30, d], shade(wall, 0.94));
    }
    add('plaster', w * 0.18, h + 0.29, -d * 0.28, [0.93, 0.49, 0.79], '#8f8f8e');
    add('plaster', w * 0.18, h + 0.56, -d * 0.28, [0.97, 0.074, 0.82], '#a29d97');

    if (frontage === 'service') {
      const bay = -w * 0.12;
      add('plaster', bay, 1.51, front + 0.037, [w * 0.46, 2.83, 0.082], '#7d7872');
      for (let i = 0; i < 12; i++) {
        add('plaster', bay, 0.24 + i * 0.229, front + 0.088, [w * 0.45, 0.036, 0.027], '#a19a90');
      }
      add('plaster', w * 0.30, 1.12, front + 0.051, [0.94, 2.04, 0.11], '#838280');
      continue;
    }

    const bays = w >= 10 ? 4 : 3;
    const pane = w * 0.84 / bays;
    const frame = '#8c8a85';
    for (let i = 0; i < bays; i++) {
      const wx = (i - (bays - 1) / 2) * pane;
      const door = i === 1;
      const span = pane * (door ? 0.63 : 0.90);
      const lineY = door ? 1.24 : 1.62;
      const glassH = door ? 2.25 : 1.47;
      add('plaster', wx, lineY, front + 0.042, [span + 0.11, glassH + 0.14, 0.12], '#555651');
      add('glass', wx, lineY, front + 0.108, [span, glassH, 0.035], i % 2 ? '#555f62' : '#6d7575');
      add('plaster', wx, lineY + glassH * 0.28, front + 0.144, [span, 0.039, 0.045], frame);
      if (door) {
        add('plaster', wx + span * 0.33, 1.09, front + 0.166, [0.042, 0.17, 0.069], '#b9b5a9');
        add('plaster', wx, 0.11, front + 0.19, [span + 0.32, 0.18, 0.46], '#9a9996');
      } else {
        add('plaster', wx, lineY, front + 0.14, [0.037, glassH, 0.045], frame);
        add('plaster', wx, lineY - glassH * 0.51, front + 0.129, [span + 0.16, 0.075, 0.13], trim);
      }
    }
    if (frontage === 'awning') {
      const canopy = add('plaster', 0, 2.95, front + 0.43, [w * 0.90, 0.115, 1.08], trim);
      const pitch = new THREE.Euler(0.15, yaw, 0, 'YXZ').reorder('XYZ');
      canopy.rotation = [pitch.x, pitch.y, pitch.z];
      add('plaster', 0, 2.85, front + 0.94, [w * 0.91, 0.19, 0.046], shade(trim, 0.89));
      add('plaster', 0, 3.61, front + 0.065, [w * 0.80, 0.37, 0.065], shade(trim, 1.17));
    }
    for (const side of [-1, 1]) {
      add('plaster', side * w * 0.46, 2.59, front + 0.105, [0.20, 0.19, 0.27], '#9f9d95');
      add('plaster', side * (w / 2 + 0.019), 1.58, -d * 0.19, [0.053, 0.37, 0.45], shade(wall, 0.70));
    }
  }
  for (const [x, z] of [[19.6, -38.1], [34.9, -24.4], [33.7, -56.8]]) {
    const lamp = at(builder, { x, z });
    lamp('plaster', 0, 2.47, 0, [0.14, 4.94, 0.14], '#535456');
    lamp('plaster', 0, 4.89, 0, [0.92, 0.10, 0.11], '#535456');
    for (const side of [-1, 1]) lamp('plaster', side * 0.39, 4.85, 0.075, [0.29, 0.13, 0.27], '#646665');
  }
}

function vegasChapel(builder: Builder) {
  const trim = '#73687d';
  const wall = '#dfd8d3';
  const shingles = '#9b9498';
  const sideWall = '#af9288';
  const base = at(builder, { x: -2.5, z: -25.45 });
  plinth(base, 13.6, 9.6, 0.27, '#a4a0a0');
  base('plaster', 0, 1.95, 0, [13.7, 3.6, 9.6], sideWall);
  roof(base, 3.77, 14.28, 10.22, 2.18, 'gable', shingles, false);
  const rear = at(builder, { x: -2.5, z: -30.28, yaw: Math.PI });
  for (const x of [-5.2, -2.4, 0.4, 3.2]) {
    casement(rear, x, 2.12, 0, 0.52, 1.02, { wall, trim, roof: shingles, frame: trim, window: '#51515b', paintedFrames: true });
  }

  const entry = at(builder, { x: -2.35, z: -21.65 });
  const face = 3.26;
  entry('plaster', 0, 2.03, 0, [8.55, 3.84, face * 2], wall);
  const crossGable = at(builder, { x: -2.35, z: -21.60, yaw: Math.PI / 2 });
  roof(crossGable, 3.99, 6.96, 8.98, 1.93, 'gable', shingles, false);
  const gable = at(builder, { x: -2.35, z: -18.08, yaw: Math.PI / 2 });
  gable('plasterGable', 0, 3.89, 0, [0.13, 2.02, 8.70], wall);
  const gableFace = 3.67;
  const fasciaLength = Math.hypot(4.45, 1.92);
  for (const side of [-1, 1]) {
    entry('plaster', side * 2.19, 4.94, gableFace, [fasciaLength, 0.17, 0.19], trim, 0, -side * Math.atan2(1.92, 4.45));
  }
  entry('plaster', 0, 4.58, gableFace - 0.022, [0.51, 0.77, 0.075], trim);
  for (let i = 0; i < 6; i++) entry('plaster', 0, 4.27 + i * 0.12, gableFace + 0.030, [0.43, 0.033, 0.049], '#d9d4d0');
  entry('plaster', 0, 1.58, face + 0.040, [1.91, 2.96, 0.11], trim);
  entry('plaster', 0, 1.49, face + 0.12, [1.56, 2.67, 0.08], '#dbd8d7');
  for (const y of [0.99, 1.99]) {
    entry('plaster', 0, y, face + 0.173, [1.28, 0.76, 0.026], '#c7c3c3');
    entry('plaster', 0, y, face + 0.195, [1.15, 0.65, 0.026], '#d1cece');
  }
  entry('plaster', 0.57, 1.52, face + 0.22, [0.071, 0.08, 0.075], '#947c4f');
  entry('plaster', 0, 3.13, face + 0.101, [2.08, 0.16, 0.25], trim);
  entry('plaster', 0, 0.115, face + 0.29, [2.41, 0.22, 0.73], '#65616a');
  for (const x of [-2.82, 2.73]) {
    entry('plaster', x, 2.17, face + 0.048, [1.63, 2.05, 0.12], '#aaa2aa');
    for (const side of [-1, 1]) {
      const wx = x + side * 0.37;
      entry('lancet', wx, 1.27, face + 0.085, [0.69, 1.87, 0.105], trim);
      entry('lancetGlass', wx, 1.32, face + 0.194, [0.525, 1.67, 0.055], '#535561');
      for (const y of [1.85, 2.37]) entry('plaster', wx, y, face + 0.259, [0.52, 0.035, 0.042], '#c0b9c0');
    }
    entry('plaster', x, 3.28, face + 0.125, [1.79, 0.099, 0.19], trim);
    entry('plaster', x, 1.11, face + 0.27, [1.08, 0.23, 0.29], '#82778d');
    for (let j = 0; j < 7; j++) {
      entry('plaster', x - 0.43 + j * 0.137, 1.24 + builder.pick() * 0.052, face + 0.255,
        [0.17, 0.14, 0.20], j % 3 ? '#596040' : '#b59cbd');
    }
  }

  const wing = at(builder, { x: 5.16, z: -22.0 });
  wing('plaster', 0, 1.71, 0, [6.39, 3.40, 5.46], '#d4cfcb');
  wing('plaster', 0, 3.36, 0, [6.55, 0.20, 5.62], trim);
  for (let i = 0; i <= 21; i++) {
    wing('plaster', -3.20 + i * 0.305, 3.74, 2.73, [0.092, 0.67, 0.09], '#8b7c95');
  }
  wing('plaster', 0, 3.93, 2.73, [6.52, 0.075, 0.10], trim);
  for (const x of [-1.06, -0.31, 0.44]) {
    wing('lancet', x, 1.22, 2.75, [0.72, 1.56, 0.12], trim);
    wing('lancetGlass', x, 1.27, 2.88, [0.54, 1.39, 0.055], '#5e5e67');
    wing('plaster', x, 1.86, 2.96, [0.54, 0.037, 0.05], '#a29aa6');
  }

  const steeple = at(builder, { x: -3.82, z: -24.65 });
  steeple('plaster', 0, 5.85, 0, [1.55, 1.90, 1.53], '#81788a');
  steeple('plaster', 0, 6.75, 0, [1.68, 0.24, 1.67], '#d9d4d5');
  for (const s of [-1, 1]) for (const d of [-1, 1]) {
    steeple('plaster', s * 0.62, 7.22, d * 0.60, [0.25, 0.87, 0.25], wall);
  }
  steeple('spire', 0, 7.62, 0, [1.48, 3.84, 1.46], '#8b7e92');
  steeple('plaster', 0, 11.70, 0, [0.066, 0.67, 0.067], '#b8b4b8');
  for (let i = 0; i < 8; i++) {
    const angle = i * Math.PI / 4;
    const ray = i % 2 === 0 ? 0.96 : 0.61;
    steeple('plaster', -Math.sin(angle) * ray * 0.47, 12.10 + Math.cos(angle) * ray * 0.47, 0.012,
      [0.031, ray, 0.029], '#c5c0c4', 0, angle);
  }
  steeple('plaster', 0, 12.10, 0.038, [0.28, 0.31, 0.11], '#b9b6b9', 0, Math.PI * 0.25);

  const street = at(builder, { x: 0, z: 0 });
  street('plaster', 25.8, -0.033, -14.2, [13.8, 0.032, 67.9], '#5c6065');
  street('plaster', 17.5, 0.018, -14.2, [3.4, 0.132, 67.9], '#9d9c9e');
  street('plaster', 19.13, 0.051, -14.2, [0.23, 0.19, 67.9], '#b2b0af');
  street('plaster', 0.10, 0.028, -17.15, [30.95, 0.14, 3.8], '#aaa7a6');
  street('plaster', -11.7, 0.027, -23.6, [6.3, 0.145, 11.1], '#958f91');
  for (let i = 0; i < 17; i++) {
    street('plaster', 17.44, 0.085, 18 - i * 4.02, [3.19, 0.005, 0.026], '#7c7b7e');
    if (i % 2 === 0) street('plaster', 25.63, -0.013, 17 - i * 4.08, [0.12, 0.008, 2.00], '#d1b68a');
  }
  for (let i = 0; i < 11; i++) street('plaster', -14.2 + i * 2.85, 0.10, -17.2, [0.025, 0.006, 3.66], '#807e81');

  const nextDoor = at(builder, { x: -17.7, z: -25.4 });
  nextDoor('masonry', 0, 3.34, 0, [6.55, 6.70, 10.14], '#6e615e');
  nextDoor('plaster', 0, 6.77, 0, [6.77, 0.19, 10.35], '#8d817b');
  for (let row = 0; row < 28; row++) {
    const y = (row + 0.5) * 0.226;
    for (let i = 0; i < 12; i++) {
      const x = (i - 5.5 + (row % 2 - 0.5) * 0.43) * 0.52;
      nextDoor('masonry', x, y, 5.086, [0.50, 0.201, 0.053], shade('#6c605d', 0.84 + builder.pick() * 0.34));
    }
  }
  vegasStreetContext(builder);

  const parked = at(builder, { x: -10.9, z: -21.72, yaw: -0.15 });
  parked('plaster', 0, 0.51, 0, [1.94, 0.50, 5.26], '#27272c');
  parked('plaster', 0, 0.78, -0.31, [1.85, 0.25, 4.54], '#36353a');
  parked('glass', 0, 1.04, -0.24, [1.66, 0.45, 2.96], '#333540');
  parked('plaster', 0, 1.31, -0.30, [1.60, 0.16, 2.87], '#333239');
  parked('plaster', 0, 0.42, 2.644, [1.89, 0.075, 0.117], '#9999a0');
  for (const side of [-1, 1]) {
    parked('plaster', side * 0.66, 0.625, 2.641, [0.32, 0.24, 0.044], '#81454d');
    for (const z of [-1.62, 1.55]) {
      parked('tile', side * 0.88, 0.335, z, [0.64, 0.25, 0.64], '#292829', 0, Math.PI / 2);
    }
  }

  const garden = at(builder, { x: 9.2, z: -18.5 });
  garden('plasterArch', -2.58, 0.07, -0.55, [1.91, 2.81, 0.28], '#e1dbda');
  garden('plasterArch', -2.58, 0.07, -1.16, [1.91, 2.81, 0.25], '#cdc8c5');
  for (const x of [-4.14, -1.16, 1.50, 4.46]) {
    garden('plaster', x, 0.55, 1.47, [0.42, 1.13, 0.46], '#e2dbd8');
    for (let k = 0; k < 5; k++) garden('plaster', x, 0.25 + k * 0.17, 1.708, [0.396, 0.019, 0.018], '#bcb6b9');
    garden('plaster', x, 1.14, 1.47, [0.49, 0.115, 0.52], '#ece5df');
  }
  for (const [from, span] of [[-3.91, 2.53], [-0.93, 2.19], [1.73, 2.49]]) {
    for (const y of [0.25, 0.81]) garden('plaster', from + span * 0.5, y, 1.46, [span, 0.049, 0.052], '#3a393c');
    for (let i = 0; i <= 15; i++) garden('plaster', from + i * span / 15, 0.54, 1.46, [0.034, 0.69, 0.042], '#323234');
  }
  garden('plaster', 2.94, 0.62, -0.83, [2.94, 1.21, 1.16], '#383e31');
  for (let i = 0; i < 39; i++) {
    garden('plaster', 1.59 + builder.pick() * 2.72, 0.94 + builder.pick() * 0.26, -0.31 - builder.pick() * 0.98,
      [0.20, 0.18, 0.22], i % 3 ? '#51563f' : '#494e3a', 0.18, 0.24);
  }

  for (const [x, z] of [[17.8, -23.7], [-11.4, -30.9], [18.9, -45.2]]) {
    const pole = at(builder, { x, z });
    pole('timber', 0, 5.25, 0, [0.23, 10.55, 0.23], '#615552');
    for (const y of [8.65, 9.8, 10.24]) {
      pole('timber', 0, y, 0, [2.21, 0.12, 0.13], '#5d504a');
      for (const side of [-1, 1]) pole('plaster', side * 0.91, y + 0.088, 0, [0.13, 0.13, 0.14], '#65646a');
    }
  }
  for (const [start, end] of [[[-11.4, -30.9], [17.8, -23.7]], [[17.8, -23.7], [18.9, -45.2]]]) {
    const cable = (t: number, y: number, offset: number) => new THREE.Vector3(
      THREE.MathUtils.lerp(start[0], end[0], t) + offset,
      y - 2.75 * t * (1 - t), THREE.MathUtils.lerp(start[1], end[1], t));
    for (const y of [8.74, 9.89, 10.33]) for (const offset of [-0.91, 0.91]) {
      for (let i = 0; i < 14; i++) {
        const a = cable(i / 14, y, offset);
        const b = cable((i + 1) / 14, y, offset);
        const d = b.clone().sub(a);
        const m = a.lerp(b, 0.5);
        const segment = at(builder, { x: m.x, z: m.z, elevation: m.y, yaw: -Math.atan2(d.z, d.x) });
        segment('plaster', 0, 0, 0, [d.length() + 0.022, 0.028, 0.024], '#444047', 0, Math.atan2(d.y, Math.hypot(d.x, d.z)));
      }
    }
  }
}

function VegasChapelSign() {
  const { face, panel } = useMemo(() => {
    if (typeof document === 'undefined') return { face: null, panel: null };
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 528;
    const context = canvas.getContext('2d');
    if (!context) return { face: null, panel: null };
    context.fillStyle = '#d1ccd3';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.strokeStyle = '#5e5469';
    context.lineWidth = 11;
    context.beginPath();
    context.ellipse(256, 115, 224, 108, 0, Math.PI, 2 * Math.PI);
    context.lineTo(480, 505);
    context.lineTo(32, 505);
    context.closePath();
    context.stroke();
    context.fillStyle = '#b69b58';
    context.fillRect(39, 383, 434, 114);
    context.fillStyle = '#4f4559';
    context.textAlign = 'center';
    context.font = 'italic bold 31px Georgia';
    context.fillText('Wee Kirk o’ the Heather', 256, 170);
    context.font = 'bold 72px Georgia';
    context.fillText('WEDDING', 256, 264);
    context.fillText('CHAPEL', 256, 351);
    context.font = 'bold 31px Arial';
    context.fillText('MARRIAGE INFORMATION', 256, 425, 395);
    context.fillText('SINCE 1940', 256, 469);
    context.lineWidth = 3.5;
    for (const direction of [-1, 1]) {
      for (let i = 0; i < 5; i++) {
        context.beginPath();
        context.moveTo(256, 108);
        context.quadraticCurveTo(256 + direction * (22 + i * 6), 52 + i * 2, 257 + direction * (11 + i * 11), 47 + i * 9);
        context.stroke();
      }
    }
    const face = new THREE.CanvasTexture(canvas);
    face.colorSpace = THREE.SRGBColorSpace;
    face.anisotropy = 4;
    const shape = new THREE.Shape().moveTo(-1.65, -1.72).lineTo(1.65, -1.72).lineTo(1.65, 0.92)
      .quadraticCurveTo(1.12, 1.73, 0, 1.73).quadraticCurveTo(-1.12, 1.73, -1.65, 0.92).closePath();
    const panel = new THREE.ShapeGeometry(shape, 32);
    const vertices = panel.getAttribute('position');
    const uv = panel.getAttribute('uv');
    for (let i = 0; i < vertices.count; i++) uv.setXY(i, vertices.getX(i) / 3.30 + 0.5, (vertices.getY(i) + 1.72) / 3.45);
    return { face, panel };
  }, []);
  useEffect(() => () => {
    face?.dispose();
    panel?.dispose();
  }, [face, panel]);
  if (!face || !panel) return null;
  return <group name="vegas-roadside-chapel-sign" position={[12.2, 4.58, -19.95]} rotation-y={-0.17}>
    <mesh geometry={panel}>
      <meshStandardMaterial map={face} side={THREE.DoubleSide} roughness={0.84} />
    </mesh>
    <mesh geometry={panel} position-z={-0.105}>
      <meshStandardMaterial color="#777381" side={THREE.DoubleSide} roughness={0.92} />
    </mesh>
    {[-1, 1].map(side => <mesh key={side} position={[side * 0.88, -3.13, -0.10]}>
      <boxGeometry args={[0.14, 2.82, 0.20]} />
      <meshStandardMaterial color="#7d7d80" roughness={0.91} />
    </mesh>)}
  </group>;
}

function chapelOrBarn(builder: Builder, variant: string, barn: boolean) {
  if (variant === 'us_vegas') {
    vegasChapel(builder);
    return;
  }
  const napa = variant === 'us_napa';
  const finish: Finish = {
    wall: tint(napa ? '#855a47' : barn ? '#a35141' : '#e8dfcc', builder.palette.primary, 0.17),
    trim: '#d4cbbb', roof: tint(napa ? '#79594b' : barn ? '#595854' : '#61687a', builder.palette.shadow, 0.18),
    frame: barn ? '#e0ceb1' : '#5c4d47', window: '#627679',
  };
  const x = barn ? -11.78 : 0;
  const z = barn ? -23.73 : -23.83;
  const add = at(builder, { x, z });
  const width = barn ? 11.9 : 8.55;
  const depth = barn ? 10.05 : 8.43;
  const high = barn ? 5.37 : 5.24;
  const front = depth * 0.5;
  plinth(add, width + 0.22, depth + 0.19, 0.34, '#a09985');
  add('block', 0, high * 0.5 + 0.31, 0, [width, high, depth], finish.wall);
  roof(add, high + 0.29, width + 0.67, depth + 0.63, barn ? 3.63 : 2.98, 'gable', finish.roof, true);
  if (barn) {
    for (let i = 0; i < 44; i++) {
      const slot = (i - 21.5) * width / 44;
      for (const side of [-1, 1]) {
        const color = shade(finish.wall, 0.70 + builder.pick() * 0.60);
        add('timber', slot, high * 0.5 + 0.31, side * (front + 0.025), [width / 44 * 0.97, high, 0.055], color);
        const depthSlot = (i - 21.5) * depth / 44;
        add('timber', side * (width * 0.5 + 0.03), high * 0.5 + 0.31, depthSlot, [0.073, high, depth / 44 * 0.965], color);
      }
    }
    add('timber', 0, 2.38, front + 0.087, [4.29, 4.22, 0.129], shade(finish.wall, 0.61));
    for (const side of [-1, 1]) {
      add('timber', side * 1.02, 2.39, front + 0.17, [0.097, 4.43, 0.06], finish.trim, 0, -side * 0.44);
      add('timber', side * 2.18, 2.37, front + 0.18, [0.145, 4.17, 0.08], finish.trim);
    }
    lintel(add, 0, 4.53, front + 0.11, 4.0, 'timber', finish.trim);
    casement(add, -4.2, 2.73, front + 0.078, 1.22, 1.34, finish);
    casement(add, 4.2, 2.73, front + 0.078, 1.22, 1.34, finish);
    return;
  }
  add('timber', 0, 1.96, front + 0.19, [1.56, 3.36, 0.18], '#6c523c');
  add('arch', 0, 0.30, front + 0.26, [2.23, 4.12, 0.22], '#c2b298');
  for (const side of [-1, 1]) {
    casement(add, side * 2.89, 2.98, front + 0.076, 0.91, 2.07, finish);
    add('arch', side * 2.89, 1.81, front + 0.14, [1.29, 2.62, 0.15], '#c2b298');
  }
  add('block', 0, 6.76, 0.38, [2.05, 2.72, 1.92], finish.wall);
  add('glass', 0, 7.16, 1.36, [0.37, 1.15, 0.071], '#514947');
  add('spire', 0, 8.04, 0.35, [2.49, 2.25, 2.41], finish.roof);
  add('timber', 0, 10.54, 0.35, [0.075, 0.58, 0.086], '#d5c1a1');
  add('timber', 0, 10.56, 0.35, [0.44, 0.061, 0.081], '#d5c1a1');
}

function pavilion(builder: Builder, variant: string) {
  if (variant === 'th_sala' || variant === 'la_baci') {
    shrine(builder, variant);
    return;
  }
  if (variant === 'vn_da_lat') {
    const add = at(builder, { x: -11.8, z: -24.6, yaw: 0.37 });
    const w = 10.05, d = 8.8, h = 4.5;
    plinth(add, w + 0.35, d + 0.23, 0.22, '#a3a194');
    add('gable', 0, h + 0.19, 0, [w + 0.18, 2.36, d + 0.19], '#809b98');
    for (const side of [-1, 1]) {
      const z = side * d * 0.5;
      add('glass', 0, h * 0.5 + 0.19, z, [w, h, 0.063], '#a0b6ac');
      add('glass', side * w * 0.5, h * 0.5 + 0.19, 0, [0.068, h, d], '#a0b6ac');
      for (let i = 0; i < 8; i++) {
        add('timber', (i / 7 - 0.5) * w, h * 0.5 + 0.21, z + side * 0.032, [0.087, h, 0.091], '#416458');
        add('timber', side * (w * 0.5 + 0.035), h * 0.5 + 0.21, (i / 7 - 0.5) * d, [0.087, h, 0.091], '#416458');
        add('tile', (i / 7 - 0.5) * w, h + 1.41, z * 0.5, [0.093, 4.98, 0.093], '#4c6e61', -side * 1.08);
      }
    }
    for (const y of [0.22, 2.04, h + 0.21]) {
      add('timber', 0, y, 0, [w + 0.2, 0.105, d + 0.21], '#416458');
    }
    return;
  }
  const polynesia = variant === 'ws_fale' || variant === 'pf_bora_bora' || variant === 'jm_caribbean';
  const finish: Finish = {
    wall: tint('#c5ae89', builder.palette.primary, 0.17), trim: '#a49478',
    roof: tint(polynesia ? '#685c44' : '#7e543c', builder.palette.shadow, 0.21),
    frame: tint('#583f30', builder.palette.accent, 0.16), window: '#7b7a68',
  };
  const center = { x: polynesia ? -11.8 : 0, z: polynesia ? -22.8 : -24.3 };
  const add = at(builder, center);
  const width = polynesia ? 8.7 : 14.5;
  const height = polynesia ? 3.83 : 4.23;
  const depth = polynesia ? 6.65 : 8.1;
  plinth(add, width + 0.2, depth + 0.24, polynesia ? 0.55 : 0.62, finish.trim);
  for (let i = 0; i <= 4; i++) {
    const x = (i / 4 - 0.5) * width * 0.9;
    for (const side of [-1, 1]) {
      add('timber', x, height * 0.5 + 0.55, side * depth * 0.45, [0.31, height, 0.35], finish.frame, 0, (i - 2) * 0.008);
      add('timber', x, height + 0.48, side * depth * 0.45, [0.59, 0.24, 0.55], shade(finish.frame, 0.61));
      add('block', x, 0.63, side * depth * 0.45, [0.57, 0.23, 0.55], finish.trim);
    }
  }
  roof(add, height + 0.57, width + 0.98, depth + 0.94, polynesia ? 2.6 : 2.91, 'hip', finish.roof, true);
  if (polynesia) {
    for (let i = 0; i < 36; i++) {
      const x = (i / 35 - 0.5) * (width + 0.88);
      const y = height + 0.41 + builder.pick() * 0.22;
      add('timber', x, y, (depth + 0.9) * 0.5, [0.097, 0.22 + builder.pick() * 0.20, 0.16], shade(finish.roof, 0.73 + builder.pick() * 0.29), 0, (builder.pick() - 0.5) * 0.42);
    }
  } else roof(add, height + 2.40, width * 0.52, depth * 0.63, 1.63, 'asian', shade(finish.roof, 1.05), true);
}

function eiffel(builder: Builder) {
  const add = at(builder, { x: -12.85, z: -54.1 });
  const metal = '#977755';
  const glow = '#f4b564';
  const levels = [{ y: 0, w: 6.8 }, { y: 7.2, w: 4.38 }, { y: 15.3, w: 2.56 }, { y: 26.4, w: 1.03 }];
  for (let i = 0; i < 3; i++) {
    const a = levels[i], b = levels[i + 1];
    const y = (a.y + b.y) * 0.5;
    const w = (a.w + b.w) * 0.5;
    const rise = b.y - a.y;
    const shift = (a.w - b.w) / rise;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      add('timber', sx * w, y, sz * w, [0.33, rise * 1.16, 0.32], metal, -sz * Math.atan(shift), sx * Math.atan(shift));
      for (let j = 1; j < 7; j++) {
        const f = j / 7;
        const px = THREE.MathUtils.lerp(a.w, b.w, f);
        add('light', sx * px, a.y + rise * f, sz * px + 0.18, [0.09, 0.11, 0.09], glow);
        add('timber', 0, a.y + rise * f, sz * px, [px * 2, 0.085, 0.10], shade(metal, 0.76));
      }
    }
    add('timber', 0, b.y, 0, [b.w * 2.46, 0.34, b.w * 2.46], '#725848');
  }
  add('arch', 0, 0.34, 5.1, [11.5, 6.85, 0.14], shade(metal, 0.82));
  add('spire', 0, 25.90, 0, [1.07, 5.6, 1.07], metal);
  add('light', 0, 30.8, 0, [0.18, 0.32, 0.18], '#fff7d9');
}

function sydney(builder: Builder) {
  const add = at(builder, { x: -10.0, z: -36.6, yaw: -0.30 });
  add('plaster', 0, -0.35, 0, [20.6, 2.0, 10.7], '#9a8268');
  add('plaster', 0, 1.10, -0.9, [18.2, 1.27, 7.6], '#c1a27b');
  for (let step = 0; step < 5; step++) {
    add('plaster', 0, 0.48 + step * 0.23, 4.12 - step * 0.48, [16.9, 0.25, 1.53], '#d9c29f');
  }
  for (const [x, z, run, rise, span] of [[-6.8, 0.4, 6.6, 4.9, 3.6], [-3.4, -0.13, 7.4, 7.3, 4.3], [0.19, -0.36, 7.8, 8.9, 4.7], [3.38, -0.67, 7.17, 7.3, 4.0], [6.75, -1.04, 5.81, 5.66, 3.27], [-4.1, -3.15, 6.4, 6.1, 3.6], [0.12, -3.5, 7.2, 8.2, 4.21], [4.5, -3.8, 7.3, 7.5, 3.8]]) {
    add('sail', x, 1.70, z, [run, rise, span], '#f4e8d1');
    add('plaster', x, 2.12, z, [2.31, 0.89, span * 0.66], '#bbb1a3');
    for (let bay = -3; bay <= 3; bay++) {
      add('glass', x + bay * 0.295, 2.16, z + span * 0.339, [0.27, 0.70, 0.036], '#645546');
      add('light', x + bay * 0.295, 1.84, z + span * 0.352, [0.22, 0.042, 0.032], '#eec98f');
    }
  }
  for (let i = 0; i < 15; i++) {
    add('light', (i - 7) * 1.10, 0.93, 4.71, [0.42, 0.092, 0.075], '#ffd59a');
  }
  const bridge = at(builder, { x: 9.8, z: -61.2, yaw: -0.05 });
  const arch = (x: number) => 6.35 + 11.0 * Math.sqrt(Math.max(0, 1 - (x / 22.0) ** 2));
  const beam = (x1: number, y1: number, x2: number, y2: number, z: number, width: number, color: string) =>
    bridge('plaster', (x1 + x2) / 2, (y1 + y2) / 2, z, [width, Math.hypot(x2 - x1, y2 - y1) + 0.025, width], color, 0, -Math.atan2(x2 - x1, y2 - y1));
  bridge('plaster', 0, 6.06, -1.83, [47.6, 0.53, 4.65], '#697681');
  for (const z of [0, -3.6]) {
    for (let i = 0; i < 28; i++) {
      const x1 = (i - 14) * 1.53;
      const x2 = x1 + 1.53;
      const y1 = arch(x1);
      const y2 = arch(x2);
      beam(x1, y1, x2, y2, z, 0.23, '#89949f');
      beam(x1, y1 - 0.72, x2, y2 - 0.72, z, 0.15, '#6c7a86');
      beam(x1, y1 - 0.72, x2, y2, z, 0.105, '#778691');
      beam(x1, 6.32, x1, y1 - 0.67, z, 0.093, '#7f8990');
      if (z === 0) bridge('light', x1, 6.28, z + 0.24, [0.14, 0.077, 0.065], '#ffcc90');
    }
  }
  for (const side of [-1, 1]) {
    bridge('plaster', side * 22.4, 3.42, -1.76, [2.96, 9.57, 5.1], '#b9a68b');
    bridge('plaster', side * 22.4, 8.31, -1.76, [3.28, 0.33, 5.35], '#ac9980');
  }
}

function skyline(builder: Builder, variant: string) {
  if (variant === 'au_sydney') {
    sydney(builder);
    return;
  }
  if (variant === 'hu_budapest' || variant === 'cz_prague') {
    palace(builder, variant);
    return;
  }
  if (variant === 'fr_paris') {
    eiffel(builder);
    housing(builder, variant, false);
    return;
  }
  const night = ['vn_saigon_rooftop', 'hk_harbour', 'us_nyc_rooftop', 'sg_garden', 'us_vegas'].includes(variant);
  const vietnam = variant === 'vn_saigon_rooftop';
  const newYork = variant === 'us_nyc_rooftop';
  const singapore = variant === 'sg_garden';
  const towers = IS_HANDHELD ? 21 : 31;
  for (let i = 0; i < towers; i++) {
    const front = i < 15;
    const x = (i % 15 - 7) * (front ? 7.84 : 8.32) + builder.pick() * 3.9;
    const z = -(front ? 42 : 61) - builder.pick() * 12.0 - (singapore ? 35 : 0);
    const isIcon = i === 8;
    const h = isIcon ? 34.9 + builder.pick() * 8.2 : (front ? 7.5 : 12.0) + builder.pick() * (front ? 15.5 : 13.0);
    const w = (isIcon ? 5.3 : 4.22) + builder.pick() * 1.83;
    const d = w * (0.75 + builder.pick() * 0.45);
    const tone = tint(shade('#5a7179', 0.54 + builder.pick() * 0.43), builder.palette.shadow, 0.31);
    const add = at(builder, { x, z, yaw: (builder.pick() - 0.5) * 0.14 });
    add('block', 0, h * 0.45, 0, [w, h * 0.90, d], tone);
    add('block', 0, h * 0.935, 0, [w * 0.87, h * 0.11, d * 0.83], shade(tone, 1.25));
    add('block', 0, h * 1.012, 0, [w * 0.41, h * 0.068, d * 0.46], tone);
    if (isIcon) {
      if (vietnam) {
        add('tile', w * 0.68, h * 0.64, 0, [w * 0.95, 0.36, w * 0.95], '#68818a');
        add('tile', w * 0.68, h * 0.646, 0, [w * 0.87, 0.29, w * 0.87], '#a3aaa0');
      }
      if (newYork || variant === 'hk_harbour') {
        add('block', 0, h * 1.09, 0, [w * 0.26, h * 0.10, d * 0.29], shade(tone, 1.32));
        add('spire', 0, h * 1.12, 0, [w * 0.09, 4.7, w * 0.11], '#b2b0a3');
      }
    }
    const levels = Math.ceil(h / (IS_HANDHELD ? 2.53 : 1.96));
    const lines = (night ? 4 : 3);
    for (let level = 1; level < levels; level++) for (let col = 0; col < lines; col++) {
      const fx = (col + 0.5) / lines - 0.5;
      const y = level / levels * h * 0.90;
      const lit = night && builder.pick() > 0.42;
      const window = lit ? (builder.pick() < 0.42 ? '#c6d2c9' : '#e9bd8c') : shade('#637d85', 0.45 + builder.pick() * 0.37);
      for (const side of [-1, 1]) {
        add(lit ? 'light' : 'glass', fx * w * 0.91, y, side * (d * 0.5 + 0.019), [w / lines * 0.73, 0.55, 0.047], window);
        if (front && !IS_HANDHELD) add(lit ? 'light' : 'glass', side * (w * 0.5 + 0.022), y, fx * d * 0.88, [0.046, 0.57, d / lines * 0.68], window);
      }
    }
  }
  if (variant === 'us_vegas') chapelOrBarn(builder, variant, false);
}

const STONE = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.89, normalMap: detailNormal('stone'), roughnessMap: detailRoughness('stone'), normalScale: new THREE.Vector2(0.29, 0.29) });
const TILE_MATERIAL = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.82, normalMap: detailNormal('stone'), normalScale: new THREE.Vector2(0.23, 0.23), side: THREE.DoubleSide });
const CLOTH = fabric('#ffffff', 'velvet');
const PORCELAIN_TILE = painted('#ffffff', 0.78).clone();
PORCELAIN_TILE.side = THREE.DoubleSide;
PORCELAIN_TILE.onBeforeCompile = (shader) => {
  shader.vertexShader = 'varying vec2 vShellUv;\n' + shader.vertexShader
    .replace('#include <uv_vertex>', '#include <uv_vertex>\nvShellUv = uv;');
  shader.fragmentShader = 'varying vec2 vShellUv;\n' + shader.fragmentShader
    .replace('#include <color_fragment>', `#include <color_fragment>
      vec2 repeat = vShellUv * vec2(44.0, 32.0);
      vec2 seam = abs(fract(repeat) - 0.5);
      float visible = 1.0 - clamp(max(fwidth(repeat.x), fwidth(repeat.y)), 0.0, 1.0);
      diffuseColor.rgb *= 1.0 - 0.19 * smoothstep(0.455, 0.5, max(seam.x, seam.y)) * visible;
    `);
};
const PLASTER = new THREE.MeshStandardMaterial({
  roughness: 0.92, normalMap: detailNormal('micro'), normalScale: new THREE.Vector2(0.17, 0.17),
  emissive: '#f4eadd', emissiveIntensity: 0.035,
});
const MASONRY = PLASTER.clone();
MASONRY.onBeforeCompile = (shader) => {
  shader.vertexShader = 'varying vec3 vMasonry;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
    #include <begin_vertex>
    vec4 surfacePoint = vec4(position, 1.0);
    #ifdef USE_INSTANCING
      surfacePoint = instanceMatrix * surfacePoint;
    #endif
    vMasonry = (modelMatrix * surfacePoint).xyz;
  `);
  shader.fragmentShader = /* glsl */ `
    varying vec3 vMasonry;
    float stoneHash(vec3 p) {
      p = fract(p * 0.1031);
      p += dot(p, p.yxz + 33.33);
      return fract((p.x + p.y) * p.z);
    }
    float stoneNoise(vec3 p) {
      vec3 i = floor(p), f = fract(p);
      vec3 w = f * f * (3.0 - 2.0 * f);
      return mix(mix(mix(stoneHash(i), stoneHash(i + vec3(1,0,0)), w.x),
        mix(stoneHash(i + vec3(0,1,0)), stoneHash(i + vec3(1,1,0)), w.x), w.y),
        mix(mix(stoneHash(i + vec3(0,0,1)), stoneHash(i + vec3(1,0,1)), w.x),
        mix(stoneHash(i + vec3(0,1,1)), stoneHash(i + vec3(1,1,1)), w.x), w.y), w.z);
    }
  ` + shader.fragmentShader.replace('#include <color_fragment>', `
    #include <color_fragment>
    float damp = smoothstep(0.42, 0.76, stoneNoise(vMasonry * vec3(1.4, 0.52, 1.7)));
    float grainFade = 1.0 - smoothstep(0.004, 0.034, length(fwidth(vMasonry)));
    float grain = (stoneNoise(vMasonry * 66.0) - 0.5) * grainFade;
    float aggregate = stoneNoise(vMasonry * 13.0);
    diffuseColor.rgb *= 0.82 + aggregate * 0.27 + grain * 0.30 - damp * 0.23;
  `);
};

const SHINGLE_ROOF = new THREE.MeshStandardMaterial({ roughness: 0.94, side: THREE.DoubleSide });
SHINGLE_ROOF.onBeforeCompile = (shader) => {
  shader.vertexShader = 'varying vec2 vShingle;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
    #include <begin_vertex>
    vShingle = position.xz;
  `);
  shader.fragmentShader = 'varying vec2 vShingle;\n' + shader.fragmentShader.replace('#include <color_fragment>', `
    #include <color_fragment>
    vec2 course = vShingle * vec2(42.0, 34.0);
    float row = floor(course.y);
    vec2 tile = vec2(course.x + mod(row, 2.0) * 0.5, course.y);
    float fade = 1.0 - smoothstep(0.12, 1.18, max(fwidth(course.x), fwidth(course.y)));
    float edge = max(1.0 - smoothstep(0.015, 0.15, fract(tile.y)), 1.0 - smoothstep(0.02, 0.09, fract(tile.x)));
    float tone = fract(sin(dot(floor(tile), vec2(87.3, 45.7))) * 41547.39) - 0.5;
    diffuseColor.rgb *= 0.97 + fade * (0.19 * tone - edge * 0.21);
  `);
};
const GLAZE = new THREE.MeshStandardMaterial({ roughness: 0.57, normalMap: detailNormal('micro'), normalScale: new THREE.Vector2(0.21, 0.21) });
const BASIN = new THREE.CylinderGeometry(0.5, 0.43, 1, 32);
function ivySpray() {
  const pick = seeded(12419);
  const positions: number[] = [];
  const indices: number[] = [];
  for (let n = 0; n < 25; n++) {
    const angle = pick() * Math.PI * 2;
    const distance = Math.sqrt(pick()) * 0.76;
    const x = Math.cos(angle) * distance;
    const y = Math.sin(angle) * distance;
    const z = (1 - distance) * 0.31 + pick() * 0.38;
    const leaf = 0.13 + pick() * 0.15;
    const dx = Math.cos(angle) * leaf;
    const dy = Math.sin(angle) * leaf;
    const start = positions.length / 3;
    positions.push(x - dx * 0.6, y - dy * 0.6, z, x - dy * 0.66, y + dx * 0.66, z - 0.055,
      x + dx * 0.28, y + dy * 0.28, z + 0.055, x + dx, y + dy, z - 0.018, x + dy * 0.66, y - dx * 0.66, z - 0.025);
    indices.push(start, start + 1, start + 2, start + 1, start + 3, start + 2,
      start + 3, start + 4, start + 2, start + 4, start, start + 2);
  }
  const mesh = new THREE.BufferGeometry();
  mesh.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  mesh.setIndex(indices);
  mesh.computeVertexNormals();
  return mesh;
}

const IVY = ivySpray();
const IVY_MATERIAL = new THREE.MeshStandardMaterial({ roughness: 0.88, side: THREE.DoubleSide });

const SURFACES: Record<Geometry, [THREE.BufferGeometry, THREE.Material]> = {
  block: [BOX, STONE], masonry: [BOX, MASONRY], timber: [BOX, wood('#ffffff', 0.12)], arch: [ARCH, STONE], hip: [HIP, TILE_MATERIAL],
  gable: [GABLE, TILE_MATERIAL], asian: [ASIAN, TILE_MATERIAL], tile: [TILE, TILE_MATERIAL], column: [COLUMN, STONE],
  spire: [SPIRE, TILE_MATERIAL], dome: [DOME, TILE_MATERIAL], glass: [BOX, WINDOW], light: [BOX, LIT_WINDOW],
  cloth: [CURTAIN, CLOTH], sail: [SAIL, PORCELAIN_TILE],
  plaster: [BOX, PLASTER], plasterArch: [ARCH, PLASTER], plasterGable: [GABLE, PLASTER], lancet: [LANCET, PLASTER], lancetGlass: [LANCET, WINDOW],
  glazedDome: [DOME, GLAZE], basin: [BASIN, PLASTER],
  ivy: [IVY, IVY_MATERIAL],
};

function PalaceFacadeLights({ budapest }: { budapest: boolean }) {
  const targets = useMemo(() => [-1, 1].map(side => {
    const target = new THREE.Object3D();
    target.position.set(side * (budapest ? 8.2 : 6), 4.5, -24.3);
    return target;
  }), [budapest]);
  return <group name="palace-facade-lights">
    {targets.map((target, index) => (
      <group key={index}>
        <primitive object={target} />
        <spotLight target={target} position={[target.position.x, 0.75, -18.4]}
          intensity={budapest ? 345 : 272} color={budapest ? '#ffbc63' : '#ffe5ae'}
          angle={0.74} penumbra={0.62} distance={27} decay={2} />
      </group>
    ))}
  </group>;
}

/** Walkable display remains clear inside the hall's 30 m footprint. The surroundings are solid and orbitable. */
export function PhotoArchitecture({ style, seed, variant, palette }: { style: ArchitectureStyle; seed: number; variant: string; palette: Palette }) {
  const { primary, secondary, accent, shadow } = palette;
  const stonePhoto = usePhSurface('stone', 4);
  const tilePhoto = usePhSurface('tile', 3);
  const woodPhoto = usePhSurface('wood', 3);

  const surfaces = useMemo<Record<Geometry, [THREE.BufferGeometry, THREE.Material]>>(() => {
    const waterfront = variant === 'hr_dubrovnik';
    const roadside = variant === 'us_vegas';
    const stoneMat = STONE.clone();
    if (stonePhoto) {
      stoneMat.map = stonePhoto.map;
      stoneMat.normalMap = stonePhoto.normalMap;
      stoneMat.roughnessMap = stonePhoto.roughnessMap;
    }
    const tileMat = TILE_MATERIAL.clone();
    if (tilePhoto && !waterfront && !roadside) {
      tileMat.map = tilePhoto.map;
      tileMat.normalMap = tilePhoto.normalMap;
      tileMat.roughnessMap = tilePhoto.roughnessMap;
    }
    const timberMat = wood('#ffffff', 0.16).clone();
    if (woodPhoto) {
      timberMat.map = woodPhoto.map;
      timberMat.normalMap = woodPhoto.normalMap;
      timberMat.roughnessMap = woodPhoto.roughnessMap;
    }
    if (waterfront) {
      timberMat.roughness = 0.96;
      timberMat.roughnessMap = null;
    }
    return {
      ...SURFACES,
      block: [BOX, waterfront ? MASONRY : stoneMat],
      timber: [BOX, timberMat],
      arch: [ARCH, stoneMat],
      hip: [HIP, waterfront ? SHINGLE_ROOF : tileMat],
      gable: [GABLE, waterfront || roadside ? SHINGLE_ROOF : tileMat],
      asian: [ASIAN, tileMat],
      tile: [TILE, tileMat],
      column: [COLUMN, stoneMat],
      spire: [SPIRE, tileMat],
      dome: [DOME, tileMat],
    };
  }, [stonePhoto, tilePhoto, woodPhoto, variant]);

  const parts = useMemo(() => {
    const builder: Builder = { parts: {}, pick: seeded(seed), palette: { primary, secondary, accent, shadow } };
    switch (style) {
      case 'ballroom': ballroom(builder, variant); break;
      case 'shrine': shrine(builder, variant); break;
      case 'courtyard': courtyard(builder, variant); break;
      case 'old-town':
        if (variant === 'fr_paris') eiffel(builder);
        housing(builder, variant, false);
        break;
      case 'canal': housing(builder, variant, true); break;
      case 'palace': palace(builder, variant); break;
      case 'villa': villa(builder, variant); break;
      case 'chapel': chapelOrBarn(builder, variant, false); break;
      case 'barn': chapelOrBarn(builder, variant, true); break;
      case 'skyline': skyline(builder, variant); break;
      case 'pavilion': pavilion(builder, variant); break;
      case 'heritage':
        if (variant === 'vn_gia_tien' || variant === 'kr_hanok' || variant === 'ng_yoruba') courtyard(builder, variant);
        else shrine(builder, variant);
        break;
    }
    return builder.parts;
  }, [style, seed, variant, primary, secondary, accent, shadow]);

  // Photo-scanned Poly Haven 3D props tailored to every single one of the 12 architecture styles
  const scannedSets = useMemo(() => {
    const out: Array<{ id: string; items: ScatterItem[]; height: number; handheld?: boolean }> = [];
    if (variant === 'hr_dubrovnik' || variant === 'us_vegas') return out;
    const perimeterSpots: ScatterItem[] = [
      { position: [-15.6, 0, -12], rotationY: 0.4, scale: 1 },
      { position: [15.6, 0, -12], rotationY: -0.4, scale: 1 },
      { position: [-15.6, 0, 0], rotationY: 1.2, scale: 1.05 },
      { position: [15.6, 0, 0], rotationY: -1.2, scale: 1.05 },
      { position: [-15.6, 0, 12], rotationY: 2.1, scale: 0.95 },
      { position: [15.6, 0, 12], rotationY: -2.1, scale: 0.95 },
    ];
    const benchSpots: ScatterItem[] = [
      { position: [-15.8, 0, -6], rotationY: Math.PI / 2, scale: 1 },
      { position: [15.8, 0, -6], rotationY: -Math.PI / 2, scale: 1 },
      { position: [-15.8, 0, 6], rotationY: Math.PI / 2, scale: 1 },
      { position: [15.8, 0, 6], rotationY: -Math.PI / 2, scale: 1 },
    ];
    const lampSpots: ScatterItem[] = [
      { position: [-16.2, 0, -14], rotationY: 0, scale: 1 },
      { position: [16.2, 0, -14], rotationY: Math.PI, scale: 1 },
      { position: [-16.2, 0, -3], rotationY: 0, scale: 1 },
      { position: [16.2, 0, -3], rotationY: Math.PI, scale: 1 },
      { position: [-16.2, 0, 8], rotationY: 0, scale: 1 },
      { position: [16.2, 0, 8], rotationY: Math.PI, scale: 1 },
    ];

    if (style === 'ballroom') {
      out.push({
        id: variant === 'luxury_ballroom' ? 'Chandelier_01' : variant === 'ar_tango' ? 'Chandelier_03' : 'Chandelier_02',
        height: 2.1,
        items: [
          { position: [-6.5, 7.3, -6], rotationY: 0, scale: 1 },
          { position: [6.5, 7.3, -6], rotationY: 0.8, scale: 1 },
          { position: [-6.5, 7.3, 5], rotationY: 1.6, scale: 1 },
          { position: [6.5, 7.3, 5], rotationY: 2.4, scale: 1 },
        ],
      });
      out.push({ id: 'potted_plant_01', height: 1.7, handheld: true, items: perimeterSpots.slice(0, 4) });
      out.push({ id: 'potted_plant_02', height: 1.5, items: perimeterSpots.slice(2, 6) });
    } else if (style === 'shrine' || style === 'heritage' || style === 'courtyard') {
      const eastAsian = ['vn_gia_tien', 'vn_hue_imperial', 'jp_shinto', 'jp_sakura', 'jp_ryokan_autumn', 'kr_hanok', 'cn_courtyard'].includes(variant);
      out.push({
        id: eastAsian ? 'chinese_chandelier' : 'wooden_lantern_01',
        height: 0.95,
        handheld: true,
        items: [
          { position: [-8.5, 3.8, -15.5], rotationY: 0, scale: 1 },
          { position: [8.5, 3.8, -15.5], rotationY: 0.6, scale: 1 },
          { position: [-15.5, 3.6, -6], rotationY: 1.57, scale: 0.95 },
          { position: [15.5, 3.6, -6], rotationY: -1.57, scale: 0.95 },
        ],
      });
      out.push({ id: 'potted_plant_02', height: 1.45, handheld: true, items: perimeterSpots.slice(0, 4) });
      out.push({ id: 'planter_box_01', height: 0.78, items: benchSpots.slice(0, 2) });
      out.push({ id: 'painted_wooden_bench', height: 0.88, items: benchSpots.slice(2, 4) });
    } else if (style === 'old-town' || style === 'canal' || style === 'skyline') {
      out.push({ id: 'street_lamp_01', height: 3.6, handheld: true, items: lampSpots });
      out.push({ id: 'planter_box_01', height: 0.8, handheld: true, items: perimeterSpots });
      out.push({ id: 'painted_wooden_bench', height: 0.88, items: benchSpots });
      out.push({ id: 'potted_plant_04', height: 1.2, items: perimeterSpots.slice(0, 4) });
    } else if (style === 'palace' || style === 'villa' || style === 'chapel') {
      out.push({ id: 'street_lamp_01', height: 3.5, handheld: true, items: lampSpots.slice(0, 4) });
      out.push({ id: 'potted_plant_01', height: 1.75, handheld: true, items: perimeterSpots.slice(0, 4) });
      out.push({ id: 'planter_box_01', height: 0.82, items: perimeterSpots.slice(2, 6) });
      out.push({ id: 'painted_wooden_bench', height: 0.9, items: benchSpots });
    } else {
      // pavilion & barn
      out.push({
        id: style === 'barn' ? 'lantern_chandelier_01' : 'Lantern_01',
        height: style === 'barn' ? 1.25 : 0.75,
        handheld: true,
        items: [
          { position: [-6, 4.4, -14.8], rotationY: 0, scale: 1 },
          { position: [6, 4.4, -14.8], rotationY: 1.1, scale: 1 },
          { position: [-14.8, 4.2, 0], rotationY: 1.57, scale: 1 },
          { position: [14.8, 4.2, 0], rotationY: -1.57, scale: 1 },
        ],
      });
      out.push({ id: 'planter_box_01', height: 0.8, handheld: true, items: perimeterSpots.slice(0, 4) });
      out.push({ id: 'potted_plant_04', height: 1.25, items: perimeterSpots.slice(2, 6) });
      out.push({ id: 'painted_wooden_bench', height: 0.88, items: benchSpots.slice(0, 2) });
    }
    return out;
  }, [style, variant]);

  return (
    <group name={`photo-architecture-${style}`} dispose={null}>
      {variant === 'es_andalusia' && <AndalusiaFountain />}
      {variant === 'us_vegas' && <VegasChapelSign />}
      {(variant === 'cz_prague' || variant === 'hu_budapest') && <PalaceFacadeLights budapest={variant === 'hu_budapest'} />}
      {Object.entries(parts).map(([kind, pieces]) => {
        const [geometry, material] = surfaces[kind as Geometry];
        return <InstancedSet key={kind} geometry={geometry} material={material} items={pieces} castShadow={false} />;
      })}
      {scannedSets.map((s) => (
        <PhScatter
          key={s.id}
          id={s.id}
          items={s.items}
          height={s.height}
          handheld={s.handheld}
          castShadow={!IS_HANDHELD}
          simpleGlass={IS_HANDHELD && variant === 'id_java' && s.id === 'Lantern_01'}
        />
      ))}
    </group>
  );
}

