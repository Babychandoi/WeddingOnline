'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, Footprints, Loader2, RotateCcw, RotateCw, ZoomIn, ZoomOut } from 'lucide-react';
import { Canvas, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import type { OrbitControls as Controls } from 'three-stdlib';
import * as THREE from 'three';
import { RealPerson } from './RealPerson';
import { weddingPhotoWalkPace } from './weddingPhotoRig';

type Command = 'front' | 'left' | 'right' | 'in' | 'out' | 'bride' | 'groom';
type View = { action: Command; focus?: 'bride' | 'groom' };
type ModelStatus = 'loading' | 'ready' | 'error';

const SHADOW_SIZE = 32;
const shadowPixels = new Uint8Array(SHADOW_SIZE * SHADOW_SIZE * 4);
for (let y = 0; y < SHADOW_SIZE; y++) {
  for (let x = 0; x < SHADOW_SIZE; x++) {
    const distance = Math.hypot((x + 0.5) * 2 / SHADOW_SIZE - 1, (y + 0.5) * 2 / SHADOW_SIZE - 1);
    shadowPixels[(y * SHADOW_SIZE + x) * 4 + 3] = Math.round(88 * Math.max(0, 1 - distance) ** 1.8);
  }
}
const contactShade = new THREE.DataTexture(shadowPixels, SHADOW_SIZE, SHADOW_SIZE);
contactShade.minFilter = contactShade.magFilter = THREE.LinearFilter;
contactShade.needsUpdate = true;

function PreviewControls({ view, reconstructed }: { view: View; reconstructed: boolean }) {
  const controls = useRef<Controls>(null);
  const camera = useThree((s) => s.camera);
  const width = useThree((s) => s.size.width);
  const height = useThree((s) => s.size.height);
  const invalidate = useThree((s) => s.invalidate);
  const aspect = width / Math.max(1, height);
  const overview = Math.min(7, Math.max(3.8, 3.7 / aspect));
  const overviewDistance = useRef(overview);
  overviewDistance.current = overview;

  useEffect(() => {
    const c = controls.current;
    if (!c) return;
    const { action } = view;
    const offset = camera.position.clone().sub(c.target);
    if (action === 'front') {
      c.target.set(0, 0.92, 0);
      offset.set(0, reconstructed ? 0.43 : 0.17, overviewDistance.current);
    } else if (action === 'bride' || action === 'groom') {
      const spacing = reconstructed ? 0.39 : 0.57;
      const eyeLevel = action === 'bride' ? 1.56 : 1.65;
      c.target.set(action === 'bride' ? -spacing : spacing, eyeLevel, 0);
      // Keep the current horizontal angle so users can inspect eye-level front, 3/4, or profile smoothly.
      const azimuth = Math.atan2(offset.x, offset.z);
      offset.set(Math.sin(azimuth) * 1.08, 0.04, Math.cos(azimuth) * 1.08);
    } else if (action === 'in' || action === 'out') {
      offset.setLength(THREE.MathUtils.clamp(offset.length() * (action === 'in' ? 0.73 : 1.37), 0.72, 8));
    } else {
      offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), action === 'left' ? -Math.PI / 4 : Math.PI / 4);
    }
    camera.position.copy(c.target).add(offset);
    c.update();
    invalidate();
  }, [camera, invalidate, reconstructed, view]);

  return (
    <OrbitControls
      ref={controls}
      enablePan={false}
      enableDamping
      minDistance={0.72}
      maxDistance={8}
      minPolarAngle={Math.PI * 0.18}
      maxPolarAngle={Math.PI * 0.53}
      target={[0, 0.92, 0]}
    />
  );
}

function Figure({ id, walking, x, visible, customFaceUrl, onStatus }: {
  id: string;
  walking: boolean;
  x: number;
  visible: boolean;
  customFaceUrl?: string | null;
  onStatus: (status: ModelStatus) => void;
}) {
  const motion = useRef({ walk: 0, speed: 0 });
  useEffect(() => {
    motion.current.walk = walking ? 1 : 0;
    motion.current.speed = walking ? (weddingPhotoWalkPace(id) ?? 1.08) : 0;
  }, [id, walking]);
  return (
    <group position={[x, 0, 0]} visible={visible}>
      <RealPerson id={id} anim="idle" seated={false} motion={motion} castShadow={false} priority portrait customFaceUrl={customFaceUrl} onLoadStatus={onStatus} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.008, 0]}>
        <planeGeometry args={[1.12, 0.85]} />
        <meshBasicMaterial map={contactShade} transparent depthWrite={false} />
      </mesh>
    </group>
  );
}

