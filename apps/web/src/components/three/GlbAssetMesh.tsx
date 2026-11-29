'use client';

import React, { useEffect, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

const glbCache = new Map<string, Promise<THREE.Group>>();
// Poly Haven models are meshopt-compressed (see scripts/fetch-polyhaven.mjs)
const sharedLoader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

/**
 * Our generated models have some triangles wound the wrong way round (their vertex normals
 * point out, the winding points in). Those faces get culled, so you see the dark inside of
 * the cake through holes. Flip every triangle whose winding disagrees with its normals.
 */
function repairWinding(root: THREE.Object3D) {
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const n = new THREE.Vector3();
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const g = mesh.geometry as THREE.BufferGeometry;
    const pos = g.attributes.position;
    const nor = g.attributes.normal;
    if (!pos || !nor) return;
    if (!g.index) g.setIndex(Array.from({ length: pos.count }, (_, i) => i));
    const idx = g.index!;
    for (let t = 0; t < idx.count; t += 3) {
      const i0 = idx.getX(t);
      const i1 = idx.getX(t + 1);
      const i2 = idx.getX(t + 2);
      a.fromBufferAttribute(pos, i0);
      b.fromBufferAttribute(pos, i1).sub(a);
      c.fromBufferAttribute(pos, i2).sub(a);
      n.fromBufferAttribute(nor, i0).add(new THREE.Vector3().fromBufferAttribute(nor, i1)).add(new THREE.Vector3().fromBufferAttribute(nor, i2));
      if (b.cross(c).dot(n) < 0) {
        idx.setX(t + 1, i2);
        idx.setX(t + 2, i1);
      }
    }
    idx.needsUpdate = true;
  });
}

const gltfCache = new Map<string, Promise<{ scene: THREE.Group; animations: THREE.AnimationClip[] }>>();
const activePortraits = new Map<string, {
  pending: Promise<{ scene: THREE.Group; animations: THREE.AnimationClip[] }>;
  users: number;
}>();

/** Portraits have large decoded atlases. Share active loads, and release them when the last view closes. */
export function acquirePortrait(url: string) {
  let entry = activePortraits.get(url);
  if (!entry) {
    entry = { pending: sharedLoader.loadAsync(url), users: 0 };
    activePortraits.set(url, entry);
  }
  const current = entry;
  current.users++;
  return {
    pending: current.pending,
    release: () => {
      current.users--;
      if (current.users !== 0) return;
      activePortraits.delete(url);
      void current.pending.then(({ scene }) => {
        const textures = new Set<THREE.Texture>();
        scene.traverse((node) => {
          if (!(node instanceof THREE.Mesh)) return;
          node.geometry.dispose();
          if (node instanceof THREE.SkinnedMesh) node.skeleton.dispose();
          for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
            if (material instanceof THREE.MeshStandardMaterial && material.map) textures.add(material.map);
            material.dispose();
          }
        });
        textures.forEach((texture) => {
          texture.dispose();
          const decoded: unknown = texture.source.data;
          if (typeof ImageBitmap !== 'undefined' && decoded instanceof ImageBitmap) decoded.close();
        });
      }).catch(() => {});
    },
  };
}

/** Scene and animation clips of a GLB, loaded once (people and their motion clips) */
export function loadGltfCached(url: string): Promise<{ scene: THREE.Group; animations: THREE.AnimationClip[] }> {
  let pending = gltfCache.get(url);
  if (!pending) {
    pending = new Promise((resolve, reject) => {
      sharedLoader.load(
        url,
        (gltf) => resolve({ scene: gltf.scene, animations: gltf.animations }),
        undefined,
        (err) => {
          gltfCache.delete(url);
          reject(err);
        },
      );
    });
    gltfCache.set(url, pending);
  }
  return pending;
}

export function loadGlbCached(url: string): Promise<THREE.Group> {
  let pending = glbCache.get(url);
  if (!pending) {
    pending = new Promise<THREE.Group>((resolve, reject) => {
      sharedLoader.load(
        url,
        (gltf) => {
          // Only our own generated models need it; photo-scanned Poly Haven models are clean
          if (!url.startsWith('/assets/ph/')) repairWinding(gltf.scene);
          resolve(gltf.scene);
        },
        undefined,
        (err) => {
          glbCache.delete(url);
          reject(err);
        }
      );
    });
    glbCache.set(url, pending);
  }
  return pending;
}

export interface GlbAssetMeshProps {
  url: string;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: number | [number, number, number];
  fallback?: React.ReactNode;
}

export const GlbAssetMesh: React.FC<GlbAssetMeshProps> = ({
  url,
  position,
  rotation,
  scale,
  fallback,
}) => {
  const [sceneClone, setSceneClone] = useState<THREE.Group | null>(null);

  useEffect(() => {
    let active = true;
    loadGlbCached(url)
      .then((original) => {
        if (!active) return;
        setSceneClone(original.clone(true));
      })
      .catch(() => {
        // Fallback procedural mesh stays visible if .glb cannot load
      });
    return () => {
      active = false;
    };
  }, [url]);

  if (sceneClone) {
    return (
      <primitive
        object={sceneClone}
        position={position}
        rotation={rotation}
        scale={scale}
      />
    );
  }

  if (!fallback) return null;

  return (
    <group position={position} rotation={rotation} scale={scale}>
      {fallback}
    </group>
  );
};
