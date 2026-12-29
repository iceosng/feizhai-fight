import type { BattleRecord } from './BattleJournal';
const ATTACK=/^(punch|body|hook|uppercut|slash|kick|knee|clap|spread|circle)_(left|right)$|^stab$/;
export function reviewBattle(record:BattleRecord){
  let attacks=0,hits=0,blocked=0,whiffs=0,guards=0,evades=0,parries=0,dealt=0,taken=0,healed=0,received=0;
  const moves=new Map<string,number>();
  for(const event of record.events){
    if(event.kind==='action'&&event.action&&ATTACK.test(event.action)){
      attacks++;moves.set(event.action,(moves.get(event.action)??0)+1);
    }
    // Count damage only on the actual health ledger, never duplicate display events.
    if(event.kind==='health'&&typeof event.delta==='number'&&Number.isFinite(event.delta)){
      if(event.text.startsWith('对手 ')){ if(event.delta<0)dealt-=event.delta;else healed+=event.delta;}
      else if(event.text.startsWith('你 ')&&event.delta<0){taken-=event.delta;received++;}
    }
    if(event.kind!=='result')continue;
    if(event.text.startsWith('命中 · ')||event.text.startsWith('反击命中 · '))hits++;
    if(event.text.startsWith('被挡 · '))blocked++;
    if(event.text.startsWith('挥空 · '))whiffs++;
    if(event.text==='格挡成功')guards++;
    if(event.text==='闪避成功')evades++;
    if(event.text==='精准招架')parries++;
  }
  const frequent=[...moves.entries()].sort((a,b)=>b[1]-a[1])[0];
  const advice:string[]=[];
  // Partial records can give counts, but should not infer habits from a missing tail.
  if(record.omitted>0)advice.push('本局记录达到上限，下面只反映已保存事件。');
  else{
    if(blocked>=2){
      if(record.stage===2)advice.push('护盾关闭时不要连打。先防住或闪开，看到开盾再换手追击。');
      else if(record.stage===10)advice.push('邮差的盾必须先格挡接包裹才能破；单纯闪避不会破盾。');
      else advice.push('有多次攻击被挡或规则限制。观察血条下的破盾提示，再换招或反击。');
    }
    if(whiffs>=2)advice.push('多次攻击距离不足。先移动到有效距离，再出招。');
    if(received>=2&&guards+evades+parries===0)advice.push('本局多次受击，未记录成功防守。先练格挡和左右闪避。');
    if(frequent&&attacks>=6&&frequent[1]/attacks>=.75)advice.push('已识别攻击明显集中在同一招。试试另一只手或不同拳型，避免被BOSS预判。');
    if(healed>0)advice.push('对手发生回血，优先按该关预警进行防守。');
    if(advice.length===0&&record.outcome==='win')advice.push('通关成功。保持出招与防守节奏，下一关继续挑战。');
    if(advice.length===0)advice.push('本局样本尚不足以判断动作习惯。可先做12招反应挑战。');
  }
  return {attacks,hits,blocked,whiffs,guards,evades,parries,dealt,taken,healed,advice:advice.slice(0,3)};
}
