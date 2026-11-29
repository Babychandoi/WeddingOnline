'use client';

import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { InstancedSet } from '@/components/three/realProps';
import { applyWalkthroughArtwork } from './walkthroughArtMaterial';

type Point = [number, number, number];
const bow = -4.62;
const stern = 3.68;
const steps = 48;
const lines = [
  [0.027, 1.08, -0.12], [0.34, 0.99, -0.24], [0.69, 0.92, -0.36],
  [1.00, 0.84, -0.42], [1.22, 0.79, -0.46], [1.34, 0.75, -0.47],
  [1.40, 0.72, -0.45], [1.39, 0.70, -0.42], [1.31, 0.68, -0.37],
  [1.18, 0.66, -0.30], [1.02, 0.66, -0.20],
];
const hullProfile = new THREE.CatmullRomCurve3(lines.map(([x, y, z]) => new THREE.Vector3(x, y, z)));

function atHull(z: number) {
  return hullProfile.getPoint(THREE.MathUtils.clamp((z - bow) / (stern - bow), 0, 1));
}

function deckPoint(z: number, across: number): Point {
  const profile = atHull(z);
  return [profile.x * across, profile.y + (1 - across * across) * 0.034, z];
}

function hullPoint(z: number, angle: number): Point {
  const profile = atHull(z);
  const depth = Math.sin(angle);
  const t = (z - bow) / (stern - bow);
  const x = Math.cos(angle) * profile.x * (1 - depth ** 1.9 * 0.29);
  const y = THREE.MathUtils.lerp(profile.y, profile.z, depth);
  return [x, y, z + ((1 - t) ** 6 * 0.48 - t ** 10 * 0.17) * depth];
}

function surface(rows: number, columns: number, position: (t: number, u: number) => Point) {
  const positions: number[] = [];
  const uv: number[] = [];
  const indices: number[] = [];
  for (let row = 0; row <= rows; row++) for (let col = 0; col <= columns; col++) {
    const t = row / rows, u = col / columns;
    positions.push(...position(t, u));
    uv.push(u, t);
    if (row < rows && col < columns) {
      const a = row * (columns + 1) + col, b = a + columns + 1;
      indices.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const result = new THREE.BufferGeometry();
  result.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  result.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  result.setIndex(indices);
  result.computeVertexNormals();
  return result;
}

function makeRail(height: number, radius: number, across = 0.92, endClearance = 0.28) {
  const zPositions = Array.from({ length: 23 }, (_, i) => THREE.MathUtils.lerp(bow + endClearance, stern - 0.035, i / 22));
  const points = [-1, 1].flatMap(side => (side < 0 ? zPositions : [...zPositions].reverse()).map((z) => {
    const [x, y] = deckPoint(z, side * across);
    return new THREE.Vector3(x, y + height, z);
  }));
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, true, 'centripetal'), 124, radius, 8, true);
}

const roofStart = -2.20;
const roofEnd = 1.08;
const roofProfile = new THREE.CatmullRomCurve3([
  [0.10, 0.91], [0.61, 1.01], [0.92, 1.15], [1.04, 1.21],
  [1.05, 1.20], [1.00, 1.14], [0.78, 1.025], [0.20, 0.77],
].map(([x, y]) => new THREE.Vector3(x, y, 0)));

function coachRoofPoint(t: number, across: number): Point {
  const roof = roofProfile.getPoint(t);
  const z = THREE.MathUtils.lerp(roofStart, roofEnd, t);
  const low = deckPoint(z, across)[1];
  return [across * roof.x, low + (roof.y - low) * (1 - across * across) ** 0.62, z];
}

function makeModel() {
  const sailCover = new THREE.CylinderGeometry(0.068, 0.17, 3.12, 16, 28).rotateX(Math.PI / 2);
  const cover = sailCover.getAttribute('position');
  for (let i = 0; i < cover.count; i++) {
    const x = cover.getX(i), y = cover.getY(i), z = cover.getZ(i);
    const texture = 1 + 0.071 * Math.sin(z * 31.0 + y * 11) + 0.032 * Math.cos(z * 42 + x * 32);
    cover.setXYZ(i, x * texture, y * texture * 1.34 - z * 0.065, z);
  }
  sailCover.computeVertexNormals();
  return {
    hull: surface(steps, 38, (t, u) => hullPoint(THREE.MathUtils.lerp(bow, stern, t), u * Math.PI)),
    stern: surface(1, 38, (t, u) => {
      const [x, y, z] = hullPoint(stern, u * Math.PI);
      const end = deckPoint(stern, x / atHull(stern).x);
      return [x, THREE.MathUtils.lerp(y, end[1], t), THREE.MathUtils.lerp(z, end[2], t)];
    }),
    deck: surface(steps, 12, (t, u) => deckPoint(THREE.MathUtils.lerp(bow, stern, t), u * 2 - 1)),
    roof: surface(36, 26, (t, u) => coachRoofPoint(t, u * 2 - 1)),
    glazing: [-1, 1].map(side => surface(32, 4, (t, u) => {
      const taper = Math.sin(t * Math.PI) ** 0.68;
      const across = side * (0.93 - u * 0.27 * taper);
      const [x, y, z] = coachRoofPoint(0.12 + t * 0.80, across);
      return [x + side * 0.008, y + 0.013, z];
    })),
    upperRail: makeRail(0.30, 0.013),
    lowerRail: makeRail(0.142, 0.008),
    gunwale: makeRail(0.008, 0.022, 0.985, 0.023),
    sheerTrim: makeRail(-0.042, 0.014, 0.996, 0.032),
    sailCover,
  };
}

