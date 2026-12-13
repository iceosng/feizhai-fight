import assert from 'node:assert/strict';
import { PerspectiveCamera, Vector3 } from 'three';
import { EFFECT_LIMIT, FightEffects, strikeTrail } from '../src/games/fat-fighter/FightEffects';
const preference={matches:false};
Object.assign(globalThis,{matchMedia:()=>preference,devicePixelRatio:4});
let drawn=0, depth=0, clears=0, bad=false, translations:number[][]=[];
const ctx=new Proxy({},{
  get(_, key) { return (...args:unknown[])=>{
    bad ||= args.some(a=>typeof a==='number'&&!Number.isFinite(a));
    if(key==='save')depth++;
    if(key==='restore')depth--;
    if(key==='clearRect')clears++;
    if(key==='translate')translations.push(args as number[]);
    if(key==='stroke'||key==='fill')drawn++;
  }; },
  set(){return true;}
});
const canvas={width:0,height:0,getContext:()=>ctx};
const fx=new FightEffects(canvas as unknown as HTMLCanvasElement);
const pool=()=> (fx as unknown as {bursts:{kind:string,time:number}[]}).bursts;
const camera=new PerspectiveCamera(45,1,.1,80);
camera.position.set(0,0,4); camera.updateMatrixWorld();
const center=new Vector3(0,0,0);
fx.resize(320,300);
assert.equal(canvas.width,560,'bounds pixel fill on a DPR 4 screen');
fx.spawn('face',center);
fx.render(camera,.25);
assert(drawn>0,'new impact cannot be skipped on the first slow render');
assert.deepEqual(translations[0],[160,150]);
fx.render(camera,4);
assert.equal(pool().length,0);
const afterExpire=drawn;
fx.render(camera,0);
assert.equal(drawn,afterExpire);
for(let i=0;i<1000;i++){
 const p=new Vector3((i%11-5)*.34,0,(i%3)*.1);
 if(i===0){ fx.spawn('ko',center);fx.spawn('parry',new Vector3(-1,0,0)); }
 fx.spawn(i%2?'swing':'hook',p);
 fx.spawn(i%3?'face':'belly',p);
 assert(pool().length<=EFFECT_LIMIT);
}
assert(pool().some(b=>b.kind==='ko')&&pool().some(b=>b.kind==='parry'),'low priority spam cannot evict KO or parry');
assert(pool().filter(b=>b.kind==='swing'||b.kind==='hook').length<=4);
fx.render(camera,.016);
assert.equal(depth,0,'balanced canvas save/restore');
const clearsBefore=clears;
fx.clear();
assert.equal(pool().length,0);
assert(clears>clearsBefore,'scene switch wipes previous burst pixels');
fx.spawn('face',new Vector3(Infinity,0,0));
fx.spawn('face',new Vector3(0,0,8));
fx.spawn('face',new Vector3(30,0,0));
const culled=drawn;
fx.render(camera,-1);
assert.equal(culled,drawn,'non-finite, behind-camera and offscreen impacts do not render');
fx.clear();
preference.matches=true;
fx.spawn('swing',center);fx.spawn('dash',center);fx.spawn('dust',center);
assert.equal(pool().length,0,'reduced motion drops secondary effects');
for(let i=0;i<32;i++)fx.spawn('shield',new Vector3((i-16)*.35,0,0));
assert.equal(pool().length,5);
fx.render(camera,NaN);
assert(!bad&&depth===0);
assert.deepEqual(['punch','hook','uppercut','slash','kick','knee'].map(s=>strikeTrail(s+'_left')),
 ['swing','hook','uppercut','diagonal','kick','kick']);
console.log('FIGHT EFFECTS: 2000 overlapping spawns, screen projection, screen edge, long frame, reduced motion and cleanup verified.');
