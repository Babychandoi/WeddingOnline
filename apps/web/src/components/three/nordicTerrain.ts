import { MathUtils } from 'three';

type ReliefNoise = (x: number, z: number, salt: number) => number;
const { smoothstep: smooth, lerp } = MathUtils;

function rim(x: number, z: number, width: number, depth: number, power: number) {
  return (1 - (Math.abs(x / width) ** power + Math.abs(z / depth) ** power) ** (1 / power)) * Math.min(width, depth);
}

function geiranger(x: number, z: number) {
  const front = z + 28 - 3.7 * Math.cos((x + 8) * 0.042) + 2.2 * Math.sin(x * 0.092);
  const spread = smooth(-z, 22, 92);
  const left = -48 - spread * 33 + 7.0 * Math.sin(z * 0.037) - x;
  const right = x - (39 + spread * 25 + 9.4 * Math.sin(z * 0.036 + 1.8));
  const spineX = -23 - 0.13 * (z + 127);
  const edge = rim(x - spineX, z + 125, 48, 61, 2.48)
    + 1.40 * Math.sin(x * 0.16 + z * 0.071) + 0.82 * Math.sin(z * 0.25 + x * 0.08);
  const rearSaddle = Math.min(-z - 162, 21 + 0.11 * (-z - 162) - Math.abs(x + 25 + 0.09 * (z + 162)));
  return { front, sides: Math.max(left, right), spur: Math.max(edge, rearSaddle) };
}

function reynisfjara(x: number, z: number) {
  const beach = z + 27 - 4.8 * Math.tanh(x * 0.044) + 28 * smooth(-x, 8, 77)
    + 1.55 * Math.sin(x * 0.088) + 0.63 * Math.cos(x * 0.31);
  const tip = rim(x + 79, z + 79 + 0.13 * (x + 74), 65, 31.5, 3.25)
    + 1.14 * Math.sin(x * 0.15 + 0.5) + 0.77 * Math.cos(z * 0.31 - x * 0.092);
  return { beach, tip };
}

export function nordicWaterDistance(variant: string, x: number, z: number): number | undefined {
  if (variant === 'no_fjord') {
    const { front, sides, spur } = geiranger(x, z);
    return Math.max(front, sides, spur);
  }
  if (variant === 'is_black_sand') {
    const { beach, tip } = reynisfjara(x, z);
    return Math.max(beach, tip);
  }
  return undefined;
}

export function geirangerHeight(x: number, z: number, seaLevel: number, noise: ReliefNoise) {
  const { front, sides, spur } = geiranger(x, z);
  const edge = Math.max(front, sides, spur);
  const gullies = noise(x * 0.113, z * 0.088, 27);
  const ravines = noise(x * 0.041 + 8.0, z * 0.055, 281);
  const bank = 0.82 + 2.8 * smooth(front, 3.8, 22) * (0.64 + noise(x * 0.09, z * 0.082, 95));
  // Clear the ceremony overlook, then let both arms widen around the foot of the spur.
  const sidesRise = (11 * smooth(sides, 0, 8.3) + 31 * smooth(sides, 8, 42) + 16 * smooth(sides, 35, 83))
    * smooth(-z, 1, 75) * (0.83 + 0.61 * ravines + 0.25 * gullies);
  const escarpment = (8.8 + 5.2 * gullies + 6.9 * ravines) * smooth(spur, 0, 5.4);
  const crown = (24.6 + 8.2 * ravines + 2.6 * gullies) * smooth(spur, 4.8, 30) ** 0.83;
  const highRidge = 3.3 * smooth(spur, 18, 32) * smooth(-z, 78, 128) * (0.76 + ravines * 0.54);
  const land = Math.max(bank * smooth(front, 0, 3.4), sidesRise, escarpment + crown + highRidge);
  const scree = noise(x * 0.44, z * 0.39, 74) * smooth(edge, 0.4, 6.5);
  return seaLevel + (edge < 0 ? 3.65 * Math.tanh(edge * 0.14) : land + scree * 0.83);
}

export function reynisfjaraHeight(x: number, z: number, seaLevel: number, noise: ReliefNoise) {
  const { beach, tip } = reynisfjara(x, z);
  const edge = Math.max(beach, tip);
  const windShape = noise(x * 0.058, z * 0.063, 114);
  const ravine = noise(x * 0.16, z * 0.066, 64);
  const beachRise = 0.062 * Math.min(Math.max(0, beach), 6)
    + (0.50 + 3.45 * smooth(beach, 10.5, 38) * (0.61 + windShape)) * smooth(beach, 0, 17);
  const easternWall = smooth(x, -60, -15);
  const wallWidth = lerp(20.3, 7.5, easternWall) * (1 + ravine * 0.46);
  const plateau = (17.7 + 2.35 * windShape + 0.035 * Math.max(0, -x - 60)) * smooth(tip, 0, wallWidth);
  const talus = smooth(tip, 0, 5.5) * (1 - smooth(tip, 7, 20)) * (1.5 + 4.5 * ravine);
  const ripple = noise(x * 0.31, z * 0.53, 85) * 0.19 * smooth(edge, 0.40, 11.5);
  return seaLevel + (edge < 0 ? 3.10 * Math.tanh(edge * 0.049) : Math.max(beachRise, plateau + talus) + ripple);
}
