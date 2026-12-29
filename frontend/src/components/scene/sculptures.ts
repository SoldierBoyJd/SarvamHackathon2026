import type { DestinationId } from '@/world/types';
import outlines from './sculpturePoints.json';

export const TAU = 2 * Math.PI;
export const clamp = (n: number) => Math.min(1, Math.max(0, n));
export function smooth(n: number) {
  const x = clamp(n);
  return x * x * (3 - 2 * x);
}

// Generated from the original SVG paths by scripts/bake-sculptures.mjs.
export const sculptures: Record<DestinationId, { name: string; hue: number; points?: string }> = outlines;

export function constellation(count: number) {
  let seed = 101;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  return Array.from({ length: count }, (_, i) => {
    const u = random() * 2 - 1;
    const a = random() * TAU;
    const rim = Math.sqrt(1 - u * u);
    const stray = i > count * 0.80;
    const fuzz = stray ? 0.05 + random() ** 3 * 0.95 : random() ** 4 * 0.092;
    const v = Math.sin(a) * rim;
    const x = u + (random() - 0.5) * fuzz * 2;
    const y = 0.82 * v + 0.52 * Math.sqrt(Math.abs(u)) - 0.22 - 0.19 * Math.exp(-Math.abs(u) * 6) * Math.max(0, v) + (random() - 0.5) * fuzz * 2;
    const z = Math.cos(a) * rim * 0.52 + (random() - 0.5) * fuzz;
    const t = random() * TAU;
    return {
      x, y, z, fuzz, t, a,
      phase: random() * TAU,
      size: stray ? 0.003 + random() ** 3 * 0.017 : 0.014 + random() ** 2 * 0.049,
      tint: random(), sparkle: i % 79 === 0, stray,
    };
  }).sort((a, b) => a.z - b.z);
}

// Sample each outline once. Beads form a rounded tube around the path with a
// shallow wave in depth, so the silhouette has volume when the user turns it.
export function makeShapes(beads: ReturnType<typeof constellation>) {
  const cache = new Map<DestinationId, Float32Array>();
  return (id: DestinationId) => {
    const cached = cache.get(id);
    if (cached) return cached;
    const data = sculptures[id].points;
    const coords = new Float32Array(beads.length * 3);
    if (data) {
      const samples = new DataView(Uint8Array.from(atob(data), c => c.charCodeAt(0)).buffer);
      beads.forEach((p, i) => {
        const offset = Math.floor(p.t / TAU * (samples.byteLength / 4)) * 4;
        const r = .065 * Math.sqrt(p.tint) + p.fuzz * .54;
        const x = samples.getUint16(offset, true) / 10000 - 1;
        const y = 1 - samples.getUint16(offset + 2, true) / 10000;
        coords[3 * i] = x + Math.cos(p.a) * r;
        coords[3 * i + 1] = y + Math.sin(p.a) * r;
        coords[3 * i + 2] = .13 * Math.sin(3 * x + 2 * y) + .1 * Math.sin(p.phase);
      });
    } else {
      beads.forEach((p, i) => coords.set([p.x, p.y, p.z], i * 3));
    }
    cache.set(id, coords);
    return coords;
  };
}
