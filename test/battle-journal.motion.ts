import { BattleJournal } from '../src/games/fat-fighter/BattleJournal';
const verify = (ok: boolean, desc: string) => {if(!ok)throw Error(desc);};
const db = new Map<string,string>();
let key='guest';
const storage = {getItem:(k:string)=>db.get(k)??null,setItem:(k:string,v:string)=>{db.set(k,v);}};
const j=new BattleJournal(()=>storage,()=>key);
j.begin(0,'外卖巨人','original','body',120,55);
j.add(20,'action','左直拳',120,55,'punch_left');
j.add(30,'health','对手 -8',120,47,undefined,-8);
j.finish(40,'exit',120,47);
j.finish(50,'loss',0,47);
verify(j.records().length===1,'finish only once');
verify(j.records()[0].events.map(e=>e.ms).join() === '0,20,30,40','monotonic time');
verify(j.records()[0].events[2].npcHp===47,'damage snapshot');
key='new';
verify(j.records().length===0,'separate profiles');
key='guest';
verify(new BattleJournal(()=>storage,()=>key).records().length===1,'reload');
for(let i=0;i<30;i++){
 j.begin(0,'测试','xiaoman','touch',120,55);
 for(let k=0;k<1100;k++)j.add(k,'action','直拳',120,55,'punch_left');
 j.finish(1100,'win',120,0);
}
verify(j.records().length===24,'bounded history');
verify(j.records()[0].events.length===1001 && j.records()[0].omitted===101,'bounded with terminal event');
const fallback = new BattleJournal(()=>({getItem:()=>null,setItem:()=>{throw Error('quota');}}));
fallback.begin(0,'测试','original','touch',120,55);fallback.finish(1,'exit',120,55);
verify(fallback.records().length===1 && fallback.isVolatile(),'storage failure fallback');
console.log('BATTLE JOURNAL PASSED: seven checks');
