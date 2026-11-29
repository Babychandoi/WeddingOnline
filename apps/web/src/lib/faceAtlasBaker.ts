import { DEFAULT_HEAD_UV_ANCHOR, HEAD_UV_ANCHORS } from '@dco/shared';
import * as THREE from 'three';

export const CANONICAL_FACE = {
  size: 512,
  leftEye: [192, 204] as const,
  rightEye: [320, 204] as const,
  mouth: [256, 334] as const,
};

export interface DetectedFaceFraming {
  label: string;
  centerX: number;
  centerY: number;
  /** Desired zoom multiplier relative to default framing (= eyeDist / 128) */
  scale: number;
  angleRad: number;
}

export interface PortraitAlignParams {
  centerX: number;
  centerY: number;
  scale: number;
  angleRad: number;
}

const HEAD_SIZE = 1024;
const bakedHeadCache = new Map<string, Promise<THREE.CanvasTexture>>();

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(lo: number, hi: number, v: number): number {
  const t = clamp((v - lo) / Math.max(1e-6, hi - lo), 0, 1);
  return t * t * (3 - 2 * t);
}

function defaultFraming(width: number, height: number): DetectedFaceFraming {
  const minSide = Math.min(width, height);
  return {
    label: 'Chính giữa (tự căn chỉnh)',
    centerX: width * 0.5,
    centerY: height * 0.4,
    scale: (CANONICAL_FACE.rightEye[0] - CANONICAL_FACE.leftEye[0]) / Math.max(40, minSide * 0.24),
    angleRad: 0,
  };
}

function framingFromEyes(
  label: string,
  leftEye: { x: number; y: number },
  rightEye: { x: number; y: number },
  mouthCenter?: { x: number; y: number },
): DetectedFaceFraming {
  const dx = rightEye.x - leftEye.x;
  const dy = rightEye.y - leftEye.y;
  const eyeDist = Math.max(20, Math.hypot(dx, dy));
  const angleRad = -Math.atan2(dy, dx);
  const scale = (CANONICAL_FACE.rightEye[0] - CANONICAL_FACE.leftEye[0]) / eyeDist;
  const midX = (leftEye.x + rightEye.x) * 0.5;
  const midY = (leftEye.y + rightEye.y) * 0.5;
  // Target canonical anchor has center [256, 256], while mid-eye is at [256, 204] (-52px)
  const cosA = Math.cos(angleRad);
  const sinA = Math.sin(angleRad);
  // Inverse rotation of (0, +52 / scale) in image space maps mid-eye down toward nose bridge (~y=256)
  const shiftLocalY = mouthCenter ? Math.min(68, Math.max(36, Math.hypot(mouthCenter.x - midX, mouthCenter.y - midY) * 0.4 * scale)) : 52;
  const invX = -sinA * (shiftLocalY / scale);
  const invY = cosA * (shiftLocalY / scale);
  return {
    label,
    centerX: midX + invX,
    centerY: midY + invY,
    scale,
    angleRad,
  };
}

interface FaceLandmarkerInstance {
  detect: (img: HTMLImageElement) => { faceLandmarks?: Array<Array<{ x: number; y: number }>> };
}

let cachedLandmarkerPromise: Promise<FaceLandmarkerInstance> | null = null;

function getSharedLandmarker(): Promise<FaceLandmarkerInstance> {
  if (cachedLandmarkerPromise) return cachedLandmarkerPromise;
  const initPromise = (async () => {
    const mp = await import('@mediapipe/tasks-vision');
    const vision = await mp.FilesetResolver.forVisionTasks('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision/wasm');
    return mp.FaceLandmarker.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
        delegate: 'CPU',
      },
      runningMode: 'IMAGE',
      numFaces: 4,
    }) as Promise<FaceLandmarkerInstance>;
  })();
  cachedLandmarkerPromise = initPromise.catch((err) => {
    cachedLandmarkerPromise = null;
    throw err;
  });
  return cachedLandmarkerPromise;
}

