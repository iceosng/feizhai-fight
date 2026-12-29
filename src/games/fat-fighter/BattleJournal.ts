// Local, bounded event journal. It deliberately stores no camera frames, landmarks,
// account ID, or wall-clock timestamp per action. Playback never touches Combat.
import { profileStorageKey } from './PlayerStorage';
import { reviewBattle } from './BattleReview';
export type JournalKind = 'action' | 'warning' | 'health' | 'result' | 'tracking';
export interface BattleEvent {
  ms: number; kind: JournalKind; text: string; action?: string;
  playerHp: number; npcHp: number; delta?: number;
}
export interface BattleRecord {
  version: 1; stage: number; name: string; hero: string; mode: string;
  duration: number; outcome: 'win' | 'loss' | 'exit'; playerMax: number; npcMax: number;
  events: BattleEvent[]; omitted: number;
}
const KEY = 'fat-fighter.battle-journal.v1';
const MAX_ROUNDS = 24, MAX_EVENTS = 1000;
const kinds = new Set(['action','warning','health','result','tracking']);
type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;
function validRecord(v: unknown): v is BattleRecord {
  if (!v || typeof v !== 'object') return false;
  const r = v as BattleRecord;
  return r.version === 1 && Number.isInteger(r.stage) && r.stage >= 0 && r.stage < 21 &&
    typeof r.name === 'string' && typeof r.hero === 'string' && typeof r.mode === 'string' &&
    Number.isFinite(r.duration) && r.duration >= 0 && ['win','loss','exit'].includes(r.outcome) &&
    Number.isFinite(r.playerMax) && r.playerMax > 0 && Number.isFinite(r.npcMax) && r.npcMax > 0 &&
    Number.isFinite(r.omitted) && Array.isArray(r.events) && r.events.length <= MAX_EVENTS+2 &&
    r.events.every(e => e && kinds.has(e.kind) && Number.isFinite(e.ms) && e.ms >= 0 &&
      typeof e.text === 'string' && Number.isFinite(e.playerHp) && Number.isFinite(e.npcHp));
}
export class BattleJournal {
  private active?: BattleRecord;
  private activeKey: string = '';
  private fallback = new Map<string, BattleRecord[]>();
  constructor(private getStorage: () => StorageLike = () => localStorage,
    private key: () => string = () => profileStorageKey(KEY)) {}
  records(): BattleRecord[] { return this.read(this.key()); }
  private read(key: string): BattleRecord[] {
    if (this.fallback.has(key)) return this.fallback.get(key)!;
    try {
      const raw = JSON.parse(this.getStorage().getItem(key) ?? '[]');
      return Array.isArray(raw) ? raw.filter(validRecord).slice(0,MAX_ROUNDS) : [];
    } catch { return []; }
  }
  begin(stage: number, name: string, hero: string, mode: string, playerMax: number, npcMax: number): void {
    this.activeKey = this.key();
    this.active = { version: 1, stage, name, hero, mode, playerMax, npcMax, duration: 0,
      outcome:'exit', events: [], omitted:0 };
    this.add(0,'result','战斗开始',playerMax,npcMax);
  }
  add(ms: number, kind: JournalKind, text: string, playerHp: number, npcHp: number, action?: string, delta?: number): void {
    const r = this.active;
    if (!r || !Number.isFinite(ms)) return;
    if (r.events.length >= MAX_EVENTS) { r.omitted++; return; }
    const last = r.events[r.events.length-1]?.ms ?? 0;
    r.events.push({ ms: Math.max(last,Math.round(ms)), kind, text: text.slice(0,160), playerHp, npcHp,
      ...(action ? {action} : {}), ...(delta !== undefined ? {delta} : {}) });
  }
  finish(ms: number, outcome: BattleRecord['outcome'], playerHp: number, npcHp: number): void {
    const r = this.active;
    if (!r) return;
    const finalMs = Math.max(r.events[r.events.length-1]?.ms ?? 0, Math.round(ms));
    r.duration = finalMs; r.outcome = outcome;
    r.events.push({ms:finalMs,kind:'result',text:outcome === 'win' ? '胜利' : outcome === 'loss' ? '失败' : '主动离开',playerHp,npcHp});
    this.active = undefined;
    const records = [r,...this.read(this.activeKey)].slice(0,MAX_ROUNDS);
    try {
      this.getStorage().setItem(this.activeKey,JSON.stringify(records));
      this.fallback.delete(this.activeKey);
    } catch { this.fallback.set(this.activeKey,records); }
  }
  isVolatile(): boolean { return this.fallback.has(this.key()); }
}

