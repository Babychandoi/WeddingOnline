'use client';

import { useEffect, useMemo, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { ChampagneYachts3D, type ChampagneBerth } from './ChampagneYacht3D';
import { ChampagneWater3D } from './ChampagneWater3D';
import { InstancedSet } from '@/components/three/realProps';

export const CHAMPAGNE_MARINA_ID = '3d-ben-du-thuyen-champagne';
export const CHAMPAGNE_PANORAMA = '/invitation-3d/ben-du-thuyen-champagne/marina-blue-hour.webp';
const CHAMPAGNE_PANORAMA_MOTION = '/invitation-3d/ben-du-thuyen-champagne/marina-blue-hour-motion.mp4';

export function useChampagnePanoramaMotion(enabled: boolean) {
  const [motion, setMotion] = useState<THREE.VideoTexture | null>(null);

  useEffect(() => {
    if (!enabled) {
      setMotion(null);
      return;
    }

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const video = document.createElement('video');
    video.defaultMuted = true;
    video.muted = true;
    video.playsInline = true;
    video.loop = true;
    video.preload = 'none';
    let texture: THREE.VideoTexture | null = null;

    const showMotion = () => {
      if (reducedMotion.matches) return;
      if (!texture) {
        texture = new THREE.VideoTexture(video);
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.wrapS = THREE.MirroredRepeatWrapping;
        texture.repeat.set(2, 1);
      }
      setMotion(texture);
    };
    const showPoster = () => setMotion(null);
    const syncPlayback = () => {
      if (reducedMotion.matches || document.hidden) {
        video.pause();
        if (reducedMotion.matches) showPoster();
        return;
      }
      if (!video.getAttribute('src')) video.src = CHAMPAGNE_PANORAMA_MOTION;
      // Browsers that reject autoplay continue to display the still panorama.
      void video.play().catch(() => {});
    };

    video.addEventListener('playing', showMotion);
    video.addEventListener('error', showPoster);
    reducedMotion.addEventListener('change', syncPlayback);
    document.addEventListener('visibilitychange', syncPlayback);
    syncPlayback();

    return () => {
      document.removeEventListener('visibilitychange', syncPlayback);
      reducedMotion.removeEventListener('change', syncPlayback);
      video.removeEventListener('playing', showMotion);
      video.removeEventListener('error', showPoster);
      video.pause();
      video.removeAttribute('src');
      video.load();
      texture?.dispose();
    };
  }, [enabled]);

  return enabled ? motion : null;
}

const plankGeo = new RoundedBoxGeometry(1, 0.151, 0.301, 1, 0.007);
const postGeo = new RoundedBoxGeometry(0.235, 1.22, 0.235, 2, 0.012);
const globeGeo = new THREE.SphereGeometry(0.106, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.5);
const railGeo = new THREE.CylinderGeometry(1, 1, 1, 12).rotateX(Math.PI / 2);
const lampCollarGeo = new THREE.CylinderGeometry(1, 1, 1, 28);
const screwGeo = new THREE.CylinderGeometry(0.009, 0.009, 0.003, 9);
const screwMetal = new THREE.MeshStandardMaterial({ color: '#74604c', roughness: 0.61, metalness: 0.28 });
const firstLampZ = 2.18;
const lampSpacing = 3.35;
const lampGlass = new THREE.MeshBasicMaterial({ toneMapped: false });
lampGlass.onBeforeCompile = (shader) => {
  const varying = 'varying vec3 vMarinaGlassNormal; varying vec3 vMarinaGlassView;\n';
  shader.vertexShader = varying + shader.vertexShader.replace('#include <project_vertex>', `
    #include <project_vertex>
    vMarinaGlassNormal = normal;
    vMarinaGlassView = mat3(transpose(viewMatrix)) * -mvPosition.xyz;
  `);
  shader.fragmentShader = varying + shader.fragmentShader.replace('#include <color_fragment>', `
    #include <color_fragment>
    vec3 glassNormal = normalize(vMarinaGlassNormal);
    vec3 eye = normalize(vMarinaGlassView);
    vec3 coreDirection = normalize(vec3(eye.x, 0.38, eye.z));
    float core = smoothstep(0.30, 1.0, dot(glassNormal, coreDirection));
    float rim = smoothstep(0.01, 0.21, glassNormal.y);
    vec3 shell = mix(vec3(0.61, 0.31, 0.091), vec3(1.0, 0.88, 0.55), core * core);
    diffuseColor.rgb *= shell * (0.69 + 0.31 * rim);
  `);
};

function applyDockLampSpill(material: THREE.MeshStandardMaterial, lamps: THREE.Vector3[], timber?: { map: THREE.Texture; vertical: boolean }) {
  const baseCompile = material.onBeforeCompile;
  const baseProgram = material.customProgramCacheKey();
  const lampsPerSide = lamps.length / 2;
  const varying = 'varying vec3 vMarinaSurface;\n' + (timber ? 'varying vec2 vMarinaBoardUv; varying float vMarinaBoardSeed;\n' : '');
  material.onBeforeCompile = (shader, renderer) => {
    baseCompile.call(material, shader, renderer);
    shader.uniforms.uMarinaLamps = { value: lamps };
    shader.vertexShader = varying + shader.vertexShader.replace('#include <project_vertex>', `
      #include <project_vertex>
      vec4 marinaSurface = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        marinaSurface = instanceMatrix * marinaSurface;
      #endif
      vMarinaSurface = (modelMatrix * marinaSurface).xyz;
      ${timber ? `
        vMarinaBoardUv = uv;
        vec3 timberOrigin = modelMatrix[3].xyz;
        #ifdef USE_INSTANCING
          timberOrigin = (modelMatrix * instanceMatrix[3]).xyz;
        #endif
        vMarinaBoardSeed = fract(sin(dot(timberOrigin.xz, vec2(12.29, 31.03))) * 1187.19);
      ` : ''}
    `);
    shader.fragmentShader = varying + `uniform vec3 uMarinaLamps[${lamps.length}];\n`
      + shader.fragmentShader.replace('#include <emissivemap_fragment>', `
      #include <emissivemap_fragment>
      // The lamp pools are narrower than half the post spacing, so only one can reach this point.
      float dockPost = floor((${firstLampZ} - vMarinaSurface.z) / ${lampSpacing} + 0.5);
      int lampIndex = int(clamp(dockPost, 0.0, ${lampsPerSide - 1}.0))
        + (vMarinaSurface.x > 0.0 ? ${lampsPerSide} : 0);
      vec3 offset = uMarinaLamps[lampIndex] - vMarinaSurface;
      float radiusSq = dot(offset.xz, offset.xz);
      if (radiusSq < 1.44) {
        vec3 marinaUp = mat3(viewMatrix) * vec3(0.0, 1.0, 0.0);
        vec3 towardLamp = offset * inversesqrt(max(dot(offset, offset), 0.0025));
        float facing = max(0.0, dot(normal, mat3(viewMatrix) * towardLamp));
        // Scattered light from the glass and collar wraps a short way down the post.
        float wrap = 0.49 * (1.0 - abs(dot(normal, marinaUp)))
          * max(0.0, towardLamp.y) * (1.0 - smoothstep(0.11, 0.50, radiusSq));
        float pool = 1.0 - smoothstep(0.02, 1.44, radiusSq);
        float falloff = 1.0 / (1.0 + 2.6 * offset.y * offset.y);
        float spill = (facing + wrap) * pool * pool * falloff;
        totalEmissiveRadiance += vec3(1.0, 0.55, 0.21) * (0.057 + diffuseColor.rgb * 0.66) * spill;
      }
    `);
    if (timber) {
      shader.uniforms.uMarinaGrain = { value: timber.map };
      shader.fragmentShader = 'uniform sampler2D uMarinaGrain;\n' + shader.fragmentShader
        .replace('#include <color_fragment>', `#include <color_fragment>
          vec2 grainUv = ${timber.vertical
            ? 'vec2(vMarinaSurface.y * 0.82 + vMarinaBoardSeed, 0.283 + vMarinaBoardUv.x * 0.12)'
            : 'vec2(vMarinaSurface.x * 0.44 + vMarinaBoardSeed, 0.283 + vMarinaBoardUv.y * 0.13)'};
          vec3 grainSample = texture2D(uMarinaGrain, grainUv).rgb;
          float grain = dot(grainSample, vec3(0.28, 0.60, 0.12));
          diffuseColor.rgb *= mix(vec3(0.37, 0.34, 0.31), vec3(1.54, 1.38, 1.23), smoothstep(0.009, 0.145, grain));
        `).replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          vec3 woodRight = dFdx(-vViewPosition);
          vec3 woodUp = dFdy(-vViewPosition);
          vec3 woodAcross = cross(woodUp, normal);
          vec3 woodAlong = cross(normal, woodRight);
          float woodArea = dot(woodRight, woodAcross);
          vec3 woodGradient = sign(woodArea) * (dFdx(grain) * woodAcross + dFdy(grain) * woodAlong);
          normal = normalize(max(abs(woodArea), 0.0000001) * normal - woodGradient * 0.0055);
        `);
    }
  };
  material.customProgramCacheKey = () => `${baseProgram}|champagne-dock-lamps-${lamps.length}-${timber?.vertical ?? 'solid'}`;
  return material;
}

const berths = [
  { position: [7.3, -0.40, -12.4], yaw: 2.93, scale: 1.18, phase: 0, dockSide: 1, mooring: [3.57, 0.31, -7.87] },
  { position: [-7.2, -0.40, -18.2], yaw: -0.17, scale: 0.96, phase: 1.72, dockSide: 1 },
  { position: [8.8, -0.40, -29.8], yaw: 0.38, scale: 1.32, phase: 3.3, dockSide: -1 },
] satisfies ChampagneBerth[];

const hemp = new THREE.MeshStandardMaterial({ color: '#b8996a', roughness: 0.94 });
hemp.onBeforeCompile = (shader) => {
  const strandUv = 'varying vec2 vDockRopeUv;\n';
  shader.vertexShader = strandUv + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvDockRopeUv = uv;');
  shader.fragmentShader = strandUv + shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
    float braid = vDockRopeUv.x * 186.0 + vDockRopeUv.y * 3.0;
    float strand = 0.5 + 0.5 * sin(braid * 6.2831853);
    float detail = 1.0 - smoothstep(0.23, 0.7, fwidth(braid));
    diffuseColor.rgb *= mix(0.85, 0.49 + 0.55 * sqrt(strand), detail);
  `);
};

function coilGeometry() {
  const points = Array.from({ length: 109 }, (_, index) => {
    const t = index / 108;
    const angle = Math.PI * 6.75 * t;
    const radius = 0.088 + 0.205 * t;
    return new THREE.Vector3(Math.cos(angle) * radius, 0.015 + 0.016 * (1 - t), Math.sin(angle) * radius * 0.88);
  });
  points.push(new THREE.Vector3(-0.31, 0.015, 0.31), new THREE.Vector3(-0.50, 0.016, 0.42), new THREE.Vector3(-0.64, 0.019, 0.67));
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, false, 'centripetal'), 160, 0.016, 8, false);
}