async function detectWithMediaPipe(img: HTMLImageElement): Promise<DetectedFaceFraming[]> {
  const landmarker = await Promise.race([
    getSharedLandmarker(),
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error('mediapipe-timeout')), 3500)),
  ]);
  const res = landmarker.detect(img);
  const faces = res?.faceLandmarks ?? [];
  if (!faces.length) return [];
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  return faces
    .map((lm: Array<{ x: number; y: number }>, idx: number) => {
      // Landmarks: left eye inner/outer (33, 133), right eye inner/outer (362, 263), lips (13, 14)
      const lx = ((lm[33]?.x ?? 0.4) + (lm[133]?.x ?? 0.45)) * 0.5 * w;
      const ly = ((lm[33]?.y ?? 0.4) + (lm[133]?.y ?? 0.4)) * 0.5 * h;
      const rx = ((lm[362]?.x ?? 0.55) + (lm[263]?.x ?? 0.6)) * 0.5 * w;
      const ry = ((lm[362]?.y ?? 0.4) + (lm[263]?.y ?? 0.4)) * 0.5 * h;
      const mx = ((lm[13]?.x ?? 0.5) + (lm[14]?.x ?? 0.5)) * 0.5 * w;
      const my = ((lm[13]?.y ?? 0.55) + (lm[14]?.y ?? 0.55)) * 0.5 * h;
      const left = lx <= rx ? { x: lx, y: ly } : { x: rx, y: ry };
      const right = lx <= rx ? { x: rx, y: ry } : { x: lx, y: ly };
      return framingFromEyes(`Khuôn mặt ${idx + 1}`, left, right, { x: mx, y: my });
    })
    .sort((a: DetectedFaceFraming, b: DetectedFaceFraming) => a.centerX - b.centerX)
    .map((f: DetectedFaceFraming, idx: number) => ({ ...f, label: `Khuôn mặt ${idx + 1}` }));
}

async function detectWithBrowserApi(img: HTMLImageElement): Promise<DetectedFaceFraming[]> {
  const Ctor = (window as unknown as {
    FaceDetector?: new (opts?: { maxDetectedFaces?: number }) => {
      detect: (source: CanvasImageSource) => Promise<Array<{
        boundingBox: DOMRectReadOnly;
        landmarks?: Array<{ type?: string; locations: Array<{ x: number; y: number }> }>;
      }>>;
    };
  }).FaceDetector;
  if (!Ctor) return [];
  const detector = new Ctor({ maxDetectedFaces: 4 });
  const detected = await detector.detect(img);
  if (!detected.length) return [];
  return detected
    .map((face, idx) => {
      const box = face.boundingBox;
      const eyes = face.landmarks?.filter((l) => l.type === 'eye').flatMap((l) => l.locations) ?? [];
      if (eyes.length >= 2) {
        const sorted = [...eyes].sort((a, b) => a.x - b.x);
        const mouth = face.landmarks?.find((l) => l.type === 'mouth')?.locations[0];
        return framingFromEyes(`Khuôn mặt ${idx + 1}`, sorted[0], sorted[sorted.length - 1], mouth);
      }
      const scale = (CANONICAL_FACE.rightEye[0] - CANONICAL_FACE.leftEye[0]) / Math.max(30, box.width * 0.36);
      return {
        label: `Khuôn mặt ${idx + 1}`,
        centerX: box.x + box.width * 0.5,
        centerY: box.y + box.height * 0.48,
        scale,
        angleRad: 0,
      };
    })
    .sort((a, b) => a.centerX - b.centerX)
    .map((f, idx) => ({ ...f, label: `Khuôn mặt ${idx + 1}` }));
}

function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms)),
  ]);
}

export async function detectPortraitFaces(img: HTMLImageElement): Promise<DetectedFaceFraming[]> {
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  return withTimeout(
    (async () => {
      try {
        const mpFaces = await detectWithMediaPipe(img);
        if (mpFaces.length > 0) return mpFaces;
      } catch {
        // Fall back silently when offline or CDN blocked
      }
      try {
        const nativeFaces = await withTimeout(detectWithBrowserApi(img), 1200, []);
        if (nativeFaces.length > 0) return nativeFaces;
      } catch {
        // Browser FaceDetector not available
      }
      return [defaultFraming(w, h)];
    })(),
    3800,
    [defaultFraming(w, h)],
  );
}

export function drawAlignedPortrait(
  ctx: CanvasRenderingContext2D,
  img: CanvasImageSource,
  canvasSize: number,
  params: PortraitAlignParams,
): void {
  const factor = canvasSize / CANONICAL_FACE.size;
  ctx.clearRect(0, 0, canvasSize, canvasSize);
  ctx.fillStyle = '#d9b59e';
  ctx.fillRect(0, 0, canvasSize, canvasSize);
  ctx.save();
  ctx.translate(canvasSize * 0.5, canvasSize * 0.5);
  ctx.rotate(params.angleRad);
  ctx.scale(params.scale * factor, params.scale * factor);
  ctx.drawImage(img, -params.centerX, -params.centerY);
  ctx.restore();
}

