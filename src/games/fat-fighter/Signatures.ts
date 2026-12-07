import type { Beat } from './Campaign';

export type Pattern = 'slide' | 'wrap' | 'drop' | 'shutter' | 'press' | 'scatter' | 'decoy' | 'sweep'
  | 'pulse' | 'paper' | 'split' | 'reverse' | 'boost' | 'stomp' | 'dispense' | 'roll'
  | 'page' | 'beam' | 'doors' | 'wipe' | 'reflect';
export type SkillDefense = 'side' | 'low' | 'high' | 'hold' | 'cover';
export interface SkillPhase {
  readonly direction: 'left' | 'right';
  readonly defense: SkillDefense;
  readonly duration: number;
  readonly damage: number;
  readonly subtitle?: string;
  readonly fake?: boolean;
}
export interface Signature {
  name: string;
  pattern: Pattern;
  color: number;
  phases: readonly SkillPhase[];
  /** At most 0–35% chip where normal guard is an advertised answer. */
  chip: number;
}
const p = (direction: SkillPhase['direction'], defense: SkillDefense, duration: number, damage: number, subtitle?: string): SkillPhase =>
  ({ direction, defense, duration, damage, subtitle });
const fake = (duration: number, subtitle: string): SkillPhase =>
  ({ direction:'left', defense:'cover', duration, damage:0, subtitle, fake:true });
const s = (name: string, pattern: Pattern, color: number, chip: number, ...phases: SkillPhase[]): Signature =>
  ({ name, pattern, color, phases, chip });

export const SIGNATURES = {
  delivery: s('保温箱滑铲', 'slide', 0xffad47, .2, p('right','low',1220,12)),
  duvet: s('被窝回收术', 'wrap', 0xbda6ff, .2, p('left','high',1320,14)),
  tomorrow: s('五分钟倒计时', 'drop', 0x80dfff, .25, p('right','cover',1520,16)),
  scroll: s('无限下滑', 'shutter', 0x82f5e0, .3, fake(590,'假动作：广告'), p('left','side',870,15,'正文突然来了')),
  judge: s('满分红印', 'press', 0xff735f, 0, p('left','hold',1180,16)),
  boba: s('珍珠连发', 'scatter', 0xffb79a, .25, p('right','cover',910,8,'第一杯'), p('left','cover',750,9,'第二杯')),
  decoy: s('代打分身', 'decoy', 0xefd699, .3, fake(650,'假动作：纸板冲锋'), p('right','side',1030,15,'本体从另一侧出现')),
  face: s('全场盯着你', 'sweep', 0x98d5ff, 0, p('left','side',1260,17)),
  echo: s('地铁双重回音', 'pulse', 0xc1abff, .2, p('left','high',1010,8,'第一声'), p('right','low',800,10,'第二声')),
  sunk: s('账单雪崩', 'paper', 0xffdc9b, .25, p('right','cover',1150,9,'账单来了'), p('right','cover',890,10,'还有服务费')),
  post: s('拒收三连件', 'split', 0xffbe74, 0, p('right','hold',1040,7,'第一件'), p('left','hold',750,6,'第二件'), p('right','hold',780,7,'第三件')),
  quit: s('撤回刚才那拳', 'reverse', 0xba9cff, .3, fake(620,'假动作：撤回预警'), p('left','side',940,18)),
  battery: s('百分之零冲刺', 'boost', 0xeef966, .2, p('left','low',1090,18)),
  stamps: s('大章套小章', 'stomp', 0xff876e, .3, p('right','cover',1060,8,'小章'), p('left','hold',860,11,'大章')),
  vending: s('神秘款弹射', 'dispense', 0x92ffb1, .25, p('left','high',1060,18)),
  bowling: s('全倒滚地球', 'roll', 0xff7ba7, .2, p('right','low',1230,18)),
  manual: s('说明书翻页风暴', 'page', 0x8bb5ff, .22, p('left','cover',1090,8,'上册'), p('right','cover',940,11,'下册')),
  compare: s('高光三连播', 'beam', 0xffb3f3, .27, p('right','cover',930,7,'片段一'), p('left','cover',735,7,'片段二'), p('right','side',800,8,'片段三')),
  elevator: s('电梯夹门', 'doors', 0xb9d6ff, 0, p('left','side',1240,19)),
  eraser: s('整页擦除', 'wipe', 0xff98ce, .3, p('right','low',1120,19)),
  future: s('镜像折返', 'reflect', 0xa9edff, .27, p('right','cover',990,8,'第一面'), p('left','side',850,12,'第二面折返'))
} satisfies Record<string, Signature>;

export type SkillId = keyof typeof SIGNATURES;
export const signatureFor = (id?: string): Signature | undefined => SIGNATURES[id as SkillId];
export interface SignatureCast { skill: Signature; phase: SkillPhase; index: number; final: boolean; }
export type SkillAttack = Beat & { cast?: SignatureCast };

export function defenseText(p: SkillPhase): string {
  if (p.fake) return '先别闪';
  if (p.defense === 'hold') return '按住格挡';
  const side = p.direction === 'left' ? '向左闪' : '向右闪';
  if (p.defense === 'side') return side + ' · 格挡无效';
  // The lateral/guard options are supported in every input mode.
  return side + '或格挡' + (p.defense === 'low' ? '（全身可跳）' : p.defense === 'high' ? '（全身可蹲）' : '');
}

export function signatureBeat(skill: Signature, index: number, reverse = false): SkillAttack {
  const raw = skill.phases[index];
  const phase = reverse ? { ...raw, direction: raw.direction === 'left' ? 'right' as const : 'left' as const } : raw;
  const final = index === skill.phases.length - 1;
  return {
    text: `招牌技 · ${skill.name}${phase.subtitle ? '「' + phase.subtitle + '」' : ''} · ${defenseText(phase)}`,
    duration: phase.duration, direction: phase.direction, damage: phase.damage, recovery: final ? 1500 : 0,
    fake: phase.fake, cast: {skill, phase, index, final}
  };
}

export function canEvade(beat: SkillAttack, direction: unknown): boolean {
  const mode = beat.cast?.phase.defense;
  if (!mode) return direction === beat.direction || direction === 'down' || direction === 'up';
  if (mode === 'hold') return false;
  return direction === beat.direction || (mode === 'low' && direction === 'up') || (mode === 'high' && direction === 'down');
}
