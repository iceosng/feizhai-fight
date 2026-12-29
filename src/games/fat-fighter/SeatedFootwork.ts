/** Autonomous positioning for seated camera play. These are ring offsets from
 * the same neutral spawn used by all fighters; no attack or dodge event. The
 * opponent's animated lunge/recoil must not become a moving target. */
export const SEATED_STEP_TARGETS=[.12,.24,.02,-.12] as const;
export function seatedFootworkTarget(fightClock:number,manualUntil:number,manualHeld:boolean):number|null{
  if(!Number.isFinite(fightClock)||fightClock<0||manualHeld||fightClock<manualUntil)return null;
  return SEATED_STEP_TARGETS[Math.floor(fightClock/1800)%SEATED_STEP_TARGETS.length];
}
