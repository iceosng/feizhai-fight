// A local, input-agnostic exercise. This clock scores game recognition/response,
// not the user's physiological reaction time. No camera frames are stored.
import type { TrainingMode } from './ActionLessons';
export const DRILL_ACTIONS: Record<TrainingMode, readonly string[]> = {
  touch: ['jab','guard','left','right','uppercut','belly'],
  hand: ['jab-left','jab-right','guard','left','right','uppercut'],
  upper: ['jab-left','jab-right','guard','left','right','uppercut-left'],
  body: ['jab-left','jab-right','guard','left','right','uppercut-left']
};
export const CUE_MS = 4500;
export const REST_MS = 900;
export type DrillPhase = 'ready' | 'cue' | 'rest' | 'complete';
export type DrillResult = { action: string; hit: boolean; time: number; wrong: number };
export function drillSequence(mode: TrainingMode, random: () => number = Math.random): string[] {
  const pool = DRILL_ACTIONS[mode];
  const all: string[] = [];
  for (let i=0;i<2;i++) {
    const block = [...pool];
    for (let j=block.length-1;j>0;j--) {
      const k = Math.min(j,Math.max(0,Math.floor(random()*(j+1))));
      [block[j],block[k]]=[block[k],block[j]];
    }
    if (all.length && all[all.length-1] === block[0]) [block[0],block[1]]=[block[1],block[0]];
    all.push(...block);
  }
  return all;
}
export class ReactionDrill {
  phase: DrillPhase = 'ready';
  index = 0;
  elapsed = 0;
  wrong = 0;
  readonly results: DrillResult[] = [];
  constructor(readonly sequence: readonly string[]) {
    if(!sequence.length) throw Error('Drill requires a prompt');
  }
  get action(): string { return this.sequence[Math.min(this.index,this.sequence.length-1)]; }
  get remaining(): number { return this.phase==='cue' ? Math.max(0,CUE_MS-this.elapsed) : 0; }
  // Active game time only; a single update cannot skip more than one prompt.
  tick(ms: number, active: boolean): void {
    if (!active || this.phase === 'complete' || !Number.isFinite(ms) || ms < 0) return;
    this.elapsed += Math.min(ms,100);
    if (this.phase === 'ready' && this.elapsed>=REST_MS) this.nextCue();
    else if (this.phase === 'cue' && this.elapsed>=CUE_MS) this.finish(false);
    else if (this.phase === 'rest' && this.elapsed>=REST_MS) {
      if (this.index+1>=this.sequence.length) this.phase='complete';
      else { this.index++; this.nextCue(); }
    }
  }
  submit(action: string, active: boolean): 'correct'|'wrong'|'ignored' {
    if (!active || this.phase!=='cue') return 'ignored';
    if (action!==this.action) { this.wrong++; return 'wrong'; }
    this.finish(true); return 'correct';
  }
  private nextCue(): void { this.elapsed=0;this.wrong=0;this.phase='cue'; }
  private finish(hit:boolean): void {
    this.results.push({action:this.action,hit,time:Math.min(CUE_MS,Math.round(this.elapsed)),wrong:this.wrong});
    this.elapsed=0;this.phase='rest';
  }
  summary() {
    const hits=this.results.filter(r=>r.hit);
    const misses=this.results.filter(r=>!r.hit);
    const errors=this.results.reduce((sum,r)=>sum+r.wrong,0)+(this.phase==='cue'?this.wrong:0);
    return { total:this.sequence.length, correct:hits.length, timeout:misses.length, wrong:errors, average:hits.length?Math.round(hits.reduce((sum,r)=>sum+r.time,0)/hits.length):null,
      weak:[...new Set([...misses,...this.results.filter(r=>r.wrong>0)].map(r=>r.action))] };
  }
}
