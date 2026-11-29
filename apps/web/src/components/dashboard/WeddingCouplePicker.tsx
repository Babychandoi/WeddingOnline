'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';
import { Check, Loader2, RotateCcw, Sparkles } from 'lucide-react';
import { WEDDING_WARDROBE } from '@dco/shared';
import { weddingPhotoRigEnabled } from '../three/weddingPhotoRig';
import { CoupleFaceSwapModal } from './CoupleFaceSwapModal';

const WeddingCouplePreview = dynamic(() => import('../three/WeddingCouplePreview'), {
  ssr: false,
  loading: () => <div className="grid h-[338px] place-items-center rounded-2xl bg-[#f7ebe2] text-sm text-slate-600 sm:h-[390px]" role="status"><Loader2 className="animate-spin" aria-label="Đang mở bản xem trước 3D" /></div>,
});

export function WeddingCouplePicker({
  weddingSlug,
  brideId,
  groomId,
  brideFaceUrl,
  groomFaceUrl,
  onSelect,
  onChangeFaces,
  disabled,
}: {
  weddingSlug: string;
  brideId: string;
  groomId: string;
  brideFaceUrl?: string | null;
  groomFaceUrl?: string | null;
  onSelect: (bride: string, groom: string) => void;
  onChangeFaces?: (brideFaceUrl: string | null, groomFaceUrl: string | null) => void;
  disabled?: boolean;
}) {
  const selection = WEDDING_WARDROBE.find(({ bride, groom }) => bride.id === brideId && groom.id === groomId);
  const [preview, setPreview] = useState(() => selection ?? WEDDING_WARDROBE[0]);
  const [showReference, setShowReference] = useState(false);
  const [faceModalRole, setFaceModalRole] = useState<'BRIDE' | 'GROOM' | null>(null);
  const alreadySelected = selection?.id === preview.id;
  const reconstructed = weddingPhotoRigEnabled;

  return (
    <section aria-labelledby="wedding-couple-title" className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 id="wedding-couple-title" className="text-lg font-bold text-slate-900">Cô dâu &amp; chú rể trong sảnh</h3>
          <p className="mt-1 text-sm text-slate-600">Mở một bộ để xem trước hoặc tải ảnh ghép khuôn mặt thật của hai bạn. Kéo để xoay 360°, bấm “Thử bước đi” để kiểm tra dáng váy &amp; tà áo dài.</p>
        </div>
        {selection && <p className="text-xs font-semibold text-emerald-700" role="status">Đã chọn {selection.label}</p>}
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:items-start">
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-1.5" aria-label="Đối chiếu mẫu cưới">
            {[
              { reference: false, label: 'Xem trước 3D' },
              { reference: true, label: 'Ảnh Flow' },
            ].map(({ reference, label }) => (
              <button
                key={label}
                type="button"
                aria-pressed={showReference === reference}
                onClick={() => setShowReference(reference)}
                className={`min-h-10 rounded-lg border px-3 text-xs font-semibold ${showReference === reference ? 'border-rose-200 bg-rose-50 text-rose-800' : 'border-slate-200 bg-white text-slate-600 hover:border-rose-300'}`}
              >
                {label}
              </button>
            ))}
          </div>
          {showReference ? (
            <figure className="h-[338px] overflow-hidden rounded-2xl border border-[#e5d3c8] bg-[#f7ebe2] sm:h-[390px]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={preview.image} alt={`Ảnh Flow toàn thân · ${preview.label}`} width={540} height={720} className="h-full w-full object-contain" />
            </figure>
          ) : (
            <WeddingCouplePreview
              label={preview.label}
              brideId={preview.bride.id}
              groomId={preview.groom.id}
              brideFaceUrl={brideFaceUrl}
              groomFaceUrl={groomFaceUrl}
              reconstructed={reconstructed}
            />
          )}
        </div>

        <div className="min-w-0 space-y-3">
          {/* Custom Face-Swap controls */}
          {onChangeFaces && (
            <div className="grid gap-2.5 rounded-2xl border border-amber-200 bg-[#FFF8EA] p-3 sm:grid-cols-2">
              {([
                { role: 'BRIDE' as const, label: 'Mặt cô dâu 3D', faceUrl: brideFaceUrl },
                { role: 'GROOM' as const, label: 'Mặt chú rể 3D', faceUrl: groomFaceUrl },
              ]).map(({ role, label, faceUrl }) => (
                <div key={role} className="flex items-center gap-2.5 rounded-xl border border-amber-200/80 bg-white p-2">
                  {faceUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={faceUrl} alt={label} width={44} height={44} className="h-11 w-11 shrink-0 rounded-full border border-rose-200 object-cover" />
                  ) : (
                    <div className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-rose-50 text-rose-600">
                      <Sparkles className="h-4 w-4" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-bold text-slate-900">{label}</p>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => setFaceModalRole(role)}
                        className="rounded-lg bg-rose-50 px-2 py-1 text-[11px] font-bold text-rose-800 hover:bg-rose-100 disabled:opacity-50"
                      >
                        {faceUrl ? 'Đổi ảnh' : 'Tải ảnh ghép mặt'}
                      </button>
                      {faceUrl && (
                        <button
                          type="button"
                          disabled={disabled}
                          title="Dùng lại mặt mẫu mặc định"
                          onClick={() =>
                            onChangeFaces(
                              role === 'BRIDE' ? null : brideFaceUrl ?? null,
                              role === 'GROOM' ? null : groomFaceUrl ?? null,
                            )
                          }
                          className="inline-flex items-center gap-0.5 rounded-lg border border-slate-200 px-1.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
                        >
                          <RotateCcw className="h-3 w-3" /> Mẫu gốc
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-100 bg-[#fffaf6] px-3 py-2.5">
            <div className="min-w-0" aria-live="polite">
              <p className="text-sm font-bold text-slate-900">{preview.label}</p>
              <p className="text-xs text-slate-600">{preview.description}</p>
            </div>
            <button
              type="button"
              disabled={disabled || alreadySelected}
              onClick={() => onSelect(preview.bride.id, preview.groom.id)}
              className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl bg-rose-700 px-4 text-xs font-bold text-white hover:bg-rose-800 disabled:bg-rose-100 disabled:text-rose-900"
            >
              {alreadySelected && <Check size={14} aria-hidden="true" />}
              {alreadySelected ? 'Đã chọn bộ này' : 'Chọn bộ này'}
            </button>
          </div>

          <ul aria-label="10 bộ cưới" className="grid snap-x auto-cols-[minmax(7rem,29%)] grid-flow-col gap-2 overflow-x-auto pb-2 sm:auto-cols-[minmax(7rem,20%)] lg:grid-flow-row lg:grid-cols-5 lg:overflow-visible">
            {WEDDING_WARDROBE.map((look) => (
              <li key={look.id} className="min-w-0 snap-start">
                <button
                  type="button"
                  aria-pressed={look.id === preview.id}
                  onClick={() => setPreview(look)}
                  className={`relative flex h-full w-full flex-col overflow-hidden rounded-xl border-2 bg-white text-left transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-700 ${look.id === preview.id ? 'border-rose-700 ring-2 ring-rose-200' : 'border-slate-200 hover:border-rose-400'}`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={look.image} alt="" width={540} height={720} loading="lazy" decoding="async" className="aspect-[3/4] w-full bg-[#e4d6c7] object-cover" />
                  {look.id === selection?.id && <span className="absolute right-1.5 top-1.5 grid h-6 w-6 place-items-center rounded-full bg-emerald-700 text-white" aria-label="Bộ đang chọn"><Check size={15} aria-hidden="true" /></span>}
                  <span className="px-2 py-2 text-xs font-semibold text-slate-800">{look.label}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {faceModalRole && onChangeFaces && (
        <CoupleFaceSwapModal
          role={faceModalRole}
          weddingSlug={weddingSlug}
          onClose={() => setFaceModalRole(null)}
          onApplied={(publicUrl) => {
            if (faceModalRole === 'BRIDE') {
              onChangeFaces(publicUrl, groomFaceUrl ?? null);
            } else {
              onChangeFaces(brideFaceUrl ?? null, publicUrl);
            }
            setFaceModalRole(null);
          }}
        />
      )}
    </section>
  );
}
