'use client';

/**
 * A realistic person (Microsoft Rocketbox, MIT) with real skin, hair, clothes and motion-
 * captured animation: idle breathing, walking, sitting on a chair, waving, clapping,
 * cheering, drinking. The body plays whichever clip matches what the guest is doing, with
 * soft cross-fades; the walk speeds up and slows down with the guest's actual speed.
 */

import React, { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { PEOPLE, weddingWardrobePerson, type PersonInfo, type WeddingWardrobePerson } from '@dco/shared';
import { acquirePortrait, loadGltfCached } from './GlbAssetMesh';
import { IS_HANDHELD } from './deviceTier';
import { detailNormal, detailRoughness } from './pbr';
import { wineFill, wineGlass } from './realGeometry';
import { glass, liquid } from './realMaterials';
import { MobileVenuePreviewContext, preparePreviewShaders } from './mobilePreviewShaders';
import { WeddingGarments } from './WeddingGarments';
import { hasWeddingHqModel, weddingHqModelUrl, weddingPhotoRigEnabled, weddingPhotoRigUrl } from './weddingPhotoRig';
import { composeCustomHeadTexture } from '@/lib/faceAtlasBaker';

export const PEOPLE_BASE = '/assets/people';
export const personUrl = (id: string) => `${PEOPLE_BASE}/${id}.glb`;
export const personThumb = (id: string) => `${PEOPLE_BASE}/${id}.webp`;

export function personInfo(id: string | undefined | null): PersonInfo | null {
  return weddingWardrobePerson(id) ?? PEOPLE.find((p) => p.id === id) ?? null;
}

/** Live values the avatar's movement code writes and the body reads each frame */
export interface PersonMotion {
  /** 0 standing … 1 walking */
  walk: number;
  /** Metres per second */
  speed: number;
}

/** Walking speed the walk clip was captured at (m/s) */
const WALK_CLIP_SPEED = 1.35;

type ClipName = 'idle' | 'walk' | 'sit' | 'wave' | 'clap' | 'cheers' | 'drink';

/**
 * How many different people one page downloads (~0.7 MB each). Past the budget, guests who
 * picked someone not yet loaded keep the stylised figure, so a full hall stays light on phones.
 */
const MODEL_BUDGET = IS_HANDHELD ? 10 : 36;
const admitted = new Set<string>();
function admit(id: string, priority: boolean): boolean {
  if (admitted.has(id)) return true;
  if (priority) {
    admitted.add(id);
    return true;
  }
  if (admitted.size >= MODEL_BUDGET) return false;
  admitted.add(id);
  return true;
}

const paletteLoader = new THREE.TextureLoader();
const paletteCache = new Map<string, Promise<THREE.Texture>>();
const WEDDING_TEXTURE_VERSION = 'studio-12c';

function loadPalette(url: string) {
  let texture = paletteCache.get(url);
  if (!texture) {
    texture = paletteLoader.loadAsync(url).then((map) => {
      map.colorSpace = THREE.SRGBColorSpace;
      map.flipY = false;
      map.anisotropy = 4;
      map.needsUpdate = true;
      return map;
    }).catch((error: unknown) => {
      paletteCache.delete(url);
      throw error;
    });
    paletteCache.set(url, texture);
  }
  return texture;
}

interface PersonRig {
  id: string;
  scene: THREE.Group;
  headScene?: THREE.Group | null;
  clips: THREE.AnimationClip[];
  skin: THREE.Texture | null;
  cloth: THREE.Texture | null;
  reconstructed?: boolean;
  hqPbr?: boolean;
}

const fittedBodies = new Map<string, WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>>();

function fitBodyUnderDress(
  geometry: THREE.BufferGeometry,
  skeleton: THREE.Skeleton | undefined,
  look: WeddingWardrobePerson,
) {
  const position = geometry.getAttribute('position');
  const uv = geometry.getAttribute('uv');
  const skinIndex = geometry.getAttribute('skinIndex');
  if (!position?.normalized || !geometry.index) return geometry;
  const cacheKey = `${look.baseId}:${look.cut}:${look.reference}`;
  let cache = fittedBodies.get(cacheKey);
  if (!cache) {
    cache = new WeakMap();
    fittedBodies.set(cacheKey, cache);
  }
  const cached = cache.get(geometry);
  if (cached) return cached;

  // Hide tiny standalone collar-rib trim primitives ONLY on female_adult_11 (NEVER on female_party_01 where pi=2,4,6 bridge collarbone skin!)
  if (look.baseId === 'female_adult_11' && position.count <= 30) {
    const empty = new THREE.BufferGeometry();
    for (const name of Object.keys(geometry.attributes)) empty.setAttribute(name, geometry.getAttribute(name));
    empty.setIndex([]);
    cache.set(geometry, empty);
    return empty;
  }

  const boneName = (vertex: number): string => {
    if (!skeleton || !skinIndex) return '';
    return skeleton.bones[skinIndex.getX(vertex)]?.name ?? '';
  };

  const isRemovedTieVertex = (vertex: number): boolean => {
    if (look.baseId !== 'business_male_02' || look.cut !== 'suit' || look.reference === '04') return false;
    const bone = boneName(vertex);
    const u = uv ? uv.getX(vertex) : 0;
    const v = uv ? uv.getY(vertex) : 0;
    return (
      (bone === 'Bip01_Spine2' || bone === 'Bip01_Spine1' || bone === 'Bip01_Neck') &&
      ((v >= 0.068 && v < 0.144 && u > 0.352 && u < 0.602) || (v < 0.144 && u > 0.468 && u < 0.602))
    );
  };

  const hidden = (vertex: number): boolean => {
    const bone = boneName(vertex);
    const x = position.getX(vertex);
    const height = position.getZ(vertex);

    // Groom suit without traditional necktie (03, 05, 06, 07, 08, 10): physical tie triangles removed by isRemovedTieVertex.
    if (look.baseId === 'business_male_02' && look.cut === 'suit') {
      return isRemovedTieVertex(vertex);
    }

    // Groom Ao Dai (business_male_02): hide Western jacket torso & padded suit sleeves (replaced by welded raglan sleeves); keep hands, cream trousers & shoes.
    if (look.baseId === 'business_male_02' && look.cut === 'ao-dai') {
      if (/Hand|Finger|Thigh|Calf|Foot|Toe/.test(bone)) return false;
      return true;
    }

    // Bride Ao Dai (01 f11, 02 f11, 09 f08): hide ALL clothed torso/neck/collar/sleeve/leg vertices on *_body (keep ONLY hands & fingers!);
    // neck skin comes seamlessly from *_head, preventing any old jacket/blazer/T-shirt collar spike behind the Mandarin collar!
    if (look.body === 'f' && look.cut === 'ao-dai') {
      if (/Hand|Finger/.test(bone)) return false;
      return true;
    }

    // Bride bare-shoulder gowns on female_party_01 (03, 04, 05, 06, 08, 10) & female_adult_03 (07):
    // Keep REAL studio anatomical bare shoulders, arms, wrists, hands & upper collarbone above dress neckline; hide camisole/dress skirt, shorts & boots.
    if (look.baseId === 'female_party_01' || look.baseId === 'female_adult_03') {
      if (/Clavicle|Arm|Forearm|Hand|Finger|Head|Neck/.test(bone)) return false;
      const minSpine2H = look.reference === '03' ? 0.515 : look.reference === '06' ? 0.532 : look.reference === '04' ? 0.568 : 0.548;
      if (bone === 'Bip01_Spine2' && height >= minSpine2H) return false;
      return true;
    }

    return height < 0.035 && Math.abs(x) < 0.4;
  };

  const visible: number[] = [];
  const index = geometry.index;
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i);
    const b = index.getX(i + 1);
    const c = index.getX(i + 2);
    if (isRemovedTieVertex(a) || isRemovedTieVertex(b) || isRemovedTieVertex(c)) continue;
    if (!hidden(a) || !hidden(b) || !hidden(c)) visible.push(a, b, c);
  }
  if (visible.length === index.count) return geometry;
  const fitted = new THREE.BufferGeometry();
  for (const name of Object.keys(geometry.attributes)) fitted.setAttribute(name, geometry.getAttribute(name));
  fitted.setIndex(visible);
  fitted.boundingBox = geometry.boundingBox;
  fitted.boundingSphere = geometry.boundingSphere;
  cache.set(geometry, fitted);
  return fitted;
}

