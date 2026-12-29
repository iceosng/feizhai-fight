import {reviewBattle} from '../src/games/fat-fighter/BattleReview';
import type {BattleRecord,BattleEvent} from '../src/games/fat-fighter/BattleJournal';
const base:BattleRecord={version:1,stage:2,name:'闹钟',hero:'original',mode:'upper',duration:1000,outcome:'loss',playerMax:120,npcMax:55,events:[],omitted:0};
const event=(kind:BattleEvent['kind'],text:string,delta?:number,action?:string):BattleEvent=>({kind,text,delta,action,ms:0,playerHp:120,npcHp:55});
const sample=[...Array.from({length:6},()=>event('action','左直拳',undefined,'punch_left')),event('health','对手 -8 · 命中',-8),event('result','命中 · 8伤害',8),event('result','被挡 · 护盾',0),event('result','被挡 · 护盾',0),event('result','挥空 · 距离太远',0,'punch_left'),event('result','挥空 · 距离太远',0,'punch_left'),event('health','你 -15 · 命中',-15),event('health','你 -12 · 命中',-12),event('result','精准招架')];
function check(ok:boolean,desc:string){if(!ok)throw Error(desc);}
const m=reviewBattle({...base,events:sample});
check(m.dealt===8&&m.taken===27&&m.hits===1&&m.attacks===6&&m.parries===1,'no duplicate damage or action result');
check(m.whiffs===2&&m.blocked===2&&m.advice.some(s=>s.includes('开盾'))&&m.advice.some(s=>s.includes('距离')),'explain shield and distance');
check(reviewBattle({...base,stage:10,events:sample}).advice.some(s=>s.includes('接包裹')),'mailbox guide');
check(reviewBattle({...base,events:sample,omitted:100}).advice.length===1,'truncated safe');
check(reviewBattle({...base,events:[]}).advice[0].includes('样本尚不足'),'empty safe');
console.log('BATTLE REVIEW PASS: accurate health counts, shield/distance hints, partial/empty records');
