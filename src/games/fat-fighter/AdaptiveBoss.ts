// Offline, bounded learning from completed campaign battles. Never stores camera data.
import { CAMPAIGN } from './Campaign';
import { profileStorageKey } from './PlayerStorage';

export const ADAPTIVE_KEY = 'fat-fighter.adaptive.v1';
const LIMIT = 64;
const moves = new Set(['punch_left','punch_right','body_left','body_right','clap_left','clap_right',
  'spread_left','spread_right','circle_left','circle_right','hook_left','hook_right','uppercut_left','uppercut_right',
  'slash_left','slash_right','kick_left','kick_right','knee_left','knee_right','stab']);
const stageIds = new Set(CAMPAIGN.map(s=>s.id));
export interface HabitProfile { attacks: string[]; dodges: ('left'|'right')[]; losses: Record<string,number> }
export interface AdaptivePlan {
  guardMove?: string; preferredDodge?: 'left'|'right'; retryAssist: number;
}
export const emptyHabits = (): HabitProfile => ({ attacks: [], dodges: [], losses: {} });
export function parseHabits(raw: string | null): HabitProfile {
  try {
    const o = raw && JSON.parse(raw);
    if (!o || o.version !== 1) return emptyHabits();
    const attacks = Array.isArray(o.attacks) ? o.attacks.filter((m: unknown): m is string => typeof m === 'string' && moves.has(m)).slice(-LIMIT) : [];
    const dodges = Array.isArray(o.dodges) ? o.dodges.filter((m: unknown): m is 'left'|'right' => m === 'left' || m === 'right').slice(-LIMIT) : [];
    const losses: Record<string, number> = {};
    for (const id of stageIds) {
      const n = o.losses?.[id];
      if (Number.isInteger(n) && n > 0) losses[id] = Math.min(3,n);
    }
    return { attacks, dodges, losses };
  } catch { return emptyHabits(); }
}
function dominant<T extends string>(samples: T[], minSamples: number, threshold: number): T | undefined {
  if (samples.length < minSamples) return;
  const counts = new Map<T,number>();
  for (const m of samples) counts.set(m,(counts.get(m)??0)+1);
  for (const [m,n] of counts) if (n / samples.length >= threshold) return m;
}
export function planHabits(profile: HabitProfile, stageId: string): AdaptivePlan {
  const retryAssist = Math.max(0,Math.min(3,(profile.losses[stageId]??0)-1));
  return {
    // Help takes precedence over challenge adaptation after repeated losses.
    guardMove: retryAssist ? undefined : dominant(profile.attacks,8,.7),
    preferredDodge: retryAssist ? undefined : dominant(profile.dodges,6,.75),
    retryAssist
  };
}
export function updateHabits(profile: HabitProfile, attacks: string[], dodges: string[], stageId: string, won: boolean): HabitProfile {
  if (!stageIds.has(stageId)) return profile;
  return {
    attacks: [...profile.attacks,...attacks.filter(m=>moves.has(m))].slice(-LIMIT),
    dodges: [...profile.dodges,...dodges.filter((m): m is 'left'|'right'=>m==='left'||m==='right')].slice(-LIMIT),
    losses: { ...profile.losses, [stageId]: won ? 0 : Math.min(3,(profile.losses[stageId]??0)+1) }
  };
}
export function loadHabits(): HabitProfile {
  try { return parseHabits(localStorage.getItem(profileStorageKey(ADAPTIVE_KEY))); }
  catch { return emptyHabits(); }
}
export function saveHabits(profile: HabitProfile): void {
  try { localStorage.setItem(profileStorageKey(ADAPTIVE_KEY), JSON.stringify({version:1,...profile})); } catch { /* Private browsing. */ }
}

export const moveLabel = (name: string): string => {
  const [family, side] = name.split('_');
  const labels: Record<string,string> = {punch:'直拳',body:'腹击',clap:'拍击',spread:'展开击',circle:'旋击',hook:'摆拳',uppercut:'上勾拳',slash:'斜挥',kick:'前踢',knee:'提膝',stab:'推击'};
  return (side==='left'?'左':side==='right'?'右':'')+(labels[family]??'该招');
};
