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
export type DrillResult = { action: string; hit: boolean; time: number; wrong: number; wrongActions?: readonly { action: string; count: number }[] };
export type DrillMoveReport = {
  action: string; prompted: number; attempts: number; correct: number; clean: number;
  timeout: number; wrong: number; average: number | null;
  confusedWith: readonly { action: string; count: number }[];
};

// Only infer weakness from the player's most recent, explicitly completed practice.
// Keep all six basics in every follow-up; never narrow practice to a single movement.
export function focusedDrillSequence(mode: TrainingMode, results: readonly DrillResult[], random: () => number = Math.random): string[] {
  const pool = DRILL_ACTIONS[mode];
  // A partial or different-control-mode round must not drive an adaptive sequence.
  if(results.length !== 12 || pool.some(a=>!results.some(r=>r.action===a))
    || results.some(r=>!pool.includes(r.action))) return drillSequence(mode,random);
  const priority = new Map(pool.map(a=>[a,results.filter(r=>r.action===a).reduce((sum,r)=>sum+(r.hit?0:3)+Math.min(3,Math.max(0,r.wrong)),0)]));
  if(![...priority.values()].some(v=>v>0)) return drillSequence(mode,random);
  const planned = drillSequence(mode,random).slice(0,pool.length);
  const extra = new Map<string,number>();
  while(planned.length<12){
    const last=planned[planned.length-1];
    const choices=pool.filter(a=>a!==last&&(extra.get(a)??0)<3)
      .map(action=>({action,weight:(priority.get(action)??0)/(1+(extra.get(action)??0)),used:extra.get(action)??0,tie:random()}))
      .sort((a,b)=>b.weight-a.weight||a.used-b.used||b.tie-a.tie);
    const next=choices[0].action;
    planned.push(next);extra.set(next,(extra.get(next)??0)+1);
  }
  return planned;
}
export function drillMoveReport(sequence: readonly string[], results: readonly DrillResult[]): DrillMoveReport[] {
  return [...new Set(sequence)].map(action=>{
    const rows=results.filter(r=>r.action===action), hits=rows.filter(r=>r.hit);
    const confusion=new Map<string,number>();
    for(const row of rows)for(const error of row.wrongActions??[])
      if(error.action!==action&&Number.isFinite(error.count)&&error.count>0)
        confusion.set(error.action,(confusion.get(error.action)??0)+error.count);
    return {action,prompted:sequence.filter(a=>a===action).length,attempts:rows.length,
      correct:hits.length,clean:hits.filter(r=>r.wrong===0).length,timeout:rows.length-hits.length,
      wrong:rows.reduce((sum,r)=>sum+r.wrong,0),average:hits.length?Math.round(hits.reduce((sum,r)=>sum+r.time,0)/hits.length):null,
      confusedWith:[...confusion].map(([action,count])=>({action,count})).sort((a,b)=>b.count-a.count||a.action.localeCompare(b.action))};
  });
}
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
  private wrongActions = new Map<string,number>();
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
    if (action!==this.action) {
      this.wrong++;
      // Input actions are already canonical game events; bound diagnostic labels
      // without changing the exact wrong-event count.
      if(action.length<=40 && (this.wrongActions.has(action)||this.wrongActions.size<32))
        this.wrongActions.set(action,(this.wrongActions.get(action)??0)+1);
      return 'wrong';
    }
    this.finish(true); return 'correct';
  }
  private nextCue(): void { this.elapsed=0;this.wrong=0;this.wrongActions.clear();this.phase='cue'; }
  private finish(hit:boolean): void {
    this.results.push({action:this.action,hit,time:Math.min(CUE_MS,Math.round(this.elapsed)),wrong:this.wrong,wrongActions:[...this.wrongActions].map(([action,count])=>({action,count}))});
    this.elapsed=0;this.phase='rest';
  }
  summary() {
    const hits=this.results.filter(r=>r.hit);
    const misses=this.results.filter(r=>!r.hit);
    const errors=this.results.reduce((sum,r)=>sum+r.wrong,0)+(this.phase==='cue'?this.wrong:0);
    return { total:this.sequence.length, correct:hits.length, clean:hits.filter(r=>r.wrong===0).length, timeout:misses.length, wrong:errors, moves:drillMoveReport(this.sequence,this.results), average:hits.length?Math.round(hits.reduce((sum,r)=>sum+r.time,0)/hits.length):null,
      weak:[...new Set([...misses,...this.results.filter(r=>r.wrong>0)].map(r=>r.action))] };
  }
}