const pearl = new THREE.MeshStandardMaterial({ color: '#f3e7cf', metalness: 0.10, roughness: 0.30, side: THREE.DoubleSide });
const glass = new THREE.MeshStandardMaterial({ color: '#35465e', emissive: '#1e2738', emissiveIntensity: 0.26, metalness: 0.28, roughness: 0.25, side: THREE.DoubleSide });
glass.onBeforeCompile = (shader) => {
  shader.uniforms.glassDusk = { value: new THREE.Color('#806b7d') };
  shader.vertexShader = 'varying vec2 vYachtGlass;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvYachtGlass = uv;');
  shader.fragmentShader = 'varying vec2 vYachtGlass; uniform vec3 glassDusk;\n' + shader.fragmentShader.replace(
    '#include <color_fragment>', `#include <color_fragment>
      float reflection = 0.39 * smoothstep(0.42, 0.98, vYachtGlass.x);
      float mullion = 1.0 - smoothstep(0.017, 0.035, abs(fract(vYachtGlass.y * 4.0 + 0.5) - 0.5));
      diffuseColor.rgb = mix(diffuseColor.rgb, glassDusk, reflection) * (1.0 - mullion * 0.31);
    `,
  );
};
const steel = new THREE.MeshStandardMaterial({ color: '#c5b6a0', metalness: 0.47, roughness: 0.31 });
const rigging = new THREE.MeshStandardMaterial({ color: '#a79d91', metalness: 0.26, roughness: 0.62 });
const sailPaint = new THREE.MeshStandardMaterial({ color: '#ada08b', roughness: 0.92 });
const fenderPaint = new THREE.MeshStandardMaterial({ color: '#333541', roughness: 0.78 });
const gunwaleWood = new THREE.MeshStandardMaterial({ color: '#674b35', roughness: 0.53, metalness: 0.04 });
const sheerMetal = new THREE.MeshStandardMaterial({ color: '#c1a481', roughness: 0.30, metalness: 0.40 });
const fabric = new THREE.MeshStandardMaterial({ color: '#d4bf9b', roughness: 0.84 });
const linePaint = new THREE.MeshStandardMaterial({ color: '#9c865f', roughness: 0.92 });
function makeHullPaint(time: THREE.Uniform<number>) {
  const paint = pearl.clone();
  paint.onBeforeCompile = (shader) => {
    shader.uniforms.uHullTime = time;
    shader.uniforms.hullNavy = { value: new THREE.Color('#182942') };
    shader.uniforms.hullPinstripe = { value: new THREE.Color('#bb9055') };
    shader.uniforms.hullDusk = { value: new THREE.Color('#eea26a') };
    const hullVaryings = 'varying float vHullY; varying vec3 vHullWorld; varying vec3 vHullNormal;\n';
    shader.vertexShader = hullVaryings + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vHullY = position.y;
      vHullWorld = (modelMatrix * vec4(position, 1.0)).xyz;
      vHullNormal = mat3(modelMatrix) * normal;
    `);
    shader.fragmentShader = hullVaryings + `
      uniform float uHullTime;
      uniform vec3 hullNavy, hullPinstripe, hullDusk;
    ` + shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      float ivory = smoothstep(0.082, 0.103, vHullY);
      vec3 outward = normalize(vHullNormal) * (gl_FrontFacing ? 1.0 : -1.0);
      vec3 eye = normalize(cameraPosition - vHullWorld);
      vec3 sunsetDirection = normalize(vec3(-0.67, 0.12, -0.73));
      float evening = 0.33 + 0.67 * max(0.0, dot(outward, sunsetDirection));
      float grazing = pow(1.0 - clamp(abs(dot(outward, eye)), 0.0, 1.0), 2.0);
      float waveLift = 0.060 * sin(vHullWorld.z * 2.48 + vHullWorld.x * 1.12 - uHullTime * 1.15);
      float rise = exp(-abs(vHullY - 0.32 + waveLift) * 3.9);
      float broken = sin(vHullWorld.z * 7.7 + vHullY * 28.0 + 1.7 * sin(vHullWorld.x * 1.6) - uHullTime * 1.43);
      float shimmer = rise * (0.71 + broken * 0.29);
      float sunset = evening * (0.12 + 0.24 * rise + 0.14 * grazing);
      float freeboard = smoothstep(0.11, 0.76, vHullY);
      vec3 ivoryPaint = diffuseColor.rgb * mix(vec3(0.65, 0.70, 0.81), vec3(1.0), freeboard);
      diffuseColor.rgb = mix(hullNavy * mix(0.82, 1.08, grazing), mix(ivoryPaint, hullDusk, sunset), ivory);
      float stripe = smoothstep(0.107, 0.114, vHullY) * (1.0 - smoothstep(0.135, 0.142, vHullY));
      diffuseColor.rgb = mix(diffuseColor.rgb, hullPinstripe, stripe);
    `).replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      float lee = smoothstep(0.20, 0.95, -outward.x);
      float reflectedDeck = rise * (0.25 + 0.75 * max(0.0, broken)) * (0.17 + 0.83 * lee);
      totalEmissiveRadiance += hullDusk * ivory * (evening * (0.025 + shimmer * 0.092) + reflectedDeck * 0.055);
    `);
  };
  return paint;
}
const rod = new THREE.CylinderGeometry(1, 1, 1, 10);
const box = new THREE.BoxGeometry();
const wheel = new THREE.TorusGeometry(0.245, 0.018, 7, 28);
const cushion = new RoundedBoxGeometry(0.45, 0.16, 1.05, 3, 0.075);
const fender = new THREE.CapsuleGeometry(0.055, 0.20, 5, 12);

function stay(from: Point, to: Point, thickness: number) {
  const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to);
  const axis = b.clone().sub(a);
  const length = axis.length();
  return {
    position: a.lerp(b, 0.5).toArray(),
    quaternion: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.normalize()),
    scale: [thickness, length, thickness] as Point,
  };
}

const mastTop: Point = [0, 8.20, -0.71];
const stanchions = [-1, 1].flatMap(side => [-4.15, -3.44, -2.55, -1.65, -0.52, 0.53, 1.58, 2.58, 3.45].map(z => {
  const [x, y] = deckPoint(z, side * 0.92);
  return stay([x, y, z], [x, y + 0.30, z], 0.017);
}));
const boatRigging = [
  stay(mastTop, [0, 1.045, -4.25], 0.012),
  stay(mastTop, [0, 0.89, 3.57], 0.010),
  stay([0, 7.22, -0.71], [-1.17, 0.82, -0.19], 0.010),
  stay([0, 7.22, -0.71], [1.17, 0.82, -0.19], 0.010),
  stay([0, 1.47, -0.71], [0, 2.33, 0.64], 0.019),
  stay([0, 2.43, -0.71], [0, 2.43, 2.38], 0.033),
];

export interface ChampagneBerth {
  position: Point;
  yaw: number;
  scale: number;
  phase: number;
  dockSide: -1 | 1;
  mooring?: Point;
}

function MooringLine({ berth }: { berth: ChampagneBerth }) {
  const geometry = useMemo(() => {
    if (!berth.mooring) return null;
    const end = new THREE.Vector3(...berth.mooring);
    const start = new THREE.Vector3(0, 0.995, bow + 0.35)
      .multiplyScalar(berth.scale)
      .applyAxisAngle(new THREE.Vector3(0, 1, 0), berth.yaw)
      .add(new THREE.Vector3(...berth.position));
    const slack = start.clone().lerp(end, 0.53);
    slack.y -= 0.16;
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3([start, slack, end]), 18, 0.016, 6, false);
  }, [berth]);
  useEffect(() => () => geometry?.dispose(), [geometry]);
  return geometry ? <mesh geometry={geometry} material={linePaint} dispose={null} /> : null;
}

export function ChampagneYachts3D({ berths, artwork, duskTime }: {
  berths: readonly ChampagneBerth[];
  artwork: THREE.Texture | null;
  duskTime: THREE.Uniform<number>;
}) {
  const model = useMemo(makeModel, []);
  const hullPaint = useMemo(() => makeHullPaint(duskTime), [duskTime]);
  const deckPaint = useMemo(() => {
    const mat = new THREE.MeshStandardMaterial({ color: '#ab8766', roughness: 0.72, side: THREE.DoubleSide });
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = 'varying vec2 vDeckUV;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvDeckUV = position.xz;');
      shader.fragmentShader = 'varying vec2 vDeckUV;\n' + shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        float plank = vDeckUV.x * 8.3;
        float seam = abs(fract(plank + 0.5) - 0.5);
        float width = min(0.19, fwidth(plank) + 0.028);
        diffuseColor.rgb *= mix(0.51, 1.0, smoothstep(0.025, width + 0.034, seam));
      `);
    };
    const textured = applyWalkthroughArtwork(mat, artwork, { scale: 1.15, strength: 0.59, colorMix: 0.17 });
    const artworkKey = textured.customProgramCacheKey();
    textured.customProgramCacheKey = () => 'champagne-yacht-deck-' + artworkKey;
    return textured;
  }, [artwork]);
  useEffect(() => {
    return () => Object.values(model).flat().forEach(geometry => geometry.dispose());
  }, [model]);
  useEffect(() => () => deckPaint.dispose(), [deckPaint]);
  useEffect(() => () => hullPaint.dispose(), [hullPaint]);
  return (
    <group>
      {berths.map(berth => <Yacht key={berth.phase} berth={berth} model={model} deckPaint={deckPaint} hullPaint={hullPaint} />)}
      {berths.filter(berth => berth.mooring).map(berth => <MooringLine key={berth.phase} berth={berth} />)}
    </group>
  );
}

