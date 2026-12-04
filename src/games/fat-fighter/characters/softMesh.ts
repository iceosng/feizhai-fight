import * as THREE from 'three';

// Cross-sections run from sole to crown. Each one can shift independently to
// shape features such as a forward chin, a padded toe or a swept fringe.
export type Section = readonly [y: number, width: number, depth: number, z?: number, x?: number];

interface MoldOptions {
  roundness?: number;
  sculpt?: (point: THREE.Vector3, angle: number, height: number) => void;
}

export function mold(sections: readonly Section[], { roundness = 0.86, sculpt }: MoldOptions = {}): THREE.BufferGeometry {
  const segments = 40;
  const rowsPerSection = 4;
  const rows = (sections.length - 1) * rowsPerSection + 1;
  const vertices: number[] = [];
  const indices: number[] = [];
  const point = new THREE.Vector3();
  for (let row = 0; row < rows; row++) {
    const section = Math.min(Math.floor(row / rowsPerSection), sections.length - 2);
    const t = row / rowsPerSection - section;
    const left = sections[Math.max(0, section - 1)];
    const start = sections[section];
    const end = sections[section + 1];
    const right = sections[Math.min(sections.length - 1, section + 2)];
    const span = end[0] - start[0];
    const sample = (axis: 1 | 2 | 3 | 4) => {
      const b = start[axis] ?? 0;
      const c = end[axis] ?? 0;
      const tangentB = (c - (left[axis] ?? 0)) * span / (end[0] - left[0]);
      const tangentC = ((right[axis] ?? 0) - b) * span / (right[0] - start[0]);
      const t2 = t * t;
      return (2 * t2 * t - 3 * t2 + 1) * b + (t2 * t - 2 * t2 + t) * tangentB
        + (-2 * t2 * t + 3 * t2) * c + (t2 * t - t2) * tangentC;
    };
    const y = start[0] + t * span;
    const width = Math.max(0.001, sample(1));
    const depth = Math.max(0.001, sample(2));
    const centerZ = sample(3);
    const centerX = sample(4);
    for (let i = 0; i < segments; i++) {
      const angle = i / segments * Math.PI * 2;
      const sin = Math.sin(angle);
      const cos = Math.cos(angle);
      point.set(centerX + Math.sign(sin) * Math.abs(sin) ** roundness * width, y,
        centerZ + Math.sign(cos) * Math.abs(cos) ** roundness * depth);
      sculpt?.(point, angle, row / (rows - 1));
      vertices.push(point.x, point.y, point.z);
      if (row === rows - 1) continue;
      const a = row * segments + i;
      const b = row * segments + (i + 1) % segments;
      indices.push(a, b, a + segments, b, b + segments, a + segments);
    }
  }
  for (let i = 1; i < segments - 1; i++) {
    const top = (rows - 1) * segments;
    indices.push(0, i + 1, i, top, top + i, top + i + 1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function withSquish(geometry: THREE.BufferGeometry, centerY: number, radius: number): THREE.BufferGeometry {
  const rest = geometry.getAttribute('position');
  const squeezed = rest.clone();
  for (let i = 0; i < rest.count; i++) {
    const y = rest.getY(i);
    const weight = Math.exp(-(((y - centerY) / radius) ** 2));
    squeezed.setXYZ(i, rest.getX(i) * (1 + 0.16 * weight), y - 0.11 * radius * weight,
      rest.getZ(i) * (1 + 0.09 * weight));
  }
  geometry.morphAttributes.position = [squeezed];
  const target = new THREE.BufferGeometry();
  target.setIndex(geometry.getIndex());
  target.setAttribute('position', squeezed);
  target.computeVertexNormals();
  geometry.morphAttributes.normal = [target.getAttribute('normal')];
  return geometry;
}
