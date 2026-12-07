export type PunchMove = 'jab' | 'belly' | 'uppercut' | 'hook' | 'clap' | 'spread' | 'circle';
export type HitZone = 'face' | 'belly' | 'chin' | 'feet';

export const PUNCH_MOVES = {
  jab: { prefix: 'punch', label: '打脸', cooldown: 205 },
  belly: { prefix: 'body', label: '打肚皮', cooldown: 340 },
  uppercut: { prefix: 'uppercut', label: '上勾拳', cooldown: 760 },
  hook: { prefix: 'hook', label: '摆拳', cooldown: 410 },
  clap: { prefix: 'clap', label: '合掌震波', cooldown: 1200 },
  spread: { prefix: 'spread', label: '弹簧弹飞', cooldown: 1200 },
  circle: { prefix: 'circle', label: '旋风拳', cooldown: 950 }
} as const;

export const LAUNCH_SECONDS = 0.68;

export function specialMove(name: string): 'clap' | 'spread' | 'circle' | undefined {
  const prefix = name.split('_', 1)[0];
  if (prefix === 'clap' || prefix === 'spread' || prefix === 'circle') return prefix;
}

export function hitZone(name: string): HitZone {
  if (name.startsWith('uppercut_') || name.startsWith('spread_')) return 'chin';
  if (name.startsWith('knee_') || name.startsWith('body_') || name.startsWith('clap_') || name === 'stab') return 'belly';
  if (name.startsWith('kick_')) return 'feet';
  return 'face';
}
