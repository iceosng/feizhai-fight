// Small, dependency-free vector + signal helpers used across the core layer.
import type { Vec3 } from './types';

export const vec = (x = 0, y = 0, z = 0): Vec3 => ({ x, y, z });
export const clone = (a: Vec3): Vec3 => ({ x: a.x, y: a.y, z: a.z });

export const add = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
export const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
export const scale = (a: Vec3, s: number): Vec3 => ({ x: a.x * s, y: a.y * s, z: a.z * s });
export const mid = (a: Vec3, b: Vec3): Vec3 => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 });

export const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;
export const len = (a: Vec3): number => Math.hypot(a.x, a.y, a.z);
export const dist = (a: Vec3, b: Vec3): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

export const normalize = (a: Vec3): Vec3 => {
  const l = len(a);
  return l > 1e-6 ? scale(a, 1 / l) : vec();
};

export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const lerpVec = (a: Vec3, b: Vec3, t: number): Vec3 => ({
  x: lerp(a.x, b.x, t),
  y: lerp(a.y, b.y, t),
  z: lerp(a.z, b.z, t)
});

export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
export const clamp01 = (v: number): number => clamp(v, 0, 1);

/** Exponential moving average toward `target` with smoothing factor `alpha` (0..1). */
export const ema = (prev: number, target: number, alpha: number): number => prev + (target - prev) * alpha;
export const emaVec = (prev: Vec3, target: Vec3, alpha: number): Vec3 => lerpVec(prev, target, alpha);

/** Map a value from [inMin,inMax] into [0,1], clamped. Handy for UI meters. */
export const remap01 = (v: number, inMin: number, inMax: number): number =>
  clamp01((v - inMin) / (inMax - inMin || 1));