export async function exportAlignedPortraitWebp(
  img: HTMLImageElement,
  params: PortraitAlignParams,
): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = CANONICAL_FACE.size;
  canvas.height = CANONICAL_FACE.size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('CANVAS_UNAVAILABLE');
  drawAlignedPortrait(ctx, img, CANONICAL_FACE.size, params);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', 0.88));
  if (!blob) throw new Error('EXPORT_WEBP_FAILED');
  return blob;
}

export async function uploadCoupleFacePortrait(slug: string, blob: Blob): Promise<string> {
  const res = await fetch(`/api/r2/face?slug=${encodeURIComponent(slug)}`, {
    method: 'POST',
    headers: { 'Content-Type': blob.type || 'image/webp' },
    body: blob,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.publicUrl) {
    throw new Error(
      data.error === 'HOST_ONLY'
        ? 'Chỉ cô dâu, chú rể hoặc chủ tiệc mới đổi được khuôn mặt.'
        : data.error === 'OAUTH_REQUIRED'
        ? 'Phiên đăng nhập đã hết, bạn đăng nhập lại nhé.'
        : data.error === 'TOO_MANY_REQUESTS'
        ? 'Bạn thao tác hơi nhanh, chờ vài phút thử lại nhé.'
        : 'Chưa tải được ảnh khuôn mặt lên kho lưu trữ.',
    );
  }
  return data.publicUrl as string;
}

function loadPortraitImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (!url.startsWith('/')) img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('LOAD_CUSTOM_FACE_FAILED'));
    img.src = url;
  });
}

function medianRgbZone(
  data: Uint8ClampedArray,
  size: number,
  x0: number,
  x1: number,
  y0: number,
  y1: number,
): [number, number, number] {
  const rs: number[] = [];
  const gs: number[] = [];
  const bs: number[] = [];
  const ix0 = Math.max(0, Math.floor(x0));
  const ix1 = Math.min(size - 1, Math.ceil(x1));
  const iy0 = Math.max(0, Math.floor(y0));
  const iy1 = Math.min(size - 1, Math.ceil(y1));
  for (let y = iy0; y <= iy1; y += 2) {
    for (let x = ix0; x <= ix1; x += 2) {
      const idx = (y * size + x) * 4;
      rs.push(data[idx]);
      gs.push(data[idx + 1]);
      bs.push(data[idx + 2]);
    }
  }
  if (!rs.length) return [210, 170, 145];
  rs.sort((a, b) => a - b);
  gs.sort((a, b) => a - b);
  bs.sort((a, b) => a - b);
  const mid = rs.length >> 1;
  return [rs[mid], gs[mid], bs[mid]];
}

/**
 * Composites a pre-aligned 512x512 custom face portrait onto the loaded Rocketbox 1024x1024 head UV atlas.
 * Preserves 3D ears, eye-socket cutouts, jawline contours, and 360-degree hair.
 */
