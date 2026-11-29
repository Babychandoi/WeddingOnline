import * as THREE from 'three';
import type { Walkthrough3DTemplateId } from '@dco/shared';
import { IS_HANDHELD } from '@/components/three/deviceTier';
import { WALKTHROUGH_ROUTES } from './walkthroughRoute';

export function makeWalkwayTexture(id: Walkthrough3DTemplateId, accent: string) {
  const [surface, color] = WALKTHROUGH_ROUTES[id];
  const canvas = document.createElement('canvas');
  const size = 384;
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  let seed = [...id].reduce((result, character) => Math.imul(result ^ character.charCodeAt(0), 16777619), 2166136261);
  const random = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const base = new THREE.Color(color);
  const tone = (light: number) => '#' + base.clone().multiplyScalar(light).getHexString();
  const fill = (x: number, y: number, w: number, h: number, tint: string) => {
    ctx.fillStyle = tint;
    ctx.fillRect(x, y, w, h);
  };
  const line = (x: number, y: number, endX: number, endY: number, weight: number, tint: string) => {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(endX, endY);
    ctx.strokeStyle = tint;
    ctx.lineWidth = weight;
    ctx.stroke();
  };
  fill(0, 0, size, size, tone(0.69));
  const edge = 19;

  if (surface === 'planks') {
    const plankCount = 7 + Math.floor(random() * 4);
    for (let i = 0; i < plankCount; i++) {
      const y = i * size / plankCount;
      fill(edge, y + 1, size - edge * 2, size / plankCount - 2, tone(0.82 + random() * 0.28));
      line(edge, y + 3, size - edge, y + 3, 1.7, tone(1.19));
      for (let grain = 0; grain < 7; grain++) {
        const x = edge + random() * 268, cy = y + 5 + random() * (size / plankCount - 9);
        line(x, cy, Math.min(size - edge, x + 12 + random() * 90), cy + random() * 1.1, 0.8, tone(0.83 + random() * 0.3));
      }
      for (const x of [edge + 9, size - edge - 9]) fill(x, y + 10, 3, 3, tone(0.54));
    }
    for (const x of [3, size - edge]) fill(x, 0, edge - 3, size, tone(0.78));
  } else if (surface === 'brick' || surface === 'pavers' || surface === 'flagstone') {
    fill(0, 0, size, size, tone(surface === 'flagstone' ? 0.60 : 0.53));
    const rows = surface === 'brick' ? 10 : surface === 'pavers' ? 8 : 6;
    const cols = surface === 'brick' ? 5 : surface === 'pavers' ? 6 : 3;
    const border = surface === 'flagstone' ? 4 : 13;
    ctx.save();
    ctx.beginPath();
    ctx.rect(border, 0, size - border * 2, size);
    ctx.clip();
    const stepX = size / cols, stepY = size / rows;
    for (let row = 0; row < rows; row++) for (let col = -1; col < cols; col++) {
      const x = col * stepX + (row % 2) * stepX / 2, y = row * stepY;
      const shade = tone(0.79 + random() * 0.41);
      if (surface === 'flagstone') {
        const bevel = 9 + random() * 9;
        ctx.fillStyle = shade;
        ctx.beginPath();
        ctx.moveTo(x + bevel, y + 2);
        ctx.lineTo(x + stepX - 10, y + 2);
        ctx.lineTo(x + stepX - 2, y + 15);
        ctx.lineTo(x + stepX - 2, y + stepY - bevel);
        ctx.lineTo(x + stepX - 14, y + stepY - 2);
        ctx.lineTo(x + 3, y + stepY - 5);
        ctx.lineTo(x + 2, y + 18);
        ctx.closePath();
        ctx.fill();
      } else {
        fill(x + 2, y + 2, stepX - 4, stepY - 4, shade);
        line(x + 3, y + 3, x + stepX - 4, y + 3, 1.6, tone(1.21));
      }
    }
    ctx.restore();
    if (surface !== 'flagstone') for (const x of [2, size - 11]) fill(x, 0, 9, size, tone(1.13));
  } else if (surface === 'mosaic' || surface === 'glass' || surface === 'ice') {
    fill(0, 0, size, size, color);
    if (surface === 'mosaic') {
      for (let y = 0; y < size; y += 48) for (let x = 0; x < size; x += 48) {
        fill(x + 1, y + 1, 46, 46, tone(0.72 + random() * 0.55));
        fill(x + 17, y + 17, 14, 14, (x + y) % 96 === 0 ? tone(0.56) : tone(1.34));
      }
      for (const cy of [96, 288]) {
        ctx.fillStyle = tone(0.59);
        ctx.beginPath();
        ctx.moveTo(192, cy - 89);
        ctx.lineTo(266, cy);
        ctx.lineTo(192, cy + 89);
        ctx.lineTo(118, cy);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = accent;
        ctx.lineWidth = 4;
        ctx.stroke();
      }
    } else {
      for (let y = 0; y < size; y += 96) {
        fill(15, y + 1, 354, 94, tone(0.87 + random() * 0.26));
        line(19, y + 87, 130 + random() * 160, y + 8, 1.6, tone(1.39));
        line(178, y + 96, 178, y, 2, tone(0.66));
      }
      if (surface === 'ice') for (let i = 0; i < 8; i++) {
        const x = random() * size, y = random() * size;
        const midX = x + random() * 24, midY = y + 26 + random() * 50;
        line(x, y, midX, midY, 1.4, tone(1.47));
        line(midX, midY, midX - 27, midY + 32, 1.2, tone(1.47));
      }
    }
    for (const x of [7, size - 11]) fill(x, 0, 4, size, surface === 'mosaic' ? accent : tone(1.4));
  } else if (surface === 'runner') {
    const gradient = ctx.createLinearGradient(0, 0, size, 0);
    gradient.addColorStop(0, tone(0.64));
    gradient.addColorStop(0.22, color);
    gradient.addColorStop(0.78, color);
    gradient.addColorStop(1, tone(0.64));
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);
    for (const x of [12, 24, size - 17, size - 26]) fill(x, 0, x % 2 ? 2 : 5, size, accent);
    for (let i = 0; i < 88; i++) fill(31, i * 4.4, size - 62, 1, tone(0.91 + random() * 0.16));
  } else {
    const gradient = ctx.createLinearGradient(0, 0, size, 0);
    gradient.addColorStop(0, tone(0.81));
    gradient.addColorStop(0.26, color);
    gradient.addColorStop(0.78, tone(1.07));
    gradient.addColorStop(1, tone(0.78));
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);
    if (surface === 'sand' || surface === 'cloud' || surface === 'snow') {
      for (let k = 0; k < 25; k++) {
        const x = random() * size, y = random() * size;
        const width = surface === 'cloud' ? 82 : 35;
        const feather = ctx.createRadialGradient(x, y, 0, x, y, width);
        feather.addColorStop(0, '#ffffff22');
        feather.addColorStop(1, '#ffffff00');
        ctx.fillStyle = feather;
        ctx.fillRect(x - width, y - width, width * 2, width * 2);
      }
    }
    const gravel = surface === 'gravel';
    for (let i = 0; i < (gravel ? 1540 : 580); i++) {
      const x = random() * size, y = random() * size, grain = 1 + random() * (gravel ? 4.4 : 1.5);
      fill(x, y, grain, grain * 0.7, tone(0.63 + random() * 0.60));
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = IS_HANDHELD ? 2 : 4;
  return texture;
}