function PreviewUnavailable() {
  return <div className="grid h-full place-items-center p-6 text-center text-sm font-medium text-slate-700" role="status">Thiết bị chưa mở được bản xem trước 3D. Bạn vẫn có thể xem ảnh mẫu bên dưới.</div>;
}

class PreviewBoundary extends React.Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? <PreviewUnavailable /> : this.props.children;
  }
}

const cameraActions = [
  { action: 'left', label: 'Xoay trái', icon: RotateCcw },
  { action: 'right', label: 'Xoay phải', icon: RotateCw },
  { action: 'in', label: 'Phóng gần', icon: ZoomIn },
  { action: 'out', label: 'Thu nhỏ', icon: ZoomOut },
  { action: 'front', label: 'Về góc trước', icon: Camera },
] as const;

function StudioSoftboxEnvironment() {
  const { gl, scene } = useThree();
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    pmrem.compileEquirectangularShader();
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color('#e6dacd');
    const domeGeo = new THREE.SphereGeometry(8, 24, 16);
    const domeMat = new THREE.MeshBasicMaterial({ color: '#e4d7c8', side: THREE.BackSide });
    envScene.add(new THREE.Mesh(domeGeo, domeMat));

    const panelGeo = new THREE.PlaneGeometry(4.0, 4.0);
    const overheadMat = new THREE.MeshBasicMaterial({ color: '#f7f1e8', side: THREE.DoubleSide });
    const overhead = new THREE.Mesh(panelGeo, overheadMat);
    overhead.position.set(0, 5.2, 1.5);
    overhead.rotation.x = Math.PI / 2;
    envScene.add(overhead);

    const keyMat = new THREE.MeshBasicMaterial({ color: '#f5eadc', side: THREE.DoubleSide });
    const keyPanel = new THREE.Mesh(panelGeo, keyMat);
    keyPanel.position.set(4.6, 2.2, 3.8);
    keyPanel.lookAt(0, 1.0, 0);
    envScene.add(keyPanel);

    const fillMat = new THREE.MeshBasicMaterial({ color: '#dce4f0', side: THREE.DoubleSide });
    const fillPanel = new THREE.Mesh(panelGeo, fillMat);
    fillPanel.position.set(-4.8, 1.8, 2.2);
    fillPanel.lookAt(0, 1.0, 0);
    envScene.add(fillPanel);

    const rimMat = new THREE.MeshBasicMaterial({ color: '#f2dec6', side: THREE.DoubleSide });
    const rimPanel = new THREE.Mesh(panelGeo, rimMat);
    rimPanel.position.set(0, 2.6, -5.0);
    rimPanel.lookAt(0, 1.1, 0);
    envScene.add(rimPanel);

    const rt = pmrem.fromScene(envScene, 0.04);
    const prevEnv = scene.environment;
    scene.environment = rt.texture;

    return () => {
      scene.environment = prevEnv;
      rt.dispose();
      pmrem.dispose();
      domeGeo.dispose();
      domeMat.dispose();
      panelGeo.dispose();
      overheadMat.dispose();
      keyMat.dispose();
      fillMat.dispose();
      rimMat.dispose();
    };
  }, [gl, scene]);
  return null;
}