export function composeCustomHeadTexture(
  baseImage: CanvasImageSource,
  baseId: string,
  portraitUrl: string,
): Promise<THREE.CanvasTexture> {
  const cacheKey = `${baseId}::${portraitUrl}`;
  const cached = bakedHeadCache.get(cacheKey);
  if (cached) return cached;

  const pending = loadPortraitImage(portraitUrl)
    .then((portrait) => {
      const anchors = HEAD_UV_ANCHORS[baseId] ?? DEFAULT_HEAD_UV_ANCHOR;
      const scaleUv = HEAD_SIZE / 256;
      const left: [number, number] = [anchors[0][0] * scaleUv, anchors[0][1] * scaleUv];
      const right: [number, number] = [anchors[1][0] * scaleUv, anchors[1][1] * scaleUv];
      const mouth: [number, number] = [anchors[2][0] * scaleUv, anchors[2][1] * scaleUv];
      const mid: [number, number] = [(left[0] + right[0]) * 0.5, (left[1] + right[1]) * 0.5];

      // 1. Draw base Rocketbox head atlas rotated 180 deg upright
      const baseCanvas = document.createElement('canvas');
      baseCanvas.width = HEAD_SIZE;
      baseCanvas.height = HEAD_SIZE;
      const baseCtx = baseCanvas.getContext('2d')!;
      baseCtx.translate(HEAD_SIZE, HEAD_SIZE);
      baseCtx.rotate(Math.PI);
      baseCtx.drawImage(baseImage, 0, 0, HEAD_SIZE, HEAD_SIZE);
      const baseData = baseCtx.getImageData(0, 0, HEAD_SIZE, HEAD_SIZE).data;

      // 2. Affine-align canonical 512x512 portrait (leftEye, rightEye, mouth) onto Rocketbox UV eye/mouth anchors
      // Build inverse matrix mapping canonical face triangle -> destination UV anchors:
      // Since canonical eyes are horizontal (y = 204) and symmetrical around x = 256,
      // compute exact 2x3 affine matrix via Cramer's rule on [leftEye, rightEye, mouth].
      const [sx0, sy0] = CANONICAL_FACE.leftEye;
      const [sx1, sy1] = CANONICAL_FACE.rightEye;
      const [sx2, sy2] = CANONICAL_FACE.mouth;
      const [dx0, dy0] = left;
      const [dx1, dy1] = right;
      const [dx2, dy2] = mouth;
      const det = sx0 * (sy1 - sy2) - sy0 * (sx1 - sx2) + (sx1 * sy2 - sx2 * sy1);
      const a = (dx0 * (sy1 - sy2) - sy0 * (dx1 - dx2) + (dx1 * sy2 - dx2 * sy1)) / det;
      const c = (sx0 * (dx1 - dx2) - dx0 * (sx1 - sx2) + (sx1 * dx2 - sx2 * dx1)) / det;
      const e = (sx0 * (sy1 * dx2 - sy2 * dx1) - sy0 * (sx1 * dx2 - sx2 * dx1) + dx0 * (sx1 * sy2 - sx2 * sy1)) / det;
      const b = (dy0 * (sy1 - sy2) - sy0 * (dy1 - dy2) + (dy1 * sy2 - dy2 * sy1)) / det;
      const d = (sx0 * (dy1 - dy2) - dy0 * (sx1 - sx2) + (sx1 * dy2 - sx2 * dy1)) / det;
      const f = (sx0 * (sy1 * dy2 - sy2 * dy1) - sy0 * (sx1 * dy2 - sx2 * dy1) + dy0 * (sx1 * sy2 - sx2 * sy1)) / det;

      const warpedCanvas = document.createElement('canvas');
      warpedCanvas.width = HEAD_SIZE;
      warpedCanvas.height = HEAD_SIZE;
      const warpedCtx = warpedCanvas.getContext('2d')!;
      warpedCtx.setTransform(a, b, c, d, e, f);
      warpedCtx.drawImage(portrait, 0, 0);
      warpedCtx.setTransform(1, 0, 0, 1, 0, 0);
      const warpedData = warpedCtx.getImageData(0, 0, HEAD_SIZE, HEAD_SIZE).data;

      // Low-frequency blurred canvases for seamless skin color matching
      const baseLowCanvas = document.createElement('canvas');
      baseLowCanvas.width = HEAD_SIZE;
      baseLowCanvas.height = HEAD_SIZE;
      const baseLowCtx = baseLowCanvas.getContext('2d')!;
      baseLowCtx.filter = 'blur(18px)';
      baseLowCtx.drawImage(baseCanvas, 0, 0);
      const baseLowData = baseLowCtx.getImageData(0, 0, HEAD_SIZE, HEAD_SIZE).data;

      const warpedLowCanvas = document.createElement('canvas');
      warpedLowCanvas.width = HEAD_SIZE;
      warpedLowCanvas.height = HEAD_SIZE;
      const warpedLowCtx = warpedLowCanvas.getContext('2d')!;
      warpedLowCtx.filter = 'blur(18px)';
      warpedLowCtx.drawImage(warpedCanvas, 0, 0);
      const warpedLowData = warpedLowCtx.getImageData(0, 0, HEAD_SIZE, HEAD_SIZE).data;

      // 3. Harmonize base skin + blend inner T-zone portrait
      const photoSkin = medianRgbZone(
        warpedData,
        HEAD_SIZE,
        mid[0] - 0.045 * HEAD_SIZE,
        mid[0] + 0.045 * HEAD_SIZE,
        mid[1] + 0.012 * HEAD_SIZE,
        mouth[1] - 0.018 * HEAD_SIZE,
      );
      const baseSkin = medianRgbZone(
        baseData,
        HEAD_SIZE,
        mid[0] - 0.045 * HEAD_SIZE,
        mid[0] + 0.045 * HEAD_SIZE,
        mid[1] + 0.012 * HEAD_SIZE,
        mouth[1] - 0.018 * HEAD_SIZE,
      );
      const shiftR = clamp((photoSkin[0] - baseSkin[0]) * 0.48, -28, 28);
      const shiftG = clamp((photoSkin[1] - baseSkin[1]) * 0.48, -28, 28);
      const shiftB = clamp((photoSkin[2] - baseSkin[2]) * 0.48, -28, 28);

      const outImg = baseCtx.createImageData(HEAD_SIZE, HEAD_SIZE);
      const out = outImg.data;
      const cx = mid[0];
      const cy = mid[1] + 0.032 * HEAD_SIZE;
      const rx = 0.098 * HEAD_SIZE;
      const ry = 0.144 * HEAD_SIZE;
      const eyeRx = 0.032 * HEAD_SIZE;
      const eyeRy = 0.017 * HEAD_SIZE;

      for (let y = 0; y < HEAD_SIZE; y++) {
        const yCut = 1 - smoothstep(0.74 * HEAD_SIZE, 0.84 * HEAD_SIZE, y);
        for (let x = 0; x < HEAD_SIZE; x++) {
          const i = (y * HEAD_SIZE + x) * 4;
          const br = baseData[i];
          const bg = baseData[i + 1];
          const bb = baseData[i + 2];
          const origLuma = br * 0.299 + bg * 0.587 + bb * 0.114;

          const skinChroma =
            smoothstep(62, 105, origLuma) *
            smoothstep(-4, 14, br - bg) *
            smoothstep(-8, 12, bg - bb) *
            yCut;

          const hr = clamp(br + shiftR * skinChroma, 0, 255);
          const hg = clamp(bg + shiftG * skinChroma, 0, 255);
          const hb = clamp(bb + shiftB * skinChroma, 0, 255);

          const dx = (x - cx) / rx;
          const dy = (y - cy) / ry;
          const r2 = dx * dx + dy * dy;

          if (r2 >= 1) {
            out[i] = hr;
            out[i + 1] = hg;
            out[i + 2] = hb;
            out[i + 3] = 255;
            continue;
          }

          const wr = warpedData[i];
          const wg = warpedData[i + 1];
          const wb = warpedData[i + 2];
          const warpedLuma = wr * 0.4 + wg * 0.48 + wb * 0.12;

          let blend = (1 - smoothstep(0.28, 1.0, r2)) * 0.94 * smoothstep(38, 84, warpedLuma);
          const lEyeR2 = ((x - left[0]) / eyeRx) ** 2 + ((y - left[1]) / eyeRy) ** 2;
          const rEyeR2 = ((x - right[0]) / eyeRx) ** 2 + ((y - right[1]) / eyeRy) ** 2;
          blend *= (0.08 + 0.92 * smoothstep(0.38, 1.75, lEyeR2)) * (0.08 + 0.92 * smoothstep(0.38, 1.75, rEyeR2));

          // Blend high-frequency portrait features with harmonized skin on outer boundary, pure tone in center
          const centerW = 1 - smoothstep(0.08, 0.55, r2);
          const freqR = clamp(baseLowData[i] + shiftR * skinChroma + (wr - warpedLowData[i]), 0, 255);
          const freqG = clamp(baseLowData[i + 1] + shiftG * skinChroma + (wg - warpedLowData[i + 1]), 0, 255);
          const freqB = clamp(baseLowData[i + 2] + shiftB * skinChroma + (wb - warpedLowData[i + 2]), 0, 255);

          const globR = clamp(wr - shiftR * 0.72, 0, 255);
          const globG = clamp(wg - shiftG * 0.72, 0, 255);
          const globB = clamp(wb - shiftB * 0.72, 0, 255);

          const targetR = freqR + (globR - freqR) * centerW;
          const targetG = freqG + (globG - freqG) * centerW;
          const targetB = freqB + (globB - freqB) * centerW;

          out[i] = clamp(hr + (targetR - hr) * blend, 0, 255);
          out[i + 1] = clamp(hg + (targetG - hg) * blend, 0, 255);
          out[i + 2] = clamp(hb + (targetB - hb) * blend, 0, 255);
          out[i + 3] = 255;
        }
      }
      baseCtx.putImageData(outImg, 0, 0);

      // 4. Rotate 180 deg back to exact Rocketbox glTF UV layout (flipY = false)
      const finalCanvas = document.createElement('canvas');
      finalCanvas.width = HEAD_SIZE;
      finalCanvas.height = HEAD_SIZE;
      const finalCtx = finalCanvas.getContext('2d')!;
      finalCtx.translate(HEAD_SIZE, HEAD_SIZE);
      finalCtx.rotate(Math.PI);
      finalCtx.drawImage(baseCanvas, 0, 0);

      const tex = new THREE.CanvasTexture(finalCanvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.flipY = false;
      tex.anisotropy = 4;
      tex.needsUpdate = true;
      return tex;
    })
    .catch((err) => {
      bakedHeadCache.delete(cacheKey);
      throw err;
    });

  bakedHeadCache.set(cacheKey, pending);
  return pending;
}
