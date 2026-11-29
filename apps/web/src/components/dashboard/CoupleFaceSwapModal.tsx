'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Loader2, RotateCcw, Sparkles, Upload, X, ZoomIn, ZoomOut } from 'lucide-react';
import {
  CANONICAL_FACE,
  detectPortraitFaces,
  drawAlignedPortrait,
  exportAlignedPortraitWebp,
  uploadCoupleFacePortrait,
  type DetectedFaceFraming,
  type PortraitAlignParams,
} from '@/lib/faceAtlasBaker';

const PREVIEW_SIZE = 280;

export function CoupleFaceSwapModal({
  role,
  weddingSlug,
  onClose,
  onApplied,
}: {
  role: 'BRIDE' | 'GROOM';
  weddingSlug: string;
  onClose: () => void;
  onApplied: (publicUrl: string) => void;
}) {
  const roleLabel = role === 'BRIDE' ? 'Cô dâu' : 'Chú rể';
  const fileInputRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dragRef = useRef<{ x: number; y: number } | null>(null);
  const manualEditRef = useRef(false);

  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [faces, setFaces] = useState<DetectedFaceFraming[]>([]);
  const [selectedFaceIdx, setSelectedFaceIdx] = useState(0);
  const [params, setParams] = useState<PortraitAlignParams>({
    centerX: 256,
    centerY: 256,
    scale: 1,
    angleRad: 0,
  });
  const [detecting, setDetecting] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    manualEditRef.current = false;
    setDetecting(true);
    try {
      const objUrl = URL.createObjectURL(file);
      const loaded = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Không đọc được tệp ảnh này.'));
        el.src = objUrl;
      });
      URL.revokeObjectURL(objUrl);

      const minSide = Math.min(loaded.naturalWidth || loaded.width, loaded.naturalHeight || loaded.height);
      const fallbackScale = (CANONICAL_FACE.rightEye[0] - CANONICAL_FACE.leftEye[0]) / Math.max(40, minSide * 0.24);
      setParams({
        centerX: (loaded.naturalWidth || loaded.width) * 0.5,
        centerY: (loaded.naturalHeight || loaded.height) * 0.4,
        scale: fallbackScale,
        angleRad: 0,
      });
      setImg(loaded);
      const detected = await detectPortraitFaces(loaded);
      setFaces(detected);
      const initialIdx = role === 'GROOM' && detected.length >= 2 ? 1 : 0;
      setSelectedFaceIdx(initialIdx);
      const f = detected[initialIdx] ?? detected[0];
      if (f && !manualEditRef.current) {
        setParams({ centerX: f.centerX, centerY: f.centerY, scale: f.scale, angleRad: f.angleRad });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chưa mở được ảnh chân dung.');
    } finally {
      setDetecting(false);
    }
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !img) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    drawAlignedPortrait(ctx, img, PREVIEW_SIZE, params);

    // Draw semi-transparent alignment oval + eye/mouth guide overlay
    const s = PREVIEW_SIZE / CANONICAL_FACE.size;
    ctx.save();
    ctx.fillStyle = 'rgba(15, 23, 42, 0.34)';
    ctx.beginPath();
    ctx.rect(0, 0, PREVIEW_SIZE, PREVIEW_SIZE);
    ctx.ellipse(
      PREVIEW_SIZE * 0.5,
      PREVIEW_SIZE * 0.51,
      PREVIEW_SIZE * 0.25,
      PREVIEW_SIZE * 0.33,
      0,
      0,
      Math.PI * 2,
      true,
    );
    ctx.fill('evenodd');

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.ellipse(PREVIEW_SIZE * 0.5, PREVIEW_SIZE * 0.51, PREVIEW_SIZE * 0.25, PREVIEW_SIZE * 0.33, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Eye & mouth target markers
    ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(244, 63, 94, 0.9)';
    ctx.lineWidth = 1.5;
    for (const [ex, ey] of [CANONICAL_FACE.leftEye, CANONICAL_FACE.rightEye]) {
      const px = ex * s;
      const py = ey * s;
      ctx.beginPath();
      ctx.moveTo(px - 7, py);
      ctx.lineTo(px + 7, py);
      ctx.moveTo(px, py - 5);
      ctx.lineTo(px, py + 5);
      ctx.stroke();
    }
    const mx = CANONICAL_FACE.mouth[0] * s;
    const my = CANONICAL_FACE.mouth[1] * s;
    ctx.beginPath();
    ctx.moveTo(mx - 14, my);
    ctx.lineTo(mx + 14, my);
    ctx.stroke();
    ctx.restore();
  }, [img, params]);

  const handlePickFace = (idx: number) => {
    const f = faces[idx];
    if (!f) return;
    setSelectedFaceIdx(idx);
    setParams({ centerX: f.centerX, centerY: f.centerY, scale: f.scale, angleRad: f.angleRad });
  };

  const handleApply = async () => {
    if (!img) return;
    setUploading(true);
    setError('');
    try {
      const blob = await exportAlignedPortraitWebp(img, params);
      const url = await uploadCoupleFacePortrait(weddingSlug, blob);
      onApplied(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tải được khuôn mặt.');
    } finally {
      setUploading(false);
    }
  };

  const baseScale = faces[selectedFaceIdx]?.scale ?? 1;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="face-swap-modal-title"
    >
      <div className="w-full max-w-md overflow-hidden rounded-3xl border border-amber-200 bg-[#FFFDF8] shadow-2xl">
        <div className="flex items-center justify-between border-b border-amber-100 px-5 py-4">
          <div>
            <h3 id="face-swap-modal-title" className="text-base font-bold text-slate-900">
              Ghép khuôn mặt {roleLabel} 3D
            </h3>
            <p className="mt-0.5 text-xs text-slate-600">
              Dùng ảnh chụp rõ mặt nhìn thẳng. Tóc, tai &amp; 10 bộ lễ phục 3D tự giữ nguyên góc 360°.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="grid h-9 w-9 place-items-center rounded-full text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={handleFileChange}
            className="hidden"
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 text-xs font-bold text-rose-800 hover:bg-rose-100"
            >
              <Upload className="h-3.5 w-3.5" />
              {img ? 'Chọn ảnh khác' : 'Tải ảnh chân dung'}
            </button>

            {faces.length >= 2 && (
              <div className="flex flex-wrap gap-1.5">
                {faces.map((f, idx) => (
                  <button
                    key={f.label}
                    type="button"
                    onClick={() => handlePickFace(idx)}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                      selectedFaceIdx === idx
                        ? 'border-rose-600 bg-rose-600 text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-rose-300'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {!img ? (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex h-[280px] w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-amber-300 bg-[#FFF8EA] px-6 text-center transition hover:border-rose-400 hover:bg-rose-50/40"
            >
              <Sparkles className="h-7 w-7 text-rose-600" />
              <span className="text-sm font-bold text-slate-900">Chọn ảnh selfie hoặc ảnh cưới hai bạn</span>
              <span className="max-w-xs text-xs text-slate-600">
                Nếu tải ảnh chụp chung 2 người, hệ thống tự tách từng khuôn mặt để chọn cho Cô dâu / Chú rể.
              </span>
            </button>
          ) : (
            <>
              <div className="relative mx-auto w-fit overflow-hidden rounded-2xl border border-[#e5d3c8] shadow-inner">
                <canvas
                  ref={canvasRef}
                  width={PREVIEW_SIZE}
                  height={PREVIEW_SIZE}
                  style={{ touchAction: 'none' }}
                  className="block cursor-grab active:cursor-grabbing"
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    dragRef.current = { x: e.clientX, y: e.clientY };
                  }}
                  onPointerMove={(e) => {
                    if (!dragRef.current) return;
                    const dx = e.clientX - dragRef.current.x;
                    const dy = e.clientY - dragRef.current.y;
                    dragRef.current = { x: e.clientX, y: e.clientY };
                    const factor = (PREVIEW_SIZE / CANONICAL_FACE.size) * params.scale;
                    const cos = Math.cos(params.angleRad);
                    const sin = Math.sin(params.angleRad);
                    const imgDx = (dx * cos + dy * sin) / factor;
                    const imgDy = (-dx * sin + dy * cos) / factor;
                    manualEditRef.current = true;
                    setParams((prev) => ({
                      ...prev,
                      centerX: prev.centerX - imgDx,
                      centerY: prev.centerY - imgDy,
                    }));
                  }}
                  onPointerUp={() => {
                    dragRef.current = null;
                  }}
                  onPointerCancel={() => {
                    dragRef.current = null;
                  }}
                />
                {detecting && (
                  <div className="pointer-events-none absolute right-2 top-2 rounded-full bg-white/90 px-2.5 py-1 text-[11px] font-semibold text-slate-800 shadow">
                    <span className="inline-flex items-center gap-1">
                      <Loader2 className="h-3 w-3 animate-spin text-rose-600" /> Đang nhận diện…
                    </span>
                  </div>
                )}
              </div>

              <p className="text-center text-[11px] text-slate-600">
                Kéo ảnh để đưa <strong>2 mắt &amp; miệng</strong> khớp với dấu chấm đỏ trên khung bầu dục.
              </p>

              <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3 text-xs">
                <label className="flex items-center gap-2">
                  <ZoomOut className="h-3.5 w-3.5 text-slate-500" />
                  <span className="w-16 shrink-0 font-semibold text-slate-700">Thu phóng</span>
                  <input
                    type="range"
                    min={baseScale * 0.55}
                    max={baseScale * 1.8}
                    step={0.01}
                    value={params.scale}
                    onChange={(e) => {
                      manualEditRef.current = true;
                      setParams((p) => ({ ...p, scale: Number(e.target.value) }));
                    }}
                    className="w-full accent-rose-600"
                  />
                  <ZoomIn className="h-3.5 w-3.5 text-slate-500" />
                </label>

                <label className="flex items-center gap-2">
                  <RotateCcw className="h-3.5 w-3.5 text-slate-500" />
                  <span className="w-16 shrink-0 font-semibold text-slate-700">Xoay góc</span>
                  <input
                    type="range"
                    min={-0.55}
                    max={0.55}
                    step={0.01}
                    value={params.angleRad}
                    onChange={(e) => {
                      manualEditRef.current = true;
                      setParams((p) => ({ ...p, angleRad: Number(e.target.value) }));
                    }}
                    className="w-full accent-rose-600"
                  />
                  <button
                    type="button"
                    onClick={() => handlePickFace(selectedFaceIdx)}
                    className="shrink-0 rounded-md border border-slate-200 px-2 py-0.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
                  >
                    Căn lại
                  </button>
                </label>
              </div>
            </>
          )}

          {error && (
            <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
              {error}
            </p>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-amber-100 bg-white px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="min-h-10 rounded-xl px-4 text-xs font-semibold text-slate-600 hover:bg-slate-100"
          >
            Huỷ
          </button>
          <button
            type="button"
            disabled={!img || uploading}
            onClick={handleApply}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-rose-700 px-5 text-xs font-bold text-white hover:bg-rose-800 disabled:opacity-45"
          >
            {uploading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Áp dụng khuôn mặt
          </button>
        </div>
      </div>
    </div>
  );
}