export default function WeddingCouplePreview({ brideId, groomId, label, reconstructed, brideFaceUrl, groomFaceUrl }: {
  brideId: string;
  groomId: string;
  label: string;
  reconstructed: boolean;
  brideFaceUrl?: string | null;
  groomFaceUrl?: string | null;
}) {
  const [view, setView] = useState<View>({ action: 'front' });
  const cameraAction = (action: Command) => {
    setView((previous) => ({
      action,
      focus: action === 'bride' || action === 'groom' ? action : action === 'front' ? undefined : previous.focus,
    }));
  };
  const [walking, setWalking] = useState(false);
  useEffect(() => setView({ action: 'front' }), [brideId, groomId]);
  const [brideResult, setBrideResult] = useState<{ id: string; status: ModelStatus }>();
  const [groomResult, setGroomResult] = useState<{ id: string; status: ModelStatus }>();
  const onBride = useCallback((status: ModelStatus) => setBrideResult({ id: brideId, status }), [brideId]);
  const onGroom = useCallback((status: ModelStatus) => setGroomResult({ id: groomId, status }), [groomId]);
  const getStatus = (id: string, result?: { id: string; status: ModelStatus }) => result?.id === id ? result.status : 'loading';
  const bride = getStatus(brideId, brideResult);
  const groom = getStatus(groomId, groomResult);
  const spacing = reconstructed ? 0.39 : 0.57;
  const error = bride === 'error' || groom === 'error';
  const loading = bride === 'loading' || groom === 'loading';
  const [canvasStarted, setCanvasStarted] = useState(false);
  const [visible, setVisible] = useState(true);
  const viewport = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!viewport.current || !('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    observer.observe(viewport.current);
    return () => observer.disconnect();
  }, []);

  return (
    <div className="overflow-hidden rounded-2xl border border-[#e5d3c8] bg-[#f7ebe2]">
      <div ref={viewport} className="relative h-[338px] sm:h-[390px]" role="region" aria-busy={canvasStarted && loading && !error} aria-label={`Xem trước 3D · ${label}`}>
        <PreviewBoundary>
          <Canvas
            dpr={[1, 1.6]}
            camera={{ position: [0, 1.09, 4.4], fov: 33, near: 0.08, far: 18 }}
            gl={{ antialias: true, powerPreference: 'default', toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 0.88 }}
            fallback={<PreviewUnavailable />}
            style={{ touchAction: 'none' }}
            frameloop={visible ? 'always' : 'demand'}
            onCreated={() => setCanvasStarted(true)}
          >
            <StudioSoftboxEnvironment />
            <hemisphereLight args={['#fffaf2', '#d9c2ab', 0.88]} />
            <directionalLight position={[2.4, 3.8, 4.2]} color="#fff3e6" intensity={1.38} />
            <directionalLight position={[-3.2, 2.4, 1.6]} color="#e6eefb" intensity={0.48} />
            <directionalLight position={[0, 2.6, -3.2]} color="#ffe2c2" intensity={0.62} />
            <Figure key={brideId} id={brideId} walking={walking} x={-spacing} visible={view.focus !== 'groom'} customFaceUrl={brideFaceUrl} onStatus={onBride} />
            <Figure key={groomId} id={groomId} walking={walking} x={spacing} visible={view.focus !== 'bride'} customFaceUrl={groomFaceUrl} onStatus={onGroom} />
            <PreviewControls view={view} reconstructed={reconstructed} />
          </Canvas>
        </PreviewBoundary>
        {canvasStarted && (error || loading) && (
          <div className="pointer-events-none absolute inset-x-0 top-3 mx-auto flex w-fit items-center gap-2 rounded-full bg-white/95 px-3 py-2 text-xs font-semibold text-slate-800 shadow-sm" role="status">
            {error ? 'Chưa tải được nhân vật 3D' : <><Loader2 size={14} className="animate-spin" /> Đang tải nhân vật 3D</>}
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#e5d3c8] bg-white/90 p-2">
        <div className="flex flex-wrap items-center gap-1" aria-label="Điều khiển góc nhìn">
          {cameraActions.map(({ action, label: title, icon: Icon }) => (
            <button key={action} type="button" aria-label={title} title={title} onClick={() => cameraAction(action)} className="grid h-10 w-10 place-items-center rounded-lg text-slate-700 hover:bg-rose-50 focus-visible:outline-rose-600">
              <Icon size={17} aria-hidden="true" />
            </button>
          ))}
        </div>
        <button type="button" aria-pressed={walking} disabled={loading || error} onClick={() => setWalking((value) => !value)} className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-rose-50 px-2.5 text-xs font-bold text-rose-800 disabled:opacity-50 aria-pressed:bg-rose-700 aria-pressed:text-white">
          <Footprints size={15} aria-hidden="true" />
          Thử bước đi
        </button>
        <div className="flex flex-wrap gap-1.5" aria-label="Xem cận mặt">
          <button type="button" aria-pressed={view.focus === 'bride'} onClick={() => cameraAction('bride')} className="min-h-10 rounded-lg bg-rose-50 px-2.5 text-xs font-bold text-rose-800 hover:bg-rose-100 aria-pressed:bg-rose-100">Cận cô dâu</button>
          <button type="button" aria-pressed={view.focus === 'groom'} onClick={() => cameraAction('groom')} className="min-h-10 rounded-lg bg-rose-50 px-2.5 text-xs font-bold text-rose-800 hover:bg-rose-100 aria-pressed:bg-rose-100">Cận chú rể</button>
        </div>
      </div>
    </div>
  );
}
