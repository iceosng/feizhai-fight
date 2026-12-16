import { Color, MathUtils } from 'three';
import { CAMPAIGN, LOOKS, type Look, type Progress } from './Campaign';
import type { OutfitColors } from './characters/BoxerModel';

const KEYS = ['top', 'pants', 'trim', 'glove', 'cuff'] as const;
const milestones: readonly Required<OutfitColors>[] = [
  { top: 0xffe9c4, pants: 0xa96135, trim: 0xfff4db, glove: 0xf0cc9a, cuff: 0xf4d8a9 },
  { top: 0xffeaca, pants: 0xa96536, trim: 0xfff4db, glove: 0xf0ce9f, cuff: 0xf4d8a9 },
  { top: 0xffeace, pants: 0xaa6a3a, trim: 0xfff5de, glove: 0xf4d3a6, cuff: 0xf4dbaf },
  { top: 0xffecd0, pants: 0xad6b3b, trim: 0xfff6e0, glove: 0xf4d5a8, cuff: 0xf6deb5 },
];
export const GROWTH_NAMES = [
  '开局造型', '站稳脚跟', '脚步轻一点', '抬起头来', '轮廓初变',
  '肩背松开', '脚步更稳', '逐渐舒展', '步伐轻快', '从容出招',
  '半程将至', '站姿挺拔', '轮廓渐顺', '越走越稳', '神采渐明',
  '接近目标', '步态舒展', '比例更利落', '眼神从容', '最后两步',
  '天台前夜', '镜中的自己'
] as const;
const last = CAMPAIGN.length;

export function growthLevel(progress: Progress): number {
  return progress.cleared ? last : MathUtils.clamp(progress.next, 0, last - 1);
}
export function heroAppearance(level: number, look: Look) {
  const safe = MathUtils.clamp(Math.round(level), 0, last);
  const t = safe / last;
  const p = t * (milestones.length - 1);
  const lower = Math.floor(p);
  const high = Math.min(lower + 1, milestones.length - 1);
  const custom: OutfitColors = safe === last ? LOOKS[look].colors : {};
  const outfit = {} as Record<(typeof KEYS)[number], number>;
  for (const key of KEYS) {
    outfit[key] = custom[key] ?? new Color(milestones[lower][key]).lerp(new Color(milestones[high][key]), p - lower).getHex();
  }
  if (safe === last && look === 'original') {
    Object.assign(outfit, milestones[3]);
  }
  return {
    name: GROWTH_NAMES[safe],
    silhouette: 1.13 - t * 0.37,
    posture: 0.93 + t * 0.29,
    depth: 1.12 - t * 0.32,
    face: 1.03 - t * 0.11,
    slouch: (1 - t) * 0.105,
    outfit, phase: safe, t
  };
}
