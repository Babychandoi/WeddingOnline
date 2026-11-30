'use client';

import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type { WeddingWardrobePerson } from '@dco/shared';
import * as THREE from 'three';
import { detailNormal } from './pbr';

const WEDDING_GARMENT_VERSION = 'studio-12';

const SKIRT_CUTS = {
  ball: { hem: 0.56, flare: 1.42, train: 0.30 },
  line: { hem: 0.40, flare: 1.18, train: 0.20 },
  column: { hem: 0.27, flare: 2.05, train: 0.28 },
  mermaid: { hem: 0.43, flare: 4.3, train: 0.26 },
};

const DRAPE: Record<string, readonly [number, number, number]> = {
  '01': [7, 0.008, 0.72], '02': [5, 0.007, 0.86], '03': [6, 0.032, 0.90], '04': [11, 0.015, 0.88],
  '05': [5, 0.014, 1.20], '06': [14, 0.020, 0.72], '07': [14, 0.022, 0.76], '08': [9, 0.016, 1.50],
  '09': [6, 0.008, 0.76], '10': [6, 0.018, 1.15],
};

const FABRIC_NORMAL_SCALE = new THREE.Vector2(0.10, 0.10);
const BAKED_NORMAL_SCALE = new THREE.Vector2(0.85, 0.85);
const garmentTexLoader = new THREE.TextureLoader();
const garmentTexCache = new Map<string, THREE.Texture>();

function loadGarmentTexture(url: string, repeatX = false, linear = false): THREE.Texture {
  const key = `${url}:${repeatX ? 'rep' : 'clamp'}:${linear ? 'lin' : 'srgb'}`;
  const cached = garmentTexCache.get(key);
  if (cached) return cached;
  const tex = garmentTexLoader.load(url);
  tex.colorSpace = linear ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  tex.flipY = true;
  tex.anisotropy = 4;
  tex.wrapS = repeatX ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  garmentTexCache.set(key, tex);
  return tex;
}

interface BoneWeightIndex {
  pelvis: number;
  spine: number;
  spine1: number;
  spine2: number;
  neck: number;
  head: number;
  clavicleL: number;
  clavicleR: number;
  upperArmL: number;
  upperArmR: number;
  forearmL: number;
  forearmR: number;
  handL: number;
  handR: number;
  thighL: number;
  thighR: number;
  calfL: number;
  calfR: number;
  footL: number;
  footR: number;
  frontFlap: number;
  backFlap: number;
}

function resolveBoneMap(skeleton: THREE.Skeleton): BoneWeightIndex {
  const find = (name: string, fallback = 0) => {
    const idx = skeleton.bones.findIndex((b) => b.name === name);
    return idx >= 0 ? idx : fallback;
  };
  const pelvis = find('Bip01_Pelvis', 0);
  const spine2 = find('Bip01_Spine2', pelvis);
  const clavL = find('Bip01_L_Clavicle', spine2);
  const clavR = find('Bip01_R_Clavicle', spine2);
  const armL = find('Bip01_L_UpperArm', clavL);
  const armR = find('Bip01_R_UpperArm', clavR);
  const foreL = find('Bip01_L_Forearm', armL);
  const foreR = find('Bip01_R_Forearm', armR);
  return {
    pelvis,
    spine: find('Bip01_Spine', pelvis),
    spine1: find('Bip01_Spine1', pelvis),
    spine2,
    neck: find('Bip01_Neck', spine2),
    head: find('Bip01_Head', find('Bip01_Neck', spine2)),
    clavicleL: clavL,
    clavicleR: clavR,
    upperArmL: armL,
    upperArmR: armR,
    forearmL: foreL,
    forearmR: foreR,
    handL: find('Bip01_L_Hand', foreL),
    handR: find('Bip01_R_Hand', foreR),
    thighL: find('Bip01_L_Thigh', pelvis),
    thighR: find('Bip01_R_Thigh', pelvis),
    calfL: find('Bip01_L_Calf', find('Bip01_L_Thigh', pelvis)),
    calfR: find('Bip01_R_Calf', find('Bip01_R_Thigh', pelvis)),
    footL: find('Bip01_L_Foot', find('Bip01_L_Calf', pelvis)),
    footR: find('Bip01_R_Foot', find('Bip01_R_Calf', pelvis)),
    frontFlap: find('AoDai_FrontFlap', pelvis),
    backFlap: find('AoDai_BackFlap', pelvis),
  };
}

function pushTop4Weights(skinIndices: number[], skinWeights: number[], pairs: Array<[number, number]>) {
  const cleaned = pairs.filter(([, w]) => w > 1e-4).sort((a, b) => b[1] - a[1]).slice(0, 4);
  while (cleaned.length < 4) cleaned.push([0, 0]);
  const sum = cleaned.reduce((acc, [, w]) => acc + w, 0) || 1;
  skinIndices.push(cleaned[0][0], cleaned[1][0], cleaned[2][0], cleaned[3][0]);
  skinWeights.push(cleaned[0][1] / sum, cleaned[1][1] / sum, cleaned[2][1] / sum, cleaned[3][1] / sum);
}

function pushSkinWeight(
  skinIndices: number[],
  skinWeights: number[],
  wMap: BoneWeightIndex,
  y: number,
  _x: number,
  sideBias: 'both' | 'left' | 'right' | 'ao_front' | 'ao_back' = 'both',
) {
  const pair: Array<[number, number]> = [];
  if (y >= 1.43) {
    const t = THREE.MathUtils.smoothstep(y, 1.43, 1.51);
    pair.push([wMap.neck, t], [wMap.spine2, 1 - t]);
  } else if (y >= 1.24) {
    const t = THREE.MathUtils.smoothstep(y, 1.24, 1.43);
    pair.push([wMap.spine2, t], [wMap.spine1, 1 - t]);
  } else if (y >= 1.07) {
    const t = THREE.MathUtils.smoothstep(y, 1.07, 1.24);
    pair.push([wMap.spine1, t], [wMap.spine, 1 - t]);
  } else if (y >= 0.94) {
    const t = THREE.MathUtils.smoothstep(y, 0.94, 1.07);
    pair.push([wMap.spine, t], [wMap.pelvis, 1 - t]);
  } else if (sideBias === 'ao_front' || sideBias === 'ao_back') {
    const flapBone = sideBias === 'ao_front' ? wMap.frontFlap : wMap.backFlap;
    const tFlap = 1 - THREE.MathUtils.smoothstep(y, 0.72, 0.94);
    pair.push([wMap.pelvis, 1 - tFlap], [flapBone, tFlap]);
  } else if (sideBias === 'left' || sideBias === 'right') {
    const thigh = sideBias === 'left' ? wMap.thighL : wMap.thighR;
    const calf = sideBias === 'left' ? wMap.calfL : wMap.calfR;
    const foot = sideBias === 'left' ? wMap.footL : wMap.footR;
    if (y >= 0.52) {
      const tPelvis = THREE.MathUtils.smoothstep(y, 0.52, 0.94);
      pair.push([wMap.pelvis, tPelvis], [thigh, 1 - tPelvis]);
    } else if (y >= 0.12) {
      const tThigh = THREE.MathUtils.smoothstep(y, 0.16, 0.52);
      pair.push([thigh, tThigh], [calf, 1 - tThigh]);
    } else {
      const tCalf = THREE.MathUtils.smoothstep(y, 0.02, 0.12);
      pair.push([calf, tCalf * 0.65 + 0.35], [foot, (1 - tCalf) * 0.65]);
    }
  } else {
    const tPelvis = THREE.MathUtils.smoothstep(y, 0.28, 0.94);
    const tLegs = 1 - tPelvis;
    const legMix = THREE.MathUtils.smoothstep(y, 0.05, 0.55);
    const thighShare = tLegs * legMix * 0.5;
    const calfShare = tLegs * (1 - legMix) * 0.5;
    if (calfShare < 0.02) {
      pair.push([wMap.pelvis, tPelvis], [wMap.thighL, tLegs * 0.5], [wMap.thighR, tLegs * 0.5]);
    } else if (tPelvis < 0.02) {
      pair.push([wMap.thighL, thighShare], [wMap.thighR, thighShare], [wMap.calfL, calfShare], [wMap.calfR, calfShare]);
    } else {
      pair.push([wMap.pelvis, tPelvis], [wMap.thighL, thighShare], [wMap.thighR, thighShare], [wMap.calfL, calfShare + calfShare]);
    }
  }
  pushTop4Weights(skinIndices, skinWeights, pair);
}

function sampleFemaleCrossSection(y: number, rxBoost = 0, rzBoost = 0): [number, number, number, number] {
  // Measured directly from Rocketbox idle frame 0 (anim_f.glb) so Áo Dài & bare-shoulder gowns align to 1mm!
  // Tuple: [y, xc, zc, rx, rz]
  const pts: Array<[number, number, number, number, number]> = [
    [1.498, -0.011, -0.048, 0.064, 0.066], // mandarin collar top (clears back of neck cleanly)
    [1.464, -0.012, -0.048, 0.076, 0.072], // collar base (encloses f011_head back-neck corner [-0.080,-0.094])
    [1.425, -0.014, -0.046, 0.132, 0.084], // smooth raglan upper shoulder slope (no overhanging shelf)
    [1.385, -0.014, -0.042, 0.160, 0.096], // raglan shoulder yoke (blends co-planar into sleek deltoid sleeve)
    [1.350, -0.014, -0.030, 0.156, 0.108], // upper chest
    [1.310, -0.015, -0.018, 0.154, 0.118], // high bust
    [1.270, -0.016, -0.010, 0.156, 0.126], // full bust
    [1.195, -0.016, -0.009, 0.135, 0.108], // underbust taper
    [1.120, -0.017, -0.008, 0.125, 0.104], // natural pinched waist
    [1.030, -0.014, -0.010, 0.148, 0.118], // high hip
    [0.930, -0.003, -0.022, 0.172, 0.132], // full hip
  ];
  const clampedY = THREE.MathUtils.clamp(y, pts[pts.length - 1][0], pts[0][0]);
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    if (clampedY <= a[0] && clampedY >= b[0]) {
      const t = (a[0] - clampedY) / (a[0] - b[0]);
      const st = t * t * (3 - 2 * t);
      return [
        THREE.MathUtils.lerp(a[1], b[1], st),
        THREE.MathUtils.lerp(a[2], b[2], st),
        THREE.MathUtils.lerp(a[3], b[3], st) + rxBoost,
        THREE.MathUtils.lerp(a[4], b[4], st) + rzBoost,
      ];
    }
  }
  const last = pts[pts.length - 1];
  return [last[1], last[2], last[3] + rxBoost, last[4] + rzBoost];
}

