'use client';

import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type { WeddingWardrobePerson } from '@dco/shared';
import * as THREE from 'three';
import { detailNormal } from './pbr';

const WEDDING_GARMENT_VERSION = 'flow-12';

const SKIRT_CUTS = {
  ball: { hem: 0.54, flare: 1.50, train: 0.24 },
  line: { hem: 0.38, flare: 1.18, train: 0.14 },
  column: { hem: 0.25, flare: 2.15, train: 0.16 },
  mermaid: { hem: 0.40, flare: 4.5, train: 0.22 },
};

const DRAPE: Record<string, readonly [number, number, number]> = {
  '01': [7, 0.007, 0.72], '02': [5, 0.006, 0.86], '03': [12, 0.024, 0.96], '04': [11, 0.014, 0.88],
  '05': [5, 0.013, 1.25], '06': [14, 0.018, 0.72], '07': [10, 0.020, 0.78], '08': [9, 0.015, 1.55],
  '09': [6, 0.007, 0.76], '10': [6, 0.018, 1.15],
};

const FABRIC_NORMAL_SCALE = new THREE.Vector2(0.07, 0.07);
const garmentTexLoader = new THREE.TextureLoader();
const garmentTexCache = new Map<string, THREE.Texture>();

function loadGarmentTexture(url: string, repeatX = false): THREE.Texture {
  const key = `${url}:${repeatX ? 'rep' : 'clamp'}`;
  const cached = garmentTexCache.get(key);
  if (cached) return cached;
  const tex = garmentTexLoader.load(url);
  tex.colorSpace = THREE.SRGBColorSpace;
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

function sampleFemaleCrossSection(y: number, rxBoost = 0, rzBoost = 0): [number, number, number] {
  const pts: Array<[number, number, number, number]> = [
    [1.495, -0.042, 0.060, 0.059], // mandarin collar top
    [1.460, -0.042, 0.068, 0.065], // collar base
    [1.410, -0.036, 0.156, 0.095], // raglan shoulder yoke
    [1.350, -0.014, 0.156, 0.116], // upper chest (encloses female_adult_03 bust cleanly)
    [1.270, -0.008, 0.156, 0.122], // full bust
    [1.190, -0.012, 0.135, 0.105], // underbust taper
    [1.120, -0.012, 0.124, 0.096], // natural pinched waist
    [1.030, -0.014, 0.148, 0.114], // high hip
    [0.930, -0.018, 0.164, 0.128], // full hip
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
        THREE.MathUtils.lerp(a[2], b[2], st) + rxBoost,
        THREE.MathUtils.lerp(a[3], b[3], st) + rzBoost,
      ];
    }
  }
  const last = pts[pts.length - 1];
  return [last[1], last[2] + rxBoost, last[3] + rzBoost];
}