const FACE_PROPORTIONS: Record<string, readonly [number, number, number, number]> = {
  '01': [1.02, .94, 1.00, .97], '02': [.97, .91, 1.06, 1.02], '03': [.98, .96, .94, .94],
  '04': [.96, .92, .96, .91], '05': [.94, .90, .97, .95], '06': [.99, .99, .99, .97],
  '07': [1.03, .99, 1.03, 1.00], '08': [.96, .93, .94, .91], '09': [1.04, 1.01, 1.00, .93],
  '10': [.97, .91, .97, .95],
};

function fitHead(geometry: THREE.BufferGeometry, skeleton: THREE.Skeleton | null, look: WeddingWardrobePerson) {
  const position = geometry.getAttribute('position');
  const proportions = FACE_PROPORTIONS[look.reference];
  if (!position?.normalized || !proportions) return null;
  const offset = look.body === 'f' ? 0 : 2;
  const cheek = proportions[offset];
  const jaw = proportions[offset + 1];
  const values = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    const z = position.getZ(i);
    const cheekInfluence = THREE.MathUtils.smoothstep(z, .62, .76) * (1 - THREE.MathUtils.smoothstep(z, .85, .98));
    const jawInfluence = Math.max(0, 1 - Math.abs(z - .687) / .091);
    values[i * 3] = position.getX(i) * (1 + (cheek - 1) * cheekInfluence + (jaw - 1) * jawInfluence);
    values[i * 3 + 1] = position.getY(i);
    values[i * 3 + 2] = z;
  }
  // Preserve original Rocketbox artist vertex normals (NEVER call computeVertexNormals on un-welded eye/nostril seams!)
  const fitted = geometry.clone();
  fitted.setAttribute('position', new THREE.BufferAttribute(values, 3));

  // For female Áo Dài (01, 02, 09): trim lower Spine2 chest/back-trap flaps strictly below the closed Mandarin collar (rawZ < 0.695 -> idleY < 1.475m)
  // while leaving visible neck above 1.475m, face & hair 100% untouched!
  if (look.cut === 'ao-dai' && look.body === 'f' && fitted.index && skeleton) {
    const si = fitted.getAttribute('skinIndex');
    if (si) {
      const isUnderCollar = (vi: number): boolean => {
        const bn = skeleton.bones[si.getX(vi)]?.name ?? '';
        return (bn === 'Bip01_Spine2' || bn === 'Bip01_Spine1') && position.getZ(vi) < 0.698;
      };
      const kept: number[] = [];
      const idx = fitted.index;
      for (let i = 0; i < idx.count; i += 3) {
        const a = idx.getX(i);
        const b = idx.getX(i + 1);
        const c = idx.getX(i + 2);
        if (isUnderCollar(a) && isUnderCollar(b) && isUnderCollar(c)) continue;
        kept.push(a, b, c);
      }
      if (kept.length !== idx.count) fitted.setIndex(kept);
    }
  }
  return fitted;
}

  /** Sample both neck skin (head atlas) and bare shoulder skin (body atlas) for seamless vertex-color collarbone blending. */
  function sampleSkinPair(
    skinTex: THREE.Texture | null,
    clothTex: THREE.Texture | null,
  ): { neck: THREE.Color; shoulder: THREE.Color } {
    const fallback = new THREE.Color('#e2b89b');
    if (typeof document === 'undefined') return { neck: fallback.clone(), shoulder: fallback.clone() };
    const samplePatch = (
      tex: THREE.Texture | null,
      sx: number,
      sy: number,
      sw: number,
      sh: number,
    ): [number, number, number] | null => {
      const img = tex?.image as (HTMLImageElement | HTMLCanvasElement | ImageBitmap | undefined);
      if (!img) return null;
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 64;
        canvas.height = 64;
        const ctx = canvas.getContext('2d');
        if (!ctx) return null;
        ctx.drawImage(img, 0, 0, 64, 64);
        const d = ctx.getImageData(sx, sy, sw, sh).data;
        let r = 0, g = 0, b = 0, n = 0;
        for (let i = 0; i < d.length; i += 4) {
          if (d[i] > 90 && d[i] > d[i + 2] + 10) {
            r += d[i]; g += d[i + 1]; b += d[i + 2]; n++;
          }
        }
        return n > 6 ? [r / n / 255, g / n / 255, b / n / 255] : null;
      } catch {
        return null;
      }
    };
    // female_party_01 bare shoulder/arm skin sits at xx 0.12..0.31, yy 0.53..0.67 on cloth atlas (64x64: x 8..20, y 34..43)
    const shoulderRgb = samplePatch(clothTex, 8, 34, 12, 9);
    const neckRgb = samplePatch(skinTex, 26, 22, 12, 8);
    const sColor = shoulderRgb
      ? new THREE.Color().setRGB(shoulderRgb[0], shoulderRgb[1], shoulderRgb[2], THREE.SRGBColorSpace)
      : neckRgb
        ? new THREE.Color().setRGB(neckRgb[0], neckRgb[1], neckRgb[2], THREE.SRGBColorSpace)
        : fallback.clone();
    const nColor = neckRgb
      ? new THREE.Color().setRGB(neckRgb[0], neckRgb[1], neckRgb[2], THREE.SRGBColorSpace)
      : sColor.clone();
    // Gently harmonize neck toward shoulder (35%) so top and bottom edges transition invisibly across the clavicle
    const blendedTop = nColor.clone().lerp(sColor, 0.35);
    return { neck: blendedTop, shoulder: sColor };
  }

  /** Grafts real studio-modeled Rocketbox head + hair meshes from `headScene` onto `bodyScene`'s identical 80-bone skeleton. */
    function graftRocketboxHead(
      bodyScene: THREE.Group,
      headScene: THREE.Group,
      keepCollarBridge: boolean,
      skinPair: { neck: THREE.Color; shoulder: THREE.Color } | null,
    ): THREE.Skeleton[] {
      const createdSkeletons: THREE.Skeleton[] = [];
      const bodyBones = new Map<string, THREE.Bone>();
      let meshParent: THREE.Object3D | null = null;
      let fallbackHeadBone: THREE.Bone | null = null;
      const toRemove: THREE.Object3D[] = [];

      bodyScene.traverse((node) => {
        if ((node as THREE.Bone).isBone) {
          const bone = node as THREE.Bone;
          bodyBones.set(bone.name, bone);
          if (bone.name === 'Bip01_Head') fallbackHeadBone = bone;
        }
        const sm = node as THREE.SkinnedMesh;
        if (sm.isSkinnedMesh && !Array.isArray(sm.material)) {
          if (sm.material.name.endsWith('_body') && !meshParent) {
            meshParent = sm.parent;
          } else if (/(_head|_opacity)$/.test(sm.material.name)) {
            toRemove.push(sm);
          }
        }
      });
      if (!meshParent || !fallbackHeadBone) return createdSkeletons;

      // ONLY for female_party_01 bare-shoulder base: preserve real bare collarbone/trapezius bridge triangles
      // with smooth vertical vertex-color gradient from head neck down to shoulder skin!
      // For male head grafting (business_male_02 + male_adult_10), remove ALL old head primitives cleanly.
      for (const old of toRemove) {
        const sm = old as THREE.SkinnedMesh;
        const isOldHead = keepCollarBridge && sm.isSkinnedMesh && !Array.isArray(sm.material) && sm.material.name.endsWith('_head');
        if (isOldHead && sm.geometry.index) {
          const pos = sm.geometry.getAttribute('position');
          const si = sm.geometry.getAttribute('skinIndex');
          const skel = sm.skeleton;
          if (pos?.normalized && si && skel) {
            const isCollarVert = (vIdx: number): boolean => {
              const bn = skel.bones[si.getX(vIdx)]?.name ?? '';
              if (bn !== 'Bip01_Spine2' && bn !== 'Bip01_Neck' && bn !== 'Bip01_L_Clavicle' && bn !== 'Bip01_R_Clavicle') {
                return false;
              }
              const z = pos.getZ(vIdx);
              return z >= 0.50 && z <= 0.745;
            };
            const kept: number[] = [];
            const idx = sm.geometry.index;
            for (let i = 0; i < idx.count; i += 3) {
              const a = idx.getX(i);
              const b = idx.getX(i + 1);
              const c = idx.getX(i + 2);
              if (isCollarVert(a) && isCollarVert(b) && isCollarVert(c)) {
                kept.push(a, b, c);
              }
            }
            if (kept.length > 0) {
              const bridgeGeo = new THREE.BufferGeometry();
              for (const attr of Object.keys(sm.geometry.attributes)) {
                bridgeGeo.setAttribute(attr, sm.geometry.getAttribute(attr));
              }
              bridgeGeo.setIndex(kept);
              // Smooth vertical vertex-color gradient from bare shoulder (bottom) -> grafted head neck (top)
              if (skinPair) {
                const colors = new Float32Array(pos.count * 3);
                const tmp = new THREE.Color();
                for (let vi = 0; vi < pos.count; vi++) {
                  const t = THREE.MathUtils.smoothstep(pos.getZ(vi), 0.56, 0.71);
                  tmp.copy(skinPair.shoulder).lerp(skinPair.neck, t);
                  colors[vi * 3] = tmp.r;
                  colors[vi * 3 + 1] = tmp.g;
                  colors[vi * 3 + 2] = tmp.b;
                }
                bridgeGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
              }
              sm.geometry = bridgeGeo;
              sm.userData.collarSkinBridge = true;
              continue;
            }
          }
        }
        old.removeFromParent();
      }

      const headClone = cloneSkinned(headScene) as THREE.Group;
      const headMeshes: THREE.SkinnedMesh[] = [];
      headClone.traverse((node) => {
        const sm = node as THREE.SkinnedMesh;
        if (sm.isSkinnedMesh && !Array.isArray(sm.material) && /(_head|_opacity)$/.test(sm.material.name)) {
          headMeshes.push(sm);
        }
      });

      const targetParent = meshParent as THREE.Object3D;
      const fallbackBone = fallbackHeadBone as THREE.Bone;
      for (const sm of headMeshes) {
        const srcSkel = sm.skeleton;
        const mappedBones = srcSkel.bones.map((b) => bodyBones.get(b.name) ?? fallbackBone);
        const inverses = srcSkel.boneInverses.map((inv) => inv.clone());
        const graftedSkel = new THREE.Skeleton(mappedBones, inverses);
        createdSkeletons.push(graftedSkel);
        const bindMat = sm.bindMatrix.clone();
        sm.removeFromParent();
        targetParent.add(sm);
        sm.bind(graftedSkel, bindMat);
      }
      return createdSkeletons;
    }

    function useRig(id: string, body: 'f' | 'm', priority: boolean, hasCustomFace: boolean) {
      const [rig, setRig] = useState<PersonRig | null>(null);
      const [failedId, setFailedId] = useState<string | null>(null);
      const rigKey = `${id}:${hasCustomFace ? 'custom' : 'default'}`;
      useEffect(() => {
        let alive = true;
        setFailedId(null);
        const look = weddingWardrobePerson(id);
        const baseId = look?.baseId ?? id;
        const headId = look?.headId && look.headId !== baseId ? look.headId : null;
        if (!admit(baseId, priority)) return;
        if (headId) admit(headId, priority);
        const palette = look ? `/assets/wedding-couple/${look.reference}-${look.body === 'f' ? 'bride' : 'groom'}` : null;
        const loadOriginal = (): Promise<PersonRig> => Promise.all([
          loadGltfCached(personUrl(baseId)),
          headId ? loadGltfCached(personUrl(headId)) : null,
          loadGltfCached(`${PEOPLE_BASE}/anim_${body}.glb`),
          palette ? loadPalette(`${palette}-face.webp?v=${WEDDING_TEXTURE_VERSION}`) : null,
          palette ? loadPalette(`${palette}-cloth.webp?v=${WEDDING_TEXTURE_VERSION}`) : null,
        ]).then(([person, headGltf, anim, skin, cloth]) => ({
          id: rigKey,
          scene: person.scene,
          headScene: headGltf?.scene ?? null,
          clips: anim.animations,
          skin,
          cloth,
        }));
        const useHqPbr = Boolean(look && !hasCustomFace && hasWeddingHqModel(look.reference));
        const portrait = look && !useHqPbr && weddingPhotoRigEnabled ? acquirePortrait(weddingPhotoRigUrl(look.reference, body)) : null;
        const pending: Promise<PersonRig> = useHqPbr && look
          ? Promise.all([
            loadGltfCached(weddingHqModelUrl(look.reference, body)),
            loadGltfCached(`${PEOPLE_BASE}/anim_${body}.glb`),
          ]).then(([hq, anim]) => ({
            id: rigKey,
            scene: hq.scene,
            headScene: null,
            clips: anim.animations,
            skin: null,
            cloth: null,
            hqPbr: true,
          })).catch(loadOriginal)
          : portrait
            ? portrait.pending.then(({ scene, animations }) => {
              if (!animations.some((clip) => clip.name === 'walk')) throw new Error('Missing wedding walk animation');
              return { id: rigKey, scene, clips: animations, skin: null, cloth: null, reconstructed: true };
            }).catch(loadOriginal)
            : loadOriginal();
        pending
          .then((person) => { if (alive) setRig(person); })
          .catch(() => { if (alive) setFailedId(rigKey); });
        return () => {
          alive = false;
          portrait?.release();
        };
      }, [id, rigKey, body, priority, hasCustomFace]);
      return { rig: rig?.id === rigKey ? rig : null, failed: failedId === rigKey };
    }

    /**
     * The person's body. Renders `fallback` until the files load (or if they are missing).
     * `anim` is the server's action (idle, wave, clap, cheers, sit…), `seated` whether they are
     * on a chair, `motion` the live walking state.
     */
    export function RealPerson({
      id,
      anim,
      seated,
      motion,
      fallback = null,
      castShadow = true,
      attire = 'none',
      priority = false,
      portrait = false,
      customFaceUrl,
      onLoadStatus,
    }: {
      id: string;
      anim: string;
      seated: boolean;
      motion: React.MutableRefObject<PersonMotion>;
      fallback?: React.ReactNode;
      castShadow?: boolean;
      /** 'gown' dresses the person as the bride: full ivory skirt, veil and tiara */
      attire?: 'none' | 'gown';
      /** The couple always load, whatever the page's model budget */
      priority?: boolean;
      portrait?: boolean;
      /** Uploaded pre-aligned 512x512 portrait composited over the 3D head atlas */
      customFaceUrl?: string | null;
      onLoadStatus?: (status: 'loading' | 'ready' | 'error') => void;
    }) {
      const info = personInfo(id);
      const wardrobe = weddingWardrobePerson(id);
      const body = info?.body ?? 'f';
      const { rig, failed } = useRig(id, body, priority, Boolean(customFaceUrl));
      const mobilePreviewMode = useContext(MobileVenuePreviewContext);
      const prepareAttachments = mobilePreviewMode === 'parallelAvatarAttachments';
      const prepareShaders = mobilePreviewMode === 'parallelShaders' || prepareAttachments;
      const { gl, scene, camera, invalidate } = useThree();
      const [preparedObject, setPreparedObject] = useState<THREE.Group | null>(null);
      const avatarGroup = useRef<THREE.Group>(null);

      const { object, mixer, actions, lifeBones, headBindings, ownedMaterials, ownedGeometries, ownedSkeletons } = useMemo(() => {
        const materials = new Set<THREE.Material>();
        const geometries = new Set<THREE.BufferGeometry>();
        const heads: Array<{
          mat: THREE.MeshStandardMaterial;
          defaultMap: THREE.Texture | null;
          baseImage: CanvasImageSource | null;
        }> = [];
        if (!rig) {
          return {
            object: null,
            mixer: null,
            actions: null,
            lifeBones: null,
            headBindings: heads,
            ownedMaterials: materials,
            ownedGeometries: geometries,
            ownedSkeletons: [] as THREE.Skeleton[],
          };
        }
        const obj = cloneSkinned(rig.scene) as THREE.Group;
        const keepCollarBridge = Boolean(rig.headScene && wardrobe?.baseId === 'female_party_01');
        const skinPair = keepCollarBridge ? sampleSkinPair(rig.skin, rig.cloth) : null;
        const graftedSkeletons = rig.headScene ? graftRocketboxHead(obj, rig.headScene, keepCollarBridge, skinPair) : [];
        const collarBridgeMat = keepCollarBridge
          ? new THREE.MeshPhysicalMaterial({
            name: 'collar_skin_bridge',
            color: '#ffffff',
            vertexColors: true,
            normalMap: detailNormal('micro'),
            normalScale: new THREE.Vector2(0.05, 0.05),
            roughness: 0.60,
            metalness: 0,
            sheen: 0.24,
            sheenColor: new THREE.Color('#ffcab8'),
            sheenRoughness: 0.60,
            envMapIntensity: 0.48,
            side: THREE.DoubleSide,
          })
          : null;
        if (collarBridgeMat) materials.add(collarBridgeMat);
        const microNorm = detailNormal('micro');
        const fabricNorm = detailNormal('fabric');
        const fabricRough = detailRoughness('fabric');
        const upgraded = new Map<THREE.Material, THREE.Material>();

        obj.traverse((o) => {
          const m = o as THREE.SkinnedMesh;
          if (!m.isMesh) return;
          m.castShadow = castShadow;
          m.receiveShadow = true;
          m.frustumCulled = false; // skinned bounds do not follow the animation
          m.userData.realPerson = true;
          if (rig.hqPbr) {
            const original = m.material;
            if (!Array.isArray(original) && original instanceof THREE.MeshStandardMaterial) {
              const material = original.clone();
              if (material.map) {
                material.map.colorSpace = THREE.SRGBColorSpace;
                material.map.anisotropy = IS_HANDHELD ? 2 : 4;
                material.map.needsUpdate = true;
              }
              if (material.roughnessMap) {
                material.roughnessMap.anisotropy = IS_HANDHELD ? 2 : 4;
              }
              material.envMapIntensity = IS_HANDHELD ? 0.72 : 0.85;
              materials.add(material);
              m.material = material;
            }
            return;
          }
          if (rig.reconstructed) {
            const original = m.material;
            if (!Array.isArray(original) && original instanceof THREE.MeshStandardMaterial) {
              const material = portrait
                ? new THREE.MeshBasicMaterial({ map: original.map, toneMapped: false })
                : new THREE.MeshStandardMaterial({
                  map: original.map,
                  color: '#c2beb6',
                  emissive: '#a49e96',
                  emissiveMap: original.map,
                  emissiveIntensity: 0.29,
                  roughness: 0.94,
                });
              materials.add(material);
              m.material = material;
            }
            return;
          }
          if (m.userData.collarSkinBridge && collarBridgeMat) {
            m.material = collarBridgeMat;
            return;
          }
          if (wardrobe && !Array.isArray(m.material) && m.material.name.endsWith('_body')) {
            m.geometry = fitBodyUnderDress(m.geometry, m.skeleton, wardrobe);
          }
          if (wardrobe && !Array.isArray(m.material) && m.material.name === 'f011_opacity') {
            const opPos = m.geometry.getAttribute('position');
            // Hide ONLY female_adult_11's oversized ragged alpha-card bun cage (rawY > 0.04) while keeping eyelashes (rawY < -0.10) 100% intact!
            if (opPos?.normalized && opPos.count > 0 && opPos.getY(0) > 0.04) {
              m.visible = false;
              return;
            }
          }
          if (wardrobe && !Array.isArray(m.material) && m.material.name === 'm024_opacity') {
            // Hide male_adult_10's bulky floating top alpha-card cowlick (pokes through khăn xếp & creates dark forehead clump); m024_head already has full sculpted dark hair!
            m.visible = false;
            return;
          }
          if (wardrobe && !Array.isArray(m.material) && (m.material.name === 'f008_opacity' || m.material.name === 'f003_opacity') && m.geometry.index) {
            const opPos = m.geometry.getAttribute('position');
            if (opPos?.normalized) {
              // Trim stray floating back-shoulder hair specks (ANY vertex below rawZ < 0.575 on f008 / 0.585 on f003) while keeping full hair & eyelashes intact!
              const minZ = m.material.name === 'f003_opacity' ? 0.585 : 0.575;
              const idx = m.geometry.index;
              const kept: number[] = [];
              for (let i = 0; i < idx.count; i += 3) {
                const a = idx.getX(i);
                const b = idx.getX(i + 1);
                const c = idx.getX(i + 2);
                if (opPos.getZ(a) < minZ || opPos.getZ(b) < minZ || opPos.getZ(c) < minZ) continue;
                kept.push(a, b, c);
              }
              if (kept.length !== idx.count) {
                const cleaned = m.geometry.clone();
                cleaned.setIndex(kept);
                m.geometry = cleaned;
                geometries.add(cleaned);
              }
            }
          }
          if (wardrobe && !Array.isArray(m.material) && /_(head|opacity)$/.test(m.material.name)) {
            const geometry = fitHead(m.geometry, m.skeleton, wardrobe);
            if (geometry) {
              m.geometry = geometry;
              geometries.add(geometry);
            }
          }

          const upgradeMat = (mat: THREE.Material): THREE.Material => {
            const sm = mat as THREE.MeshStandardMaterial;
            if (!sm.isMeshStandardMaterial) return mat;
            const cached = upgraded.get(sm);
            if (cached) return cached;
            const label = `${m.name} ${sm.name}`.toLowerCase();
            const bodyAtlas = wardrobe && sm.name.endsWith('_body');
            const isHeadMat = sm.name.endsWith('_head');
            const faceAtlas = wardrobe && isHeadMat;
            const bareSkinBody = Boolean(bodyAtlas && (wardrobe.baseId === 'female_party_01' || wardrobe.baseId === 'female_adult_03'));
            const map = (bodyAtlas ? rig.cloth : faceAtlas ? rig.skin : null) ?? sm.map;
            const baseImage = (sm.map?.image as CanvasImageSource | undefined) ?? null;
            const normalMap = bodyAtlas && wardrobe.cut === 'ao-dai' ? fabricNorm : sm.normalMap;
            const isEye = label.includes('eye') || label.includes('cornea') || label.includes('teeth');
            const isHair = label.includes('hair') || label.includes('brow') || label.includes('lash');
            const isOpacity = sm.name.endsWith('_opacity');
            const isSkin = bareSkinBody || (!bodyAtlas && !isOpacity && (
              label.includes('skin') ||
              label.includes('head') ||
              label.includes('body') ||
              label.includes('face') ||
              label.includes('hand') ||
              (!isEye && !isHair && !label.includes('cloth') && !label.includes('shirt') && !label.includes('pant') && !label.includes('dress') && !label.includes('shoe'))));

            if (IS_HANDHELD) {
              const mobile = sm.clone();
              mobile.map = map;
              mobile.normalMap = bareSkinBody ? null : normalMap;
              if (bodyAtlas && wardrobe.cut === 'ao-dai') mobile.normalScale.set(0.15, 0.15);
              mobile.envMapIntensity = isEye ? 1.35 : isSkin ? 0.60 : 0.68;
              mobile.roughness = isEye ? 0.12 : isSkin ? 0.58 : 0.78;
              materials.add(mobile);
              upgraded.set(sm, mobile);
              if (isHeadMat) heads.push({ mat: mobile, defaultMap: map, baseImage });
              return mobile;
            }

            const isVelvetSuit = Boolean(bodyAtlas && wardrobe.cut === 'suit' && wardrobe.finish === 'velvet');
            const isLinenSuit = Boolean(bodyAtlas && wardrobe.cut === 'suit' && wardrobe.finish === 'linen');
            const isTuxSuit = Boolean(bodyAtlas && wardrobe.cut === 'suit' && wardrobe.finish === 'silk');
            // Natural warm dark espresso tint on hair opacity cards (eliminates grey sheen strips on brides & grooms!)
            const headRigId = wardrobe?.headId ?? wardrobe?.baseId ?? id;
            const isBunHead = headRigId === 'female_adult_11';
        const matColor = isOpacity && wardrobe
              ? new THREE.Color(wardrobe.body === 'f' ? (isBunHead ? '#2c221d' : '#1f1815') : '#1c1816')
              : sm.color;

            const phys = new THREE.MeshPhysicalMaterial({
              name: sm.name,
              color: matColor,
              map,
              normalMap: bareSkinBody ? microNorm : (normalMap ?? (isSkin ? microNorm : isEye || isOpacity ? null : fabricNorm)),
              normalScale: bareSkinBody
                ? new THREE.Vector2(0.05, 0.05)
                : faceAtlas
                  ? new THREE.Vector2(0.12, 0.12)
                  : normalMap === sm.normalMap && sm.normalMap
                    ? sm.normalScale
                    : new THREE.Vector2(isSkin ? 0.10 : isLinenSuit ? 0.22 : 0.16, isSkin ? 0.10 : isLinenSuit ? 0.22 : 0.16),
              roughnessMap: bareSkinBody || isOpacity ? null : (sm.roughnessMap ?? (!isSkin && !isEye ? fabricRough : null)),
              roughness: isEye
                ? 0.08
                : isOpacity
                  ? 0.68
                  : isHair
                    ? 0.48
                    : isSkin
                      ? 0.60
                      : isVelvetSuit
                        ? 0.90
                        : isLinenSuit
                          ? 0.92
                          : isTuxSuit
                            ? 0.68
                            : 0.78,
              metalness: isEye ? 0.02 : 0.0,
              alphaMap: sm.alphaMap,
              transparent: sm.transparent,
              opacity: sm.opacity,
              alphaTest: isOpacity ? Math.max(isBunHead ? 0.56 : 0.34, sm.alphaTest) : sm.alphaTest,
              side: sm.side,
              sheen: isEye || isOpacity ? 0 : isSkin ? 0.24 : isHair ? 0.22 : isVelvetSuit ? 0.28 : isLinenSuit ? 0.08 : 0.26,
              sheenColor: isSkin
                ? new THREE.Color('#ffcab8')
                : isVelvetSuit
                  ? new THREE.Color('#3b1822')
                  : new THREE.Color('#fff9f2'),
              sheenRoughness: isSkin ? 0.60 : isVelvetSuit ? 0.58 : 0.70,
              clearcoat: isEye ? 1.0 : isHair && !isOpacity ? 0.10 : 0,
              clearcoatRoughness: isEye ? 0.04 : 0.45,
              envMapIntensity: isEye ? 1.40 : isOpacity ? 0.20 : isSkin ? 0.48 : isVelvetSuit ? 0.36 : isLinenSuit ? 0.36 : 0.46,
            });
            materials.add(phys);
            upgraded.set(sm, phys);
            if (isHeadMat) heads.push({ mat: phys, defaultMap: map, baseImage });
            return phys;
          };

          m.material = Array.isArray(m.material) ? m.material.map(upgradeMat) : upgradeMat(m.material);
        });

        const mx = new THREE.AnimationMixer(obj);
        const acts = new Map<ClipName, THREE.AnimationAction>();
        const hasRootMotionHelper = !!obj.getObjectByName('MotionExtractionHelper');
        rig.clips.forEach((clip) => {
          const playable = hasRootMotionHelper ? clip : new THREE.AnimationClip(
            clip.name, clip.duration, clip.tracks.filter((track) => !track.name.startsWith('MotionExtractionHelper.')), clip.blendMode,
          );
          const a = mx.clipAction(playable);
          a.setLoop(THREE.LoopRepeat, Infinity);
          acts.set(clip.name as ClipName, a);
        });
        // Snapshot clean upright metric bone inverses from idle t=0 so WeddingGarments bind as true SkinnedMeshes.
        const idleClip = acts.get('idle');
        let primarySkel: THREE.Skeleton | null = null;
        obj.traverse((node) => {
          const sm = node as THREE.SkinnedMesh;
          if (!primarySkel && sm.isSkinnedMesh && !Array.isArray(sm.material) && sm.material.name.endsWith('_body') && sm.geometry.getAttribute('position')?.count > 1000) {
            primarySkel = sm.skeleton;
          }
        });
        if (idleClip && primarySkel) {
          idleClip.reset().setEffectiveWeight(1).play();
          idleClip.time = 0;
          mx.update(0);
          obj.updateMatrixWorld(true);
          const skelRef = primarySkel as THREE.Skeleton;
          obj.userData.primaryBodySkeleton = skelRef;
          obj.userData.garmentBindInverses = skelRef.bones.map((bone) => bone.matrixWorld.clone().invert());
          mx.stopAllAction();
        }
        const bones = {
          head: obj.getObjectByName(rig.reconstructed ? 'Wedding_head' : 'Bip01_Head'),
          neck: obj.getObjectByName(rig.reconstructed ? 'Wedding_neck' : 'Bip01_Neck'),
          spine: rig.reconstructed
            ? obj.getObjectByName('Wedding_chest')
            : obj.getObjectByName('Bip01_Spine1') ?? obj.getObjectByName('Bip01_Spine'),
        };
        return { object: obj, mixer: mx, actions: acts, lifeBones: bones, headBindings: heads, ownedMaterials: materials, ownedGeometries: geometries, ownedSkeletons: graftedSkeletons };
      }, [rig, castShadow, portrait, wardrobe]);

      useEffect(() => {
        if (!headBindings.length) return;
        if (!customFaceUrl) {
          let changed = false;
          for (const b of headBindings) {
            if (b.mat.map !== b.defaultMap) {
              b.mat.map = b.defaultMap;
              b.mat.needsUpdate = true;
              changed = true;
            }
          }
          if (changed) invalidate();
          return;
        }
        let alive = true;
        const headBaseId = wardrobe?.headId ?? wardrobe?.baseId ?? id;
        for (const b of headBindings) {
          if (!b.baseImage) continue;
          composeCustomHeadTexture(b.baseImage, headBaseId, customFaceUrl)
            .then((tex) => {
              if (!alive) return;
              b.mat.map = tex;
              b.mat.needsUpdate = true;
              invalidate();
            })
            .catch(() => {
              // Fall back cleanly to default head texture on error
            });
        }
        return () => {
          alive = false;
        };
      }, [customFaceUrl, headBindings, wardrobe, id, invalidate]);

      useEffect(() => () => {
        ownedMaterials.forEach((material) => material.dispose());
        ownedGeometries.forEach((geometry) => geometry.dispose());
        ownedSkeletons.forEach((skel) => skel.dispose());
        if (rig?.reconstructed || rig?.hqPbr) object?.traverse((node) => {
          if (node instanceof THREE.SkinnedMesh) node.skeleton.dispose();
        });
      }, [object, ownedGeometries, ownedMaterials, ownedSkeletons, rig?.hqPbr, rig?.reconstructed]);

      const current = useRef<ClipName | null>(null);
      const phase = useRef(Math.random() * 10);
      const pace = Number(object?.userData.weddingWalkSpeed);
      const clipSpeed = Number.isFinite(pace) && pace > 0 ? pace : WALK_CLIP_SPEED;
      const gazeAmount = rig?.reconstructed ? (portrait ? 0 : 0.35) : rig?.hqPbr ? (portrait ? 0.45 : 0.85) : 1;
      const holdingGlass = anim === 'drink' || anim === 'cheers';
      const hasWardrobe = !rig?.reconstructed && !rig?.hqPbr && !!wardrobe;
      const hasLegacyGown = !wardrobe && attire === 'gown';
      const hasAttachments = hasWardrobe || hasLegacyGown || holdingGlass;
      const prepareFullAvatar = prepareAttachments && hasAttachments;

      useEffect(() => {
        if (!prepareShaders || !object) return;
        // Leave the stylized model in place until the skinned model can render.
        const model = prepareFullAvatar ? avatarGroup.current : object;
        if (model) return preparePreviewShaders(gl, scene, camera, model, () => setPreparedObject(object));
      }, [camera, gl, object, prepareFullAvatar, prepareShaders, scene]);

      useEffect(() => {
        if (!mixer || !actions) return;
        // Start each person somewhere different in the idle loop, so a crowd does not breathe in sync
        const idle = actions.get('idle');
        if (idle) {
          idle.play();
          idle.time = phase.current % idle.getClip().duration;
          current.current = 'idle';
        }
        return () => {
          mixer.stopAllAction();
        };
      }, [mixer, actions]);

      useFrame((_, dt) => {
        if (!mixer || !actions) return;
        const m = motion.current;
        let want: ClipName = 'idle';
        if (seated) want = 'sit';
        else if (m.walk > 0.5) want = 'walk';
        else if (anim === 'wave' || anim === 'clap' || anim === 'cheers') want = anim;
        else if (anim === 'jump_catch') want = 'cheers';
        else if (anim === 'drink') want = 'drink';
        if (!actions.has(want)) want = 'idle';

        if (want !== current.current) {
          const next = actions.get(want)!;
          const prev = current.current ? actions.get(current.current) : undefined;
          next.reset().setEffectiveWeight(1).play();
          if (prev) prev.crossFadeTo(next, want === 'walk' || current.current === 'walk' ? 0.25 : 0.4, false);
          current.current = want;
        }
        const walk = actions.get('walk');
        if (walk) walk.timeScale = THREE.MathUtils.clamp(m.speed / clipSpeed, 0.6, 1.8);
        mixer.update(Math.min(dt, 0.1));

        // Living micro-motion: subtle desynchronized head gaze, neck tilt and breathing posture
        if (lifeBones && want !== 'walk') {
          const t = performance.now() * 0.001 + phase.current * 3.7;
          if (lifeBones.head) {
            lifeBones.head.rotation.y += (Math.sin(t * 0.55) * 0.085 + Math.sin(t * 1.2) * 0.025) * gazeAmount;
            lifeBones.head.rotation.z += Math.cos(t * 0.42) * 0.035 * gazeAmount;
          }
          if (lifeBones.neck) {
            lifeBones.neck.rotation.y += Math.sin(t * 0.55) * 0.04 * gazeAmount;
          }
          if (lifeBones.spine) {
            lifeBones.spine.rotation.x += Math.sin(t * 1.45) * 0.018;
          }
        }
      });

      const modelReady = !prepareShaders || preparedObject === object;
      const status = failed ? 'error' : object && modelReady ? 'ready' : 'loading';
      useEffect(() => { onLoadStatus?.(status); }, [onLoadStatus, status]);
      if (!object || (!modelReady && !prepareFullAvatar)) return <>{fallback}</>;
      if (hasAttachments) {
        return (
          <>
            {!modelReady && fallback}
            <group ref={avatarGroup} visible={modelReady}>
              <primitive object={object} />
              {hasWardrobe && <WeddingGarments look={wardrobe} person={object} castShadow={castShadow} />}
              {hasLegacyGown && <BridalGown person={object} />}
              {holdingGlass && <ToastGlass person={object} />}
            </group>
          </>
        );
      }
      return <primitive object={object} />;
    }

    /* ───────────────────────── Handheld toast glass ───────────────────────── */

    /**
     * Crystal wine/champagne glass held between the right thumb and index/middle fingers
     * whenever the guest plays the "Nâng ly" (drink / cheers) animation.
     */
    function ToastGlass({ person }: { person: THREE.Object3D }) {
      const root = useRef<THREE.Group>(null);
      const cup = useRef<THREE.Group>(null);
      const bones = useMemo(
        () => ({
          finger:
            person.getObjectByName('Bip01_R_Finger21') ??
            person.getObjectByName('Bip01_R_Finger11') ??
            person.getObjectByName('Bip01_R_Finger1') ??
            person.getObjectByName('Bip01_R_Hand') ??
            person.getObjectByName('Wedding_handR'),
          thumb:
            person.getObjectByName('Bip01_R_Finger02') ??
            person.getObjectByName('Bip01_R_Finger01') ??
            person.getObjectByName('Bip01_R_Finger0'),
          hand: person.getObjectByName('Bip01_R_Hand') ?? person.getObjectByName('Wedding_handR'),
        }),
        [person],
      );
      const vFinger = useMemo(() => new THREE.Vector3(), []);
      const vThumb = useMemo(() => new THREE.Vector3(), []);
      const glassGeo = useMemo(() => wineGlass(), []);
      const fillGeo = useMemo(() => wineFill(), []);
      const glassMat = useMemo(() => glass('#f8fbff'), []);
      const wineMat = useMemo(() => liquid('#d99b26'), []);

      useFrame(() => {
        const r = root.current;
        const c = cup.current;
        if (!r || !c) return;
        if (bones.finger && bones.thumb) {
          bones.finger.getWorldPosition(vFinger);
          bones.thumb.getWorldPosition(vThumb);
          vFinger.add(vThumb).multiplyScalar(0.5);
          r.worldToLocal(vFinger);
          // Grip the upper stem / base of the bowl (y ≈ 0.085 of the 20 cm glass)
          c.position.set(vFinger.x, vFinger.y - 0.085, vFinger.z);
        } else if (bones.hand) {
          bones.hand.getWorldPosition(vFinger);
          r.worldToLocal(vFinger);
          c.position.set(vFinger.x, vFinger.y - 0.06, vFinger.z + 0.04);
        }
      });

      return (
        <group ref={root}>
          <group ref={cup} scale={1.12}>
            <mesh geometry={glassGeo} material={glassMat} castShadow={false} />
            <mesh geometry={fillGeo} material={wineMat} castShadow={false} />
          </group>
        </group>
      );
    }

    /* ───────────────────────── Bridal gown ───────────────────────── */

    let gownGeo: { skirt: THREE.LatheGeometry; tulle: THREE.LatheGeometry; veil: THREE.CylinderGeometry; tiara: THREE.TorusGeometry; sash: THREE.TorusGeometry } | null = null;
    let gownMat: { satin: THREE.MeshPhysicalMaterial; tulle: THREE.MeshPhysicalMaterial; veil: THREE.MeshPhysicalMaterial; gold: THREE.MeshStandardMaterial } | null = null;

    /** Ball-gown silhouette for a unit-height skirt: waist at y=0, hem at y=-1 (drawn bottom → top) */
    function skirtProfile(waist: number, hem: number): THREE.Vector2[] {
      const pts: THREE.Vector2[] = [];
      for (let i = 0; i <= 18; i++) {
        const t = i / 18; // 0 hem … 1 waist
        const flare = Math.pow(1 - t, 1.6);
        pts.push(new THREE.Vector2(waist + (hem - waist) * flare + Math.sin(t * Math.PI) * 0.03, -1 + t));
      }
      return pts;
    }

    function gownParts() {
      if (!gownGeo) {
        gownGeo = {
          skirt: new THREE.LatheGeometry(skirtProfile(0.15, 0.62), 48),
          tulle: new THREE.LatheGeometry(skirtProfile(0.165, 0.68), 48),
          // Open half-cone hanging behind the head
          veil: new THREE.CylinderGeometry(0.1, 0.42, 1.25, 28, 1, true, Math.PI * 0.5, Math.PI),
          tiara: new THREE.TorusGeometry(0.088, 0.008, 6, 24, Math.PI),
          sash: new THREE.TorusGeometry(0.155, 0.018, 8, 40),
        };
        gownMat = {
          satin: new THREE.MeshPhysicalMaterial({ color: '#fbf7ef', roughness: 0.5, sheen: 1, sheenColor: new THREE.Color('#ffffff'), sheenRoughness: 0.4, side: THREE.DoubleSide }),
          tulle: new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.9, transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide }),
          veil: new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.9, transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide }),
          gold: new THREE.MeshStandardMaterial({ color: '#e5c06a', metalness: 0.85, roughness: 0.25 }),
        };
      }
      return { geo: gownGeo, mat: gownMat! };
    }

    /**
     * The gown follows the body every frame: the skirt hangs from the waist (just above the
     * pelvis bone) to the floor, the veil and tiara sit on the head.
     */
    function BridalGown({ person }: { person: THREE.Object3D }) {
      const { geo, mat } = gownParts();
      const root = useRef<THREE.Group>(null);
      const skirt = useRef<THREE.Group>(null);
      const head = useRef<THREE.Group>(null);
      const bones = useMemo(() => ({ pelvis: person.getObjectByName('Bip01_Pelvis'), head: person.getObjectByName('Bip01_Head') }), [person]);
      const v = useMemo(() => new THREE.Vector3(), []);

      useFrame(() => {
        const r = root.current;
        if (!r) return;
        if (bones.pelvis && skirt.current) {
          bones.pelvis.getWorldPosition(v);
          r.worldToLocal(v);
          const waist = Math.max(0.35, v.y + 0.1);
          skirt.current.position.set(v.x, waist, v.z);
          skirt.current.scale.set(1, waist - 0.01, 1);
        }
        if (bones.head && head.current) {
          bones.head.getWorldPosition(v);
          r.worldToLocal(v);
          head.current.position.copy(v);
        }
      });

      return (
        <group ref={root}>
          <group ref={skirt}>
            <mesh geometry={geo.skirt} material={mat.satin} castShadow receiveShadow />
            <mesh geometry={geo.tulle} material={mat.tulle} />
            <mesh geometry={geo.sash} material={mat.gold} rotation={[Math.PI / 2, 0, 0]} position={[0, -0.005, 0]} scale={[1, 1, 0.012]} />
          </group>
          <group ref={head}>
            <mesh geometry={geo.tiara} material={mat.gold} position={[0, 0.125, -0.02]} rotation={[Math.PI / 2 - 0.4, 0, 0]} />
            <mesh geometry={geo.veil} material={mat.veil} position={[0, -0.42, -0.12]} scale={[0.8, 1, 0.9]} />
          </group>
        </group>
      );
    }