function sampleMaleCrossSection(y: number): [number, number, number] {
  const pts: Array<[number, number, number, number]> = [
    [1.545, -0.010, 0.068, 0.068],
    [1.505, -0.012, 0.094, 0.084],
    [1.468, -0.016, 0.194, 0.122],
    [1.390, -0.014, 0.206, 0.144],
    [1.310, -0.010, 0.204, 0.152],
    [1.180, -0.006, 0.198, 0.148],
    [1.050, -0.002, 0.200, 0.154],
    [0.885, 0.002, 0.212, 0.166],
  ];
  const clampedY = THREE.MathUtils.clamp(y, pts[pts.length - 1][0], pts[0][0]);
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    if (clampedY <= a[0] && clampedY >= b[0]) {
      const t = (a[0] - clampedY) / (a[0] - b[0]);
      const st = t * t * (3 - 2 * t);
      return [
        THREE.MathUtils.lerp(a[1], b[1], st),
        THREE.MathUtils.lerp(a[2], b[2], st),
        THREE.MathUtils.lerp(a[3], b[3], st),
      ];
    }
  }
  const last = pts[pts.length - 1];
  return [last[1], last[2], last[3]];
}

function smoothstepNum(lo: number, hi: number, v: number): number {
  const t = THREE.MathUtils.clamp((v - lo) / Math.max(1e-6, hi - lo), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Build continuous 1-piece skinned Áo Dài (bodice + flowing front/back tà panels) mapped to left/right halves of garment atlas. */
function buildAoDaiGeometry(look: WeddingWardrobePerson, wMap: BoneWeightIndex, back = false): THREE.BufferGeometry {
  const isMale = look.body === 'm';
  const yTop = isMale ? 1.545 : 1.498;
  const ySplit = isMale ? 0.880 : 0.900;
  const yBot = isMale ? 0.455 : 0.145;
  const [pleats, amplitude] = DRAPE[look.reference];

  // Dense collar (with 3mm rolled inner lip!) & shoulder yoke rows on female Áo Dài so cổ trụ & raglan shoulder look tailored up close!
  const rowYs: number[] = [];
  const rowInset: number[] = [];
  if (isMale) {
    const rows = 44;
    for (let r = 0; r <= rows; r++) {
      rowYs.push(THREE.MathUtils.lerp(yTop, yBot, r / rows));
      rowInset.push(0);
    }
  } else {
    // First 2 rows roll inward 5mm inside the Mandarin collar top rim for real tailored double-layer silk thickness!
    const topProfile: Array<[number, number]> = [
      [1.488, -0.006],
      [1.4985, -0.002],
      [1.497, 0],
      [1.488, 0],
      [1.476, 0],
      [1.464, 0],
      [1.450, 0],
      [1.434, 0],
      [1.416, 0],
      [1.398, 0],
      [1.380, 0],
      [1.360, 0],
    ];
    for (const [ry, ri] of topProfile) {
      rowYs.push(ry);
      rowInset.push(ri);
    }
    const bodyRows = 42;
    for (let r = 1; r <= bodyRows; r++) {
      rowYs.push(THREE.MathUtils.lerp(1.360, yBot, r / bodyRows));
      rowInset.push(0);
    }
  }
  const rows = rowYs.length - 1;
  const cols = 36;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const skinIndices: number[] = [];
  const skinWeights: number[] = [];

  for (let r = 0; r <= rows; r++) {
    const y = rowYs[r];
    const inset = rowInset[r];
    const vNorm = THREE.MathUtils.clamp((yTop - y) / (yTop - yBot), 0, 1);
    const belowSplit = y < ySplit ? THREE.MathUtils.clamp((ySplit - y) / (ySplit - yBot), 0, 1) : 0;

    let xc = 0;
    let zc = 0;
    let rx = 0.18;
    let rz = 0.14;
    if (isMale) {
      [zc, rx, rz] = sampleMaleCrossSection(y);
      rx += belowSplit * 0.018;
      rz += belowSplit * 0.014;
    } else {
      [xc, zc, rx, rz] = sampleFemaleCrossSection(y, belowSplit * 0.026 + inset, belowSplit * 0.016 + inset);
    }

    const slitOpen = belowSplit > 0 ? 0.012 + (isMale ? 0.065 : 0.105) * Math.pow(belowSplit, 0.9) : 0;
    // Soft anatomical superellipse shoulder fullness on female raglan yoke (y=1.34..1.44) so outer shoulder stays rounded into sleeve!
    const yokeRound = !isMale ? smoothstepNum(1.33, 1.39, y) * (1 - smoothstepNum(1.425, 1.468, y)) : 0;
    const superPow = THREE.MathUtils.lerp(1.0, 0.86, yokeRound);

    for (let c = 0; c <= cols; c++) {
      const u = c / cols;
      const baseCenter = back ? Math.PI : 0;
      const halfSpan = Math.PI / 2 - slitOpen;
      const angle = baseCenter + THREE.MathUtils.lerp(-halfSpan, halfSpan, u);
      const rawSin = Math.sin(angle);
      const rawCos = Math.cos(angle);
      const sAng = Math.sign(rawSin) * Math.pow(Math.abs(rawSin), superPow);
      const cAng = Math.sign(rawCos) * Math.pow(Math.abs(rawCos), superPow);

      const fold = belowSplit * amplitude * (Math.cos(angle * pleats + 0.6) + 0.35 * Math.sin(angle * (pleats + 3)));
      const bustBump = !isMale && !back
        ? 0.014 * Math.exp(-Math.pow((y - 1.275) / 0.075, 2)) * Math.max(0, rawCos)
        : 0;

      const x = xc + sAng * (rx + fold * 0.45);
      const fwdMargin = !back ? belowSplit * (isMale ? 0.044 : 0.028) : 0;
      const z = zc + cAng * (rz + fold + bustBump) + fwdMargin;

      positions.push(x, y, z);
      const uTex = (back ? 0.508 : 0.008) + u * 0.484;
      uvs.push(uTex, 1 - vNorm);
      pushSkinWeight(skinIndices, skinWeights, wMap, y, x, back ? 'ao_back' : 'ao_front');

      if (r < rows && c < cols) {
        const a = r * (cols + 1) + c;
        const b = a + cols + 1;
        indices.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  // Match front & back side-seam normals above ySplit (angle = ±π/2) so Mandarin collar & shoulder sides have ZERO shading crease!
  const norm = geo.getAttribute('normal');
  for (let r = 0; r <= rows; r++) {
    if (rowYs[r] < ySplit) continue;
    for (const c of [0, cols]) {
      const vi = r * (cols + 1) + c;
      const nx = norm.getX(vi);
      const ny = norm.getY(vi);
      const nz = norm.getZ(vi);
      const sideSign = back ? (c === 0 ? 1 : -1) : (c === 0 ? -1 : 1);
      const horiz = Math.hypot(nx, nz);
      const len = Math.hypot(horiz, ny) || 1;
      norm.setXYZ(vi, (sideSign * horiz) / len, ny / len, 0);
    }
  }
  norm.needsUpdate = true;
  return geo;
}

/**
 * Welded continuous SkinnedMesh sleeves driven directly by idle t=0 bone positions.
 * Supports opaque silk Áo Dài sleeves, sheer Chantilly lace long sleeves (04, slightly proud over bare skin),
 * and airy blush floral tulle butterfly flutter sleeves (06).
 */
function buildRaglanSleevesGeometry(
  look: WeddingWardrobePerson,
  wMap: BoneWeightIndex,
  inverses: THREE.Matrix4[],
  mode: 'aodai' | 'sheer-lace' | 'flutter' = 'aodai',
): THREE.BufferGeometry {
  const isMale = look.body === 'm';
  const flutter = mode === 'flutter';
  const sheerLace = mode === 'sheer-lace';
  const bonePos = (idx: number) => new THREE.Vector3().setFromMatrixPosition(inverses[idx].clone().invert());

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const skinIndices: number[] = [];
  const skinWeights: number[] = [];
  let vBase = 0;

  const rows = flutter ? 16 : 26;
  const cols = 24;

  for (const side of ['left', 'right'] as const) {
    const isLeft = side === 'left';
    const clavIdx = isLeft ? wMap.clavicleL : wMap.clavicleR;
    const armIdx = isLeft ? wMap.upperArmL : wMap.upperArmR;
    const foreIdx = isLeft ? wMap.forearmL : wMap.forearmR;
    const handIdx = isLeft ? wMap.handL : wMap.handR;

    const pClav = bonePos(clavIdx);
    const pArm = bonePos(armIdx);
    const pFore = bonePos(foreIdx);
    const pHand = bonePos(handIdx);

    const dirX = isLeft ? 1 : -1;
    const femaleAoDai = !isMale && mode === 'aodai';
    let curve: THREE.CatmullRomCurve3;
    if (flutter) {
      const pRoot = pClav.clone().lerp(pArm, 0.48);
      pRoot.y -= 0.008;
      pRoot.z -= 0.004;
      const pDeltoid = pArm.clone();
      pDeltoid.y -= 0.020;
      const pFlutterEnd = pArm.clone().lerp(pFore, 0.48);
      curve = new THREE.CatmullRomCurve3([pRoot, pDeltoid, pArm.clone().lerp(pFore, 0.22), pFlutterEnd]);
    } else if (femaleAoDai) {
      // Strictly descending anatomical raglan sleeve merging co-planar with the sloping shoulder yoke
      // (ZERO shoulder-pad shelf and ZERO backward sausage bulge!)
      const pRoot = pClav.clone().lerp(pArm, 0.44);
      pRoot.y = pArm.y + 0.018;
      pRoot.z = pArm.z + 0.008;

      const pDeltoid = pArm.clone().lerp(pFore, 0.05);
      pDeltoid.x -= dirX * 0.012;
      pDeltoid.z += 0.008;

      const pMidUpper = pArm.clone().lerp(pFore, 0.48);
      const pWrist = pFore.clone().lerp(pHand, 0.94);
      curve = new THREE.CatmullRomCurve3([pRoot, pDeltoid, pMidUpper, pFore, pWrist]);
    } else {
      const pRoot = pClav.clone().lerp(pArm, isMale ? 0.34 : 0.48);
      pRoot.y -= isMale ? 0.032 : 0.026;
      pRoot.z += isMale ? -0.004 : 0.004;

      const pDeltoid = pArm.clone();
      pDeltoid.y -= isMale ? 0.014 : 0.016;
      const pWrist = pFore.clone().lerp(pHand, 0.94);
      curve = new THREE.CatmullRomCurve3([pRoot, pDeltoid, pFore, pWrist]);
    }

    const upSeed = new THREE.Vector3(0, 0, 1);
    let prevT = curve.getTangent(0).normalize();
    let curN = new THREE.Vector3().crossVectors(prevT, upSeed).normalize();
    if (curN.lengthSq() < 1e-4) curN.set(0, 1, 0);
    let curB = new THREE.Vector3().crossVectors(prevT, curN).normalize();

    for (let r = 0; r <= rows; r++) {
      const t = r / rows;
      const center = curve.getPoint(t);
      const tang = curve.getTangent(t).normalize();

      const qStep = new THREE.Quaternion().setFromUnitVectors(prevT, tang);
      curN.applyQuaternion(qStep).normalize();
      curB.crossVectors(tang, curN).normalize();
      prevT = tang;

      let rad: number;
      if (flutter) {
        rad = THREE.MathUtils.lerp(0.046, 0.082, Math.pow(t, 0.80));
      } else if (isMale) {
        rad = t < 0.20
          ? THREE.MathUtils.lerp(0.052, 0.060, t / 0.20)
          : t < 0.58
            ? THREE.MathUtils.lerp(0.060, 0.053, (t - 0.20) / 0.38)
            : THREE.MathUtils.lerp(0.053, 0.044, (t - 0.58) / 0.42);
      } else if (femaleAoDai) {
        // Tapered tailored silk sleeve: slim inside yoke (0.036) -> smooth deltoid (0.042) -> elbow (0.037) -> wrist (0.031)
        rad = t < 0.14
          ? THREE.MathUtils.lerp(0.036, 0.042, t / 0.14)
          : t < 0.56
            ? THREE.MathUtils.lerp(0.042, 0.037, (t - 0.14) / 0.42)
            : THREE.MathUtils.lerp(0.037, 0.031, (t - 0.56) / 0.44);
      } else {
        const boost = sheerLace ? 0.0045 : 0;
        rad = (t < 0.20
          ? THREE.MathUtils.lerp(0.044, 0.044, t / 0.20)
          : t < 0.58
            ? THREE.MathUtils.lerp(0.044, 0.038, (t - 0.20) / 0.38)
            : THREE.MathUtils.lerp(0.038, 0.033, (t - 0.58) / 0.42)) + boost;
      }

      const pairs: Array<[number, number]> = [];
      if (flutter) {
        const wArm = THREE.MathUtils.smoothstep(t, 0.15, 0.65);
        pairs.push([wMap.spine2, (1 - wArm) * 0.45], [clavIdx, (1 - wArm) * 0.55], [armIdx, wArm]);
      } else if (t <= 0.18) {
        const k = THREE.MathUtils.smoothstep(t, 0.0, 0.18);
        pairs.push([wMap.spine2, (1 - k) * 0.48], [clavIdx, (1 - k) * 0.52 + k * 0.28], [armIdx, k * 0.72]);
      } else if (t <= 0.56) {
        const k = THREE.MathUtils.smoothstep(t, 0.24, 0.56);
        const cShare = (1 - THREE.MathUtils.smoothstep(t, 0.18, 0.34)) * 0.28;
        pairs.push([clavIdx, cShare], [armIdx, (1 - cShare) * (1 - k * 0.48)], [foreIdx, (1 - cShare) * (k * 0.48)]);
      } else {
        const k = THREE.MathUtils.smoothstep(t, 0.56, 0.76);
        const hShare = THREE.MathUtils.smoothstep(t, 0.86, 1.0) * 0.14;
        const aShare = (1 - k) * 0.52;
        pairs.push([armIdx, aShare], [foreIdx, Math.max(0, 1 - aShare - hShare)], [handIdx, hShare]);
      }

      const capSquash = !flutter ? THREE.MathUtils.lerp(isMale ? 0.44 : femaleAoDai ? 0.56 : 0.52, 1.0, THREE.MathUtils.smoothstep(t, 0.0, 0.28)) : 1.0;
      const backSquash = femaleAoDai ? THREE.MathUtils.lerp(0.76, 1.0, THREE.MathUtils.smoothstep(t, 0.0, 0.28)) : 1.0;
      // Gently widen underarm lower flare on Áo Dài sleeves near shoulder root so raglan transitions seamlessly into torso wall
      const underarmFlare = mode === 'aodai' ? 1 + (isMale ? 0.14 : 0.16) * (1 - THREE.MathUtils.smoothstep(t, 0.0, 0.24)) : 1.0;

      for (let c = 0; c <= cols; c++) {
        const u = c / cols;
        const ang = u * Math.PI * 2;
        const ripple = flutter ? 0.011 * Math.sin(ang * 8) * Math.pow(t, 0.9) : 0.0018 * Math.sin(ang * 4 + t * 5) * t;
        const rx = rad + ripple;
        const dx = (curN.x * Math.cos(ang) + curB.x * Math.sin(ang)) * rx;
        let dy = (curN.y * Math.cos(ang) + curB.y * Math.sin(ang)) * rx;
        if (dy > 0) dy *= capSquash;
        else dy *= underarmFlare;
        let dz = (curN.z * Math.cos(ang) + curB.z * Math.sin(ang)) * rx;
        if (dz < 0) dz *= backSquash;

        positions.push(center.x + dx, center.y + dy, center.z + dz);
        uvs.push(u, 1 - t);
        pushTop4Weights(skinIndices, skinWeights, pairs);

        if (r < rows && c < cols) {
          const a = vBase + r * (cols + 1) + c;
          const b = a + cols + 1;
          indices.push(a, b, a + 1, a + 1, b, b + 1);
        }
      }
    }
    vBase += (rows + 1) * (cols + 1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  // Raglan shoulder normal-transfer for Áo Dài (female & male): blend upper-sleeve vertex normals smoothly
  // toward the torso raglan slope so the specular intersection seam disappears in 3/4 & 90° profile views!
  if (mode === 'aodai') {
    const norm = geo.getAttribute('normal');
    const perSide = (rows + 1) * (cols + 1);
    const tmpN = new THREE.Vector3();
    const targetN = new THREE.Vector3();
    for (let s = 0; s < 2; s++) {
      const dirX = s === 0 ? 1 : -1;
      for (let r = 0; r <= rows; r++) {
        const t = r / rows;
        if (t > 0.34) break;
        const blend = (1 - THREE.MathUtils.smoothstep(t, 0.02, 0.32)) * (isMale ? 0.72 : 0.80);
        for (let c = 0; c <= cols; c++) {
          const vi = s * perSide + r * (cols + 1) + c;
          tmpN.fromBufferAttribute(norm, vi);
          targetN.set(dirX * 0.82, 0.42, tmpN.z * 0.48).normalize();
          tmpN.lerp(targetN, blend).normalize();
          norm.setXYZ(vi, tmpN.x, tmpN.y, tmpN.z);
        }
      }
    }
    norm.needsUpdate = true;
  }
  return geo;
}

/** 5 sculpted 3D Vietnamese cloth knot buttons (cúc áo dài nam) tracing the traditional right-chest placket. */
function buildMaleAoDaiButtonsGeometry(wMap: BoneWeightIndex): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  const skinIndices: number[] = [];
  const skinWeights: number[] = [];
  let vBase = 0;

  // Traditional diagonal placket path from Mandarin collar base across right chest down side seam: [y, angleRad]
  const buttonSpecs: Array<[number, number]> = [
    [1.506, -0.06],
    [1.462, -0.34],
    [1.412, -0.62],
    [1.346, -0.78],
    [1.276, -0.82],
  ];

  const latSegs = 6;
  const lonSegs = 10;
  for (const [y, ang] of buttonSpecs) {
    const [zc, rx, rz] = sampleMaleCrossSection(y);
    const sinA = Math.sin(ang);
    const cosA = Math.cos(ang);
    const cx = sinA * rx;
    const cz = zc + cosA * rz;
    const nx = sinA / Math.max(0.05, rx);
    const nz = cosA / Math.max(0.05, rz);
    const nLen = Math.hypot(nx, nz) || 1;
    const outX = nx / nLen;
    const outZ = nz / nLen;
    const tanX = outZ;
    const tanZ = -outX;

    const rBtn = 0.0056;
    const hBtn = 0.0042;
    for (let r = 0; r <= latSegs; r++) {
      const phi = (r / latSegs) * (Math.PI * 0.55);
      const ringR = Math.sin(phi) * rBtn;
      const outD = Math.cos(phi) * hBtn + 0.0015;
      for (let c = 0; c <= lonSegs; c++) {
        const theta = (c / lonSegs) * Math.PI * 2;
        const lx = Math.cos(theta) * ringR;
        const ly = Math.sin(theta) * ringR;
        const px = cx + tanX * lx + outX * outD;
        const py = y + ly;
        const pz = cz + tanZ * lx + outZ * outD;
        positions.push(px, py, pz);
        pushSkinWeight(skinIndices, skinWeights, wMap, py, px, 'ao_front');
        if (r < latSegs && c < lonSegs) {
          const a = vBase + r * (lonSegs + 1) + c;
          const b = a + lonSegs + 1;
          indices.push(a, b, a + 1, a + 1, b, b + 1);
        }
      }
    }
    vBase += (latSegs + 1) * (lonSegs + 1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Wide-leg flowing pleated silk Áo Dài trousers (quần lụa ống rộng) gracefully flaring around ankles. */
function buildAoDaiTrousersGeometry(wMap: BoneWeightIndex): THREE.BufferGeometry {
  const yTop = 0.91;
  const yBot = 0.032;
  const rows = 24;
  const cols = 24;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const skinIndices: number[] = [];
  const skinWeights: number[] = [];
  let vertexBase = 0;

  for (const side of ['left', 'right'] as const) {
    const sign = side === 'left' ? 1 : -1;
    for (let r = 0; r <= rows; r++) {
      const t = r / rows;
      const y = THREE.MathUtils.lerp(yTop, yBot, t);
      const cx = sign * THREE.MathUtils.lerp(0.068, 0.065, t);
      const cz = THREE.MathUtils.lerp(-0.016, -0.024, t);
      const lowFlare = THREE.MathUtils.smoothstep(t, 0.36, 1.0);
      const radX = THREE.MathUtils.lerp(0.058, 0.118, lowFlare);
      const radZ = THREE.MathUtils.lerp(0.058, 0.114, lowFlare);
      for (let c = 0; c <= cols; c++) {
        const u = c / cols;
        const ang = u * Math.PI * 2;
        // Soft flowing silk vertical pleats matching authentic Vietnamese quần lụa ống rộng
        const ripple = (0.008 * Math.sin(ang * 10 + t * 1.4) + 0.004 * Math.cos(ang * 5)) * lowFlare;
        const px = cx + Math.sin(ang) * (radX + ripple);
        const pz = cz + Math.cos(ang) * (radZ + ripple);
        positions.push(px, y, pz);
        uvs.push(u, 1 - t);
        pushSkinWeight(skinIndices, skinWeights, wMap, y, px, side);
        if (r < rows && c < cols) {
          const a = vertexBase + r * (cols + 1) + c;
          const b = a + cols + 1;
          indices.push(a, b, a + 1, a + 1, b, b + 1);
        }
      }
    }
    vertexBase += (rows + 1) * (cols + 1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Pointed bridal shoes tucked cleanly under long silk trousers or floor gown hems. */
function buildBridalShoesGeometry(wMap: BoneWeightIndex, floorGown = false): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  const skinIndices: number[] = [];
  const skinWeights: number[] = [];
  let vBase = 0;

  for (const side of ['left', 'right'] as const) {
    const sign = side === 'left' ? 1 : -1;
    const cx = sign * 0.058;
    const rows = 8;
    const cols = 14;
    for (let r = 0; r <= rows; r++) {
      const t = r / rows;
      const y = THREE.MathUtils.lerp(0.056, 0.004, t);
      const scaleW = Math.sin(t * Math.PI * 0.75 + 0.35);
      const rx = 0.035 * scaleW;
      const zFront = THREE.MathUtils.lerp(0.028, floorGown ? 0.066 : 0.098, smoothstepNum(0.2, 0.9, t));
      const zBack = -0.075;
      for (let c = 0; c <= cols; c++) {
        const ang = (c / cols) * Math.PI * 2;
        const px = cx + Math.sin(ang) * rx;
        const cosA = Math.cos(ang);
        const pz = (cosA >= 0 ? cosA * zFront : cosA * Math.abs(zBack)) - 0.02;
        positions.push(px, y, pz);
        pushSkinWeight(skinIndices, skinWeights, wMap, y, px, side);
        if (r < rows && c < cols) {
          const a = vBase + r * (cols + 1) + c;
          const b = a + cols + 1;
          indices.push(a, b, a + 1, a + 1, b, b + 1);
        }
      }
    }
    vBase += (rows + 1) * (cols + 1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Continuous seamless bridal gown with architectural look-matched silhouettes:
 * - 03: Flat-folded satin off-shoulder sweetheart collar (arm-weighted!) + 6 sculptural Mikado box pleats + floor train
 * - 04: Crisp square Chantilly lace neckline + romantic A-line sweep
 * - 05: 100% strapless sculpted sweetheart satin bodice + floor-puddle bias column train
 * - 06: Deep romantic blush floral V-neck + airy A-line tulle
 * - 07: Soft draped cowl-neck spaghetti-strap beach chiffon with crisp vertical pleats
 * - 08: Delicate beaded champagne straps + hourglass mermaid flare & sweep train
 * - 10: Architectural asymmetric one-shoulder ivory satin column + floor sweep train
 */
function buildGownGeometry(look: WeddingWardrobePerson, wMap: BoneWeightIndex): THREE.BufferGeometry {
  const profile = SKIRT_CUTS[look.cut as keyof typeof SKIRT_CUTS] ?? SKIRT_CUTS.line;
  const [pleats, amplitude, fall] = DRAPE[look.reference];
  const ref = look.reference;

  const yWaist = 1.12;
  const yBot = 0.018;
  const rows = 48;
  const halfCols = 36;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const skinIndices: number[] = [];
  const skinWeights: number[] = [];
  let vBase = 0;

  for (const isBack of [false, true]) {
    for (let r = 0; r <= rows; r++) {
      const vNorm = r / rows;
      for (let c = 0; c <= halfCols; c++) {
        const u = c / halfCols;
        const angle = isBack
          ? THREE.MathUtils.lerp(Math.PI / 2, Math.PI * 1.5, u)
          : THREE.MathUtils.lerp(-Math.PI / 2, Math.PI / 2, u);
        const cosA = Math.cos(angle);
        const sinA = Math.sin(angle);

        let yTopAtAngle = 1.355;
        if (ref === '03') {
          // Sweetheart neckline cleanly meeting the sculpted off-shoulder folded satin cuff
          yTopAtAngle = 1.352 - 0.038 * Math.pow(Math.max(0, cosA), 2.4) - 0.025 * Math.max(0, -cosA);
        } else if (ref === '04') {
          // Crisp tailored square Chantilly lace neckline matching 04.webp
          const sq = smoothstepNum(0.45, 0.72, Math.max(0, cosA));
          yTopAtAngle = 1.392 - 0.036 * sq - 0.018 * Math.max(0, -cosA);
        } else if (ref === '05') {
          // 100% strapless sweetheart satin bustier matching 05.webp
          const dip = 0.032 * Math.pow(Math.max(0, cosA), 5.0);
          const cup = 0.016 * Math.exp(-Math.pow((Math.abs(sinA) - 0.42) / 0.24, 2)) * Math.max(0, cosA);
          yTopAtAngle = 1.345 + cup - dip - 0.024 * Math.max(0, -cosA);
        } else if (ref === '06') {
          // Deep romantic blush floral V-neck matching 06.webp
          yTopAtAngle = 1.388 - 0.092 * Math.pow(Math.max(0, cosA), 2.2);
        } else if (ref === '07') {
          // Draped summer chiffon cowl neckline matching 07.webp
          yTopAtAngle = 1.368 - 0.056 * Math.pow(Math.max(0, cosA), 2.0);
        } else if (ref === '08') {
          // Elegant champagne beaded scoop bodice matching 08.webp
          yTopAtAngle = 1.364 - 0.024 * Math.pow(Math.max(0, cosA), 2.2);
        } else if (ref === '10') {
          // Architectural asymmetric one-shoulder neckline sweeping up to bride's right shoulder (sinA < 0)
          yTopAtAngle = 1.330 + 0.095 * THREE.MathUtils.clamp((-sinA + 0.42) * 0.74, 0, 1);
        }

        let y: number;
        let xc: number;
        let zc: number;
        let rx: number;
        let rz: number;

        if (vNorm <= 0.32) {
          const tb = vNorm / 0.32;
          y = THREE.MathUtils.lerp(yTopAtAngle, yWaist, tb);
          [xc, zc, rx, rz] = sampleFemaleCrossSection(y);
          const bustBump = 0.020 * Math.exp(-Math.pow((y - 1.292) / 0.082, 2)) * Math.max(0, cosA);
          // Subtle horizontal draped satin folds across strapless 05 & cowl 07 bust
          const bustDrape = (ref === '05' || ref === '07')
            ? 0.004 * Math.sin(tb * Math.PI * 5.0) * Math.max(0, cosA)
            : 0;
          rz += bustBump + bustDrape;
        } else {
          const ts = (vNorm - 0.32) / 0.68;
          y = THREE.MathUtils.lerp(yWaist, yBot, ts);
          const [xcWaist, zcWaist, rxWaist, rzWaist] = sampleFemaleCrossSection(Math.max(0.93, y));
          // Taper xc back to 0 gracefully below knee so floor train sits centered on the feet
          xc = THREE.MathUtils.lerp(xcWaist, 0, smoothstepNum(0.35, 0.90, ts));
          zc = zcWaist;

          let fold: number;
          if (ref === '03') {
            // Sculptural Mikado satin architectural box pleats radiating smoothly from cinched waist
            const boxWave = Math.cos(angle * pleats);
            const sharpBox = Math.sign(boxWave) * Math.pow(Math.abs(boxWave), 0.75);
            fold = amplitude * Math.pow(ts, fall) * (0.72 * sharpBox + 0.28 * Math.cos(angle * (pleats * 2)));
          } else {
            const drape = Math.sin(angle * (pleats - 2) - ts * 1.1) * 0.26;
            fold =
              amplitude *
              Math.pow(ts, fall) *
              (Math.cos(angle * pleats + drape + ts * 1.4) + 0.32 * Math.sin(angle * (pleats + 4) - ts * 2.2));
          }
          const isMermaid = look.cut === 'mermaid';
          const isColumn = look.cut === 'column';
          const kneePinch = isMermaid
            ? THREE.MathUtils.smoothstep(ts, 0.20, 0.56) * (1 - 0.58 * THREE.MathUtils.smoothstep(ts, 0.62, 1.0))
            : isColumn
              ? THREE.MathUtils.smoothstep(ts, 0.20, 0.62) * 0.48
              : 0;
          const taperRx = THREE.MathUtils.lerp(rxWaist, 0.126, kneePinch);
          const taperRz = THREE.MathUtils.lerp(rzWaist, 0.104, kneePinch);
          const flareStart = isMermaid ? Math.max(0, (ts - 0.48) / 0.52) : isColumn ? Math.max(0, (ts - 0.42) / 0.58) : ts;
          const flare = Math.max(0, profile.hem - 0.160) * Math.pow(flareStart, isMermaid ? 1.80 : profile.flare);

          rx = taperRx + flare + fold;
          rz = taperRz + flare * 0.88 + fold;
        }

        const tsTrain = vNorm > 0.32 ? (vNorm - 0.32) / 0.68 : 0;
        const sweep = 0.85 + 0.15 * Math.sin(angle * 3 + 0.6);
        const train = profile.train * Math.pow(tsTrain, 3.2) * Math.pow(Math.max(0, -cosA), 1.8) * sweep;
        const hemLift = Math.sin(angle * pleats + 1.8) * amplitude * 0.16 * tsTrain * tsTrain;

        const px = xc + sinA * rx;
        const pz = zc + cosA * rz - train;
        const py = y + hemLift;

        positions.push(px, py, pz);
        const uTex = isBack ? 0.508 + (1 - u) * 0.484 : 0.008 + u * 0.484;
        uvs.push(uTex, 1 - vNorm);
        pushSkinWeight(skinIndices, skinWeights, wMap, py, px, 'both');

        if (r < rows && c < halfCols) {
          const a = vBase + r * (halfCols + 1) + c;
          const b = a + halfCols + 1;
          indices.push(a, b, a + 1, a + 1, b, b + 1);
        }
      }
    }
    vBase += (rows + 1) * (halfCols + 1);
  }

  // Architectural FLAT-FOLDED off-shoulder satin bardot cuff for '03' Vương miện ngà (replaces lumpy tube; weighted cleanly to arms + spine2!)
  if (ref === '03') {
    const bRows = 12;
    const bCols = 56;
    for (let r = 0; r <= bRows; r++) {
      const tb = r / bRows; // 0 crisp top folded edge -> 1 clean lower edge tucking into bodice
      // Flat architectural silk fold: sharp crisp top fold + subtle flat outward flare
      const foldOut = Math.sin(Math.pow(tb, 0.72) * Math.PI) * 0.006 + (1 - tb) * 0.004;
      const yBand = THREE.MathUtils.lerp(1.362, 1.288, tb);
      for (let c = 0; c <= bCols; c++) {
        const u = c / bCols;
        const ang = u * Math.PI * 2;
        const cosA = Math.cos(ang);
        const sinA = Math.sin(ang);
        const frontW = Math.max(0, cosA);
        const sideW = Math.abs(sinA);
        // Clean sweetheart V dip at center chest & flat tailored band over outer upper arms
        const dip = -0.040 * Math.pow(frontW, 2.2) - 0.010 * Math.pow(sideW, 2.0);
        const armWrap = 0.048 * Math.pow(sideW, 1.65);
        const px = -0.014 + sinA * (0.158 + armWrap + foldOut);
        const pz = -0.022 + cosA * (0.126 + foldOut * 1.2);
        const py = yBand + dip;
        positions.push(px, py, pz);
        uvs.push(0.25 + sinA * 0.20, 0.94 - tb * 0.05);

        // Smooth arm-aware weighting so off-shoulder cuff tracks upper arm movement cleanly
        const armMix = smoothstepNum(0.52, 0.92, sideW);
        const armBone = sinA >= 0 ? wMap.upperArmL : wMap.upperArmR;
        const clavBone = sinA >= 0 ? wMap.clavicleL : wMap.clavicleR;
        pushTop4Weights(skinIndices, skinWeights, [
          [wMap.spine2, 1 - armMix * 0.68],
          [clavBone, armMix * 0.28],
          [armBone, armMix * 0.40],
        ]);
        if (r < bRows && c < bCols) {
          const a = vBase + r * (bCols + 1) + c;
          const b = a + bCols + 1;
          indices.push(a, b, a + 1, a + 1, b, b + 1);
        }
      }
    }
    vBase += (bRows + 1) * (bCols + 1);
  }

  // Delicate straps for 07 (spaghetti straps) & 08 (thin champagne beaded straps) — 05 is 100% STRAPLESS!
  if (ref === '07' || ref === '08') {
    const strapW = ref === '08' ? 0.013 : 0.0065;
    const segs = 14;
    for (const side of [-1, 1]) {
      const sBase = vBase;
      for (let r = 0; r <= segs; r++) {
        const t = r / segs;
        const archY = Math.sin(t * Math.PI);
        const py = THREE.MathUtils.lerp(1.356, 1.366, t) + archY * 0.072;
        const cx = -0.013 + side * THREE.MathUtils.lerp(0.088, 0.114, archY);
        const pz = THREE.MathUtils.lerp(0.078, -0.106, t);
        for (const edge of [-1, 1]) {
          const px = cx + edge * strapW;
          positions.push(px, py, pz);
          uvs.push(0.25, 0.85 - t * 0.10);
          const clavBone = side > 0 ? wMap.clavicleL : wMap.clavicleR;
          pushTop4Weights(skinIndices, skinWeights, [[wMap.spine2, 1 - archY * 0.45], [clavBone, archY * 0.45]]);
        }
        if (r < segs) {
          const a = sBase + r * 2;
          indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
        }
      }
      vBase += (segs + 1) * 2;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Real sculpted folded satin shoulder bow + two cascading ribbon streamers for Look 10 (Tiệc cưới sang trọng).
 * Replaces spheres with crisp extruded folded silk ribbons curving naturally off her right shoulder.
 */
function buildShoulderBowGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let vBase = 0;

  const addRibbonCurve = (pts: THREE.Vector3[], widthStart: number, widthMid: number, widthEnd: number, segs = 16) => {
    const curve = new THREE.CatmullRomCurve3(pts);
    const cols = 4;
    for (let r = 0; r <= segs; r++) {
      const t = r / segs;
      const p = curve.getPoint(t);
      const tang = curve.getTangent(t).normalize();
      const side = new THREE.Vector3().crossVectors(tang, new THREE.Vector3(0, 0, 1));
      if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
      side.normalize();
      const norm = new THREE.Vector3().crossVectors(side, tang).normalize();
      const hw = t < 0.5
        ? THREE.MathUtils.lerp(widthStart, widthMid, t * 2)
        : THREE.MathUtils.lerp(widthMid, widthEnd, (t - 0.5) * 2);
      for (let c = 0; c <= cols; c++) {
        const u = c / cols;
        const s = (u - 0.5) * 2;
        const arch = (1 - s * s) * 0.0055;
        positions.push(
          p.x + side.x * s * hw + norm.x * arch,
          p.y + side.y * s * hw + norm.y * arch,
          p.z + side.z * s * hw + norm.z * arch,
        );
        uvs.push(u, t);
        if (r < segs && c < cols) {
          const a = vBase + r * (cols + 1) + c;
          const b = a + cols + 1;
          indices.push(a, b, a + 1, a + 1, b, b + 1);
        }
      }
    }
    vBase += (segs + 1) * (cols + 1);
  };

  // Left arched folded silk bow loop
  addRibbonCurve([
    new THREE.Vector3(0, 0, 0.004),
    new THREE.Vector3(-0.032, 0.022, 0.024),
    new THREE.Vector3(-0.056, 0.012, 0.006),
    new THREE.Vector3(-0.034, -0.008, -0.012),
    new THREE.Vector3(0, -0.003, -0.004),
  ], 0.010, 0.024, 0.010, 18);

  // Right arched folded silk bow loop
  addRibbonCurve([
    new THREE.Vector3(0, 0, 0.004),
    new THREE.Vector3(0.030, 0.026, 0.022),
    new THREE.Vector3(0.052, 0.016, 0.002),
    new THREE.Vector3(0.028, -0.006, -0.012),
    new THREE.Vector3(0, -0.003, -0.004),
  ], 0.010, 0.023, 0.010, 18);

  // Center knotted silk wrap band
  addRibbonCurve([
    new THREE.Vector3(-0.008, -0.014, -0.008),
    new THREE.Vector3(0, 0.004, 0.016),
    new THREE.Vector3(0.008, 0.014, -0.008),
  ], 0.012, 0.014, 0.012, 10);

  // Flowing front silk ribbon streamer cascading gently over right upper arm
  addRibbonCurve([
    new THREE.Vector3(-0.006, -0.004, 0.006),
    new THREE.Vector3(-0.024, -0.055, 0.016),
    new THREE.Vector3(-0.038, -0.128, 0.008),
    new THREE.Vector3(-0.044, -0.205, -0.006),
  ], 0.011, 0.020, 0.026, 16);

  // Second trailing silk ribbon streamer draping gracefully down right side/back
  addRibbonCurve([
    new THREE.Vector3(0.006, -0.006, -0.004),
    new THREE.Vector3(-0.010, -0.068, -0.022),
    new THREE.Vector3(-0.022, -0.155, -0.036),
    new THREE.Vector3(-0.028, -0.245, -0.045),
  ], 0.011, 0.022, 0.028, 16);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Razor-smooth analytical 3D SkinnedMesh curved black satin shawl lapels for Tuxedo Grooms (03, 08, 10).
 * Hugs business_male_02's smooth front jacket chest plane seamlessly from collar down to the single button.
 */
function buildTuxedoLapelGeometry(wMap: BoneWeightIndex): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  const skinIndices: number[] = [];
  const skinWeights: number[] = [];
  let vBase = 0;

  // Smooth measured shawl lapel curve tapering seamlessly into shirt collar: [y, innerX, outerX, frontZ]
  const pts: Array<[number, number, number, number]> = [
    [1.498, 0.052, 0.064, 0.066],
    [1.472, 0.046, 0.082, 0.085],
    [1.435, 0.040, 0.092, 0.114],
    [1.385, 0.032, 0.088, 0.130],
    [1.335, 0.020, 0.072, 0.142],
    [1.285, 0.008, 0.046, 0.145],
    [1.240, 0.000, 0.016, 0.145],
  ];

  const rows = 24;
  const cols = 7;
  const sampleRow = (t: number): [number, number, number, number] => {
    const f = t * (pts.length - 1);
    const i = Math.min(pts.length - 2, Math.floor(f));
    const lt = f - i;
    const st = lt * lt * (3 - 2 * lt);
    return [
      THREE.MathUtils.lerp(pts[i][0], pts[i + 1][0], st),
      THREE.MathUtils.lerp(pts[i][1], pts[i + 1][1], st),
      THREE.MathUtils.lerp(pts[i][2], pts[i + 1][2], st),
      THREE.MathUtils.lerp(pts[i][3], pts[i + 1][3], st),
    ];
  };

  for (const side of [-1, 1]) {
    for (let r = 0; r <= rows; r++) {
      const t = r / rows;
      const [y, xIn, xOut, zBase] = sampleRow(t);
      for (let c = 0; c <= cols; c++) {
        const u = c / cols;
        const x = side * THREE.MathUtils.lerp(xIn, xOut, u);
        const roll = Math.sin(u * Math.PI) * 0.0065 - u * u * 0.010;
        const z = zBase + roll;
        positions.push(x, y, z);
        pushSkinWeight(skinIndices, skinWeights, wMap, y, x, 'both');
        if (r < rows && c < cols) {
          const a = vBase + r * (cols + 1) + c;
          const b = a + cols + 1;
          if (side === 1) indices.push(a, b, a + 1, a + 1, b, b + 1);
          else indices.push(a, a + 1, b, a + 1, b + 1, b);
        }
      }
    }
    vBase += (rows + 1) * (cols + 1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Single crisp folded white silk breast pocket square for formal grooms (03, 05, 08). */
function buildPocketSquareGeometry(wMap: BoneWeightIndex): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  const skinIndices: number[] = [];
  const skinWeights: number[] = [];
  const pCols = 6;
  const pRows = 3;
  for (let r = 0; r <= pRows; r++) {
    const tr = r / pRows;
    for (let c = 0; c <= pCols; c++) {
      const tc = c / pCols;
      const x = THREE.MathUtils.lerp(0.068, 0.104, tc);
      const peak = (1 - tr) * (0.007 * Math.sin(tc * Math.PI));
      const y = THREE.MathUtils.lerp(1.365, 1.352, tr) + peak;
      const z = 0.129 - tc * 0.014 + (1 - tr) * 0.0035;
      positions.push(x, y, z);
      pushSkinWeight(skinIndices, skinWeights, wMap, y, x, 'both');
      if (r < pRows && c < pCols) {
        const a = r * (pCols + 1) + c;
        const b = a + pCols + 1;
        indices.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Crisp origami-pinched butterfly silk bow tie (03, 08, 10 tuxedos). */
function buildSculptedBowTieGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  let vBase = 0;

  const cols = 14;
  const rows = 8;
  for (const side of [-1, 1]) {
    for (let r = 0; r <= rows; r++) {
      const v = r / rows;
      const sv = (v - 0.5) * 2;
      for (let c = 0; c <= cols; c++) {
        const u = c / cols;
        const x = side * (0.005 + u * 0.048);
        const halfH = THREE.MathUtils.lerp(0.0065, 0.021, Math.pow(u, 0.65)) * (1 - 0.14 * Math.pow(u, 4));
        const y = sv * halfH;
        const pinch = Math.sin(u * Math.PI) * 0.008 * (1 - sv * sv * 0.45);
        const pleat = Math.cos(sv * Math.PI * 2) * 0.0018 * (1 - u * 0.5);
        const z = pinch + pleat - u * u * 0.006;
        positions.push(x, y, z);
        if (r < rows && c < cols) {
          const a = vBase + r * (cols + 1) + c;
          const b = a + cols + 1;
          if (side === 1) indices.push(a, b, a + 1, a + 1, b, b + 1);
          else indices.push(a, a + 1, b, a + 1, b + 1, b);
        }
      }
    }
    vBase += (rows + 1) * (cols + 1);
  }
  const kRows = 6;
  const kCols = 6;
  for (let r = 0; r <= kRows; r++) {
    const v = r / kRows;
    const sv = (v - 0.5) * 2;
    for (let c = 0; c <= kCols; c++) {
      const u = c / kCols;
      const su = (u - 0.5) * 2;
      const x = su * 0.0085;
      const y = sv * 0.0095;
      const z = 0.0065 + (1 - su * su) * 0.004 + (1 - sv * sv) * 0.002;
      positions.push(x, y, z);
      if (r < kRows && c < kCols) {
        const a = vBase + r * (kCols + 1) + c;
        const b = a + kCols + 1;
        indices.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sculpted traditional Vietnamese Mấn:
 * - Look 01 (!slim): Authentic FULL 360° closed plush crimson silk circular halo (mấn tròn / khăn đóng)
 *   wrapping snugly around the crown & tucked cleanly under the bun at the nape — ZERO flat cut ends!
 * - Look 09 (slim): Padded blush silk headband (mấn bờm) with smoothly tapered closed tips tucked behind ears.
 */
function buildPlushManGeometry(slim = false): THREE.BufferGeometry {
  const segU = slim ? 48 : 64;
  const segV = 22;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segU; i++) {
    const u = i / segU;
    let phi: number;
    let majorR: number;
    let tubeH: number;
    let tubeD: number;

    if (slim) {
      // Closed tapered blush silk padded headband (09)
      phi = THREE.MathUtils.lerp(-Math.PI * 0.56, Math.PI * 0.56, u);
      const tipTaper = Math.pow(Math.max(0, Math.sin(u * Math.PI)), 0.34);
      const crownFull = Math.cos(phi * 0.85);
      majorR = 0.088 + 0.006 * crownFull;
      tubeH = (0.016 + 0.009 * crownFull) * tipTaper;
      tubeD = (0.015 + 0.007 * crownFull) * tipTaper;
    } else {
      // Full 360° closed circular Vietnamese mấn tròn (01): lush stacked silk halo around crown & sides, sleek band tucked under bun at nape!
      phi = u * Math.PI * 2;
      const crownW = (Math.cos(phi) + 1) * 0.5; // 1.0 top crown -> 0.5 sides -> 0.0 nape
      const halo = Math.pow(crownW, 0.72);
      majorR = 0.092 + 0.011 * halo;
      tubeH = 0.013 + 0.020 * halo;
      tubeD = 0.014 + 0.011 * halo;
    }

    const cx = Math.sin(phi) * majorR;
    const cy = Math.cos(phi) * majorR * (slim ? 0.94 : 0.96);

    for (let j = 0; j <= segV; j++) {
      const v = j / segV;
      const theta = v * Math.PI * 2;
      const radial = Math.cos(theta) * tubeH;
      const depth = Math.sin(theta) * tubeD;
      // Subtle concentric folded silk bands matching authentic Vietnamese khăn đóng
      const pleat = (slim ? 0.0012 : 0.0018) * Math.sin(theta * 8) * (slim ? Math.sin(u * Math.PI) : 1);

      positions.push(
        cx + Math.sin(phi) * (radial + pleat),
        cy + Math.cos(phi) * (radial + pleat),
        depth,
      );
      // Sample pure un-embroidered back silk region of garment atlas (u 0.60..0.92, v 0.25..0.72) — zero pale top/gold leaks!
      uvs.push(0.60 + (u % 1) * 0.32, 0.25 + v * 0.47);

      if (i < segU && j < segV) {
        const a = i * (segV + 1) + j;
        const b = a + segV + 1;
        // Outward-facing CCW winding so the plush exterior (not hollow interior!) renders with full PBR sheen!
        indices.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Floor-length cathedral sheer tulle bridal veil matching 03.webp's iconic cascading floor veil. */
function veilDrape() {
  const columns = 36;
  const rows = 28;
  const positions: number[] = [];
  const indices: number[] = [];
  for (let row = 0; row <= rows; row++) {
    const t = row / rows;
    const width = 0.075 + 0.44 * Math.pow(t, 0.72);
    for (let column = 0; column <= columns; column++) {
      const u = (column * 2) / columns - 1;
      const pleat = Math.sin(u * 22 - t * 1.8) * 0.014 * t;
      const drop = t * (1.56 - 0.16 * u * u);
      const backSweep = -0.078 - 0.34 * Math.pow(t, 1.65) - 0.055 * (1 - u * u) + pleat;
      positions.push(u * width, 0.135 - drop + 0.010 * Math.sin(u * 10) * t, backSweep);
      if (row < rows && column < columns) {
        const a = row * (columns + 1) + column;
        const b = a + columns + 1;
        indices.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

const GROOM_KHAN_RINGS = [0.097, 0.0985, 0.0975, 0.0955, 0.0925];

export function usesWeddingBowTie(look: WeddingWardrobePerson): boolean {
  return look.cut === 'suit' && ['03', '08', '10'].includes(look.reference);
}

export function WeddingGarments({
  look,
  person,
  castShadow = true,
}: {
  look: WeddingWardrobePerson;
  person: THREE.Group;
  castShadow?: boolean;
}) {
  const root = useRef<THREE.Group>(null);
  const head = useRef<THREE.Group>(null);
  const bow = useRef<THREE.Group>(null);
  const shoulderAttach = useRef<THREE.Group>(null);
  const isAoDai = look.cut === 'ao-dai';
  const bowTie = usesWeddingBowTie(look);
  const hasPocketSquare = look.cut === 'suit' && ['03', '05', '08'].includes(look.reference);
  const role = look.body === 'f' ? 'bride' : 'groom';

  const skeletonInfo = useMemo(() => {
    const primarySkel = person.userData.primaryBodySkeleton as THREE.Skeleton | undefined;
    const inverses = person.userData.garmentBindInverses as THREE.Matrix4[] | undefined;
    const pelvisBone = person.getObjectByName('Bip01_Pelvis');
    if (!primarySkel || !inverses || primarySkel.bones.length !== inverses.length || !pelvisBone) return null;

    const pelvisIdx = primarySkel.bones.indexOf(pelvisBone as THREE.Bone);
    const frontFlap = new THREE.Bone();
    frontFlap.name = 'AoDai_FrontFlap';
    frontFlap.position.set(0, 0, 0);
    const backFlap = new THREE.Bone();
    backFlap.name = 'AoDai_BackFlap';
    backFlap.position.set(0, 0, 0);
    pelvisBone.add(frontFlap, backFlap);

    const lateralAxis = new THREE.Vector3(1, 0, 0);
    if (pelvisIdx >= 0) {
      const invRot = new THREE.Matrix3().setFromMatrix4(inverses[pelvisIdx]);
      lateralAxis.set(1, 0, 0).applyMatrix3(invRot).normalize();
    }

    const flapInverse = pelvisIdx >= 0 ? inverses[pelvisIdx].clone() : new THREE.Matrix4();
    const customSkeleton = new THREE.Skeleton(
      [...primarySkel.bones, frontFlap, backFlap],
      [...inverses, flapInverse, flapInverse.clone()],
    );
    const wMap = resolveBoneMap(customSkeleton);

    const headRestLocalQuat = new THREE.Quaternion();
    if (wMap.head >= 0 && inverses[wMap.head]) {
      const mHeadRest = inverses[wMap.head].clone().invert();
      const tmpP = new THREE.Vector3();
      const tmpS = new THREE.Vector3();
      mHeadRest.decompose(tmpP, headRestLocalQuat, tmpS);
      headRestLocalQuat.normalize().invert();
    }

    return { customSkeleton, wMap, inverses, frontFlap, backFlap, lateralAxis, headRestLocalQuat };
  }, [person]);

  const parts = useMemo(() => {
    if (!skeletonInfo) return null;
    const { customSkeleton, wMap, inverses } = skeletonInfo;
    const meshes: THREE.SkinnedMesh[] = [];
    const geometries: THREE.BufferGeometry[] = [];
    const materials: THREE.Material[] = [];

    const addSkinned = (geo: THREE.BufferGeometry, mat: THREE.Material, cast = castShadow) => {
      const sm = new THREE.SkinnedMesh(geo, mat);
      sm.bindMode = THREE.AttachedBindMode;
      sm.bind(customSkeleton, new THREE.Matrix4());
      sm.castShadow = cast;
      sm.receiveShadow = true;
      sm.frustumCulled = false;
      geometries.push(geo);
      meshes.push(sm);
    };

    // Groom Suits (03, 04, 05, 06, 07, 08, 10): razor-smooth 3D tuxedo shawl lapels, sculpted origami bow tie & crisp pocket square!
    if (look.cut === 'suit') {
      if (!bowTie && !hasPocketSquare) return null;
      if (bowTie) {
        const lapelGeo = buildTuxedoLapelGeometry(wMap);
        const lapelMat = new THREE.MeshPhysicalMaterial({
          color: '#121217',
          roughness: 0.28,
          metalness: 0.04,
          sheen: 0.55,
          sheenColor: new THREE.Color('#3b3b48'),
          sheenRoughness: 0.36,
          envMapIntensity: 0.60,
          side: THREE.DoubleSide,
        });
        materials.push(lapelMat);
        addSkinned(lapelGeo, lapelMat);
      }

      if (hasPocketSquare) {
        const psGeo = buildPocketSquareGeometry(wMap);
        const psMat = new THREE.MeshPhysicalMaterial({
          color: '#faf8f4',
          roughness: 0.55,
          sheen: 0.35,
          envMapIntensity: 0.45,
          side: THREE.DoubleSide,
        });
        materials.push(psMat);
        addSkinned(psGeo, psMat, false);
      }

      const bowTieGeo = bowTie ? buildSculptedBowTieGeometry() : null;
      if (bowTieGeo) geometries.push(bowTieGeo);

      return {
        meshes,
        geometries,
        materials,
        garmentMap: null as THREE.Texture | null,
        normalMap: null as THREE.Texture | null,
        plushMan: null as THREE.BufferGeometry | null,
        veil: null as THREE.BufferGeometry | null,
        shoulderBow: null as THREE.BufferGeometry | null,
        bowTieGeo,
      };
    }

    // Brides (01..10) & Groom Áo Dài (01, 02, 09)
    const garmentUrl = `/assets/wedding-couple/${look.reference}-${role}-garment.webp?v=${WEDDING_GARMENT_VERSION}`;
    const normalUrl = `/assets/wedding-couple/${look.reference}-${role}-garment-nrm.webp?v=${WEDDING_GARMENT_VERSION}`;
    const garmentMap = loadGarmentTexture(garmentUrl, false, false);
    const normalMap = loadGarmentTexture(normalUrl, false, true);
    const hasCustomRough = look.body === 'f' && (look.reference === '01' || look.reference === '08');
    const roughMap = hasCustomRough
      ? loadGarmentTexture(`/assets/wedding-couple/${look.reference}-bride-garment-rough.webp?v=${WEDDING_GARMENT_VERSION}`, false, true)
      : null;

    const isSatin = look.body === 'f' && (look.reference === '03' || look.reference === '05' || look.reference === '10');
    const isBeaded = look.body === 'f' && look.reference === '08';

    const mainMat = new THREE.MeshPhysicalMaterial({
      color: '#ffffff',
      map: garmentMap,
      normalMap,
      normalScale: BAKED_NORMAL_SCALE,
      roughnessMap: roughMap,
      roughness: hasCustomRough ? 1.0 : isSatin ? 0.50 : 0.84,
      metalness: isBeaded ? 0.14 : look.body === 'f' && look.reference === '01' ? 0.08 : 0.0,
      sheen: isSatin ? 0.52 : 0.24,
      sheenColor: new THREE.Color(isBeaded ? '#ffe8bf' : '#fff9f2'),
      sheenRoughness: isSatin ? 0.52 : 0.76,
      envMapIntensity: isSatin ? 0.54 : isBeaded ? 0.60 : 0.40,
      side: THREE.DoubleSide,
    });
    materials.push(mainMat);

    if (isAoDai) {
      addSkinned(buildAoDaiGeometry(look, wMap, false), mainMat);
      addSkinned(buildAoDaiGeometry(look, wMap, true), mainMat);

      const sleeveUrl = `/assets/wedding-couple/${look.reference}-${role}-sleeve.webp?v=${WEDDING_GARMENT_VERSION}`;
      const sleeveMat = new THREE.MeshPhysicalMaterial({
        color: '#ffffff',
        map: loadGarmentTexture(sleeveUrl, true, false),
        normalMap: detailNormal('fabric'),
        normalScale: FABRIC_NORMAL_SCALE,
        roughness: 0.84,
        metalness: 0.0,
        sheen: 0.22,
        sheenColor: new THREE.Color('#fff9f2'),
        sheenRoughness: 0.76,
        envMapIntensity: 0.40,
        side: THREE.DoubleSide,
      });
      materials.push(sleeveMat);
      addSkinned(buildRaglanSleevesGeometry(look, wMap, inverses, 'aodai'), sleeveMat);

      if (look.body === 'm') {
        const btnColor = new THREE.Color(look.fabric).lerp(new THREE.Color(look.accent), 0.24);
        const btnMat = new THREE.MeshPhysicalMaterial({
          color: btnColor,
          roughness: 0.42,
          sheen: 0.48,
          sheenColor: new THREE.Color(look.accent),
          envMapIntensity: 0.55,
        });
        materials.push(btnMat);
        addSkinned(buildMaleAoDaiButtonsGeometry(wMap), btnMat, false);
      }

      if (look.body === 'f') {
        const pantsMat = new THREE.MeshPhysicalMaterial({
          color: '#f6f1e8',
          normalMap: detailNormal('fabric'),
          normalScale: new THREE.Vector2(0.08, 0.08),
          roughness: 0.68,
          sheen: 0.36,
          sheenColor: new THREE.Color('#fffdf8'),
          envMapIntensity: 0.42,
          side: THREE.DoubleSide,
        });
        const shoeMat = new THREE.MeshStandardMaterial({
          color: look.reference === '01' ? '#9e1925' : '#f2ebe0',
          roughness: 0.36,
        });
        materials.push(pantsMat, shoeMat);
        addSkinned(buildAoDaiTrousersGeometry(wMap), pantsMat);
        addSkinned(buildBridalShoesGeometry(wMap), shoeMat);
      }
    } else {
      addSkinned(buildGownGeometry(look, wMap), mainMat);

      // Look 04 (True RGBA Sheer Chantilly Lace sleeves over bare skin) & Look 06 (True RGBA Sheer Blush Floral Tulle flutter sleeves)
      if (look.body === 'f' && (look.reference === '04' || look.reference === '06')) {
        const isFlutter = look.reference === '06';
        const sleeveUrl = `/assets/wedding-couple/${look.reference}-bride-sleeve.webp?v=${WEDDING_GARMENT_VERSION}`;
        const sleeveMat = new THREE.MeshPhysicalMaterial({
          color: '#ffffff',
          map: loadGarmentTexture(sleeveUrl, true, false),
          normalMap: detailNormal('fabric'),
          normalScale: new THREE.Vector2(0.14, 0.14),
          roughness: 0.84,
          sheen: 0.26,
          sheenColor: new THREE.Color('#fff9f4'),
          envMapIntensity: 0.40,
          transparent: true,
          alphaTest: 0.03,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
        materials.push(sleeveMat);
        addSkinned(buildRaglanSleevesGeometry(look, wMap, inverses, isFlutter ? 'flutter' : 'sheer-lace'), sleeveMat, false);
      }

      const shoeMat = new THREE.MeshStandardMaterial({ color: '#f3ece0', roughness: 0.38 });
      materials.push(shoeMat);
      addSkinned(buildBridalShoesGeometry(wMap, true), shoeMat);
    }

    const plushMan = isAoDai && look.body === 'f' && (look.reference === '01' || look.reference === '09')
      ? buildPlushManGeometry(look.reference === '09')
      : null;
    if (plushMan) geometries.push(plushMan);

    const veil = look.veil ? veilDrape() : null;
    if (veil) geometries.push(veil);

    const shoulderBow = look.reference === '10' && look.body === 'f' ? buildShoulderBowGeometry() : null;
    if (shoulderBow) geometries.push(shoulderBow);

    return {
      meshes,
      geometries,
      materials,
      garmentMap,
      normalMap,
      plushMan,
      veil,
      shoulderBow,
      bowTieGeo: null as THREE.BufferGeometry | null,
    };
  }, [bowTie, castShadow, hasPocketSquare, isAoDai, look, role, skeletonInfo]);

  useEffect(() => () => {
    if (skeletonInfo) {
      skeletonInfo.frontFlap.removeFromParent();
      skeletonInfo.backFlap.removeFromParent();
      skeletonInfo.customSkeleton.dispose();
    }
  }, [skeletonInfo]);

  useEffect(() => () => {
    parts?.geometries.forEach((g) => g.dispose());
    parts?.materials.forEach((m) => m.dispose());
  }, [parts]);

  const bones = useMemo(() => ({
    pelvis: person.getObjectByName('Bip01_Pelvis'),
    thighL: person.getObjectByName('Bip01_L_Thigh'),
    thighR: person.getObjectByName('Bip01_R_Thigh'),
    calfL: person.getObjectByName('Bip01_L_Calf'),
    calfR: person.getObjectByName('Bip01_R_Calf'),
    footL: person.getObjectByName('Bip01_L_Foot'),
    footR: person.getObjectByName('Bip01_R_Foot'),
    head: person.getObjectByName('Bip01_Head'),
    neck: person.getObjectByName('Bip01_Neck'),
    clavicleR: person.getObjectByName('Bip01_R_Clavicle'),
    upperArmR: person.getObjectByName('Bip01_R_UpperArm'),
  }), [person]);

  const v = useMemo(() => new THREE.Vector3(), []);
  const v2 = useMemo(() => new THREE.Vector3(), []);
  const vPelvis = useMemo(() => new THREE.Vector3(), []);
  const qHead = useMemo(() => new THREE.Quaternion(), []);
  const qRoot = useMemo(() => new THREE.Quaternion(), []);
  const qRootInv = useMemo(() => new THREE.Quaternion(), []);
  const flapPitch = useRef({ front: 0, back: 0 });

  useEffect(() => {
    flapPitch.current = { front: 0, back: 0 };
  }, [person]);

  useFrame((_, dt) => {
    if (!root.current) return;
    if (skeletonInfo && isAoDai && bones.pelvis) {
      bones.pelvis.getWorldPosition(vPelvis);
      root.current.worldToLocal(vPelvis);
      let maxFwd = 0;
      let maxBack = 0;
      for (const bone of [bones.calfL, bones.calfR]) {
        if (!bone) continue;
        bone.getWorldPosition(v);
        root.current.worldToLocal(v);
        const dz = v.z - vPelvis.z;
        if (dz > maxFwd) maxFwd = dz;
        if (-dz > maxBack) maxBack = -dz;
      }
      for (const bone of [bones.footL, bones.footR]) {
        if (!bone) continue;
        bone.getWorldPosition(v);
        root.current.worldToLocal(v);
        const dz = (v.z - vPelvis.z) * 0.78;
        if (dz > maxFwd) maxFwd = dz;
        if (-dz > maxBack) maxBack = -dz;
      }
      const damp = 1 - Math.exp(-Math.min(dt, 0.1) * 14);
      const wantFront = maxFwd > 0.025 ? -Math.min(0.78, Math.atan2(maxFwd + 0.035, 0.36)) : 0;
      const wantBack = maxBack > 0.025 ? Math.min(0.58, Math.atan2(maxBack + 0.025, 0.40)) : 0;
      flapPitch.current.front = THREE.MathUtils.lerp(flapPitch.current.front, wantFront, damp);
      flapPitch.current.back = THREE.MathUtils.lerp(flapPitch.current.back, wantBack, damp);
      skeletonInfo.frontFlap.quaternion.setFromAxisAngle(skeletonInfo.lateralAxis, flapPitch.current.front);
      skeletonInfo.backFlap.quaternion.setFromAxisAngle(skeletonInfo.lateralAxis, flapPitch.current.back);
    }
    if (bowTie && bow.current && bones.neck) {
      bones.neck.getWorldPosition(v);
      root.current.worldToLocal(v);
      bow.current.position.set(v.x, v.y - 0.033, v.z + 0.080);
    }
    if (bones.head && head.current && skeletonInfo) {
      bones.head.getWorldPosition(v);
      head.current.position.copy(root.current.worldToLocal(v));
      bones.head.getWorldQuaternion(qHead);
      root.current.getWorldQuaternion(qRoot);
      qRootInv.copy(qRoot).invert();
      head.current.quaternion
        .copy(qRootInv)
        .multiply(qHead)
        .multiply(skeletonInfo.headRestLocalQuat);
    }
    if (look.reference === '10' && look.body === 'f' && shoulderAttach.current && bones.clavicleR && bones.upperArmR) {
      bones.clavicleR.getWorldPosition(v);
      bones.upperArmR.getWorldPosition(v2);
      v.lerp(v2, 0.65);
      root.current.worldToLocal(v);
      shoulderAttach.current.position.set(v.x + 0.004, v.y + 0.030, v.z + 0.010);
    }
  });

  if (!parts) return null;

  if (look.cut === 'suit') {
    return (
      <group ref={root}>
        {parts.meshes.map((mesh, i) => (
          <primitive key={i} object={mesh} />
        ))}
        {bowTie && parts.bowTieGeo && (
          <group ref={bow}>
            <mesh geometry={parts.bowTieGeo} castShadow={false}>
              <meshPhysicalMaterial color="#131318" roughness={0.30} sheen={0.55} sheenColor="#3c3c48" envMapIntensity={0.60} side={THREE.DoubleSide} />
            </mesh>
          </group>
        )}
      </group>
    );
  }

  const hasBrideMan = Boolean(parts.plushMan);
  const hasGroomKhan = isAoDai && look.body === 'm';
  const hasHeadProps = hasBrideMan || hasGroomKhan || look.reference === '06' || Boolean(parts.veil);

  return (
    <group ref={root}>
      {parts.meshes.map((mesh, i) => (
        <primitive key={i} object={mesh} />
      ))}

      {/* Sculpted folded silk ribbon bow + streaming sash tails on bride's right shoulder (Look 10) */}
      {parts.shoulderBow && (
        <group ref={shoulderAttach} position={[-0.140, 1.40, 0.01]} rotation={[0.08, 0.22, 0.20]}>
          <mesh geometry={parts.shoulderBow} castShadow={castShadow}>
            <meshPhysicalMaterial
              color={look.fabric}
              roughness={0.48}
              sheen={0.52}
              sheenColor={look.accent}
              envMapIntensity={0.55}
              side={THREE.DoubleSide}
            />
          </mesh>
        </group>
      )}

      {hasHeadProps && (
        <group ref={head} position={[0, 1.54, 0]}>
          {/* Plush traditional Vietnamese Mấn (01 full 360° crimson circular halo, 09 padded blush silk headband) */}
          {hasBrideMan && parts.plushMan && (
            <group
              position={look.reference === '01' ? [0, 0.136, -0.023] : [0, 0.132, -0.004]}
              rotation={look.reference === '01' ? [0.56, 0, 0] : [0.22, 0, 0]}
              scale={[1.00, 1.00, 1.00]}
            >
              <mesh geometry={parts.plushMan} castShadow={castShadow}>
                <meshPhysicalMaterial
                  color="#ffffff"
                  map={parts.garmentMap}
                  normalMap={parts.normalMap}
                  normalScale={new THREE.Vector2(0.45, 0.45)}
                  roughness={0.82}
                  sheen={0.28}
                  sheenColor={look.accent}
                  envMapIntensity={0.40}
                />
              </mesh>
            </group>
          )}

          {/* Level traditional Vietnamese Khăn Xếp wrapped snugly over groom forehead */}
          {hasGroomKhan && (
              <group
                position={look.headId === 'male_adult_10' ? [0, 0.152, 0.006] : [0, 0.146, 0.008]}
                rotation={[-0.06, 0, 0]}
                scale={look.headId === 'male_adult_10' ? [1.05, 1.08, 1.18] : [0.98, 1, 1.12]}
              >
                <mesh position={[0, 0.026, 0]} castShadow={castShadow}>
                  <cylinderGeometry args={[0.092, 0.095, 0.052, 32]} />
                  <meshPhysicalMaterial color={look.fabric} roughness={0.82} sheen={0.22} />
                </mesh>
                <mesh position={[0, 0.052, 0]} scale={[1, 0.28, 1]}>
                  <sphereGeometry args={[0.092, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
                  <meshPhysicalMaterial color={look.fabric} roughness={0.82} sheen={0.22} />
                </mesh>
                {GROOM_KHAN_RINGS.map((radius, i) => (
                  <mesh key={i} rotation={[Math.PI / 2, 0, 0]} position={[0, 0.0085 * i, 0]} castShadow={castShadow}>
                    <torusGeometry args={[radius, 0.009, 8, 40]} />
                    <meshPhysicalMaterial color={look.fabric} roughness={0.80} sheen={0.25} />
                  </mesh>
                ))}
              </group>
          )}

              {/* Delicate botanical blossom pearl accents tucked into Look 06 side-swept hair */}
              {look.reference === '06' && look.body === 'f' && (
                <group position={[-0.088, 0.068, 0.022]}>
                  {[
                    [0, 0.020, 0.006],
                    [-0.008, -0.012, 0.012],
                    [-0.004, -0.044, 0.018],
                  ].map(([px, py, pz], i) => (
                    <mesh key={i} position={[px, py, pz]}>
                      <sphereGeometry args={[0.0055, 10, 8]} />
                      <meshStandardMaterial color={i === 1 ? '#f5ccd4' : '#fdf8f4'} roughness={0.32} />
                    </mesh>
                  ))}
                </group>
              )}

              {/* Delicate silver-pearl bridal headband & floor-length cathedral veil on Look 03 */}
              {look.reference === '03' && look.body === 'f' && (
                <mesh position={[0, 0.146, 0.012]} rotation={[Math.PI / 2 - 0.30, 0, 0]}>
                  <torusGeometry args={[0.086, 0.0045, 8, 32, Math.PI]} />
                  <meshStandardMaterial color="#f0e4cc" metalness={0.68} roughness={0.24} />
                </mesh>
              )}

              {parts.veil && (
                <mesh geometry={parts.veil}>
                  <meshPhysicalMaterial
                    color={look.fabric}
                    roughness={0.86}
                    opacity={0.24}
                    transparent
                    depthWrite={false}
                    side={THREE.DoubleSide}
                  />
                </mesh>
              )}
            </group>
          )}
        </group>
      );
}
