'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  BookOpen,
  Calendar,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Expand,
  Gift,
  MapPin,
  PartyPopper,
  Pause,
  Play,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { InvitationMemoryItem, Walkthrough3DTemplateId } from '@dco/shared';
import { usesCompactMobileScenery } from './walkthroughMobile';
import {
  CAMERA_FLIGHT_LABELS,
  GALLERY_LAYOUT_LABELS,
  formatShortDotsDate,
  formatWalkthroughDate,
  walkthrough3DTheme,
  type CameraFlightStyle3D,
} from './themes3d';
import {
  buildTourStations,
  type JoystickInput,
  type WalkthroughEventBoardItem,
  type WalkthroughPhotoItem,
} from './WalkthroughScene3D';
import { WalkthroughCardThumb } from './WalkthroughCardThumb';

const WalkthroughSceneCanvas = dynamic(
  () => import('./WalkthroughScene3D').then((m) => m.WalkthroughSceneCanvas),
  { ssr: false },
);

function supportsWalkthrough3D(): boolean {
  try {
    const context = document.createElement('canvas').getContext('webgl2');
    if (!context) return false;
    context.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}

const CAMERA_MODES = Object.keys(CAMERA_FLIGHT_LABELS) as CameraFlightStyle3D[];

export interface WalkthroughInvitationHeroProps {
  themeId: Walkthrough3DTemplateId;
  opened?: boolean;
  groom: string;
  bride: string;
  dateIso: string;
  guestName: string;
  greetingTemplate?: string;
  quote?: string;
  welcomeSubtitle?: string;
  coupleCutoutUrl?: string;
  photos: WalkthroughPhotoItem[];
  memories?: InvitationMemoryItem[];
  events?: WalkthroughEventBoardItem[];
  hallUrl: string | null;
  showEvents?: boolean;
  showRsvp?: boolean;
  showGift?: boolean;
  playing?: boolean;
  musicEnabled?: boolean;
  onToggleMusic?: () => void;
  demo?: boolean;
  editorMode?: boolean;
  onEditSpot?: (part: 'cover' | 'album' | 'events') => void;
  onOpenPhoto?: (index: number) => void;
  detailsAnchorId?: string;
}

export function WalkthroughInvitationHero({
  themeId,
  opened = true,
  groom,
  bride,
  dateIso,
  guestName,
  greetingTemplate,
  quote,
  welcomeSubtitle,
  coupleCutoutUrl,
  photos,
  memories = [],
  events = [],
  hallUrl,
  showEvents = true,
  showRsvp = true,
  showGift = true,
  playing = false,
  musicEnabled = false,
  onToggleMusic,
  demo = false,
  editorMode = false,
  onEditSpot,
  onOpenPhoto,
  detailsAnchorId = 'chi-tiet-thiep',
}: WalkthroughInvitationHeroProps) {
  const theme = walkthrough3DTheme(themeId);
  const [webglOk, setWebglOk] = useState<boolean | null>(null);
  const [stationIndex, setStationIndex] = useState(0);
  const [stationRevision, setStationRevision] = useState(0);
  const [freeWalkActive, setFreeWalkActive] = useState(false);
  const [inspectOpen, setInspectOpen] = useState(false);
  const [autoTour, setAutoTour] = useState(false);
  const [stationMenuOpen, setStationMenuOpen] = useState(false);
  const [celebrationBursts, setCelebrationBursts] = useState(0);
  const [cameraOverride, setCameraOverride] = useState<CameraFlightStyle3D | null>(null);

  const joystickRef = useRef<JoystickInput>({ x: 0, y: 0, active: false });
  const joyKnobRef = useRef<HTMLSpanElement>(null);
  const joyGestureRef = useRef<{ pointerId: number; centerX: number; centerY: number; radius: number } | null>(null);

  const enterFreeWalk = useCallback(() => {
    setAutoTour(false);
    setInspectOpen(false);
    setFreeWalkActive(true);
  }, []);

  useEffect(() => {
    setWebglOk(supportsWalkthrough3D());
  }, []);

  // Reset camera override when switching templates
  useEffect(() => {
    setCameraOverride(null);
  }, [themeId]);

  const activeCameraStyle = cameraOverride ?? theme.cameraStyle;

  const stations = useMemo(
    () =>
      buildTourStations({
        themeId,
        photoCount: photos.length,
        events,
      }),
    [themeId, photos.length, events],
  );

  useEffect(() => {
    setStationIndex((idx) => Math.min(stations.length - 1, Math.max(0, idx)));
  }, [stations.length]);

  const currentStation = stations[stationIndex] ?? stations[0];
  const shownPhotoCount = Math.min(6, photos.length);

  // Auto-launch celebratory sparkles when guest reaches the final Ceremony Stage ("Lễ đài")!
  useEffect(() => {
    if (currentStation?.kind === 'stage' && !freeWalkActive) {
      setCelebrationBursts((c) => c + 1);
    }
  }, [currentStation?.kind, freeWalkActive]);

  const goToStation = (idx: number, keepInspect = false) => {
    const nextIdx = ((idx % stations.length) + stations.length) % stations.length;
    setFreeWalkActive(false);
    setStationMenuOpen(false);
    setInspectOpen(keepInspect);
    setStationIndex(nextIdx);
    setStationRevision((r) => r + 1);
  };

  const inspectPhotoAt = (photoIdx: number) => {
    const found = stations.findIndex((s) => s.kind === 'photo' && s.photoIndex === photoIdx);
    if (found < 0) return;
    setAutoTour(false);
    setFreeWalkActive(false);
    setStationMenuOpen(false);
    setStationIndex(found);
    setInspectOpen(true);
    setStationRevision((r) => r + 1);
  };

  const inspectEventAt = (eventIdx: number) => {
    const found = stations.findIndex((s) => s.kind === 'event' && s.eventIndex === eventIdx);
    if (found < 0) return;
    setAutoTour(false);
    setFreeWalkActive(false);
    setStationMenuOpen(false);
    setStationIndex(found);
    setInspectOpen(true);
    setStationRevision((r) => r + 1);
  };

  const cycleCameraStyle = () => {
    const currIdx = CAMERA_MODES.indexOf(activeCameraStyle);
    const next = CAMERA_MODES[(currIdx + 1) % CAMERA_MODES.length];
    setCameraOverride(next);
  };

  useEffect(() => {
    if (!autoTour) return;
    const timer = window.setInterval(() => {
      setInspectOpen(false);
      setStationIndex((prev) => {
        if (prev >= stations.length - 1) {
          setAutoTour(false);
          return prev;
        }
        setStationRevision((r) => r + 1);
        return prev + 1;
      });
    }, 3400);
    return () => window.clearInterval(timer);
  }, [autoTour, stations.length]);

  const cleanGuest = guestName.trim() || 'bạn';
  const rawGreeting = greetingTemplate?.trim() || theme.defaultGreeting;
  const bubbleMsg = rawGreeting.includes('{khach}')
    ? rawGreeting.replace(/\{khach\}/g, cleanGuest)
    : guestName.trim()
      ? `Chào ${cleanGuest}! ${rawGreeting}`
      : rawGreeting;

  const fullDateLabel = formatWalkthroughDate(dateIso);
  const shortDotsDate = formatShortDotsDate(dateIso);
  const finalQuote = quote?.trim() || theme.sampleQuote;

  const daysUntilWedding = useMemo(() => {
    const t = Date.parse(dateIso);
    if (!Number.isFinite(t)) return null;
    const diff = Math.ceil((t - Date.now()) / (24 * 3600 * 1000));
    return diff > 0 ? diff : 0;
  }, [dateIso]);

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id) ?? document.getElementById(detailsAnchorId);
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const updateJoystickFromPointer = ({ pointerId, clientX, clientY }: React.PointerEvent<HTMLDivElement>) => {
    const gesture = joyGestureRef.current;
    if (gesture?.pointerId !== pointerId) return;
    const { centerX, centerY, radius } = gesture;
    let dx = clientX - centerX;
    let dy = clientY - centerY;
    const dist = Math.hypot(dx, dy);
    if (dist > radius) {
      dx *= radius / dist;
      dy *= radius / dist;
    }
    joystickRef.current.x = dx / radius;
    joystickRef.current.y = dy / radius;
    if (joyKnobRef.current) joyKnobRef.current.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
  };

  const startJoystick = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyGestureRef.current || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width === 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    joyGestureRef.current = {
      pointerId: e.pointerId,
      centerX: rect.left + rect.width / 2,
      centerY: rect.top + rect.height / 2,
      radius: rect.width * 0.34,
    };
    joystickRef.current.active = true;
    updateJoystickFromPointer(e);
    enterFreeWalk();
  };

  const resetJoystick = ({ pointerId }: React.PointerEvent<HTMLDivElement>) => {
    if (joyGestureRef.current?.pointerId !== pointerId) return;
    joyGestureRef.current = null;
    joystickRef.current.x = 0;
    joystickRef.current.y = 0;
    joystickRef.current.active = false;
    if (joyKnobRef.current) joyKnobRef.current.style.transform = '';
  };

  const activePhotoIndex = currentStation.kind === 'photo' ? (currentStation.photoIndex ?? 0) : null;
  const activePhoto = activePhotoIndex !== null ? photos[activePhotoIndex] : null;
  const activeMemory = useMemo(() => {
    if (activePhotoIndex === null || !activePhoto) return null;
    const matched = memories.find((m) => m.photoUrl && m.photoUrl === activePhoto.url) ?? memories[activePhotoIndex];
    return {
      year: matched?.year?.trim() || '',
      title: matched?.title?.trim() || activePhoto.caption?.trim() || `Kỷ niệm ${activePhotoIndex + 1}`,
      story:
        matched?.story?.trim() ||
        'Khoảnh khắc lưu giữ yêu thương trên hành trình về chung một nhà của hai chúng mình.',
    };
  }, [activePhoto, activePhotoIndex, memories]);

  const activeEventIndex = currentStation.kind === 'event' ? (currentStation.eventIndex ?? 0) : null;
  const activeEvent = activeEventIndex !== null ? events[activeEventIndex] : null;
  const musicButton = musicEnabled && onToggleMusic && (
    <button
      type="button"
      data-testid="walkthrough-music-btn"
      onClick={onToggleMusic}
      aria-label={playing ? 'Tắt nhạc cưới' : 'Bật nhạc cưới'}
      className="absolute right-3.5 top-3.5 z-30 grid h-[42px] w-[42px] place-items-center rounded-full border border-amber-300/55 bg-[#161834]/85 text-[#f6dc9c] shadow-lg backdrop-blur-md transition hover:scale-105 hover:bg-[#1e2147]"
    >
      {playing ? <Volume2 className="h-[18px] w-[18px]" /> : <VolumeX className="h-[18px] w-[18px]" />}
    </button>
  );

  if (webglOk === null) {
    return <div aria-busy="true" className="min-h-[460px]" style={{ backgroundColor: theme.cardBgTint }} />;
  }

  if (!webglOk) {
    return (
      <section
        data-testid="walkthrough-unavailable"
        aria-label="Thiệp cưới"
        className="relative mx-auto flex min-h-[460px] w-full max-w-[560px] flex-col items-center justify-center px-5 py-8 text-center text-white"
        style={{ backgroundColor: theme.cardBgTint }}
      >
        {musicButton}
        <div className="aspect-[4/5] w-full max-w-[330px] overflow-hidden rounded-2xl border border-amber-200/45">
          <WalkthroughCardThumb templateId={themeId} groom={groom} bride={bride} date={dateIso} coupleCutoutUrl={coupleCutoutUrl} showCameraStyle={false} />
        </div>
        <p role="status" className="mt-4 rounded-lg bg-black/45 px-3 py-2 text-sm text-white">
          Trình duyệt này không hỗ trợ chế độ đi dạo 3D.
        </p>
        {editorMode && onEditSpot ? (
          <button type="button" onClick={() => onEditSpot('cover')} className="mt-3 rounded-full bg-amber-200 px-5 py-2.5 text-sm font-bold text-slate-900">
            Chỉnh tên và lời chào
          </button>
        ) : (
          <button type="button" data-testid="walkthrough-details-btn" onClick={() => scrollToSection(detailsAnchorId)} className="mt-3 rounded-full bg-amber-200 px-5 py-2.5 text-sm font-bold text-slate-900">
            Xem chi tiết thiệp
          </button>
        )}
      </section>
    );
  }

  return (
    <section
      aria-label={`Trải nghiệm thiệp cưới 3D ${theme.nameVi}`}
      className={`relative mx-auto w-full select-none ${
        editorMode
          ? 'h-[620px] max-w-[560px]'
          : demo
            ? 'h-[calc(100dvh-56px)] min-h-[460px] w-full'
            : 'h-[100dvh] min-h-[460px] w-full'
      }`}
      style={{ backgroundColor: theme.cardBgTint }}
    >
      <div
        className={`relative h-full w-full overflow-hidden ${
          usesCompactMobileScenery(themeId) ? '[&_.backdrop-blur-md]:[backdrop-filter:none]' : ''
        }`}
        style={{ backgroundColor: theme.cardBgTint }}
      >
        <WalkthroughSceneCanvas
            themeId={themeId}
            opened={opened}
            stationIndex={stationIndex}
            stationRevision={stationRevision}
            stations={stations}
            inspectFocused={inspectOpen && (currentStation.kind === 'photo' || currentStation.kind === 'event')}
            celebrationBursts={celebrationBursts}
            cameraOverride={cameraOverride}
            joystickRef={joystickRef}
            freeWalkActive={freeWalkActive}
            onEnterFreeWalk={enterFreeWalk}
            groom={groom}
            bride={bride}
            dateIso={dateIso}
            guestName={cleanGuest}
            welcomeSubtitle={welcomeSubtitle}
            events={events}
            coupleCutoutUrl={coupleCutoutUrl}
            photos={photos}
            onInspectPhoto={inspectPhotoAt}
            onInspectEvent={inspectEventAt}
        />

        {/* Top-Left Compact Controls */}
        {!inspectOpen &&
          (editorMode && onEditSpot ? (
            <div className="absolute left-3 top-3 z-20 flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => onEditSpot('cover')}
                className="rounded-full bg-sky-600 px-3 py-1 text-[11px] font-bold text-white shadow-md hover:bg-sky-500"
              >
                ✎ Tên &amp; lời chào 3D
              </button>
              <button
                type="button"
                onClick={() => onEditSpot('album')}
                className="rounded-full bg-sky-600 px-3 py-1 text-[11px] font-bold text-white shadow-md hover:bg-sky-500"
              >
                ✎ Ảnh &amp; Kỷ niệm 3D
              </button>
              <button
                type="button"
                onClick={() => onEditSpot('events')}
                className="rounded-full bg-sky-600 px-3 py-1 text-[11px] font-bold text-white shadow-md hover:bg-sky-500"
              >
                ✎ Điểm sự kiện
              </button>
            </div>
          ) : (
            <div className="absolute left-3.5 top-3.5 z-20 flex flex-wrap items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                data-testid="walkthrough-autotour"
                onClick={() => {
                  setFreeWalkActive(false);
                  setInspectOpen(false);
                  if (!autoTour && stationIndex >= stations.length - 1) goToStation(0);
                  setAutoTour((v) => !v);
                }}
                className="inline-flex h-10 items-center gap-1.5 rounded-full border border-amber-300/50 bg-[#161834]/85 px-3.5 text-xs font-bold text-[#fef6e4] shadow-lg backdrop-blur-md transition hover:bg-[#1e2147]/95"
              >
                {autoTour ? <Pause className="h-3.5 w-3.5 text-amber-300" /> : <Play className="h-3.5 w-3.5 text-amber-300" />}
                <span>{autoTour ? 'Đang dẫn' : 'Tự dẫn'}</span>
              </button>
              <button
                type="button"
                data-testid="walkthrough-camera-mode"
                onClick={cycleCameraStyle}
                title={`Đổi kiểu bay camera (${GALLERY_LAYOUT_LABELS[theme.galleryLayout]})`}
                className="inline-flex h-10 items-center gap-1.5 rounded-full border border-white/30 bg-[#161834]/85 px-3 text-xs font-semibold text-amber-100 shadow-lg backdrop-blur-md transition hover:bg-[#1e2147]/95"
              >
                <Camera className="h-3.5 w-3.5 text-amber-300" />
                <span className="hidden sm:inline">{CAMERA_FLIGHT_LABELS[activeCameraStyle]}</span>
              </button>
              <button
                type="button"
                data-testid="walkthrough-details-btn"
                onClick={() => scrollToSection(detailsAnchorId)}
                className="inline-flex h-10 items-center gap-1 rounded-full border border-white/30 bg-[#161834]/85 px-3 text-xs font-bold text-white shadow-lg backdrop-blur-md transition hover:bg-[#1e2147]/95"
              >
                <span>Chi tiết</span>
                <ChevronDown className="h-3.5 w-3.5 text-amber-300" />
              </button>
            </div>
          ))}

        {/* Top-Right Circular Music/Mute Button */}
        {musicButton}

        {/* Station 0 ("Cổng cưới"): Calligraphic Cover Title */}
        <div
          className={`pointer-events-none absolute inset-x-0 top-14 z-10 px-5 text-center transition-all duration-500 ${
            currentStation.kind === 'gate' && !freeWalkActive ? 'translate-y-0 opacity-100' : '-translate-y-4 opacity-0'
          }`}
        >
          <p className="text-[11px] font-semibold uppercase tracking-[0.28em] drop-shadow" style={{ color: theme.titleColor }}>
            {theme.kickerVi}
          </p>
          <h1
            className="mt-2 text-[clamp(2.5rem,9vw,3.5rem)] leading-[1.06] drop-shadow-[0_3px_14px_rgba(0,0,0,0.7)]"
            style={{ fontFamily: 'var(--f-imperial), var(--f-dancing), cursive', color: theme.titleColor }}
          >
            {bride}
            <span className="block text-[0.58em] opacity-90">&amp;</span>
            {groom}
          </h1>
          <p className="mt-2 text-xs font-medium tracking-[0.2em] text-[#fff8ec] drop-shadow-[0_2px_6px_rgba(0,0,0,0.8)]">
            {fullDateLabel}
          </p>
        </div>

        {/* Station 1 ("Cô dâu chú rể"): Personalized Guest Speech Bubble */}
        <div
          data-walkthrough-bubble="true"
          className={`pointer-events-none absolute inset-x-6 top-[16%] z-10 flex justify-center transition-all duration-400 ${
            currentStation.kind === 'couple' && !freeWalkActive
              ? 'translate-y-0 scale-100 opacity-100'
              : 'translate-y-2 scale-95 opacity-0'
          }`}
        >
          <div className="relative max-w-[285px] rounded-2xl border border-amber-200/95 bg-[#fffdf8]/95 px-4 py-2.5 text-center text-[13.5px] font-semibold leading-snug text-slate-900 shadow-[0_12px_30px_-6px_rgba(12,8,20,0.55)] backdrop-blur-sm">
            {bubbleMsg}
            <span
              aria-hidden="true"
              className={`absolute -bottom-1.5 h-3 w-3 rotate-45 border-b border-r border-amber-200/95 bg-[#fffdf8] ${
                theme.standeeSide === 'left' ? 'left-[35%]' : 'left-[62%]'
              }`}
            />
          </div>
        </div>

        {/* Photo Station Prompt Pill */}
        {!inspectOpen && !freeWalkActive && activePhotoIndex !== null && activeMemory && (
          <div className="absolute inset-x-4 bottom-[114px] z-20 flex justify-center sm:bottom-20">
            <button
              type="button"
              data-testid="walkthrough-open-memory"
              onClick={() => inspectPhotoAt(activePhotoIndex)}
              className="inline-flex min-h-[38px] items-center gap-2 rounded-full border border-amber-300/60 bg-[#161834]/90 px-4 text-xs font-bold text-[#fae6b8] shadow-xl backdrop-blur-md transition hover:scale-105 hover:bg-[#232652]"
            >
              <BookOpen className="h-3.5 w-3.5 text-amber-300" />
              <span>Xem kỷ niệm: {activeMemory.title}</span>
            </button>
          </div>
        )}

        {/* Event Station Prompt Pill */}
        {!inspectOpen && !freeWalkActive && activeEventIndex !== null && activeEvent && (
          <div className="absolute inset-x-4 bottom-[114px] z-20 flex justify-center sm:bottom-20">
            <button
              type="button"
              data-testid="walkthrough-open-event"
              onClick={() => inspectEventAt(activeEventIndex)}
              className="inline-flex min-h-[38px] items-center gap-2 rounded-full border border-amber-300/60 bg-[#161834]/90 px-4 text-xs font-bold text-[#fae6b8] shadow-xl backdrop-blur-md transition hover:scale-105 hover:bg-[#232652]"
            >
              <MapPin className="h-3.5 w-3.5 text-amber-300" />
              <span>Xem bản đồ &amp; chi tiết {activeEvent.title}</span>
            </button>
          </div>
        )}

        {/* Stage Finale Vow Quote + Countdown + Interactive 3D Firework Burst + Quick Actions */}
        <div
          className={`absolute inset-x-3 bottom-[108px] z-10 flex flex-col items-center gap-2.5 transition-all duration-500 sm:bottom-20 ${
            currentStation.kind === 'stage' && !freeWalkActive && !inspectOpen
              ? 'translate-y-0 opacity-100'
              : 'pointer-events-none translate-y-3 opacity-0'
          }`}
        >
          <div className="max-w-md rounded-2xl border border-amber-200/45 bg-[#161834]/90 px-4 py-2.5 text-center text-white shadow-xl backdrop-blur-md">
            {daysUntilWedding !== null && (
              <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-amber-300">
                {daysUntilWedding > 0 ? `Đếm ngược · Còn ${daysUntilWedding} ngày tới lễ cưới` : 'Hôm nay là ngày trọng đại'}
              </p>
            )}
            <p className="mt-1 font-serif text-sm italic leading-snug text-amber-50/95">“{finalQuote}”</p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              data-testid="walkthrough-firework-btn"
              onClick={() => setCelebrationBursts((c) => c + 1)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-amber-300 px-3.5 text-xs font-black text-slate-950 shadow-lg transition hover:scale-105 hover:bg-amber-200"
            >
              <PartyPopper className="h-3.5 w-3.5 text-rose-700" /> Bắn pháo hoa chúc mừng
            </button>
            {showEvents && (
              <button
                type="button"
                onClick={() => scrollToSection('su-kien')}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-white/95 px-3.5 text-xs font-bold text-slate-900 shadow-lg ring-1 ring-amber-200 backdrop-blur transition hover:bg-amber-50"
              >
                <Calendar className="h-3.5 w-3.5 text-rose-700" /> Lịch lễ · {shortDotsDate}
              </button>
            )}
            {showRsvp && (
              <button
                type="button"
                onClick={() => scrollToSection('xac-nhan')}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-rose-700 px-3.5 text-xs font-bold text-white shadow-lg transition hover:bg-rose-600"
              >
                <CheckCircle2 className="h-3.5 w-3.5" /> Xác nhận tham dự
              </button>
            )}
            {showGift && (
              <button
                type="button"
                onClick={() => scrollToSection('mung-cuoi')}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-white/95 px-3.5 text-xs font-bold text-rose-900 shadow-lg ring-1 ring-rose-200 transition hover:bg-rose-50"
              >
                <Gift className="h-3.5 w-3.5 text-rose-700" /> Mừng cưới
              </button>
            )}
            {hallUrl && (
              <a
                href={hallUrl}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-amber-300/60 bg-[#161834]/85 px-3.5 text-xs font-bold text-amber-200 shadow-lg transition hover:bg-[#232754]"
              >
                <Sparkles className="h-3.5 w-3.5" /> Vào Sảnh 3D
              </a>
            )}
          </div>
        </div>

        {/* SLIDE-UP ZOOM-IN MEMORY STORY CARD */}
        {inspectOpen && activePhotoIndex !== null && activeMemory && (
          <div
            data-testid="walkthrough-memory-card"
            role="dialog"
            aria-label={`Kỷ niệm ${activePhotoIndex + 1}`}
            className="absolute inset-x-0 bottom-0 z-30 mx-auto w-full max-w-[560px] rounded-t-[26px] border-t border-amber-200/40 bg-[#1b1640]/95 px-6 pb-6 pt-5 text-white shadow-[0_-20px_60px_rgba(8,6,24,0.75)] backdrop-blur-xl"
          >
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                data-testid="walkthrough-inspect-close"
                onClick={() => setInspectOpen(false)}
                className="inline-flex items-center gap-1 text-sm font-semibold text-[#f3cf87] transition hover:text-amber-200"
              >
                <ChevronLeft className="h-4 w-4" /> Tiếp tục đi
              </button>
              <div className="flex items-center gap-1.5">
                {onOpenPhoto && (
                  <button
                    type="button"
                    onClick={() => onOpenPhoto(activePhotoIndex)}
                    className="inline-flex items-center gap-1 rounded-full border border-white/20 bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-amber-50 hover:bg-white/20"
                  >
                    <Expand className="h-3 w-3" /> Phóng to
                  </button>
                )}
                {activePhotoIndex + 1 < shownPhotoCount && (
                  <button
                    type="button"
                    onClick={() => goToStation(stationIndex + 1, true)}
                    className="inline-flex items-center gap-0.5 rounded-full border border-amber-300/45 bg-amber-300/15 px-2.5 py-1 text-[11px] font-bold text-amber-200 hover:bg-amber-300/25"
                  >
                    Ảnh sau <ChevronRight className="h-3 w-3" />
                  </button>
                )}
              </div>
            </div>

            <p className="mt-3 text-xs font-semibold uppercase tracking-[0.26em] text-amber-100/80">
              KỶ NIỆM {activePhotoIndex + 1} / {shownPhotoCount}
              {activeMemory.year ? ` · ${activeMemory.year}` : ''}
            </p>
            <h2 className="mt-2 font-serif text-[28px] font-bold leading-tight text-white">
              {activeMemory.title}
            </h2>
            <p className="mt-2.5 text-[14.5px] leading-relaxed text-amber-50/90">
              {activeMemory.story}
            </p>
            {demo && (
              <p className="mt-4 text-[11px] text-amber-100/55">
                Ảnh &amp; câu chuyện mẫu. Bản thật bạn tự tải ảnh và chỉnh sửa lời kể kỷ niệm riêng trong trang quản trị.
              </p>
            )}
          </div>
        )}

        {/* SLIDE-UP ZOOM-IN EVENT DETAIL CARD */}
        {inspectOpen && activeEventIndex !== null && activeEvent && (
          <div
            data-testid="walkthrough-event-card"
            role="dialog"
            aria-label={activeEvent.title}
            className="absolute inset-x-0 bottom-0 z-30 mx-auto w-full max-w-[560px] rounded-t-[26px] border-t border-amber-200/40 bg-[#151326]/95 px-6 pb-6 pt-5 text-white shadow-[0_-20px_60px_rgba(8,6,24,0.75)] backdrop-blur-xl"
          >
            <button
              type="button"
              data-testid="walkthrough-inspect-close"
              onClick={() => setInspectOpen(false)}
              className="inline-flex items-center gap-1 text-sm font-semibold text-[#f3cf87] transition hover:text-amber-200"
            >
              <ChevronLeft className="h-4 w-4" /> Tiếp tục đi
            </button>

            <p className="mt-3 text-xs font-semibold uppercase tracking-[0.26em] text-amber-200/80">
              {activeEvent.kicker}
            </p>
            <h2 className="mt-1 font-serif text-[26px] font-bold leading-tight text-white">
              {activeEvent.title} · {activeEvent.timeText}
            </h2>
            <p className="mt-1 text-xs font-medium text-amber-100/85">
              {activeEvent.solarDateText}
              {activeEvent.lunarDateText ? ` (Nhằm ngày ${activeEvent.lunarDateText})` : ''}
            </p>
            <p className="mt-3 text-sm font-bold text-amber-50">{activeEvent.venueName}</p>
            {activeEvent.address && <p className="mt-0.5 text-xs leading-relaxed text-amber-50/80">{activeEvent.address}</p>}
            {(activeEvent.note || activeEvent.dressCode) && (
              <p className="mt-2 text-xs italic text-amber-200/90">
                {[activeEvent.note, activeEvent.dressCode ? `Trang phục: ${activeEvent.dressCode}` : ''].filter(Boolean).join(' · ')}
              </p>
            )}

            <div className="mt-4 flex flex-wrap gap-2">
              {activeEvent.mapUrl && (
                <a
                  href={activeEvent.mapUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-amber-300 px-4 text-xs font-black text-slate-950 shadow hover:bg-amber-200"
                >
                  <MapPin className="h-3.5 w-3.5" /> Mở Google Maps chỉ đường
                </a>
              )}
              {showRsvp && (
                <button
                  type="button"
                  onClick={() => {
                    setInspectOpen(false);
                    scrollToSection('xac-nhan');
                  }}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-rose-700 px-4 text-xs font-bold text-white shadow hover:bg-rose-600"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" /> Xác nhận tham dự
                </button>
              )}
            </div>
          </div>
        )}

        {/* Bottom-Left Golden 3D Virtual Joystick */}
        {!inspectOpen && (
          <div
            data-testid="walkthrough-joystick"
            role="application"
            aria-label="Cần điều khiển đi dạo tự do trong không gian 3D"
            onPointerDown={startJoystick}
            onPointerMove={updateJoystickFromPointer}
            onPointerUp={resetJoystick}
            onPointerCancel={resetJoystick}
            onLostPointerCapture={resetJoystick}
            className="absolute bottom-4 left-4 z-20 grid h-[72px] w-[72px] cursor-grab touch-none place-items-center rounded-full border border-amber-300/60 bg-[#161834]/75 shadow-[0_8px_24px_rgba(0,0,0,0.45)] backdrop-blur-md active:cursor-grabbing sm:h-[88px] sm:w-[88px]"
          >
            <ChevronUp className="pointer-events-none absolute top-1.5 h-3.5 w-3.5 text-amber-200/80" />
            <ChevronDown className="pointer-events-none absolute bottom-1.5 h-3.5 w-3.5 text-amber-200/80" />
            <ChevronLeft className="pointer-events-none absolute left-1.5 h-3.5 w-3.5 text-amber-200/80" />
            <ChevronRight className="pointer-events-none absolute right-1.5 h-3.5 w-3.5 text-amber-200/80" />

            <span
              ref={joyKnobRef}
              aria-hidden="true"
              className="pointer-events-none h-9 w-9 rounded-full shadow-[0_4px_14px_rgba(243,207,118,0.55)] ring-1 ring-amber-100/70 transition-transform duration-75"
              style={{
                background: 'radial-gradient(circle at 34% 30%, #fff6d2 0%, #f5d073 52%, #c38f34 100%)',
              }}
            />
          </div>
        )}

        {/* Bottom-Right Guided Tour Stepper */}
        {!inspectOpen && (
          <div className="absolute bottom-5 right-4 z-20 flex flex-col items-end gap-2">
            {stationMenuOpen && (
              <div
                role="menu"
                aria-label="Chọn trạm tham quan 3D"
                className="max-h-[48vh] w-56 overflow-y-auto rounded-2xl border border-amber-300/45 bg-[#141630]/95 p-1.5 text-xs text-amber-50 shadow-2xl backdrop-blur-md"
              >
                {stations.map((st, idx) => (
                  <button
                    key={st.id}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setAutoTour(false);
                      goToStation(idx);
                    }}
                    className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left font-semibold transition ${
                      !freeWalkActive && idx === stationIndex
                        ? 'bg-amber-300/25 text-amber-200'
                        : 'text-white/85 hover:bg-white/10'
                    }`}
                  >
                    <span className="truncate">{st.label}</span>
                    <span className="ml-2 shrink-0 text-[10px] opacity-60">{idx + 1}/{stations.length}</span>
                  </button>
                ))}
              </div>
            )}

            <div role="navigation" aria-label="Điều hướng các chặng thiệp 3D" className="inline-flex items-center gap-1.5">
              <button
                type="button"
                data-testid="walkthrough-prev"
                aria-label="Chặng trước"
                onClick={() => {
                  setAutoTour(false);
                  goToStation(stationIndex - 1);
                }}
                className="grid h-10 w-10 place-items-center rounded-full border border-amber-300/45 bg-[#161834]/75 text-amber-100 shadow-lg backdrop-blur-md transition hover:bg-[#232754]"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>

              <button
                type="button"
                data-testid="walkthrough-station-pill"
                onClick={() => setStationMenuOpen((o) => !o)}
                className="inline-flex min-h-[40px] min-w-[104px] items-center justify-center rounded-full border border-amber-300/60 bg-[#161834]/90 px-3 text-[13px] font-bold tracking-wide text-[#fef5df] shadow-lg backdrop-blur-md transition hover:bg-[#232754] sm:min-w-[118px] sm:px-4"
              >
                {freeWalkActive ? 'Đi dạo tự do' : currentStation.label}
              </button>

              <button
                type="button"
                data-testid="walkthrough-next"
                aria-label="Chặng tiếp theo"
                onClick={() => {
                  setAutoTour(false);
                  goToStation(stationIndex + 1);
                }}
                className="grid h-10 w-10 place-items-center rounded-full border border-amber-300/45 bg-[#161834]/75 text-amber-100 shadow-lg backdrop-blur-md transition hover:bg-[#232754]"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