const dockRope = coilGeometry();

export function ChampagneMarina3D({ stageZ, rotundaCenterZ, deckArtwork }: {
  stageZ: number; rotundaCenterZ: number; deckArtwork: THREE.Texture | null;
}) {
  const duskTime = useMemo(() => new THREE.Uniform(0), []);
  useFrame(({ clock }) => { duskTime.value = clock.elapsedTime; });
  const end = stageZ - 4.6;
  const span = 5.0 - end;
  const center = 5.0 - span * 0.5;
  const { planks, posts, lamps, collars, rails, screws, pilings } = useMemo(() => {
    type DockPart = { position: [number, number, number]; scale: [number, number, number]; color: string; rotation?: [number, number, number] };
    const planks: DockPart[] = [], posts: DockPart[] = [], lamps: DockPart[] = [], collars: DockPart[] = [], rails: DockPart[] = [];
    const screws: DockPart[] = [], pilings: DockPart[] = [];
    const edge = (z: number) => Math.max(3.57, Math.sqrt(Math.max(0, 5.71 ** 2 - (z - rotundaCenterZ) ** 2)));
    const plankSpacing = 0.319;
    const woodColors = ['#9e7359', '#946a51', '#986e54', '#a27a5d', '#966950', '#9b7054'];
    for (let i = 0; i < Math.ceil(span / plankSpacing); i++) {
      const z = 5.0 - (i + 0.5) * plankSpacing;
      const halfWidth = edge(z) + 0.17;
      const join = i % 3 === 0 ? -0.86 : i % 3 === 1 ? 1.04 : 0.18;
      for (const side of [-1, 1]) {
        const width = halfWidth - side * join;
        const grain = (i * 103 + Math.floor(i / 4) * 53 + (side === 1 ? 7 : 0)) % woodColors.length;
        planks.push({ position: [(side * halfWidth + join) * 0.5, -0.078, z], scale: [width - 0.013, 1, 1], color: woodColors[grain] });
        for (const screwZ of [z - 0.086, z + 0.086]) {
          screws.push({ position: [side * (halfWidth - 0.065), -0.001, screwZ], scale: [1, 1, 1], color: '#b6a48f' });
        }
      }
    }
    for (const side of [-1, 1]) {
      for (let i = 0; i * lampSpacing < span - 1; i++) {
        const z = firstLampZ - i * lampSpacing;
        const x = side * edge(z);
        posts.push({ position: [x, 0.236, z], scale: [1, 1, 1], color: i % 3 === 0 ? '#92674a' : '#80593e' });
        collars.push({ position: [x, 0.853, z], scale: [0.114, 0.016, 0.114], color: '#a47642' });
        collars.push({ position: [x, 0.871, z], scale: [0.108, 0.021, 0.108], color: '#dab47d' });
        lamps.push({ position: [x, 0.882, z], scale: [1, 1.21, 1], color: '#fff0d1' });
        pilings.push({ position: [x, -0.38, z], scale: [0.92, 0.65, 0.92], color: '#634b3a' });
        if ((i + 1) * lampSpacing < span - 1) {
          const nextX = side * edge(z - lampSpacing);
          const centerX = (x + nextX) * 0.5;
          const length = Math.hypot(nextX - x, lampSpacing);
          const yaw = Math.atan2(x - nextX, lampSpacing);
          const railZ = z - lampSpacing * 0.5;
          rails.push({ position: [centerX, 0.59, railZ], scale: [0.019, 0.019, length], color: '#e1c79b', rotation: [0, yaw, 0] });
          rails.push({ position: [centerX, 0.33, railZ], scale: [0.013, 0.013, length], color: '#b69873', rotation: [0, yaw, 0] });
        }
      }
    }
    return { planks, posts, lamps, collars, rails, screws, pilings };
  }, [span, rotundaCenterZ]);
  const dockLights = useMemo(() => lamps.map(({ position: [x, y, z] }) => new THREE.Vector3(x, y + 0.047, z)), [lamps]);
  const deck = useMemo(() => applyDockLampSpill(
    new THREE.MeshStandardMaterial({ color: '#e3bb9b', roughness: 0.76 }), dockLights,
    deckArtwork ? { map: deckArtwork, vertical: false } : undefined,
  ), [deckArtwork, dockLights]);
  const postWood = useMemo(() => applyDockLampSpill(
    new THREE.MeshStandardMaterial({ color: '#c2a48d', roughness: 0.69 }), dockLights,
    deckArtwork ? { map: deckArtwork, vertical: true } : undefined,
  ), [deckArtwork, dockLights]);
  const hardware = useMemo(() => applyDockLampSpill(
    new THREE.MeshStandardMaterial({ color: '#cfad7b', roughness: 0.29, metalness: 0.50 }), dockLights,
  ), [dockLights]);
  useEffect(() => () => deck.dispose(), [deck]);
  useEffect(() => () => postWood.dispose(), [postWood]);
  useEffect(() => () => hardware.dispose(), [hardware]);
  return (
    <group name="champagne-marina">
      <ChampagneWater3D berths={berths} dockLights={dockLights} time={duskTime} />
      <mesh position={[0, -0.234, center]}>
        <boxGeometry args={[7.38, 0.24, span]} />
        <meshStandardMaterial color="#493026" roughness={0.90} />
      </mesh>
      <InstancedSet geometry={plankGeo} material={deck} items={planks} castShadow={false} />
      <InstancedSet geometry={postGeo} material={postWood} items={[...posts, ...pilings]} castShadow={false} />
      <InstancedSet geometry={screwGeo} material={screwMetal} items={screws} castShadow={false} />
      <InstancedSet geometry={railGeo} material={hardware} items={rails} castShadow={false} />
      <InstancedSet geometry={lampCollarGeo} material={hardware} items={collars} castShadow={false} />
      <InstancedSet geometry={globeGeo} material={lampGlass} items={lamps} castShadow={false} />
      <mesh geometry={dockRope} material={hemp} position={[-3.04, 0.008, 1.27]} dispose={null} />
      <mesh geometry={dockRope} material={hemp} position={[3.02, 0.008, -7.75]} rotation={[0, Math.PI, 0]} dispose={null} />
      <pointLight position={[2.7, 1.43, -6.8]} color="#ffd49c" intensity={4.0} distance={7.0} />
      <pointLight position={[-3.3, 1.32, -13.3]} color="#ffd49c" intensity={3.5} distance={6.5} />
      <ChampagneYachts3D berths={berths} artwork={deckArtwork} duskTime={duskTime} />
    </group>
  );
}