const time = (ms: number) => `${Math.floor(ms/60000)}:${String(Math.floor(ms/1000)%60).padStart(2,'0')}.${Math.floor(ms%1000/100)}`;
const outcomeLabel = { win:'胜利',loss:'失败',exit:'离开' };
const modes: Record<string,string> = {touch:'键盘 / 触屏',hand:'双手',upper:'上半身',body:'全身'};
const kindsCN: Record<JournalKind,string> = {action:'玩家',warning:'对手',health:'血量',result:'结果',tracking:'追踪'};
function el<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag); if(text !== undefined)e.textContent = text; return e;
}
function btn(text:string, fn:()=>void): HTMLButtonElement { const b=el('button',text); b.type='button';b.onclick=fn;return b; }
export function installBattleJournal(journal: BattleJournal): void {
  const dialog=el('dialog');dialog.id='battle-journal';dialog.setAttribute('aria-label','战斗复盘');
  const header=el('header'), title=el('h2','战斗复盘'), close=btn('关闭',()=>dialog.close());
  header.append(title,close);
  const sub=el('p','本机事件回放 · 非摄像头录像，不改变当前进度。');
  const select=el('select');select.setAttribute('aria-label','选择历史战斗');
  const summary=el('p'), hint=el('p'), health=el('p'), timeline=el('ol');
  const analysis=el('section');analysis.className='journal-analysis';analysis.setAttribute('aria-label','战斗分析');
  timeline.className='journal-timeline'; health.setAttribute('aria-live','off');
  const controls=el('div');controls.className='journal-controls';
  let current: BattleRecord|undefined, history: BattleRecord[]=[], tick=0, timer=0, start=0, displayed=-1;
  const progress=el('input'); progress.type='range';progress.min='0';progress.max='0';progress.value='0';
  progress.setAttribute('aria-label','回放时间');
  function stop() { if(timer) window.clearInterval(timer);timer=0; play.textContent='播放'; }
  function draw(limit:number) {
    tick=limit;progress.value=String(limit);
    if(!current)return;
    const next = current.events.findIndex(e=>e.ms>limit);
    const count = next === -1 ? current.events.length : next;
    const prev = current.events[count-1];
    if(count!==displayed){
    if(count<displayed||displayed<0){timeline.replaceChildren();displayed=0;}
    const fragment=document.createDocumentFragment();
    for(const e of current.events.slice(displayed,count)) {
      const item=el('li');item.dataset.kind=e.kind;
      item.append(el('small',time(e.ms)),el('span',kindsCN[e.kind]),el('strong',e.text));
      fragment.append(item);
    }
    timeline.append(fragment);timeline.scrollTop=timeline.scrollHeight;displayed=count;}
    health.textContent=`回放 ${time(limit)} / ${time(current.duration)} · 你 ${prev?.playerHp ?? current.playerMax}/${current.playerMax} · 对手 ${prev?.npcHp ?? current.npcMax}/${current.npcMax}`;
  }
  const play=btn('播放',()=>{
    if(!current)return;
    if(timer){stop();return;}
    if(tick>=current.duration)draw(0);
    start=performance.now()-tick;play.textContent='暂停';
    timer=window.setInterval(()=>{if(!current)return stop();draw(Math.min(current.duration,performance.now()-start));if(tick>=current.duration)stop();},100);
  });
  const restart=btn('从头',()=>{stop();draw(0);});
  const exportButton=btn('导出 JSON',()=>{
    if(!current)return;
    const url=URL.createObjectURL(new Blob([JSON.stringify(current,null,2)],{type:'application/json'}));
    const a=el('a');a.href=url;a.download=`肥宅格斗-第${current.stage+1}关-复盘.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  });
  const allButton=btn('导出全部历史',()=>{
    if(!history.length)return;
    const url=URL.createObjectURL(new Blob([JSON.stringify(history,null,2)],{type:'application/json'}));
    const a=el('a');a.href=url;a.download='肥宅格斗-战斗历史.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  });
  for(const b of [play,restart,exportButton,allButton])controls.append(b);
  function choose() {
    stop();displayed=-1;current=history[Number(select.value)];
    for(const e of [play,restart,exportButton,allButton,progress])e.disabled=!current;
    progress.max=String(current?.duration??0);
    hint.textContent=journal.isVolatile()?'存储不可用：仅保留本次页面内历史，请及时导出。':'最近24局，仅保存在本设备。';
    if(!current){summary.textContent='还没有战斗记录。';health.textContent='';timeline.replaceChildren();analysis.replaceChildren();analysis.hidden=true;return;}
    const attacks=current.events.filter(e=>e.kind==='action' && !!e.action);
    summary.textContent=`第 ${current.stage+1} 关 · ${current.name} · ${outcomeLabel[current.outcome]} · ${modes[current.mode]??current.mode} · ${attacks.length} 次动作${current.omitted?' · 已达记录上限，省略 '+current.omitted+' 条':''}`;
    const m=reviewBattle(current);analysis.hidden=false;
    analysis.replaceChildren(el('strong','本局战斗分析'),
      el('p',`伤害 ${m.dealt} · 承伤 ${m.taken} · 对手回血 ${m.healed}`),
      el('p',`攻击动作 ${m.attacks} / 有效命中 ${m.hits} · 被挡或限制 ${m.blocked} · 挥空 ${m.whiffs}`),
      el('p',`格挡 ${m.guards} · 闪避 ${m.evades} · 精准招架 ${m.parries}`));
    for(const line of m.advice)analysis.append(el('p',line));
    analysis.append(el('small','仅统计游戏中已记录事件，不代表摄像头识别准确率。'));
    draw(current.duration);
  }
  select.onchange=choose; progress.oninput=()=>{stop();draw(Number(progress.value));};
  dialog.onclose=stop;
  dialog.append(header,sub,select,summary,hint,analysis,controls,progress,health,timeline);
  document.body.append(dialog);
  function open() {
    history=journal.records();select.replaceChildren();
    history.forEach((r,i)=>{const o=el('option',`第 ${r.stage+1} 关 · ${r.name} · ${outcomeLabel[r.outcome]} · ${time(r.duration)}`);o.value=String(i);select.append(o);});
    choose();if(!dialog.open)dialog.showModal();
  }
  for(const selector of ['#intro-screen .intro-actions','#victory-screen .result-card','#outfit-options']) {
    const container=document.querySelector(selector);if(!container)continue;
    const b=btn('战斗记录 / 复盘',open);b.className='camera-button journal-entry';container.append(b);
  }
}