function sampleMaleCrossSection(y: number): [number, number, number] {
  const pts: Array<[number, number, number, number]> = [
    [1.545, -0.010, 0.068, 0.068], // stand collar top
    [1.505, -0.012, 0.094, 0.084], // collar base
    [1.468, -0.016, 0.194, 0.122], // wide smooth raglan shoulder slope
    [1.390, -0.014, 0.206, 0.144], // upper chest
    [1.310, -0.010, 0.204, 0.152], // chest
    [1.180, -0.006, 0.198, 0.148], // ribs
    [1.050, -0.002, 0.200, 0.154], // straight waist
    [0.885, 0.002, 0.212, 0.166], // hip split line cleanly enclosing trouser waist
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

/** Build continuous 1-piece skinned Áo Dài (bodice + flowing front/back tà panels) mapped to left/right halves of garment atlas. */
function buildAoDaiGeometry(look: WeddingWardrobePerson, wMap: BoneWeightIndex, back = false): THREE.BufferGeometry {
  const isMale = look.body === 'm';
  const yTop = isMale ? 1.545 : 1.495;
  const ySplit = isMale ? 0.880 : 0.900;
  // Authentic Vietnamese Áo Dài hem stops ~14cm above floor on bride so wide flowing silk trousers clearly shine below
  const yBot = isMale ? 0.455 : 0.145;
  const [pleats, amplitude] = DRAPE[look.reference];

  const rows = 44;
  const cols = 34;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const skinIndices: number[] = [];
  const skinWeights: number[] = [];

  for (let r = 0; r <= rows; r++) {
    const vNorm = r / rows;
    const y = THREE.MathUtils.lerp(yTop, yBot, vNorm);
    const belowSplit = y < ySplit ? THREE.MathUtils.clamp((ySplit - y) / (ySplit - yBot), 0, 1) : 0;

    let zc = 0;
    let rx = 0.18;
    let rz = 0.14;
    if (isMale) {
      [zc, rx, rz] = sampleMaleCrossSection(y);
      rx += belowSplit * 0.018;
      rz += belowSplit * 0.014;
    } else {
      [zc, rx, rz] = sampleFemaleCrossSection(y, belowSplit * 0.024, belowSplit * 0.016);
    }

    const slitOpen = belowSplit > 0 ? 0.012 + (isMale ? 0.065 : 0.105) * Math.pow(belowSplit, 0.9) : 0;

    for (let c = 0; c <= cols; c++) {
      const u = c / cols;
      const baseCenter = back ? Math.PI : 0;
      const halfSpan = Math.PI / 2 - slitOpen;
      const angle = baseCenter + THREE.MathUtils.lerp(-halfSpan, halfSpan, u);

      const fold = belowSplit * amplitude * (Math.cos(angle * pleats + 0.6) + 0.35 * Math.sin(angle * (pleats + 3)));
      const bustBump = !isMale && !back
        ? 0.014 * Math.exp(-Math.pow((y - 1.275) / 0.075, 2)) * Math.max(0, Math.cos(angle))
        : 0;

      const x = Math.sin(angle) * (rx + fold * 0.45);
      const fwdMargin = !back ? belowSplit * (isMale ? 0.044 : 0.028) : 0;
      const z = zc + Math.cos(angle) * (rz + fold + bustBump) + fwdMargin;

      positions.push(x, y, z);
      // Left half [0.008..0.492] = FRONT photo-baked panel; right half [0.508..0.992] = BACK matched panel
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
  return geo;
}

/**
 * Welded continuous SkinnedMesh raglan sleeves driven directly by idle t=0 bone positions
 * (Clavicle -> UpperArm -> Forearm -> Hand). Eliminates all shoulder gaps/horns and matches torso fabric 100%.
 */
function buildRaglanSleevesGeometry(
  look: WeddingWardrobePerson,
  wMap: BoneWeightIndex,
  inverses: THREE.Matrix4[],
  flutter = false,
): THREE.BufferGeometry {
  const isMale = look.body === 'm';
  const bonePos = (idx: number) => new THREE.Vector3().setFromMatrixPosition(inverses[idx].clone().invert());

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const skinIndices: number[] = [];
  const skinWeights: number[] = [];
  let vBase = 0;

  const rows = flutter ? 14 : 26;
  const cols = 22;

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

    // Anchor shoulder root tucked cleanly inside the raglan shoulder slope (NO football shoulder-pad humps!)
    const pRoot = pClav.clone().lerp(pArm, isMale ? 0.34 : 0.40);
    pRoot.y -= isMale ? 0.032 : 0.018;
    pRoot.z -= isMale ? 0.004 : 0.004;

    const pDeltoid = pArm.clone();
    pDeltoid.y -= isMale ? 0.014 : 0.008;

    const pWrist = pFore.clone().lerp(pHand, flutter ? 0.0 : 0.95);
    const pFlutterEnd = pArm.clone().lerp(pFore, 0.52);

    const curve = flutter
      ? new THREE.CatmullRomCurve3([pRoot, pDeltoid, pArm.clone().lerp(pFore, 0.24), pFlutterEnd])
      : new THREE.CatmullRomCurve3([pRoot, pDeltoid, pFore, pWrist]);

    const upSeed = new THREE.Vector3(0, 0, 1);
    let prevT = curve.getTangent(0).normalize();
    let curN = new THREE.Vector3().crossVectors(prevT, upSeed).normalize();
    if (curN.lengthSq() < 1e-4) curN.set(0, 1, 0);
    let curB = new THREE.Vector3().crossVectors(prevT, curN).normalize();

    for (let r = 0; r <= rows; r++) {
      const t = r / rows;
      const center = curve.getPoint(t);
      const tang = curve.getTangent(t).normalize();

      // Parallel transport frame to prevent twisting along arm bend
      const qStep = new THREE.Quaternion().setFromUnitVectors(prevT, tang);
      curN.applyQuaternion(qStep).normalize();
      curB.crossVectors(tang, curN).normalize();
      prevT = tang;

      // Natural tailored raglan radius progression from tapered shoulder cap -> bicep -> elbow -> wrist cuff
      let rad: number;
      if (flutter) {
        rad = THREE.MathUtils.lerp(0.042, 0.068, Math.pow(t, 0.85));
      } else if (isMale) {
        rad = t < 0.20
          ? THREE.MathUtils.lerp(0.052, 0.060, t / 0.20)
          : t < 0.58
            ? THREE.MathUtils.lerp(0.060, 0.053, (t - 0.20) / 0.38)
            : THREE.MathUtils.lerp(0.053, 0.044, (t - 0.58) / 0.42);
      } else {
        rad = t < 0.16
          ? THREE.MathUtils.lerp(0.042, 0.046, t / 0.16)
          : t < 0.58
            ? THREE.MathUtils.lerp(0.046, 0.039, (t - 0.16) / 0.42)
            : THREE.MathUtils.lerp(0.039, 0.033, (t - 0.58) / 0.42);
      }

      // Compute smooth bone weights along sleeve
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

      const capSquash = isMale && !flutter ? THREE.MathUtils.lerp(0.46, 1.0, THREE.MathUtils.smoothstep(t, 0.0, 0.28)) : 1.0;

      for (let c = 0; c <= cols; c++) {
        const u = c / cols;
        const ang = u * Math.PI * 2;
        const ripple = flutter ? 0.008 * Math.sin(ang * 7) * t : 0.0018 * Math.sin(ang * 4 + t * 5) * t;
        const rx = rad + ripple;
        const dx = (curN.x * Math.cos(ang) + curB.x * Math.sin(ang)) * rx;
        let dy = (curN.y * Math.cos(ang) + curB.y * Math.sin(ang)) * rx;
        if (dy > 0) dy *= capSquash; // flatten upper shoulder hump smoothly into raglan slope
        const dz = (curN.z * Math.cos(ang) + curB.z * Math.sin(ang)) * rx;
        const px = center.x + dx;
        const py = center.y + dy;
        const pz = center.z + dz;

        positions.push(px, py, pz);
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
  return geo;
}

/** Wide-leg flowing silk Áo Dài trousers tucked neatly inside tunic hip & flaring gracefully to ankles. */
function buildAoDaiTrousersGeometry(wMap: BoneWeightIndex): THREE.BufferGeometry {
  const yTop = 0.91;
  const yBot = 0.038;
  const rows = 20;
  const cols = 18;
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
      const cx = sign * THREE.MathUtils.lerp(0.068, 0.062, t);
      const cz = THREE.MathUtils.lerp(-0.016, -0.026, t);
      const lowFlare = THREE.MathUtils.smoothstep(t, 0.42, 1.0);
      const radX = THREE.MathUtils.lerp(0.056, 0.106, lowFlare);
      const radZ = THREE.MathUtils.lerp(0.056, 0.106, lowFlare);
      for (let c = 0; c <= cols; c++) {
        const u = c / cols;
        const ang = u * Math.PI * 2;
        const ripple = 0.006 * Math.sin(ang * 6 + t * 2) * lowFlare;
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
      const rx = 0.036 * scaleW;
      const zFront = THREE.MathUtils.lerp(0.028, floorGown ? 0.068 : 0.096, smoothstepNum(0.2, 0.9, t));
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

function smoothstepNum(lo: number, hi: number, v: number): number {
  const t = THREE.MathUtils.clamp((v - lo) / Math.max(1e-6, hi - lo), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Continuous seamless bridal gown with clean front/back UV split onto the 1024x1024 photo-baked garment atlas.
 */
function buildGownGeometry(look: WeddingWardrobePerson, wMap: BoneWeightIndex): THREE.BufferGeometry {
  const profile = SKIRT_CUTS[look.cut as keyof typeof SKIRT_CUTS] ?? SKIRT_CUTS.line;
  const [pleats, amplitude, fall] = DRAPE[look.reference];
  const ref = look.reference;

  const yWaist = 1.12;
  const yBot = 0.022;
  const rows = 44;
  const halfCols = 32;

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
          yTopAtAngle = 1.345 - 0.044 * Math.pow(Math.max(0, cosA), 2) - 0.022 * Math.max(0, -cosA);
        } else if (ref === '04') {
          yTopAtAngle = 1.385 - 0.020 * Math.pow(Math.max(0, cosA), 3);
        } else if (ref === '05') {
          yTopAtAngle = 1.350 - 0.032 * Math.pow(Math.max(0, cosA), 2);
        } else if (ref === '06') {
          // Deep romantic blush floral V-neck matching 06.webp
          yTopAtAngle = 1.385 - 0.088 * Math.pow(Math.max(0, cosA), 2.0);
        } else if (ref === '07') {
          yTopAtAngle = 1.372 - 0.052 * Math.pow(Math.max(0, cosA), 2.5);
        } else if (ref === '08') {
          yTopAtAngle = 1.370 - 0.020 * Math.pow(Math.max(0, cosA), 2);
        } else if (ref === '10') {
          yTopAtAngle = 1.335 + 0.082 * THREE.MathUtils.clamp((-sinA + 0.4) * 0.72, 0, 1);
        }

        let y: number;
        let zc: number;
        let rx: number;
        let rz: number;

        if (vNorm <= 0.32) {
          const tb = vNorm / 0.32;
          y = THREE.MathUtils.lerp(yTopAtAngle, yWaist, tb);
          [zc, rx, rz] = sampleFemaleCrossSection(y);
          const bustBump = 0.020 * Math.exp(-Math.pow((y - 1.295) / 0.082, 2)) * Math.max(0, cosA);
          rz += bustBump;
        } else {
          const ts = (vNorm - 0.32) / 0.68;
          y = THREE.MathUtils.lerp(yWaist, yBot, ts);
          const [zcWaist, rxWaist, rzWaist] = sampleFemaleCrossSection(Math.max(0.93, y));
          zc = zcWaist;

          const drape = Math.sin(angle * (pleats - 2) - ts * 1.1) * 0.28;
          const fold =
            amplitude *
            Math.pow(ts, fall) *
            (Math.cos(angle * pleats + drape + ts * 1.6) + 0.35 * Math.sin(angle * (pleats + 4) - ts * 2.5));
          const isMermaid = look.cut === 'mermaid';
          const isColumn = look.cut === 'column';
          const kneePinch = isMermaid
            ? THREE.MathUtils.smoothstep(ts, 0.22, 0.56) * (1 - 0.55 * THREE.MathUtils.smoothstep(ts, 0.62, 1.0))
            : isColumn
              ? THREE.MathUtils.smoothstep(ts, 0.22, 0.65) * 0.45
              : 0;
          const taperRx = THREE.MathUtils.lerp(rxWaist, 0.128, kneePinch);
          const taperRz = THREE.MathUtils.lerp(rzWaist, 0.106, kneePinch);
          const flareStart = isMermaid ? Math.max(0, (ts - 0.50) / 0.50) : ts;
          const flare = Math.max(0, profile.hem - 0.160) * Math.pow(flareStart, isMermaid ? 1.85 : profile.flare);

          rx = taperRx + flare + fold;
          rz = taperRz + flare * 0.88 + fold;
        }

        const tsTrain = vNorm > 0.32 ? (vNorm - 0.32) / 0.68 : 0;
        const sweep = 0.85 + 0.15 * Math.sin(angle * 3 + 0.6);
        const train = profile.train * Math.pow(tsTrain, 3.8) * Math.pow(Math.max(0, -cosA), 2) * sweep;
        const hemLift = Math.sin(angle * pleats + 1.8) * amplitude * 0.20 * tsTrain * tsTrain;

        const px = sinA * rx;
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

  // Sculpted off-shoulder folded satin sweetheart cuff for '03' Vương miện ngà
  if (ref === '03') {
    const bRows = 10;
    const bCols = 52;
    for (let r = 0; r <= bRows; r++) {
      const tb = r / bRows;
      const arch = Math.sin(tb * Math.PI);
      const yBand = THREE.MathUtils.lerp(1.370, 1.298, tb);
      for (let c = 0; c <= bCols; c++) {
        const u = c / bCols;
        const ang = u * Math.PI * 2;
        const cosA = Math.cos(ang);
        const frontW = Math.max(0, cosA);
        // Graceful folded sweetheart V dip at center chest & soft drape around outer arms
        const dip = -0.056 * Math.pow(frontW, 1.8) - 0.014 * Math.pow(Math.abs(Math.sin(ang)), 2.2);
        const armWrap = 0.044 * Math.pow(Math.abs(Math.sin(ang)), 1.5);
        const px = Math.sin(ang) * (0.162 + armWrap + 0.010 * arch);
        const pz = -0.018 + cosA * (0.122 + 0.014 * arch);
        const py = yBand + dip;
        positions.push(px, py, pz);
        uvs.push(0.25 + Math.sin(ang) * 0.20, 0.94 - tb * 0.06);
        pushSkinWeight(skinIndices, skinWeights, wMap, py, px, 'both');
        if (r < bRows && c < bCols) {
          const a = vBase + r * (bCols + 1) + c;
          const b = a + bCols + 1;
          indices.push(a, b, a + 1, a + 1, b, b + 1);
        }
      }
    }
    vBase += (bRows + 1) * (bCols + 1);
  }

  // Delicate shoulder straps for 07 (spaghetti straps) & 08 (beaded champagne straps)
  if (ref === '07' || ref === '08') {
    const strapW = ref === '08' ? 0.015 : 0.008;
    const segs = 12;
    for (const side of [-1, 1]) {
      const sBase = vBase;
      for (let r = 0; r <= segs; r++) {
        const t = r / segs;
        const archY = Math.sin(t * Math.PI);
        const py = THREE.MathUtils.lerp(1.360, 1.370, t) + archY * 0.072;
        const cx = side * THREE.MathUtils.lerp(0.088, 0.112, archY);
        const pz = THREE.MathUtils.lerp(0.080, -0.105, t);
        for (const edge of [-1, 1]) {
          const px = cx + edge * strapW;
          positions.push(px, py, pz);
          uvs.push(0.25, 0.85 - t * 0.10);
          pushSkinWeight(skinIndices, skinWeights, wMap, py, px, 'both');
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
 * Crisp 3D SkinnedMesh curved satin shawl lapels + breast pocket trim for Groom Tuxedos (03, 08, 10).
 * Hugs business_male_02's exact measured front chest contour cleanly without UV texture distortion.
 */
function buildTuxedoLapelGeometry(wMap: BoneWeightIndex): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  const skinIndices: number[] = [];
  const skinWeights: number[] = [];
  let vBase = 0;

  // Control points along shawl lapel V from neck collar down to tuxedo button: [y, innerX, outerX, frontZ]
  const pts: Array<[number, number, number, number]> = [
    [1.512, 0.056, 0.078, 0.062],
    [1.475, 0.046, 0.088, 0.082],
    [1.435, 0.040, 0.094, 0.112],
    [1.385, 0.032, 0.090, 0.128],
    [1.335, 0.020, 0.072, 0.141],
    [1.285, 0.008, 0.046, 0.144],
    [1.242, 0.000, 0.018, 0.144],
  ];

  const rows = 20;
  const cols = 6;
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
        const u = c / cols; // 0 inner V edge -> 1 outer curved shawl roll
        const x = side * THREE.MathUtils.lerp(xIn, xOut, u);
        // Gentle curved satin roll proud of chest (+6mm center of lapel, curving slightly back at outer roll)
        const roll = Math.sin(u * Math.PI) * 0.007 - u * u * 0.010;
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

  // Sleek matching satin pocket square wedge on groom's left breast (x in [0.068..0.106], y ~ 1.355)
  const pCols = 4;
  const pRows = 2;
  for (let r = 0; r <= pRows; r++) {
    const tr = r / pRows;
    for (let c = 0; c <= pCols; c++) {
      const tc = c / pCols;
      const x = THREE.MathUtils.lerp(0.068, 0.108, tc);
      const y = THREE.MathUtils.lerp(1.368, 1.352, tr) + (1 - tr) * Math.sin(tc * Math.PI) * 0.008;
      const z = 0.129 - tc * 0.014 + (1 - tr) * 0.004;
      positions.push(x, y, z);
      pushSkinWeight(skinIndices, skinWeights, wMap, y, x, 'both');
      if (r < pRows && c < pCols) {
        const a = vBase + r * (pCols + 1) + c;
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

/** Sculpted plush traditional Vietnamese mấn (compact snug halo seated cleanly on top of crown). */
function buildPlushManGeometry(slim = false): THREE.BufferGeometry {
  const segU = 40;
  const segV = 16;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segU; i++) {
    const u = i / segU;
    // Compact arch stopping cleanly above ears (-0.52 PI .. +0.52 PI)
    const phi = THREE.MathUtils.lerp(-Math.PI * 0.52, Math.PI * 0.52, u);
    const crownFullness = Math.cos(phi * 0.85);
    const majorR = (slim ? 0.084 : 0.090) + (slim ? 0.005 : 0.009) * crownFullness;
    const tubeH = (slim ? 0.016 : 0.024) + (slim ? 0.006 : 0.012) * crownFullness;
    const tubeD = (slim ? 0.014 : 0.018) + (slim ? 0.004 : 0.008) * crownFullness;

    const cx = Math.sin(phi) * majorR;
    const cy = Math.cos(phi) * majorR * 0.92;

    for (let j = 0; j <= segV; j++) {
      const v = j / segV;
      const theta = v * Math.PI * 2;
      const radial = Math.cos(theta) * tubeH;
      const depth = Math.sin(theta) * tubeD;
      const pleat = 0.0014 * Math.sin(theta * 5);

      const px = cx + Math.sin(phi) * (radial + pleat);
      const py = cy + Math.cos(phi) * (radial + pleat);
      const pz = depth;

      positions.push(px, py, pz);
      uvs.push(0.55 + u * 0.40, 0.20 + v * 0.60);

      if (i < segU && j < segV) {
        const a = i * (segV + 1) + j;
        const b = a + segV + 1;
        indices.push(a, b, a + 1, a + 1, b, b + 1);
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

function veilDrape() {
  const columns = 32;
  const rows = 22;
  const positions: number[] = [];
  const indices: number[] = [];
  for (let row = 0; row <= rows; row++) {
    const t = row / rows;
    const width = 0.075 + 0.30 * Math.pow(t, 0.77);
    for (let column = 0; column <= columns; column++) {
      const u = (column * 2) / columns - 1;
      const pleat = Math.sin(u * 20 - t * 1.6) * 0.012 * t;
      const drop = t * (1.16 - 0.18 * u * u);
      positions.push(u * width, 0.13 - drop + 0.010 * Math.sin(u * 10) * t, -0.078 - 0.21 * t * t - 0.045 * (1 - u * u) + pleat);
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
  const bowTie = look.cut === 'suit' && ['03', '08', '10'].includes(look.reference);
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

    // Exact upright rest-pose unit quaternion of Bip01_Head via decompose() (handles 0.01 Rocketbox scale cleanly!)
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

    if (look.cut === 'suit') {
      if (!bowTie) return null;
      // Crisp 3D SkinnedMesh glossy black satin shawl lapels + pocket square for tuxedos (03, 08, 10)
      const lapelGeo = buildTuxedoLapelGeometry(wMap);
      const lapelMat = new THREE.MeshPhysicalMaterial({
        color: '#15151a',
        roughness: 0.34,
        metalness: 0.04,
        sheen: 0.45,
        sheenColor: new THREE.Color('#3b3b44'),
        sheenRoughness: 0.42,
        envMapIntensity: 0.55,
        side: THREE.DoubleSide,
      });
      const lapelMesh = new THREE.SkinnedMesh(lapelGeo, lapelMat);
      lapelMesh.bindMode = THREE.AttachedBindMode;
      lapelMesh.bind(customSkeleton, new THREE.Matrix4());
      lapelMesh.castShadow = castShadow;
      lapelMesh.receiveShadow = true;
      lapelMesh.frustumCulled = false;
      return {
        meshes: [lapelMesh],
        geometries: [lapelGeo],
        materials: [lapelMat],
        garmentMap: null as THREE.Texture | null,
        plushMan: null as THREE.BufferGeometry | null,
        veil: null as THREE.BufferGeometry | null,
      };
    }

    const garmentUrl = `/assets/wedding-couple/${look.reference}-${role}-garment.webp?v=${WEDDING_GARMENT_VERSION}`;
    const garmentMap = loadGarmentTexture(garmentUrl, false);
    const isSatin = look.reference === '03' || look.reference === '05' || look.reference === '10';

    // Authentic matte-silk / brocade / satin PBR (NO shiny plastic glare spots!)
    const mainMat = new THREE.MeshPhysicalMaterial({
      color: '#ffffff',
      map: garmentMap,
      normalMap: detailNormal('fabric'),
      normalScale: FABRIC_NORMAL_SCALE,
      roughness: isSatin ? 0.72 : 0.86,
      metalness: 0.0,
      sheen: isSatin ? 0.30 : 0.18,
      sheenColor: new THREE.Color('#fff9f2'),
      sheenRoughness: 0.78,
      envMapIntensity: 0.36,
      side: THREE.DoubleSide,
    });

    const meshes: THREE.SkinnedMesh[] = [];
    const geometries: THREE.BufferGeometry[] = [];
    const materials: THREE.Material[] = [mainMat];

    const addSkinned = (geo: THREE.BufferGeometry, mat: THREE.Material) => {
      const sm = new THREE.SkinnedMesh(geo, mat);
      sm.bindMode = THREE.AttachedBindMode;
      sm.bind(customSkeleton, new THREE.Matrix4());
      sm.castShadow = castShadow;
      sm.receiveShadow = true;
      sm.frustumCulled = false;
      geometries.push(geo);
      meshes.push(sm);
    };

    if (isAoDai) {
      addSkinned(buildAoDaiGeometry(look, wMap, false), mainMat);
      addSkinned(buildAoDaiGeometry(look, wMap, true), mainMat);

      // Welded 1-piece raglan sleeves matching exact torso brocade/embroidery & roughness!
      const sleeveUrl = `/assets/wedding-couple/${look.reference}-${role}-sleeve.webp?v=${WEDDING_GARMENT_VERSION}`;
      const sleeveMat = new THREE.MeshPhysicalMaterial({
        color: '#ffffff',
        map: loadGarmentTexture(sleeveUrl, true),
        normalMap: detailNormal('fabric'),
        normalScale: FABRIC_NORMAL_SCALE,
        roughness: 0.86,
        metalness: 0.0,
        sheen: 0.18,
        sheenColor: new THREE.Color('#fff9f2'),
        sheenRoughness: 0.78,
        envMapIntensity: 0.36,
        side: THREE.DoubleSide,
      });
      materials.push(sleeveMat);
      addSkinned(buildRaglanSleevesGeometry(look, wMap, inverses, false), sleeveMat);

      if (look.body === 'f') {
        const pantsMat = new THREE.MeshPhysicalMaterial({
          color: '#f4efe6',
          normalMap: detailNormal('fabric'),
          normalScale: new THREE.Vector2(0.06, 0.06),
          roughness: 0.78,
          sheen: 0.25,
          sheenColor: new THREE.Color('#fffdf8'),
          envMapIntensity: 0.36,
          side: THREE.DoubleSide,
        });
        const shoeMat = new THREE.MeshStandardMaterial({
          color: look.reference === '01' ? '#9e1925' : '#f2ebe0',
          roughness: 0.42,
        });
        materials.push(pantsMat, shoeMat);
        addSkinned(buildAoDaiTrousersGeometry(wMap), pantsMat);
        addSkinned(buildBridalShoesGeometry(wMap), shoeMat);
      }
    } else {
      addSkinned(buildGownGeometry(look, wMap), mainMat);

      // Look 04 (Chantilly Lace long sleeves) & Look 06 (Blush floral flutter sleeves)
      if (look.body === 'f' && (look.reference === '04' || look.reference === '06')) {
        const isFlutter = look.reference === '06';
        const sleeveUrl = `/assets/wedding-couple/${look.reference}-bride-sleeve.webp?v=${WEDDING_GARMENT_VERSION}`;
        const sleeveMat = new THREE.MeshPhysicalMaterial({
          color: '#ffffff',
          map: loadGarmentTexture(sleeveUrl, true),
          normalMap: detailNormal('fabric'),
          normalScale: FABRIC_NORMAL_SCALE,
          roughness: 0.86,
          sheen: 0.20,
          sheenColor: new THREE.Color('#fff9f4'),
          envMapIntensity: 0.36,
          transparent: isFlutter,
          opacity: isFlutter ? 0.90 : 1.0,
          side: THREE.DoubleSide,
        });
        materials.push(sleeveMat);
        addSkinned(buildRaglanSleevesGeometry(look, wMap, inverses, isFlutter), sleeveMat);
      }

      const shoeMat = new THREE.MeshStandardMaterial({ color: '#f3ece0', roughness: 0.40 });
      materials.push(shoeMat);
      addSkinned(buildBridalShoesGeometry(wMap, true), shoeMat);
    }

    const plushMan = isAoDai && look.body === 'f' && (look.reference === '01' || look.reference === '09')
      ? buildPlushManGeometry(look.reference === '09')
      : null;
    if (plushMan) geometries.push(plushMan);

    const veil = look.veil ? veilDrape() : null;
    if (veil) geometries.push(veil);

    return { meshes, geometries, materials, garmentMap, plushMan, veil };
  }, [bowTie, castShadow, isAoDai, look, role, skeletonInfo]);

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
      bow.current.position.set(v.x, v.y - 0.036, v.z + 0.082);
    }
    if (bones.head && head.current && skeletonInfo) {
      bones.head.getWorldPosition(v);
      head.current.position.copy(root.current.worldToLocal(v));
      bones.head.getWorldQuaternion(qHead);
      root.current.getWorldQuaternion(qRoot);
      qRootInv.copy(qRoot).invert();
      // Delta rotation relative to exact upright idle t=0 head orientation (eliminates sideways lean)
      head.current.quaternion
        .copy(qRootInv)
        .multiply(qHead)
        .multiply(skeletonInfo.headRestLocalQuat);
    }
    if (look.reference === '10' && look.body === 'f' && shoulderAttach.current && bones.clavicleR && bones.upperArmR) {
      bones.clavicleR.getWorldPosition(v);
      bones.upperArmR.getWorldPosition(v2);
      v.lerp(v2, 0.72);
      root.current.worldToLocal(v);
      shoulderAttach.current.position.set(v.x - 0.015, v.y + 0.048, v.z + 0.025);
    }
  });

  if (bowTie) {
    return (
      <group ref={root}>
        {parts?.meshes.map((mesh, i) => (
          <primitive key={i} object={mesh} />
        ))}
        <group ref={bow}>
          {[-1, 1].map((side) => (
            <mesh key={side} position={[0.032 * side, 0, 0]} rotation={[0, 0, -0.22 * side]} scale={[0.035, 0.017, 0.011]}>
              <sphereGeometry args={[1, 14, 10]} />
              <meshStandardMaterial color="#16151a" roughness={0.42} />
            </mesh>
          ))}
          <mesh scale={[0.013, 0.013, 0.012]}>
            <sphereGeometry args={[1, 12, 8]} />
            <meshStandardMaterial color="#16151a" roughness={0.42} />
          </mesh>
        </group>
      </group>
    );
  }

  if (!parts) return null;

  const hasBrideMan = Boolean(parts.plushMan);
  const hasGroomKhan = isAoDai && look.body === 'm';

  return (
    <group ref={root}>
      {parts.meshes.map((mesh, i) => (
        <primitive key={i} object={mesh} />
      ))}

      {look.reference === '10' && look.body === 'f' && (
        <group ref={shoulderAttach} position={[-0.145, 1.40, 0.01]} rotation={[0.14, 0.25, 0.32]}>
          {[-1, 1].map((side) => (
            <mesh key={side} position={[side * 0.042, side * 0.010, -0.004]} rotation={[0, side * 0.22, side * 0.24]} scale={[0.048, 0.024, 0.016]}>
              <sphereGeometry args={[1, 16, 12]} />
              <meshPhysicalMaterial color={look.fabric} roughness={0.72} sheen={0.30} sheenColor={look.accent} />
            </mesh>
          ))}
          <mesh scale={[0.016, 0.020, 0.020]}>
            <sphereGeometry args={[1, 12, 10]} />
            <meshPhysicalMaterial color={look.fabric} roughness={0.72} />
          </mesh>
        </group>
      )}

      {(hasBrideMan || hasGroomKhan || look.reference === '02' || parts.veil) && (
        <group ref={head} position={[0, 1.54, 0]}>
          {/* Compact plush traditional Vietnamese Mấn seated snugly on crown (01 plush velvet, 09 sleek silk) */}
          {hasBrideMan && parts.plushMan && (
            <group position={[0, 0.128, 0.002]} rotation={[-0.24, 0, 0]} scale={[1.00, 0.98, 0.96]}>
              <mesh geometry={parts.plushMan} castShadow={castShadow}>
                <meshPhysicalMaterial
                  color="#ffffff"
                  map={parts.garmentMap}
                  roughness={0.86}
                  sheen={0.22}
                  sheenColor={look.accent}
                  envMapIntensity={0.35}
                />
              </mesh>
            </group>
          )}

          {/* Level, straight traditional Vietnamese Khăn Xếp wrapped snugly over forehead */}
          {hasGroomKhan && (
            <group position={[0, 0.146, 0.008]} rotation={[-0.06, 0, 0]} scale={[0.98, 1, 1.12]}>
              <mesh position={[0, 0.026, 0]} castShadow={castShadow}>
                <cylinderGeometry args={[0.092, 0.095, 0.052, 32]} />
                <meshStandardMaterial color={look.fabric} roughness={0.84} />
              </mesh>
              <mesh position={[0, 0.052, 0]} scale={[1, 0.28, 1]}>
                <sphereGeometry args={[0.092, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
                <meshStandardMaterial color={look.fabric} roughness={0.84} />
              </mesh>
              {GROOM_KHAN_RINGS.map((radius, i) => (
                <mesh key={i} rotation={[Math.PI / 2, 0, 0]} position={[0, 0.0085 * i, 0]} castShadow={castShadow}>
                  <torusGeometry args={[radius, 0.009, 8, 40]} />
                  <meshStandardMaterial color={look.fabric} roughness={0.82} />
                </mesh>
              ))}
            </group>
          )}

          {look.reference === '02' && look.body === 'f' && (
            <group position={[0, 0.04, -0.10]}>
              {[-0.022, 0, 0.022].map((px, i) => (
                <mesh key={i} position={[px, Math.abs(px) * 0.2, -Math.abs(px) * 0.25]}>
                  <sphereGeometry args={[0.007, 10, 8]} />
                  <meshStandardMaterial color="#f9f5ee" roughness={0.24} metalness={0.15} />
                </mesh>
              ))}
            </group>
          )}

          {look.reference === '03' && look.body === 'f' && (
            <mesh position={[0, 0.145, 0.008]} rotation={[Math.PI / 2 - 0.32, 0, 0]}>
              <torusGeometry args={[0.084, 0.0055, 8, 28, Math.PI]} />
              <meshStandardMaterial color="#e9cf86" metalness={0.78} roughness={0.25} />
            </mesh>
          )}

          {parts.veil && (
            <mesh geometry={parts.veil}>
              <meshPhysicalMaterial
                color={look.fabric}
                roughness={0.88}
                opacity={0.22}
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
