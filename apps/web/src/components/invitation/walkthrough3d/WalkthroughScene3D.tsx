'use client';

import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { Walkthrough3DTemplateId } from '@dco/shared';
import { IS_HANDHELD } from '@/components/three/deviceTier';
import {
  CelebrationFireworks3D,
  LayoutArchitectureExtras,
  ThemedEaselFrame3D,
} from './ProceduralWorld3D';
import { WalkthroughScenery3D } from './WalkthroughScenery3D';
import { HoiAnPhotoScenery } from './HoiAnPhotoScenery';
import { HOI_AN_DIORAMA_TEMPLATE, HOI_AN_SURFACES } from './hoianArtwork';
import { ART_LIGHTS, artAsset, getWalkthroughArt } from './walkthroughArt';
import { applyWalkthroughArtwork } from './walkthroughArtMaterial';
import { getWalkwaySection, WALKTHROUGH_ROUTES, WALKWAY_MATERIAL } from './walkthroughRoute';
import { walkthroughLighting } from './walkthroughLight';
import { usesCompactMobileScenery } from './walkthroughMobile';
import { getShoreStyle, makeShoreSurface } from './walkthroughShore';
import { makeShoreReefLayout, type ShoreReefLayout } from './walkthroughReef';
import { applyReefWaterMotion, makeReefFoamMaterial, makeReefRockField } from './walkthroughReefWater';
import { CHAMPAGNE_MARINA_ID, CHAMPAGNE_PANORAMA, ChampagneMarina3D, useChampagnePanoramaMotion } from './ChampagneMarina3D';
import { makeWalkwayTexture } from './walkwayTexture';
import {
  formatShortDotsDate,
  walkthrough3DTheme,
  type CameraFlightStyle3D,
  type Walkthrough3DTheme,
} from './themes3d';

export interface WalkthroughPhotoItem {
  id: string;
  url: string;
  caption?: string | null;
}

export interface WalkthroughEventBoardItem {
  id: string;
  kicker: string;
  title: string;
  stationLabel: string;
  timeText: string;
  solarDateText: string;
  lunarDateText: string;
  venueName: string;
  address: string;
  note: string;
  dressCode: string;
  mapUrl: string;
}

export interface TourStation {
  id: string;
  label: string;
  kind: 'gate' | 'couple' | 'welcome' | 'photo' | 'event' | 'stage';
  photoIndex?: number;
  eventIndex?: number;
  camPos: [number, number, number];
  lookAt: [number, number, number];
  isEaselCloseUp?: boolean;
}

export interface JoystickInput {
  x: number;
  y: number;
  active: boolean;
}

export interface WalkthroughSceneProps {
  themeId: Walkthrough3DTemplateId;
  opened?: boolean;
  stationIndex: number;
  stationRevision: number;
  stations: TourStation[];
  inspectFocused: boolean;
  celebrationBursts?: number;
  cameraOverride?: CameraFlightStyle3D | null;
  joystickRef: React.MutableRefObject<JoystickInput>;
  freeWalkActive: boolean;
  onEnterFreeWalk: () => void;
  groom: string;
  bride: string;
  dateIso: string;
  guestName: string;
  welcomeSubtitle?: string;
  events: WalkthroughEventBoardItem[];
  coupleCutoutUrl?: string;
  photos: WalkthroughPhotoItem[];
  onInspectPhoto?: (photoIndex: number) => void;
  onInspectEvent?: (eventIndex: number) => void;
}

const ARCH_Z = -5.6;
const STANDEE_Z = -10.8;
const WELCOME_Z = -14.2;
const PHOTO_Z_START = -17.3;
const PHOTO_Z_STEP = 2.25;
const EVENT_Z_STEP = 2.38;
const ROUTE_START_Z = 3.4;
const ROUTE_STAGE_GAP = 2.15;

function walkwayElevation(z: number, stageZ: number, stageY: number) {
  const progress = (ROUTE_START_Z - z) / (ROUTE_START_Z - stageZ - ROUTE_STAGE_GAP);
  return 0.027 + stageY * THREE.MathUtils.clamp(progress, 0, 1);
}

export interface EaselPlacement {
  pos: [number, number, number];
  rotY: number;
}

export function computeScenePlacements(theme: Walkthrough3DTheme, photoCount: number, eventCount: number) {
  const shownPhotos = Math.min(6, photoCount);
  const shownEvents = Math.min(3, eventCount);
  const layout = theme.galleryLayout;
  const standeeX = theme.standeeSide === 'left' ? -0.58 : 0.58;

  const standeeY = layout === 'floating-archipelago' ? 0.22 : 0;
  const welcomeY = layout === 'floating-archipelago' ? 0.3 : 0;

  const standeePos: [number, number, number] = [standeeX, standeeY, STANDEE_Z];
  const welcomePlacement: EaselPlacement = { pos: [-2.28, welcomeY, WELCOME_Z], rotY: 1.08 };

  const rotundaCenterZ = -21.2;
  const rotundaRadius = 4.95;

  const photoPlacements: EaselPlacement[] = [];
  const alcoveZList: number[] = [];

  for (let i = 0; i < shownPhotos; i++) {
    if (layout === 'rotunda-circle') {
      const denom = Math.max(1, shownPhotos - 1);
      const angle = -1.16 + (i / denom) * 2.32;
      const px = Math.sin(angle) * rotundaRadius;
      const pz = rotundaCenterZ - Math.cos(angle) * rotundaRadius;
      photoPlacements.push({ pos: [px, 0, pz], rotY: -angle });
    } else if (layout === 'paired-alcoves') {
      const pairIdx = Math.floor(i / 2);
      const side = i % 2 === 0 ? 1 : -1;
      const pz = PHOTO_Z_START - pairIdx * 3.6 - (side === -1 ? 0.65 : 0);
      if (i % 2 === 0) alcoveZList.push(pz - 0.32);
      photoPlacements.push({ pos: [side * 2.36, 0, pz], rotY: side * -1.08 });
    } else {
      const pz = PHOTO_Z_START - i * PHOTO_Z_STEP;
      const side = i % 2 === 0 ? 1 : -1;
      const xAmp = layout === 'zigzag-courtyard' ? 2.48 : 2.28;
      const py = layout === 'floating-archipelago' ? 0.26 + (i % 3) * 0.16 : 0;
      photoPlacements.push({ pos: [side * xAmp, py, pz], rotY: side * -1.08 });
    }
  }

  const lastPhotoZ =
    layout === 'rotunda-circle'
      ? rotundaCenterZ - rotundaRadius - 2.2
      : photoPlacements.length > 0
        ? photoPlacements[photoPlacements.length - 1].pos[2] - 2.5
        : PHOTO_Z_START - 1.2;

  const eventZStart = lastPhotoZ;
  const eventPlacements: EaselPlacement[] = [];
  for (let i = 0; i < shownEvents; i++) {
    const ez = eventZStart - i * EVENT_Z_STEP;
    const side = (shownPhotos + i) % 2 === 0 ? 1 : -1;
    const ey = layout === 'floating-archipelago' ? 0.34 + (i % 2) * 0.14 : 0;
    eventPlacements.push({ pos: [side * 2.28, ey, ez], rotY: side * -1.08 });
  }

  const stageZ = Math.min(-34.5, eventZStart - shownEvents * EVENT_Z_STEP - 3.8);
  const stageY = layout === 'terraced-ascent' ? 2.55 : layout === 'floating-archipelago' ? 0.42 : 0;
  const stagePos: [number, number, number] = [0, stageY, stageZ];

  // Keep the camera stops and gallery boards alongside the authored walkway.
  const offsetAt = (z: number) => getWalkwaySection(theme.id, z, stageZ).x;
  standeePos[0] += offsetAt(standeePos[2]);
  welcomePlacement.pos[0] += offsetAt(welcomePlacement.pos[2]);
  for (const { pos } of eventPlacements) pos[0] += offsetAt(pos[2]);
  if (layout !== 'rotunda-circle' && layout !== 'paired-alcoves') {
    for (const { pos } of photoPlacements) pos[0] += offsetAt(pos[2]);
  }

  if (layout === 'terraced-ascent') {
    for (const pos of [standeePos, welcomePlacement.pos, ...photoPlacements.map(p => p.pos), ...eventPlacements.map(p => p.pos)]) {
      pos[1] = walkwayElevation(pos[2], stageZ, stageY);
    }
  }

  const islandPositions: Array<[number, number, number]> = [
    [offsetAt(STANDEE_Z), standeePos[1], STANDEE_Z],
    welcomePlacement.pos,
    ...photoPlacements.map((p) => p.pos),
    ...eventPlacements.map((p) => p.pos),
    stagePos,
  ];

  return {
    shownPhotos,
    shownEvents,
    standeePos,
    welcomePlacement,
    photoPlacements,
    eventPlacements,
    stagePos,
    stageZ,
    rotundaCenterZ,
    alcoveZList,
    islandPositions,
  };
}