function Yacht({ berth, model, deckPaint, hullPaint }: {
  berth: ChampagneBerth; model: ReturnType<typeof makeModel>; deckPaint: THREE.Material; hullPaint: THREE.Material;
}) {
  const boat = useRef<THREE.Group>(null);
  const { position, yaw, scale, phase } = berth;
  useFrame(({ clock }) => {
    if (!boat.current) return;
    const t = clock.elapsedTime * 0.79 + phase;
    boat.current.position.y = position[1] + 0.029 * Math.sin(t);
    boat.current.rotation.z = 0.009 * Math.cos(t * 1.3);
  });
  return (
    <group ref={boat} position={position} rotation={[0, yaw, 0]} scale={scale} dispose={null}>
      <mesh geometry={model.hull} material={hullPaint} />
      <mesh geometry={model.stern} material={hullPaint} />
      <mesh geometry={model.deck} material={deckPaint} />
      <mesh geometry={model.gunwale} material={gunwaleWood} />
      <mesh geometry={model.sheerTrim} material={sheerMetal} />
      <mesh geometry={model.roof} material={pearl} />
      {model.glazing.map((geometry, i) => <mesh key={i} geometry={geometry} material={glass} />)}
      <mesh geometry={model.upperRail} material={steel} />
      <mesh geometry={model.lowerRail} material={rigging} />
      <InstancedSet geometry={rod} material={steel} items={stanchions} castShadow={false} />
      <InstancedSet geometry={rod} material={rigging} items={boatRigging} castShadow={false} />
      <mesh geometry={rod} material={steel} position={[0, 4.67, -0.71]} scale={[0.054, 7.08, 0.065]} />
      <mesh geometry={model.sailCover} material={sailPaint} position={[0, 2.53, 0.83]} />
      <mesh geometry={box} material={glass} position={[0, 0.959, -2.72]} scale={[0.54, 0.018, 0.37]} rotation={[0.075, 0, 0]} />
      <mesh geometry={box} material={glass} position={[0, 1.227, -0.79]} scale={[0.41, 0.016, 0.54]} />
      {[-1.95, 1.10].map(z => {
        const [x, y] = deckPoint(z, berth.dockSide);
        const fenderX = x + berth.dockSide * 0.070;
        const tie = stay([x, y + 0.13, z], [fenderX, y - 0.060, z], 0.008);
        return (
          <group key={z}>
            <mesh geometry={rod} material={linePaint} {...tie} />
            <mesh geometry={fender} material={fenderPaint} position={[fenderX, y - 0.208, z]} rotation={[0.08, 0, berth.dockSide * 0.12]} />
          </group>
        );
      })}
      {[-1, 1].map(side => <mesh key={side} geometry={cushion} material={fabric} position={[side * 0.72, 0.79, 2.13]} />)}
      <mesh geometry={rod} material={pearl} position={[0, 0.89, 2.78]} scale={[0.095, 0.53, 0.095]} />
      <mesh geometry={wheel} material={steel} position={[0, 1.19, 2.79]} />
      <mesh geometry={box} material={steel} position={[0, 1.19, 2.79]} scale={[0.43, 0.018, 0.016]} />
      <mesh geometry={box} material={steel} position={[0, 1.19, 2.79]} scale={[0.018, 0.43, 0.016]} />
    </group>
  );
}
