import { Color, MathUtils } from 'three';
import { CAMPAIGN, LOOKS, type Look, type Progress } from './Campaign';
import type { OutfitColors } from './characters/BoxerModel';

const KEYS = ['top', 'pants', 'trim', 'glove', 'cuff'] as const;
const milestones: readonly Required<OutfitColors>[] = [
  { top: 0x479281, pants: 0x403e56, trim: 0xb9dba4, glove: 0x65b4a0, cuff: 0x315953 },
  { top: 0x328094, pants: 0x333751, trim: 0xa6ffee, glove: 0x66c7d6, cuff: 0x2f5369 },
  { top: 0x5b408c, pants: 0x242d45, trim: 0xf2cc71, glove: 0xa37ad9, cuff: 0x594074 },
  { top: 0x22395c, pants: 0x23243c, trim: 0xffd589, glove: 0x486caf, cuff: 0x363959 },
];
export const GROWTH_NAMES = [
  '宽松连帽衫', '站稳脚跟', '利落一点', '抬起头来', '焕新束口',
  '修身短外套', '换个发势', '流光衣线', '轻快步伐', '金线袖口',
  '别上星徽', '挺拔身形', '夜行纹饰', '电光衣领', '定型碎发',
  '亮起灯来', '渐变内搭', '衣角镶边', '银扣与星光', '从容脚步',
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
    Object.assign(outfit, { top: 0x369e92, pants: 0x2a364d, trim: 0xc7fff1, glove: 0x56cdb9, cuff: 0x285c63 });
  }
  return {
    name: GROWTH_NAMES[safe],
    silhouette: 1.10 - t * 0.30,
    posture: 0.94 + t * 0.20,
    depth: 1.10 - t * 0.26,
    face: 1.03 - t * 0.11,
    slouch: (1 - t) * 0.105,
    outfit, phase: safe, t
  };
}
