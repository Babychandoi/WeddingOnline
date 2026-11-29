import * as THREE from 'three';

export type FlowerForm = 'daisy' | 'sunflower' | 'rosette' | 'spire';

type Point = [number, number, number];

export function makeFlowerHead(form: FlowerForm) {
  const vertices: number[] = [];
  const colors: number[] = [];
  const face = (a: Point, b: Point, c: Point, sa: number, sb: number, sc: number) => {
    vertices.push(...a, ...b, ...c);
    colors.push(sa, sa, sa, sb, sb, sb, sc, sc, sc);
  };
  const daisy = form === 'daisy' || form === 'sunflower';
  const layers = form === 'spire' ? 5 : daisy ? 1 : 3;
  const petals = form === 'sunflower' ? 14 : form === 'daisy' ? 9 : 6;

  for (let layer = 0; layer < layers; layer++) {
    const elevation = form === 'spire' ? -0.35 + layer * 0.21 : layer * 0.09;
    const length = form === 'spire' ? 0.51 - layer * 0.07 : 0.62 - layer * 0.13;
    for (let petal = 0; petal < petals; petal++) {
      const angle = (petal + layer * 0.41) / petals * Math.PI * 2;
      const x = Math.cos(angle), z = Math.sin(angle);
      const center = daisy ? 0.17 : form === 'spire' ? 0.03 : 0.07;
      const width = (daisy ? 0.13 : 0.20) * (0.89 + 0.14 * Math.sin(petal * 4 + layer));
      const base: Point = [x * center, elevation - 0.065, z * center];
      const mid: Point = [x * length * 0.64, elevation + 0.058, z * length * 0.64];
      const left: Point = [mid[0] + z * width, elevation + 0.003, mid[2] - x * width];
      const right: Point = [mid[0] - z * width, elevation + 0.011, mid[2] + x * width];
      const tip: Point = [x * length, elevation + (daisy ? -0.028 : 0.12), z * length];
      face(base, left, mid, 0.66, 0.84, 1.00);
      face(left, tip, mid, 0.84, 0.93, 1.00);
      face(tip, right, mid, 0.93, 0.76, 1.00);
      face(right, base, mid, 0.76, 0.66, 1.00);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

export function makeConiferBough() {
  const positions: number[] = [];
  const colors: number[] = [];
  const ring = (radius: number, height: number, index: number): Point => {
    const angle = index * Math.PI * 2 / 29;
    const edge = 0.80 + 0.19 * Math.sin(index * 2.35) + 0.08 * Math.cos(index * 3.18);
    return [Math.sin(angle) * radius * edge, height + 0.045 * Math.sin(index * 2.75), Math.cos(angle) * radius * edge];
  };
  const face = (a: Point, b: Point, c: Point, sa: number, sb: number, sc: number) => {
    positions.push(...a, ...b, ...c);
    colors.push(sa, sa, sa, sb, sb, sb, sc, sc, sc);
  };
  for (let i = 0; i < 29; i++) {
    const skirt = ring(0.68, -0.39, i), nextSkirt = ring(0.68, -0.39, i + 1);
    const shoulder = ring(0.29, 0.00, i), nextShoulder = ring(0.29, 0.00, i + 1);
    const shade = 0.79 + 0.16 * Math.sin(i * 2.14);
    face(skirt, nextSkirt, shoulder, shade, 0.67, 0.86);
    face(nextSkirt, nextShoulder, shoulder, 0.67, 0.77, 0.86);
    face(shoulder, nextShoulder, [0.013, 0.53, 0], 0.86, 0.77, 1.04);
    face(nextSkirt, skirt, [0, -0.32, 0], 0.61, 0.67, 0.58);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}