function easelCamPose(
  easelPos: [number, number, number],
  rotY: number,
  distance = 2.86,
): { camPos: [number, number, number]; lookAt: [number, number, number] } {
  const nx = Math.sin(rotY);
  const nz = Math.cos(rotY);
  return {
    camPos: [easelPos[0] + nx * distance, easelPos[1] + 1.42, easelPos[2] + nz * distance],
    lookAt: [easelPos[0], easelPos[1] + 1.28, easelPos[2]],
  };
}

export function buildTourStations({
  themeId,
  photoCount,
  events,
}: {
  themeId: Walkthrough3DTemplateId;
  photoCount: number;
  events: WalkthroughEventBoardItem[];
}): TourStation[] {
  const theme = walkthrough3DTheme(themeId);
  const {
    shownPhotos,
    shownEvents,
    standeePos,
    welcomePlacement,
    photoPlacements,
    eventPlacements,
    stagePos,
  } = computeScenePlacements(theme, photoCount, events.length);

  const list: TourStation[] = [
    {
      id: 'gate',
      label: 'Cổng cưới',
      kind: 'gate',
      camPos: [0, 1.88, 2.8],
      lookAt: [0, 2.05, -8.5],
    },
    {
      id: 'couple',
      label: 'Cô dâu chú rể',
      kind: 'couple',
      camPos: [getWalkwaySection(themeId, standeePos[2] + 4.35, stagePos[2]).x, standeePos[1] + 1.58, standeePos[2] + 4.35],
      lookAt: [standeePos[0] - (theme.standeeSide === 'left' ? -0.22 : 0.22), standeePos[1] + 1.36, standeePos[2]],
    },
    {
      id: 'welcome',
      label: 'Lời chào',
      kind: 'welcome',
      isEaselCloseUp: true,
      ...easelCamPose(welcomePlacement.pos, welcomePlacement.rotY, 2.86),
    },
  ];

  for (let i = 0; i < shownPhotos; i++) {
    const pl = photoPlacements[i];
    list.push({
      id: `photo-${i}`,
      label: `Kỷ niệm ${i + 1}/${shownPhotos}`,
      kind: 'photo',
      photoIndex: i,
      isEaselCloseUp: true,
      ...easelCamPose(pl.pos, pl.rotY, 2.86),
    });
  }

  for (let i = 0; i < shownEvents; i++) {
    const ev = events[i];
    const pl = eventPlacements[i];
    list.push({
      id: `event-${ev.id}`,
      label: ev.stationLabel,
      kind: 'event',
      eventIndex: i,
      isEaselCloseUp: true,
      ...easelCamPose(pl.pos, pl.rotY, 2.88),
    });
  }

  list.push({
    id: 'stage',
    label: 'Lễ đài',
    kind: 'stage',
    camPos: [0, stagePos[1] + 2.05, stagePos[2] + 9.2],
    lookAt: [0, stagePos[1] + 2.75, stagePos[2]],
  });

  return list;
}

function useLoadedTexture(
  url: string | undefined,
  opts?: { repeatX?: number; repeatY?: number; mirrorWrapS?: boolean },
) {
  const [tex, setTex] = useState<THREE.Texture | null>(null);
  const rx = opts?.repeatX ?? 1;
  const ry = opts?.repeatY ?? 1;
  const mirrorWrapS = opts?.mirrorWrapS ?? false;

  useEffect(() => {
    if (!url) {
      setTex(null);
      return;
    }
    let alive = true;
    const loader = new THREE.TextureLoader();
    loader.setCrossOrigin('anonymous');
    const loaded = loader.load(
      url,
      (t) => {
        if (!alive) {
          t.dispose();
          return;
        }
        t.colorSpace = THREE.SRGBColorSpace;
        if (mirrorWrapS) {
          t.wrapS = THREE.MirroredRepeatWrapping;
          t.wrapT = THREE.ClampToEdgeWrapping;
          t.repeat.set(rx, ry);
        } else if (rx !== 1 || ry !== 1) {
          t.wrapS = t.wrapT = THREE.RepeatWrapping;
          t.repeat.set(rx, ry);
        }
        t.anisotropy = IS_HANDHELD ? 2 : 4;
        t.needsUpdate = true;
        setTex(t);
      },
      undefined,
      () => {
        if (alive) setTex(null);
      },
    );
    return () => {
      alive = false;
      loaded.dispose();
    };
  }, [url, rx, ry, mirrorWrapS]);

  return tex;
}

function makeHoiAnEveningSky() {
  const canvas = document.createElement('canvas');
  canvas.width = 4;
  canvas.height = 128;
  const context = canvas.getContext('2d')!;
  const fade = context.createLinearGradient(0, 0, 0, 128);
  fade.addColorStop(0, '#11192e');
  fade.addColorStop(0.45, '#23374c');
  fade.addColorStop(0.68, '#53636c');
  fade.addColorStop(0.85, '#343f52');
  fade.addColorStop(1, '#1a2c3c');
  context.fillStyle = fade;
  context.fillRect(0, 0, 4, 128);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function drawCornerFiligree(ctx: CanvasRenderingContext2D, w: number, h: number, gold: string, flower: string) {
  ctx.strokeStyle = gold;
  ctx.lineWidth = 4;
  ctx.strokeRect(24, 24, w - 48, h - 48);
  ctx.lineWidth = 1.6;
  ctx.strokeRect(36, 36, w - 72, h - 72);

  const corners: Array<[number, number, number, number]> = [
    [34, 34, 1, 1],
    [w - 34, 34, -1, 1],
    [34, h - 34, 1, -1],
    [w - 34, h - 34, -1, -1],
  ];

  for (const [cx, cy, sx, sy] of corners) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(sx, sy);

    ctx.strokeStyle = gold;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, 74);
    ctx.quadraticCurveTo(0, 12, 64, 0);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(24, 24, 11, 0, Math.PI * 1.5);
    ctx.stroke();

    ctx.fillStyle = flower;
    const pts = [
      [18, 18, 12],
      [42, 12, 8],
      [12, 42, 8],
    ];
    for (const [fx, fy, r] of pts) {
      ctx.beginPath();
      ctx.arc(fx, fy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = gold;
      ctx.beginPath();
      ctx.arc(fx, fy, r * 0.28, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = flower;
    }
    ctx.restore();
  }
}

function drawFloralCornerBouquet(ctx: CanvasRenderingContext2D, x: number, y: number, flipX: number, flipY: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(flipX, flipY);

  const leaves: Array<[number, number, number, number, number, string]> = [
    [65, 18, 34, 13, 0.35, '#4b6b59'],
    [102, 42, 30, 12, 0.6, '#5c7f6a'],
    [24, 72, 32, 13, 1.15, '#4b6b59'],
    [45, 108, 28, 11, 1.4, '#6b8e78'],
    [95, 86, 26, 10, 0.9, '#3d5a4a'],
  ];
  for (const [lx, ly, rx, ry, rot, col] of leaves) {
    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(rot);
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const roses: Array<[number, number, number, string, string]> = [
    [34, 34, 28, '#f2b8c6', '#d47c93'],
    [76, 36, 22, '#fff5eb', '#e8ccb3'],
    [38, 78, 21, '#fff5eb', '#e8ccb3'],
    [68, 72, 16, '#f6cad5', '#cf7f94'],
    [16, 16, 15, '#fbe4ea', '#d697a8'],
  ];
  for (const [rx, ry, r, outer, inner] of roses) {
    ctx.fillStyle = outer;
    ctx.beginPath();
    ctx.arc(rx, ry, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = inner;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(rx, ry, r * 0.62, 0.2, Math.PI * 1.75);
    ctx.stroke();
    ctx.fillStyle = inner;
    ctx.beginPath();
    ctx.arc(rx, ry, r * 0.26, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function makeWelcomeBoardCanvasTexture(
  guestName: string,
  bride: string,
  groom: string,
  dateText: string,
  subtitle: string,
  theme: Walkthrough3DTheme,
): THREE.CanvasTexture {
  const w = 768;
  const h = 960;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const pal = theme.welcomeBoard;
  const isLight = theme.boardSkin === 'ivory-floral' || theme.boardSkin === 'porcelain-blue' || theme.boardSkin === 'sakura-silk';

  const grad = ctx.createRadialGradient(w / 2, h * 0.42, 60, w / 2, h / 2, h * 0.68);
  grad.addColorStop(0, pal.bgTop);
  grad.addColorStop(1, pal.bgBottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  drawCornerFiligree(ctx, w, h, pal.gold, pal.flower);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (!isLight) {
    ctx.shadowColor = 'rgba(0,0,0,0.42)';
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 2;
  }

  ctx.fillStyle = pal.text;
  ctx.font = 'italic 600 84px "Imperial Script", "Dancing Script", Georgia, serif';
  ctx.fillText('Kính chào', w / 2, 232);

  ctx.fillStyle = isLight ? pal.text : '#fff5da';
  ctx.font = '700 58px "Cormorant Garamond", "Playfair Display", Georgia, serif';
  ctx.fillText(guestName.trim() || 'Quý khách', w / 2, 344, 620);

  ctx.fillStyle = pal.sub;
  ctx.font = 'italic 500 30px "Cormorant Garamond", Georgia, serif';
  ctx.fillText(subtitle || 'đến dự lễ thành hôn của', w / 2, 434, 620);

  ctx.fillStyle = pal.text;
  ctx.font = 'italic 600 66px "Imperial Script", "Dancing Script", Georgia, serif';
  ctx.fillText(`${bride} & ${groom}`, w / 2, 548, 650);

  ctx.fillStyle = pal.gold;
  ctx.fillRect(w / 2 - 90, 646, 180, 2);
  ctx.beginPath();
  ctx.arc(w / 2, 647, 5, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = isLight ? pal.sub : '#fdecc2';
  ctx.font = '600 34px "Cormorant Garamond", "Be Vietnam Pro", serif';
  ctx.fillText(dateText, w / 2, 726);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = IS_HANDHELD ? 2 : 4;
  tex.needsUpdate = true;
  return tex;
}

function makeEventBoardCanvasTexture(event: WalkthroughEventBoardItem, theme: Walkthrough3DTheme): THREE.CanvasTexture {
  const w = 768;
  const h = 960;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;

  const skin = theme.boardSkin;
  const isLight = skin === 'ivory-floral' || skin === 'porcelain-blue' || skin === 'sakura-silk';
  const [bgA, bgB] =
    skin === 'ivory-floral'
      ? ['#fffdf8', '#f2e5d0']
      : skin === 'porcelain-blue'
        ? ['#f5f9ff', '#dde9f8']
        : skin === 'sakura-silk'
          ? ['#fff7fa', '#f9dce6']
          : skin === 'emerald-deco'
            ? ['#15382f', '#091c17']
            : skin === 'boho-terracotta'
              ? ['#5e2614', '#331208']
              : skin === 'son-mai'
                ? ['#520b12', '#2b0408']
                : ['#1d1a26', '#0d0c12'];

  const grad = ctx.createRadialGradient(w / 2, h * 0.38, 40, w / 2, h / 2, h * 0.72);
  grad.addColorStop(0, bgA);
  grad.addColorStop(1, bgB);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = isLight ? '#c99b49' : theme.accentGold;
  ctx.lineWidth = 3.5;
  ctx.strokeRect(22, 22, w - 44, h - 44);
  ctx.strokeStyle = isLight ? 'rgba(180, 130, 60, 0.4)' : 'rgba(245, 215, 145, 0.45)';
  ctx.lineWidth = 1.4;
  ctx.strokeRect(32, 32, w - 64, h - 64);

  drawFloralCornerBouquet(ctx, w - 26, 26, -1, 1);
  drawFloralCornerBouquet(ctx, 26, h - 26, 1, -1);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const primaryInk = isLight ? '#2b1b17' : '#fff9ec';
  const accentInk = isLight ? theme.accentColor : '#f8dfaa';
  const subInk = isLight ? '#5c463c' : '#d8c5a3';

  ctx.fillStyle = isLight ? '#8a6840' : '#d4bc8c';
  ctx.font = '600 24px "Be Vietnam Pro", system-ui, sans-serif';
  ctx.fillText(event.kicker.toUpperCase(), w / 2, 128, 520);

  ctx.fillStyle = accentInk;
  ctx.font = 'italic 600 72px "Imperial Script", "Dancing Script", Georgia, serif';
  ctx.fillText(event.title, w / 2, 212, 580);

  ctx.fillStyle = primaryInk;
  ctx.font = '700 92px "Cormorant Garamond", "Playfair Display", Georgia, serif';
  ctx.fillText(event.timeText, w / 2, 336, 560);

  ctx.fillStyle = isLight ? '#3d2a22' : '#efe2c8';
  ctx.font = '600 27px "Be Vietnam Pro", system-ui, sans-serif';
  ctx.fillText(event.solarDateText.toUpperCase(), w / 2, 426, 620);

  if (event.lunarDateText) {
    ctx.fillStyle = subInk;
    ctx.font = 'italic 500 24px "Cormorant Garamond", Georgia, serif';
    ctx.fillText(`Nhằm ngày ${event.lunarDateText}`, w / 2, 474, 620);
  }

  ctx.fillStyle = isLight ? 'rgba(180, 130, 60, 0.45)' : 'rgba(243, 211, 152, 0.55)';
  ctx.fillRect(w / 2 - 90, 524, 180, 1.8);

  ctx.fillStyle = primaryInk;
  ctx.font = '700 38px "Cormorant Garamond", Georgia, serif';
  ctx.fillText(event.venueName || 'Địa điểm tổ chức', w / 2, 586, 610);

  ctx.fillStyle = subInk;
  ctx.font = '500 24px "Be Vietnam Pro", system-ui, sans-serif';
  const words = (event.address || '').split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = '';
  for (const word of words) {
    const test = cur ? `${cur} ${word}` : word;
    if (ctx.measureText(test).width > 560 && cur) {
      lines.push(cur);
      cur = word;
    } else {
      cur = test;
    }
  }
  if (cur) lines.push(cur);
  lines.slice(0, 2).forEach((line, i) => {
    ctx.fillText(line, w / 2, 650 + i * 36, 580);
  });

  if (event.note) {
    ctx.fillStyle = accentInk;
    ctx.font = '600 25px "Be Vietnam Pro", system-ui, sans-serif';
    ctx.fillText(event.note, w / 2, 756, 560);
  }
  if (event.dressCode) {
    ctx.fillStyle = subInk;
    ctx.font = 'italic 500 22px "Cormorant Garamond", Georgia, serif';
    ctx.fillText(`Trang phục: ${event.dressCode}`, w / 2, 816, 520);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = IS_HANDHELD ? 2 : 4;
  tex.needsUpdate = true;
  return tex;
}

function makePlaqueCanvasTexture(groom: string, bride: string, dateText: string, theme: Walkthrough3DTheme): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 768;
  c.height = 420;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, c.width, c.height);

  const scriptFamily = theme.plaque.useScript ? '"Imperial Script", "Dancing Script", "Playfair Display", Georgia, serif' : '"Playfair Display", Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (theme.plaque.hasShadow) {
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 2;
  }

  ctx.fillStyle = theme.plaque.textColor;
  ctx.font = `italic 600 68px ${scriptFamily}`;
  ctx.fillText(bride, c.width / 2, 118, 680);

  ctx.font = `italic 500 42px ${scriptFamily}`;
  ctx.fillText('&', c.width / 2, 186);

  ctx.font = `italic 600 68px ${scriptFamily}`;
  ctx.fillText(groom, c.width / 2, 254, 680);

  ctx.fillStyle = theme.plaque.subColor;
  ctx.font = '600 30px "Be Vietnam Pro", system-ui, sans-serif';
  ctx.fillText(dateText, c.width / 2, 342, 640);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function makeShadowDiscTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 8, 64, 64, 62);
  g.addColorStop(0, 'rgba(15, 8, 12, 0.48)');
  g.addColorStop(1, 'rgba(15, 8, 12, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

function PhotoEasel({
  position,
  rotationY,
  photoUrl,
  theme,
  onSelect,
}: {
  position: [number, number, number];
  rotationY: number;
  photoUrl: string;
  theme: Walkthrough3DTheme;
  onSelect: () => void;
}) {
  const photoTex = useLoadedTexture(photoUrl);
  return (
    <ThemedEaselFrame3D
      position={position}
      rotationY={rotationY}
      texture={photoTex}
      matBoard
      compactSupports={usesCompactMobileScenery(theme.id)}
      frameStyle={theme.frameStyle}
      accentGold={theme.accentGold}
      accentColor={theme.accentColor}
      onSelect={onSelect}
    />
  );
}

function EventEasel({
  position,
  rotationY,
  event,
  theme,
  fontsReady,
  onSelect,
}: {
  position: [number, number, number];
  rotationY: number;
  event: WalkthroughEventBoardItem;
  theme: Walkthrough3DTheme;
  fontsReady: number;
  onSelect: () => void;
}) {
  const tex = useMemo(
    () => makeEventBoardCanvasTexture(event, theme),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [event, theme, fontsReady],
  );
  useEffect(() => () => tex.dispose(), [tex]);
  return (
    <ThemedEaselFrame3D
      position={position}
      rotationY={rotationY}
      texture={tex}
      compactSupports={usesCompactMobileScenery(theme.id)}
      frameStyle={theme.frameStyle}
      accentGold={theme.accentGold}
      accentColor={theme.accentColor}
      onSelect={onSelect}
    />
  );
}

function WalkthroughWater({ theme, artwork, shoreline, reefLayout }: {
  theme: Walkthrough3DTheme;
  artwork: THREE.Texture | null;
  shoreline: boolean;
  reefLayout: ShoreReefLayout | null;
}) {
  const hasReef = !!reefLayout;
  const reefTime = useMemo(() => new THREE.Uniform(0), []);
  const reefField = useMemo(() => reefLayout ? makeReefRockField(theme.id, reefLayout.stones) : null, [reefLayout, theme.id]);
  useEffect(() => () => reefField?.dispose(), [reefField]);
  const texture = useMemo(() => {
    if (!theme.hasWaterSurface && !shoreline) return null;
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d')!;
    const base = shoreline
      ? new THREE.Color(getShoreStyle(theme.id).sea)
      : new THREE.Color(theme.groundColor).lerp(new THREE.Color(theme.skyMid), 0.27);
    ctx.fillStyle = '#' + base.getHexString();
    ctx.fillRect(0, 0, 512, 512);
    const seed = theme.id.split('').reduce((total, ch) => (total * 31 + ch.charCodeAt(0)) >>> 0, 34);
    let state = seed;
    const random = () => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return state / 4294967296;
    };
    for (let i = 0; i < 540; i++) {
      const x = random() * 512, y = random() * 512, length = 7 + random() ** 2 * 42;
      ctx.strokeStyle = i % 3 ? 'rgba(236,239,238,0.065)' : 'rgba(12,29,39,0.09)';
      ctx.lineWidth = 0.47 + random() * 0.80;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + length * 0.57, y + (random() - 0.5) * 5, x + length, y + (random() - 0.46) * 3);
      ctx.stroke();
    }
    const result = new THREE.CanvasTexture(canvas);
    result.colorSpace = THREE.SRGBColorSpace;
    result.wrapS = result.wrapT = THREE.RepeatWrapping;
    result.repeat.set(21, 28);
    result.anisotropy = IS_HANDHELD ? 2 : 4;
    return result;
  }, [shoreline, theme.groundColor, theme.hasWaterSurface, theme.id, theme.skyMid]);

  const material = useMemo(() => {
    if (!texture) return null;
    const surface = new THREE.MeshStandardMaterial({ map: texture, roughness: 0.57 });
    if (shoreline) {
      const { shoal } = getShoreStyle(theme.id);
      surface.onBeforeCompile = (shader) => {
        shader.uniforms.shoreTint = { value: new THREE.Color(shoal) };
        shader.vertexShader = 'varying vec2 vBeachUV;\n' + shader.vertexShader.replace(
          '#include <begin_vertex>', '#include <begin_vertex>\nvBeachUV = uv;',
        );
        shader.fragmentShader = 'varying vec2 vBeachUV; uniform vec3 shoreTint;\n' + shader.fragmentShader.replace(
          '#include <map_fragment>', `#include <map_fragment>
            float shallows = 1.0 - smoothstep(0.0, 0.14, vBeachUV.x);
            float sandRibs = sin(vBeachUV.y * 195.0 + sin(vBeachUV.x * 128.0) * 2.2);
            diffuseColor.rgb = mix(diffuseColor.rgb, shoreTint * (0.9 + sandRibs * 0.09), shallows * 0.74);
          `,
        );
        if (hasReef) applyReefWaterMotion(shader, reefTime);
      };
    }
    if (!hasReef) {
      const compileShore = surface.onBeforeCompile;
      surface.onBeforeCompile = (shader, renderer) => {
        compileShore.call(surface, shader, renderer);
        shader.uniforms.walkthroughRippleTime = reefTime;
        shader.uniforms.walkthroughWaterLight = { value: new THREE.Color(theme.skyMid).lerp(new THREE.Color('#f8e3cc'), 0.4) };
        const varying = 'varying vec2 vWalkthroughWater;\n';
        shader.vertexShader = varying + shader.vertexShader.replace('#include <begin_vertex>', `
          #include <begin_vertex>
          vWalkthroughWater = (modelMatrix * vec4(position, 1.0)).xz;
        `);
        shader.fragmentShader = varying + `uniform float walkthroughRippleTime; uniform vec3 walkthroughWaterLight;\n`
          + shader.fragmentShader.replace('#include <emissivemap_fragment>', `
            #include <emissivemap_fragment>
            vec2 water = vWalkthroughWater;
            float broad = water.x * 2.9 - water.y * 0.86 + 0.53 * sin(water.y * 1.36 + walkthroughRippleTime * 0.54)
              - walkthroughRippleTime * 1.03;
            float fine = water.y * 4.73 + water.x * 1.18 + sin(water.x * 1.42) * 0.81 + walkthroughRippleTime * 0.82;
            float ripples = sin(broad) * (1.0 - smoothstep(0.37, 1.7, fwidth(broad)));
            ripples += 0.44 * sin(fine) * (1.0 - smoothstep(0.36, 1.8, fwidth(fine)));
            float glint = smoothstep(0.39, 1.24, ripples);
            float grazing = 1.0 - max(0.0, dot(normal, normalize(vViewPosition)));
            totalEmissiveRadiance += walkthroughWaterLight * (0.012 + 0.041 * grazing) * glint;
          `);
      };
    }
    const painted = applyWalkthroughArtwork(surface, artwork, { scale: [22, 25], strength: 0.63, colorMix: shoreline ? 0.24 : 0.69 });
    const assetProgram = painted.customProgramCacheKey();
    painted.customProgramCacheKey = () => (hasReef ? 'reef-' : shoreline ? 'shore-' : 'water-') + assetProgram;
    return painted;
  }, [texture, artwork, shoreline, theme.id, theme.skyMid, hasReef, reefTime]);
  const shore = useMemo(() => shoreline ? {
    water: makeShoreSurface('water', theme.id, hasReef),
    wetSand: makeShoreSurface('wet-sand', theme.id, hasReef),
    foam: makeShoreSurface('foam', theme.id, hasReef),
    wetMat: new THREE.ShaderMaterial({
      vertexShader: shoreVertexShader,
      fragmentShader: `
        varying vec2 vShore;
        void main() {
          float wash = smoothstep(0.0, 1.0, vShore.x);
          gl_FragColor = vec4(0.24, 0.16, 0.12, wash * 0.45);
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthWrite: false,
    }),
    foamMat: reefField ? makeReefFoamMaterial(reefField, reefTime) : new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      vertexShader: shoreVertexShader,
      fragmentShader: `
        uniform float uTime;
        varying vec2 vShore;
        void main() {
          float z = vShore.y;
          float crest = 0.31 + 0.083 * sin(z * 112.0 + uTime * 0.85) + 0.037 * sin(z * 269.0 - uTime * 0.58);
          float width = 25.0 + 11.0 * cos(z * 98.0 - uTime);
          float line = exp(-abs(vShore.x - crest) * width);
          float broken = 0.55 + 0.32 * sin(z * 422.0 + uTime * 0.38);
          float edge = exp(-abs(vShore.x - crest - 0.14) * 18.0) * broken * 0.23;
          gl_FragColor = vec4(0.75, 0.92, 0.91, line * broken * 0.82 + edge);
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthWrite: false,
    }),
  } : null, [shoreline, theme.id, hasReef, reefField, reefTime]);
  useEffect(() => () => texture?.dispose(), [texture]);
  useEffect(() => () => material?.dispose(), [material]);
  useEffect(() => () => {
    if (shore) Object.values(shore).forEach((resource) => resource.dispose());
  }, [shore]);
  useFrame(({ clock }) => {
    if (texture) texture.offset.set(clock.elapsedTime * 0.048 % 1, clock.elapsedTime * 0.023 % 1);
    reefTime.value = clock.elapsedTime;
    if (!hasReef && shore) shore.foamMat.uniforms.uTime.value = clock.elapsedTime;
  });
  if (!material) return null;
  if (shore) return (
    <>
      <mesh geometry={shore.water} material={material} />
      <mesh geometry={shore.wetSand} material={shore.wetMat} />
      <mesh geometry={shore.foam} material={shore.foamMat} />
    </>
  );
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.16, -22]} material={material}>
      <planeGeometry args={[112, 112]} />
    </mesh>
  );
}

const shoreVertexShader = `
  varying vec2 vShore;
  void main() {
    vShore = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

function SeasonalParticles({ kind }: { kind: Walkthrough3DTheme['particleKind'] }) {
  const count = IS_HANDHELD ? 75 : 135;
  const pointsRef = useRef<THREE.Points>(null);
  const particleMask = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 32;
    const ctx = canvas.getContext('2d')!;
    const fade = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
    fade.addColorStop(0, '#fff');
    fade.addColorStop(0.30, '#d4d4d4');
    fade.addColorStop(0.60, '#494949');
    fade.addColorStop(1, '#000');
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, 32, 32);
    return new THREE.CanvasTexture(canvas);
  }, []);
  useEffect(() => () => particleMask.dispose(), [particleMask]);

  const { geometry, speeds, rise } = useMemo(() => {
    const pos = new Float32Array(count * 3);
    const sp = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (((i * 37) % 100) / 100 - 0.5) * 18;
      pos[i * 3 + 1] = ((i * 53) % 100) / 100 * 8.2 + 0.3;
      pos[i * 3 + 2] = -(((i * 79) % 100) / 100) * 44 + 3;
      sp[i] = 0.4 + ((i * 23) % 10) * 0.08;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const isRising = kind === 'lotus-glow' || kind === 'stardust-fireworks' || kind === 'fireflies' || kind === 'sea-sparkles';
    return { geometry: geo, speeds: sp, rise: isRising };
  }, [count, kind]);

  useEffect(() => () => geometry.dispose(), [geometry]);

  const color =
    kind === 'lavender'
      ? '#e2c2f8'
      : kind === 'snow'
        ? '#ffffff'
        : kind === 'maple'
          ? '#f57836'
          : kind === 'fireflies'
            ? '#bef264'
            : kind === 'sea-sparkles'
              ? '#bae6fd'
              : kind === 'lotus-glow' || kind === 'stardust-fireworks'
                ? '#ffcf70'
                : kind === 'pine-mist'
                  ? '#edf5dc'
                  : kind === 'cloud-petals' || kind === 'peach-petals' || kind === 'blush-petals'
                    ? '#ffc2d6'
                    : '#f6cf78';

  useFrame(({ clock }, delta) => {
    const pts = pointsRef.current;
    if (!pts) return;
    const posAttr = pts.geometry.getAttribute('position') as THREE.BufferAttribute;
    const arr = posAttr.array as Float32Array;
    const dt = Math.min(0.05, delta);
    const t = clock.elapsedTime;
    for (let i = 0; i < count; i++) {
      const idx = i * 3;
      arr[idx] += Math.sin(t * 0.9 + i) * 0.25 * dt;
      if (rise) {
        arr[idx + 1] += speeds[i] * 0.45 * dt;
        if (arr[idx + 1] > 8.6) arr[idx + 1] = 0.25;
      } else {
        arr[idx + 1] -= speeds[i] * 0.55 * dt;
        if (arr[idx + 1] < 0.1) arr[idx + 1] = 8.4;
      }
    }
    posAttr.needsUpdate = true;
  });

  return (
    <points ref={pointsRef} geometry={geometry}>
      <pointsMaterial
        color={color}
        alphaMap={particleMask}
        size={kind === 'snow' || kind === 'stardust-fireworks' || kind === 'fireflies' ? 0.14 : 0.15}
        transparent
        opacity={0.86}
        depthWrite={false}
        sizeAttenuation
      />
    </points>
  );
}

function MarqueeRoof({ theme }: { theme: Walkthrough3DTheme }) {
  const cloth = useMemo(() => {
    if (!theme.hasMarqueeRoof) return null;
    const panels = new THREE.PlaneGeometry(1.42, 36, 5, 72).rotateX(-Math.PI / 2);
    const positions = panels.getAttribute('position');
    for (let i = 0; i < positions.count; i++) {
      const x = positions.getX(i);
      const z = positions.getZ(i);
      const sag = Math.sin(Math.PI * (x / 1.42 + 0.5)) * 0.28;
      const fold = Math.sin(z * 1.06) ** 2 * 0.13;
      positions.setY(i, -sag - fold);
    }
    panels.computeVertexNormals();
    return panels;
  }, [theme.hasMarqueeRoof]);
  useEffect(() => () => cloth?.dispose(), [cloth]);
  if (!cloth) return null;
  const main = new THREE.Color('#eee1ce').lerp(new THREE.Color(theme.accentColor), 0.34);
  const border = new THREE.Color('#f8eee0').lerp(new THREE.Color(theme.accentGold), 0.26);
  return (
    <group position={[0, 5.26, -22]}>
      {[-2.8, -1.4, 0, 1.4, 2.8].map((x, index) => (
        <mesh key={x} position={[x, 0.10 * Math.abs(x), 0]} rotation={[0, 0, x * 0.055]} geometry={cloth}>
          <meshStandardMaterial color={index % 2 === 0 ? main : border} roughness={0.93} side={THREE.DoubleSide} />
        </mesh>
      ))}
    </group>
  );
}

/**
 * Cinematic Bezier Camera Flight supporting all 8 Camera Choreographies + Close-Up Zoom + Free-Roam!
 */
function CameraDirector({
  cameraStyle,
  stations,
  stationIndex,
  stationRevision,
  inspectFocused,
  stageZ,
  stageY,
  joystickRef,
  freeWalkActive,
  onEnterFreeWalk,
}: {
  cameraStyle: CameraFlightStyle3D;
  stations: TourStation[];
  stationIndex: number;
  stationRevision: number;
  inspectFocused: boolean;
  stageZ: number;
  stageY: number;
  joystickRef: React.MutableRefObject<JoystickInput>;
  freeWalkActive: boolean;
  onEnterFreeWalk: () => void;
}) {
  const { camera, gl, size } = useThree();
  const keysRef = useRef<Set<string>>(new Set());

  const flight = useRef({
    active: false,
    isShortZoom: false,
    t: 1,
    duration: 1.38,
    fromPos: new THREE.Vector3(0, 1.88, 2.8),
    midPos: new THREE.Vector3(0, 1.88, 0),
    toPos: new THREE.Vector3(0, 1.88, 2.8),
    fromQuat: new THREE.Quaternion(),
    toQuat: new THREE.Quaternion(),
  });

  const scratchMat = useMemo(() => new THREE.Matrix4(), []);
  const scratchVecA = useMemo(() => new THREE.Vector3(), []);
  const scratchVecB = useMemo(() => new THREE.Vector3(), []);
  const scratchVecC = useMemo(() => new THREE.Vector3(), []);
  const scratchFwd = useMemo(() => new THREE.Vector3(), []);
  const euler = useMemo(() => new THREE.Euler(0, 0, 0, 'YXZ'), []);

  const targetStation = stations[Math.min(stations.length - 1, Math.max(0, stationIndex))] ?? stations[0];

  const resolvePose = (st: TourStation, zoomed: boolean) => {
    const aspect = size.width / Math.max(1, size.height);
    const look = new THREE.Vector3(...st.lookAt);
    const pos = new THREE.Vector3(...st.camPos);
    if (st.isEaselCloseUp) {
      const dir = pos.clone().sub(look);
      const len = dir.length() || 1;
      dir.divideScalar(len);
      const extraD = aspect < 0.85 ? (0.85 - aspect) * 2.25 : 0;
      const finalLen = zoomed ? Math.max(1.88, (len + extraD) * 0.78) : len + extraD;
      pos.copy(look).addScaledVector(dir, finalLen);
      if (zoomed) {
        look.y -= 0.34;
        pos.y -= 0.16;
      }
    } else if (cameraStyle === 'royal-procession') {
      // Heroic upward framing at Gate, Couple & Stage
      pos.y -= 0.12;
      look.y += 0.16;
    }
    return { pos, look };
  };

  const firstMount = useRef(true);
  useEffect(() => {
    if (!targetStation) return;
    const { pos: destPos, look: destLook } = resolvePose(targetStation, inspectFocused);
    scratchMat.lookAt(destPos, destLook, THREE.Object3D.DEFAULT_UP);
    const destQuat = new THREE.Quaternion().setFromRotationMatrix(scratchMat);

    if (firstMount.current) {
      firstMount.current = false;
      camera.position.copy(destPos);
      camera.quaternion.copy(destQuat);
      flight.current.active = false;
      flight.current.t = 1;
      return;
    }

    const fromPos = camera.position.clone();
    const dist = fromPos.distanceTo(destPos);
    const isShortZoom = dist < 1.85;

    let midX = (fromPos.x + destPos.x) * 0.5;
    let midY = Math.max(fromPos.y, destPos.y) + 0.14;
    const midZ = (fromPos.z + destPos.z) * 0.5;
    let duration = 1.38;

    if (isShortZoom) {
      midY = (fromPos.y + destPos.y) * 0.5;
      duration = 0.65;
    } else {
      switch (cameraStyle) {
        case 'crane-swoop':
          midX = THREE.MathUtils.lerp(midX, 0, 0.55);
          midY = Math.max(fromPos.y, destPos.y) + 1.58;
          duration = 1.55;
          break;
        case 'waltz-orbit':
          midX = (stationIndex % 2 === 0 ? 1 : -1) * 1.45;
          midY = Math.max(fromPos.y, destPos.y) + 0.38;
          duration = 1.52;
          break;
        case 'dolly-cinematic':
          midX = THREE.MathUtils.lerp(midX, 0, 0.72);
          midY = Math.max(fromPos.y, destPos.y) + 0.24;
          duration = 1.44;
          break;
        case 'boat-drift':
          midX = THREE.MathUtils.lerp(midX, 0, 0.45);
          midY = Math.min(fromPos.y, destPos.y) - 0.08;
          duration = 1.72;
          break;
        case 'zigzag-promenade':
          midX = THREE.MathUtils.lerp(midX, 0, 0.85);
          midY = (fromPos.y + destPos.y) * 0.5 + 0.06;
          duration = 1.15;
          break;
        case 'spiral-ascent':
          midX = midX + (stationIndex % 2 === 0 ? 0.85 : -0.85);
          midY = Math.max(fromPos.y, destPos.y) + 0.65;
          duration = 1.5;
          break;
        case 'royal-procession':
          midX = THREE.MathUtils.lerp(midX, 0, 0.78);
          midY = (fromPos.y + destPos.y) * 0.5;
          duration = 1.65;
          break;
        default:
          midX = THREE.MathUtils.lerp(midX, 0, 0.68);
          break;
      }
    }

    flight.current = {
      active: true,
      isShortZoom,
      t: 0,
      duration,
      fromPos,
      midPos: new THREE.Vector3(midX, midY, midZ),
      toPos: destPos,
      fromQuat: camera.quaternion.clone(),
      toQuat: destQuat,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stationIndex, stationRevision, inspectFocused, cameraStyle]);

  useEffect(() => {
    const dom = gl.domElement;
    let dragPointer: number | null = null;
    let hasTurned = false;
    let lastX = 0;
    let lastY = 0;

    const onDown = (e: PointerEvent) => {
      if (dragPointer !== null || (e.pointerType === 'mouse' && e.button !== 0)) return;
      dragPointer = e.pointerId;
      hasTurned = false;
      lastX = e.clientX;
      lastY = e.clientY;
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerId !== dragPointer) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      if (!hasTurned && Math.abs(dx) + Math.abs(dy) < 1.5) return;
      lastX = e.clientX;
      lastY = e.clientY;
      if (!hasTurned) {
        hasTurned = true;
        onEnterFreeWalk();
      }
      flight.current.active = false;
      euler.setFromQuaternion(camera.quaternion, 'YXZ');
      euler.y -= dx * 0.0042;
      euler.x = THREE.MathUtils.clamp(euler.x - dy * 0.0032, -0.55, 0.65);
      euler.z = 0;
      camera.quaternion.setFromEuler(euler);
    };
    const onUp = (e: PointerEvent) => {
      if (e.pointerId === dragPointer) dragPointer = null;
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) return;
      const k = e.key.toLowerCase();
      if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) {
        keysRef.current.add(k);
        if (!e.repeat) onEnterFreeWalk();
        flight.current.active = false;
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.key.toLowerCase());
    };

    dom.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      dom.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [camera, euler, gl.domElement, onEnterFreeWalk]);

  useFrame(({ clock }, delta) => {
    const dt = Math.min(0.05, delta);
    const joy = joystickRef.current;
    const keys = keysRef.current;

    const kForward = (keys.has('w') || keys.has('arrowup') ? 1 : 0) - (keys.has('s') || keys.has('arrowdown') ? 1 : 0);
    const kTurn = (keys.has('a') || keys.has('arrowleft') ? 1 : 0) - (keys.has('d') || keys.has('arrowright') ? 1 : 0);
    const hasManualInput = joy.active || kForward !== 0 || kTurn !== 0;

    if (hasManualInput) {
      flight.current.active = false;
      const turnRate = (-joy.x * 1.65 + kTurn * 1.45) * dt;
      if (Math.abs(turnRate) > 0.0001) {
        euler.setFromQuaternion(camera.quaternion, 'YXZ');
        euler.y += turnRate;
        euler.z = 0;
        camera.quaternion.setFromEuler(euler);
      }
      const moveForward = -joy.y + kForward;
      if (Math.abs(moveForward) > 0.04) {
        camera.getWorldDirection(scratchFwd);
        scratchFwd.y = 0;
        if (scratchFwd.lengthSq() > 1e-4) scratchFwd.normalize();
        camera.position.addScaledVector(scratchFwd, moveForward * 3.6 * dt);
        camera.position.x = THREE.MathUtils.clamp(camera.position.x, -4.5, 4.5);
        camera.position.z = THREE.MathUtils.clamp(camera.position.z, stageZ + 3.2, 4.2);
        if (stageY > 0) {
          const eyeY = 1.65 + walkwayElevation(camera.position.z, stageZ, stageY);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, eyeY, 8, dt);
        }
      }
      return;
    }

    if (flight.current.active) {
      const f = flight.current;
      f.t = Math.min(1, f.t + dt / f.duration);
      const u = f.t < 0.5 ? 4 * f.t * f.t * f.t : 1 - Math.pow(-2 * f.t + 2, 3) / 2;
      const inv = 1 - u;

      scratchVecA.copy(f.fromPos).multiplyScalar(inv * inv);
      scratchVecB.copy(f.midPos).multiplyScalar(2 * inv * u);
      scratchVecC.copy(f.toPos).multiplyScalar(u * u);
      camera.position.copy(scratchVecA).add(scratchVecB).add(scratchVecC);
      camera.quaternion.slerpQuaternions(f.fromQuat, f.toQuat, u);

      // Dynamic waltz roll banking or dolly-zoom lens pulse during station-to-station flights
      if (!f.isShortZoom && camera instanceof THREE.PerspectiveCamera) {
        if (cameraStyle === 'dolly-cinematic') {
          const targetFov = f.t >= 1 ? 50 : 50 + Math.sin(u * Math.PI) * 10;
          if (Math.abs(camera.fov - targetFov) > 0.05) {
            camera.fov = targetFov;
            camera.updateProjectionMatrix();
          }
        } else if (camera.fov !== 50) {
          camera.fov = 50;
          camera.updateProjectionMatrix();
        }

        if (cameraStyle === 'waltz-orbit' && f.t < 1) {
          euler.setFromQuaternion(camera.quaternion, 'YXZ');
          euler.z = Math.sin(u * Math.PI) * (stationIndex % 2 === 0 ? 0.038 : -0.038);
          camera.quaternion.setFromEuler(euler);
        }
      }

      if (f.t >= 1) f.active = false;
      return;
    }

    if (!freeWalkActive && targetStation) {
      const { pos } = resolvePose(targetStation, inspectFocused);
      const swayAmp = cameraStyle === 'boat-drift' ? 0.022 : 0.012;
      camera.position.y = pos.y + Math.sin(clock.elapsedTime * 1.15) * swayAmp;
    }
  });

  return null;
}

function WalkthroughInnerScene(props: WalkthroughSceneProps) {
  const {
    themeId,
    opened = true,
    stations,
    stationIndex,
    stationRevision,
    inspectFocused,
    celebrationBursts = 0,
    cameraOverride,
    joystickRef,
    freeWalkActive,
    onEnterFreeWalk,
    groom,
    bride,
    dateIso,
    guestName,
    welcomeSubtitle,
    events,
    coupleCutoutUrl,
    photos,
    onInspectPhoto,
    onInspectEvent,
  } = props;
  const theme = walkthrough3DTheme(themeId);
  const isHoiAn = themeId === HOI_AN_DIORAMA_TEMPLATE;
  const isChampagne = themeId === CHAMPAGNE_MARINA_ID;
  const reefLayout = useMemo(() => themeId === '3d-dao-san-ho-nang-vang' ? makeShoreReefLayout(themeId, IS_HANDHELD) : null, [themeId]);
  const art = getWalkthroughArt(theme);
  const baseLight = ART_LIGHTS[art.light];
  const sceneLight = walkthroughLighting(theme.id);
  const routeSurface = WALKWAY_MATERIAL[WALKTHROUGH_ROUTES[theme.id][0]];
  const hasArtSky = !isHoiAn && (isChampagne || Boolean(art.sky));
  const activeCameraStyle = cameraOverride ?? theme.cameraStyle;

  const {
    shownPhotos,
    shownEvents,
    standeePos,
    welcomePlacement,
    photoPlacements,
    eventPlacements,
    stagePos,
    stageZ,
    rotundaCenterZ,
    alcoveZList,
    islandPositions,
  } = useMemo(() => computeScenePlacements(theme, photos.length, events.length), [theme, photos.length, events.length]);

  const panorama = isChampagne ? CHAMPAGNE_PANORAMA : art.sky ? artAsset(art.sky) : `/invitation-3d/${theme.slug}/sky.webp`;
  const paintedSky = useLoadedTexture(isHoiAn ? undefined : panorama, {
    mirrorWrapS: true,
    repeatX: hasArtSky ? 2 : 4,
    repeatY: 1,
  });
  const eveningSky = useMemo(() => isHoiAn ? makeHoiAnEveningSky() : null, [isHoiAn]);
  useEffect(() => () => eveningSky?.dispose(), [eveningSky]);
  const champagneMotion = useChampagnePanoramaMotion(isChampagne && opened);
  const skyTex = champagneMotion ?? eveningSky ?? paintedSky;
  const skyGeometry = useMemo(() => {
    if (isChampagne) return new THREE.CylinderGeometry(84, 84, 95, 82, 1, true).rotateY(0.58);
    // The generated sky goes high enough to stay inside the cylinder when looking up.
    // Keeping its full vertical UV range prevents the top of the image from stretching.
    if (hasArtSky) return new THREE.CylinderGeometry(56, 56, 178, 64, 1, true).rotateY(0.91);
    // Keep the painted horizon at its original height. The upper band holds the top scanline
    // so looking up in free walk never exposes the open cylinder rim.
    const geometry = new THREE.CylinderGeometry(56, 56, 94, 64, 1, true);
    const uv = geometry.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * (94 / 34));
    return geometry;
  }, [hasArtSky, isChampagne]);
  useEffect(() => () => skyGeometry.dispose(), [skyGeometry]);

  const archTex = useLoadedTexture(isHoiAn ? undefined : `/invitation-3d/${theme.slug}/arch.webp`);
  const stageTex = useLoadedTexture(isHoiAn ? undefined : `/invitation-3d/${theme.slug}/stage.webp`);
  const photographedPaving = useLoadedTexture(isHoiAn ? HOI_AN_SURFACES.paving : undefined, { repeatX: 2.12, repeatY: 2.65 });
  const groundArt = useLoadedTexture(isHoiAn ? undefined : artAsset(art.ground), { repeatX: 2 });
  const routeArt = useLoadedTexture(isHoiAn ? undefined : artAsset(art.route), { repeatX: 2 });
  const architectureArt = useLoadedTexture(isHoiAn ? undefined : artAsset(art.architecture), { repeatX: 2 });
  const terrainArt = useLoadedTexture(isHoiAn ? undefined : artAsset(art.terrain), { repeatX: 2 });
  const waterArt = useLoadedTexture(!isHoiAn && !isChampagne && (theme.hasWaterSurface || art.shoreline) ? artAsset(art.water ?? 'pond') : undefined, { repeatX: 2 });
  const standeeTex = useLoadedTexture(coupleCutoutUrl || `/invitation-3d/standees/standee-${theme.standee}.webp`);

  const pathTex = useMemo(() => isChampagne ? null : makeWalkwayTexture(theme.id, theme.accentGold), [isChampagne, theme.id, theme.accentGold]);
  useEffect(() => () => pathTex?.dispose(), [pathTex]);
  const shoreGround = useMemo(() => art.shoreline ? makeShoreSurface('land', theme.id, !!reefLayout) : null, [art.shoreline, theme.id, reefLayout]);
  useEffect(() => () => shoreGround?.dispose(), [shoreGround]);
  const groundMat = useMemo(() => !isHoiAn && !theme.hasWaterSurface ? applyWalkthroughArtwork(
    new THREE.MeshStandardMaterial({ color: theme.groundColor, roughness: 0.93 }),
    groundArt, { scale: [56, 56], strength: 0.82, colorMix: 0.46, relief: 0.016 },
  ) : null, [groundArt, isHoiAn, theme.groundColor, theme.hasWaterSurface]);
  const routeMat = useMemo(() => routeArt && pathTex ? applyWalkthroughArtwork(
    new THREE.MeshStandardMaterial({ map: pathTex, roughness: routeSurface.roughness, side: THREE.DoubleSide }),
    routeArt, { scale: [1.76, 2.63], strength: 0.77, colorMix: 0.36, relief: routeSurface.relief },
  ) : null, [routeArt, pathTex, routeSurface]);
  const terraced = theme.galleryLayout === 'terraced-ascent';
  const waterGallery = !isHoiAn && !isChampagne && theme.hasWaterSurface && theme.galleryLayout !== 'floating-archipelago';
  const gallerySupportMat = useMemo(() => terraced || waterGallery ? applyWalkthroughArtwork(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(theme.groundColor).lerp(new THREE.Color('#c1b39e'), 0.58),
      roughness: 0.88,
    }),
    terraced ? terrainArt : routeArt, { scale: 0.78, strength: 0.73, colorMix: 0.31, relief: 0.012 },
  ) : null, [routeArt, terrainArt, terraced, waterGallery, theme.groundColor]);
  const platformTrim = useMemo(() => new THREE.Color(theme.accentGold).lerp(new THREE.Color('#aa997d'), 0.52), [theme.accentGold]);
  useEffect(() => () => groundMat?.dispose(), [groundMat]);
  useEffect(() => () => routeMat?.dispose(), [routeMat]);
  useEffect(() => () => gallerySupportMat?.dispose(), [gallerySupportMat]);

  const shadowTex = useMemo(() => makeShadowDiscTexture(), []);
  useEffect(() => () => shadowTex.dispose(), [shadowTex]);

  const dateText = useMemo(() => formatShortDotsDate(dateIso), [dateIso]);
  const [fontsReady, setFontsReady] = useState(0);
  useEffect(() => {
    let alive = true;
    document.fonts?.ready.then(() => {
      if (alive) setFontsReady((v) => v + 1);
    });
    return () => {
      alive = false;
    };
  }, []);

  const plaqueTex = useMemo(
    () => makePlaqueCanvasTexture(groom, bride, dateText, theme),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [groom, bride, dateText, theme, fontsReady],
  );
  useEffect(() => () => plaqueTex.dispose(), [plaqueTex]);

  const welcomeTex = useMemo(
    () => makeWelcomeBoardCanvasTexture(guestName, bride, groom, dateText, welcomeSubtitle || 'đến dự lễ thành hôn của', theme),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [guestName, bride, groom, dateText, welcomeSubtitle, theme, fontsReady],
  );
  useEffect(() => () => welcomeTex.dispose(), [welcomeTex]);

  const pathGeo = useMemo(() => {
    if (isChampagne) return null;
    const segs = 96;
    const endZ = stageZ + ROUTE_STAGE_GAP;
    const sections = Array.from({ length: segs + 1 }, (_, index) => {
      const progress = index / segs;
      const z = THREE.MathUtils.lerp(ROUTE_START_Z, endZ, progress);
      const { x, width } = getWalkwaySection(theme.id, z, stageZ);
      return { point: new THREE.Vector3(x, walkwayElevation(z, stageZ, stagePos[1]), z), width };
    });
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    const depth = routeSurface.depth;
    const profile = isHoiAn ? [[0, 0], [1, 0]] : [
      [0, -depth], [0, -Math.min(depth * 0.22, 0.020)], [0.012, 0], [0.018, 0],
      [0.982, 0], [0.988, 0], [1, -Math.min(depth * 0.22, 0.020)], [1, -depth],
    ];
    for (let i = 0; i <= segs; i++) {
      const { point: curr, width } = sections[i];
      const next = sections[Math.min(segs, i + 1)].point;
      const prev = sections[Math.max(0, i - 1)].point;
      const tangent = new THREE.Vector3().subVectors(next, prev).normalize();
      const perp = new THREE.Vector3(-tangent.z, 0, tangent.x);
      const v = (ROUTE_START_Z - curr.z) / 3.1;
      for (let lane = 0; lane < profile.length; lane++) {
        const [u, dy] = profile[lane];
        const offset = (0.5 - u) * width;
        positions.push(curr.x + perp.x * offset, curr.y + dy, curr.z + perp.z * offset);
        uvs.push(u, v);
        if (i < segs && lane < profile.length - 1) {
          const a = i * profile.length + lane;
          const nextRow = a + profile.length;
          indices.push(a, nextRow, a + 1, a + 1, nextRow, nextRow + 1);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(indices);
    g.computeVertexNormals();
    return g;
  }, [isChampagne, isHoiAn, routeSurface, stagePos, stageZ, theme.galleryLayout, theme.id]);
  useEffect(() => () => pathGeo?.dispose(), [pathGeo]);

  const stageH = 6.9;
  const stageBillboardY = 3.3;
  const plaqueY = stageBillboardY + theme.plaque.y;
  const plaqueX = theme.plaque.x ?? 0;
  const easelPhotos = photos.slice(0, shownPhotos);
  const easelEvents = events.slice(0, shownEvents);

  return (
    <>
      <color attach="background" args={[isHoiAn ? '#172434' : theme.fogColor]} />
      <fog attach="fog" args={isHoiAn ? ['#26313e', 20, 70] : [theme.fogColor, theme.fogNear, theme.fogFar + 14]} />

      <ambientLight intensity={sceneLight?.ambient ?? baseLight.ambient} color={isHoiAn ? '#afbacf' : theme.ambientColor} />
      <directionalLight position={sceneLight?.position ?? [4, 9, 5]} intensity={sceneLight?.power ?? baseLight.keyPower} color={sceneLight?.key ?? baseLight.key} />
      <directionalLight position={sceneLight ? [-sceneLight.position[0] * 0.92 + 0.7, 5, -sceneLight.position[2] * 0.60] : [-8, 5, 4]}
        intensity={sceneLight?.bounce ?? baseLight.fillPower} color={sceneLight?.fill ?? baseLight.fill} />

      <CameraDirector
        cameraStyle={activeCameraStyle}
        stations={stations}
        stationIndex={stationIndex}
        stationRevision={stationRevision}
        inspectFocused={inspectFocused}
        stageZ={stageZ}
        stageY={stagePos[1]}
        joystickRef={joystickRef}
        freeWalkActive={freeWalkActive}
        onEnterFreeWalk={onEnterFreeWalk}
      />

      {/* 360° Skybox Cylinder */}
      <mesh position={[0, isChampagne ? 36.65 : hasArtSky ? 57 : 33.2, -20]} geometry={skyGeometry}>
        <meshBasicMaterial
          key={skyTex?.uuid ?? 'sky-loading'}
          map={skyTex ?? undefined}
          color={skyTex ? '#ffffff' : theme.fogColor}
          side={THREE.BackSide}
          fog={false}
          toneMapped={false}
        />
      </mesh>

      {groundMat && (shoreGround ? <mesh geometry={shoreGround} material={groundMat} /> : (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, -22]} material={groundMat}>
          <planeGeometry args={[120, 120]} />
        </mesh>
      ))}

      {gallerySupportMat &&
        [welcomePlacement, ...photoPlacements, ...eventPlacements].map(({ pos: [x, y, z] }, idx) => {
          const section = getWalkwaySection(theme.id, z, stageZ);
          const side = x >= section.x ? 1 : -1;
          const edge = section.x + side * section.width * 0.48;
          const boardOnPlaza = theme.galleryLayout === 'rotunda-circle' && Math.hypot(x, z - rotundaCenterZ) <= 5.12;
          if (!terraced && (boardOnPlaza || Math.abs(x - section.x) < section.width * 0.5 - 0.58)) return null;
          const outer = x + side * 0.76;
          const width = terraced ? 1.51 : Math.abs(outer - edge);
          const center = terraced ? x : (edge + outer) * 0.5;
          const bottom = waterGallery ? -0.32 : -0.04;
          const top = y - 0.044;
          const height = Math.max(0.01, top - bottom);
          return (
            <group key={`support-${idx}`} position={[center, 0, z]}>
              <mesh position={[0, bottom + height * 0.5, 0]} material={gallerySupportMat}>
                <boxGeometry args={[width, height, 1.68]} />
              </mesh>
              <mesh position={[0, y - 0.023, 0]}>
                <boxGeometry args={[width + 0.07, 0.041, 1.75]} />
                <meshStandardMaterial color={platformTrim} roughness={0.68} />
              </mesh>
            </group>
          );
        })}

      <LayoutArchitectureExtras
        theme={theme}
        islandPositions={islandPositions}
        alcoveZList={alcoveZList}
        rotundaCenterZ={rotundaCenterZ}
        groundArtwork={groundArt}
        islandArtwork={terrainArt}
      />

      {pathGeo && pathTex && (
        <mesh geometry={pathGeo}>
          {photographedPaving ? (
            <meshStandardMaterial map={photographedPaving} color="#c2b9ab" roughness={0.92} side={THREE.DoubleSide} />
          ) : routeMat ? (
            <primitive object={routeMat} attach="material" />
          ) : (
            <meshBasicMaterial key={pathTex.uuid} map={pathTex} side={THREE.DoubleSide} toneMapped={false} />
          )}
        </mesh>
      )}

      {/* Painterly Illustrated Entrance Gate across all 100 3D templates */}
      {archTex && (
        <mesh position={[0, 2.78, ARCH_Z]}>
          <planeGeometry args={[6.1, 6.1]} />
          <meshBasicMaterial key={archTex.uuid} map={archTex} transparent alphaTest={0.05} side={THREE.DoubleSide} toneMapped={false} />
        </mesh>
      )}

      {/* Couple Standee */}
      <group position={standeePos}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
          <planeGeometry args={[1.55, 0.7]} />
          <meshBasicMaterial map={shadowTex} transparent depthWrite={false} />
        </mesh>
        {standeeTex && (
          <mesh position={[0, 1.24, 0]}>
            <planeGeometry args={[1.68, 2.52]} />
            <meshBasicMaterial key={standeeTex.uuid} map={standeeTex} transparent alphaTest={0.05} toneMapped={false} />
          </mesh>
        )}
      </group>

      {/* Welcome Board Easel ("Lời chào") */}
      <ThemedEaselFrame3D
        position={welcomePlacement.pos}
        rotationY={welcomePlacement.rotY}
        texture={welcomeTex}
        compactSupports={usesCompactMobileScenery(theme.id)}
        frameStyle={theme.frameStyle}
        accentGold={theme.accentGold}
        accentColor={theme.accentColor}
      />

      {/* Photo Memory Easels ("Kỷ niệm 1/6..6/6") */}
      {easelPhotos.map((photo, idx) => {
        const pl = photoPlacements[idx];
        return (
          <PhotoEasel
            key={photo.id}
            position={pl.pos}
            rotationY={pl.rotY}
            photoUrl={photo.url}
            theme={theme}
            onSelect={() => onInspectPhoto?.(idx)}
          />
        );
      })}

      {/* Event Board Easels ("Lễ Vu Quy", "Lễ Thành Hôn", "Thông tin tiệc") */}
      {easelEvents.map((ev, idx) => {
        const pl = eventPlacements[idx];
        return (
          <EventEasel
            key={ev.id}
            position={pl.pos}
            rotationY={pl.rotY}
            event={ev}
            theme={theme}
            fontsReady={fontsReady}
            onSelect={() => onInspectEvent?.(idx)}
          />
        );
      })}

      <MarqueeRoof theme={theme} />
      {isHoiAn ? (
        <Suspense fallback={null}>
          <HoiAnPhotoScenery stageZ={stageZ} opened={opened} />
        </Suspense>
      ) : isChampagne ? (
        <ChampagneMarina3D stageZ={stageZ} rotundaCenterZ={rotundaCenterZ} deckArtwork={routeArt} />
      ) : (
        <>
          <WalkthroughWater theme={theme} artwork={waterArt} shoreline={art.shoreline} reefLayout={reefLayout} />
          <WalkthroughScenery3D theme={theme} stageZ={stageZ} ground={groundArt} architecture={architectureArt} terrain={terrainArt} reefLayout={reefLayout} />
        </>
      )}

      {/* Painterly Illustrated Ceremony Stage across all 100 3D templates */}
      <group position={stagePos}>
        <mesh position={[0, 0.1, 1.2]}>
          <boxGeometry args={[5.4, 0.2, 2.1]} />
          <meshStandardMaterial color={theme.accentGold} roughness={0.75} />
        </mesh>
        <mesh position={[0, 0.26, 0.6]}>
          <boxGeometry args={[4.6, 0.18, 1.6]} />
          <meshStandardMaterial color="#f4ead9" roughness={0.8} />
        </mesh>
        {stageTex && (
          <mesh position={[0, stageBillboardY, 0]}>
            <planeGeometry args={[stageH, stageH]} />
            <meshBasicMaterial key={stageTex.uuid} map={stageTex} transparent alphaTest={0.05} toneMapped={false} />
          </mesh>
        )}
        {isHoiAn && (
          <mesh position={[plaqueX, plaqueY, 0.08]}>
            <boxGeometry args={[theme.plaque.width + 0.22, theme.plaque.width * (420 / 768) + 0.075, 0.08]} />
            <meshStandardMaterial color="#e0b674" roughness={0.82} />
          </mesh>
        )}
        <mesh position={[plaqueX, plaqueY, 0.14]}>
          <planeGeometry args={[theme.plaque.width, theme.plaque.width * (420 / 768)]} />
          <meshBasicMaterial key={plaqueTex.uuid} map={plaqueTex} transparent depthWrite={false} toneMapped={false} />
        </mesh>
      </group>

      <CelebrationFireworks3D
        burstCount={celebrationBursts}
        stagePos={stagePos}
        accentGold={theme.accentGold}
        accentColor={theme.accentColor}
      />

      {!isHoiAn && <SeasonalParticles kind={theme.particleKind} />}
    </>
  );
}

export function WalkthroughSceneCanvas(props: WalkthroughSceneProps) {
  const mobileMaxDpr = usesCompactMobileScenery(props.themeId) ? 1.25 : 1.5;
  return (
    <Canvas
      dpr={IS_HANDHELD ? [1, mobileMaxDpr] : [1, 2]}
      camera={{ fov: 50, near: 0.1, far: 145, position: [0, 1.88, 2.8] }}
      gl={{ antialias: true, powerPreference: 'high-performance', alpha: false }}
      className="h-full w-full touch-pan-y"
    >
      <WalkthroughInnerScene {...props} />
    </Canvas>
  );
}
