import { FighterAudio } from './FighterAudio';
import './versus.css';
import { Vector3 } from 'three';
import { Arena } from './Arena';
import { PlayerFighter } from './fighters/PlayerFighter';

type Attack='jab'|'hook'|'uppercut';
type Action=Attack|'dodge'|'guard-on'|'guard-off'|'again'|'leave';
type Seat=0|1;
type Session={id:string;secret:string;seat:Seat};
interface Snapshot{
  rev:number; status:'waiting'|'live'|'paused'|'done'; round:number; winner:Seat|-1|null; remaining:number; now:number;
  players:{hp:number;guard:boolean;evadeUntil:number;ready:boolean;online:boolean}[];
  attacks:{id:number;from:Seat;move:Attack;at:number}[];
  events:{id:number;from:Seat;move:Attack;mode:'hit'|'block'|'evade';amount:number}[];
}
const el=<E extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as E;
const lobby=el('lobby'), stage=el('stage'), controls=el('duel-controls'), lobbyStatus=el('lobby-status');
const audio = new FighterAudio(el('versus'));
const create=el<HTMLButtonElement>('create-room'), join=el<HTMLButtonElement>('join-room'), share=el<HTMLButtonElement>('share-invite');
const input=el<HTMLInputElement>('invite-link');
const moves=[...controls.querySelectorAll<HTMLButtonElement>('[data-move]')];
let invite=location.hash.match(/^#room=([0-9a-zA-Z_-]{24})$/)?.[1];
const key='fat-fighter.versus-session.v1', errors:Record<string,string>={
  room:'房间已关闭或过期，请让朋友发一个新链接。', full:'房间已有两位玩家。请让朋友另开一间。',
  'host-away':'房主暂时离线，请让朋友打开房间页面再试。', busy:'服务忙，请稍等一下。', seat:'这个席位已失效。'
};
const titles={jab:'直拳',hook:'摆拳',uppercut:'上勾拳'};
let session:Session|undefined, snapshot:Snapshot|undefined;
let recvAt=0,connected=false,onlineApi=false,opening=false,pollAbort:AbortController|undefined,revisionSession=0;
let busyUntil=0;
let sendTail:Promise<void>=Promise.resolve();
let arena:Arena|undefined, boxers:PlayerFighter[]=[];
let renderedRound=0,lastHit=0, lastFlashAt=0;
const played=new Set<number>();
const lastDodge=[0,0];
const holds=new Set<string>();

function withDeadline(master?:AbortSignal) {
  const controller=new AbortController();
  function abort(){controller.abort();}
  if(master?.aborted)abort();
  else master?.addEventListener('abort',abort,{once:true});
  const timer=setTimeout(abort,6500);
  return {signal:controller.signal,clear(){clearTimeout(timer);master?.removeEventListener('abort',abort);}};
}
class RoomError extends Error { constructor(readonly reason:string){super(errors[reason]??'连接暂时不可用。');} }
async function call(body:Record<string,unknown>, signal?:AbortSignal) {
  const timeout=withDeadline(signal);
  try{
    const res=await fetch('/api/versus',{method:'POST',headers:{'Content-Type':'application/json'},
      cache:'no-store',body:JSON.stringify(body),signal:timeout.signal});
    if(!res.headers.get('content-type')?.includes('application/json'))throw new RoomError('offline');
    const json=await res.json();
    if(!res.ok)throw new RoomError(json.error);
    return json as {id?:string;secret?:string;seat?:Seat;state?:Snapshot;closed?:boolean};
  }finally{timeout.clear();}
}
function shareURL() {
  const url=new URL(location.href);url.search='';url.hash='room='+(session?.id??'');return url.href;
}
function localOnly() { return /^(localhost|127\.0\.0\.1|\[::1\])$/i.test(location.hostname); }
function store() {try {if(session)sessionStorage.setItem(key,JSON.stringify(session));else sessionStorage.removeItem(key);}catch{/* full or private storage */} }
function startArena(){
  if(arena)return;
  try{
    arena=new Arena(el('arena'),el('fx'));
    arena.init();
    boxers=[new PlayerFighter(),new PlayerFighter()];
    boxers.forEach((p,i)=>{p.init(arena!.scene);p.setGrowth(21,i===0?'cool':'bright',true);});
    new ResizeObserver(()=>arena?.resize()).observe(el('arena'));
  }catch{
    arena=undefined;boxers=[];stage.classList.add('no-webgl');
  }
}
function listening(){
  const guestWaiting=!!invite&&!session;
  create.hidden=!!session || guestWaiting;
  join.hidden=!guestWaiting;
  create.disabled=!onlineApi||opening; join.disabled=!onlineApi||opening;
  const wait=!!session && snapshot?.status==='waiting';
  el('copy-invite').hidden=!wait;
  share.hidden=!wait||typeof navigator.share!=='function';
  el('invite-label').hidden=!wait;
  el('lobby-leave').hidden=!wait;
  if(wait){
    input.value=shareURL();
    lobbyStatus.textContent=localOnly()?'房间已创建。这个本机链接只能在本机浏览器测试。':'等待朋友打开链接并点击加入…';
    el('lobby-note').textContent=localOnly()?'同一 Wi-Fi 对打请用 Windows-LAN.cmd 从局域网地址打开，再创建房间。':'把链接只发给想邀请的人。第二位加入后开始。';
  }
}
function showRound(){
  if(!snapshot||!session){listening();return;}
  const waiting=snapshot.status==='waiting';
  lobby.hidden=!waiting;stage.hidden=waiting;controls.hidden=waiting;
  if(waiting){listening();return;}
  const now=snapshot.now+performance.now()-recvAt;
  const paused=snapshot.status==='paused'||!connected;
  const opponent=session.seat===0?1:0;
  const attack=snapshot.attacks.find(a=>a.from===opponent);
  el('badge').textContent='好友房 · 第 '+snapshot.round+' 局';
  for(const i of [0,1]){
    const p=snapshot.players[i];
    if(!p)continue;
    el<HTMLMeterElement>('p'+i).value=p.hp;
    el('hp'+i).textContent=String(p.hp);
    el('p'+i+'-label').textContent=session.seat===i?'你':i===0?'房主':'来宾';
  }
  const own=snapshot.attacks.find(a=>a.from===session?.seat);
  const open=snapshot.status==='live'&&!paused;
  let text='';
  if(paused)text='连接暂停 · 对手回来后继续';
  else if(snapshot.status==='done')text=snapshot.winner===-1?'平局':snapshot.winner===session.seat?'你赢了！':'朋友赢了';
  else if(attack&&now<=attack.at+100)text='对手准备 '+titles[attack.move]+' · 格挡或闪避！';
  else if(own&&now<=own.at)text='出招中 · '+titles[own.move];
  el('bout-state').textContent=text;
  el('audio-open').hidden = snapshot.status === 'live';
  if (snapshot.status === 'live') el<HTMLDialogElement>('audio-settings').close();
  const rematch=el<HTMLButtonElement>('rematch');
  rematch.hidden=snapshot.status!=='done';
  rematch.disabled=paused||snapshot.players[session.seat].ready;
  rematch.textContent=snapshot.players[session.seat].ready?'等朋友准备':'再打一局';
  for(const b of moves)b.disabled=!open;
  if(snapshot.status==='live'&&renderedRound!==snapshot.round){
    audio.setTheme('market',1);
    startArena();arena?.resize();
    boxers.forEach(p=>p.reset());
    renderedRound=snapshot.round;played.clear();lastDodge.fill(0);lastFlashAt=0;
    el('hit-message').textContent='';
  }
}
function apply(s:Snapshot|undefined){
  if(!s||!session||snapshot&&s.rev<snapshot.rev)return;
  snapshot=s;recvAt=performance.now();connected=true;
  showRound();
  const now=performance.now();
  for(const event of s.events)if(event.id>lastHit){
    lastHit=event.id;
    const from=event.from, target=1-from;
    audio.play(event.mode==='evade'?'evade':event.mode==='block'?'guard':event.move==='jab'?'hit':'heavy',
      from===session.seat ? .87 : .73, from===0 ? -.24 : .24);
    if(event.mode==='hit')boxers[target]?.onHurt();
    if(event.mode==='block')boxers[target]?.onBlock();
    const point=boxers[target]?.model.position.clone().add(new Vector3(0,1.43,.48));
    if(point)arena?.effects.spawn(event.mode==='block'?'block':event.mode==='evade'?'dash':event.move==='uppercut'?'launch':'hit',point,from===0?1:-1);
    el('hit-message').textContent=event.mode==='evade'?'闪开了！':(event.mode==='block'?'格挡减伤':'命中')+' · -'+event.amount;
    lastFlashAt=now+1050;
  }
  if(arena&&s.status==='done'&&s.winner!==null&&s.winner!==-1 && s.players[1-s.winner].hp===0 && !stage.dataset.ko){
    audio.setTheme('market',.46);
    audio.play(s.winner === session.seat ? 'success' : 'defeat',.85);
    boxers[1-s.winner]?.onKO();boxers[s.winner]?.onVictory();stage.dataset.ko='true';
  }else if(s.status==='live')delete stage.dataset.ko;
}
function detach(message='房间已关闭。可返回战役或重新开房。'){
  audio.setTheme('menu');
  el('audio-open').hidden = false;
  revisionSession++;
  holds.clear();pollAbort?.abort();pollAbort=undefined;
  session=undefined;invite=undefined;snapshot=undefined;connected=false;opening=false;renderedRound=0;lastHit=0;busyUntil=0;store();
  lobby.hidden=false;stage.hidden=true;controls.hidden=true;
  history.replaceState(null,'',location.pathname+location.search);
  create.hidden=false;join.hidden=true;create.disabled=!onlineApi;
  share.hidden=true;el('copy-invite').hidden=true;el('invite-label').hidden=true;el('lobby-leave').hidden=true;
  lobbyStatus.textContent=message;
}
async function poll(){
  const active=session;
  if(!active)return;
  pollAbort?.abort();
  const controller=pollAbort=new AbortController();
  while(session===active&&!controller.signal.aborted){
    try{
      const r=await call({op:'poll',id:active.id,secret:active.secret,rev:snapshot?.rev??0},controller.signal);
      if(session===active&&!controller.signal.aborted)apply(r.state);
    }catch(e){
      if(controller.signal.aborted||session!==active)return;
      if(e instanceof RoomError&&(e.reason==='room'||e.reason==='seat')){detach(e.message);return;}
      connected=false;showRound();if(!lobby.hidden)lobbyStatus.textContent='连接中断，正在重连…';
      await new Promise(r=>setTimeout(r,780));
    }
  }
}
async function enter(op:'create'|'join'){
  if(opening||!onlineApi||session)return;
  opening=true;listening();lobbyStatus.textContent='正在联系游戏房间…';
  try{
    const result=await call({op,id:op==='join'?invite:undefined});
    if(!result.id||!result.secret||result.seat===undefined)throw new RoomError('offline');
    session={id:result.id,seat:result.seat,secret:result.secret};
    revisionSession++;store();
    history.replaceState(null,'','#room='+session.id);
    apply(result.state);void poll();
  }catch(e){lobbyStatus.textContent=e instanceof RoomError?e.message:'连接失败，请重试。';}
  finally{opening=false;listening();}
}
function send(action:Action){
  if(!session)return;
  const active=session, gen=revisionSession;
  sendTail=sendTail.then(async()=>{
    if(gen!==revisionSession||session!==active)return;
    try{
      const r=await call({op:'action',action,id:active.id,secret:active.secret});
      if(session!==active)return;
      if(r.closed)detach();
      else apply(r.state);
    }catch(e){
      if(e instanceof RoomError&&(e.reason==='room'||e.reason==='seat'))detach(e.message);
      else if(action==='leave')detach('已退出。若网络断开，房间会在闲置后关闭。');
    }
  });
}
function move(action:Attack|'dodge'){
  if(snapshot?.status!=='live'||!connected||holds.size||performance.now()<busyUntil)return;
  busyUntil=performance.now()+105;
  send(action);
}
function hold(source:string,on:boolean){
  const prev=holds.size;
  if(on){if(snapshot?.status!=='live'||!connected)return;holds.add(source);}else holds.delete(source);
  if((prev===0)!==(holds.size===0))send(holds.size?'guard-on':'guard-off');
  controls.querySelector<HTMLButtonElement>('[data-move="guard"]')!.dataset.held=String(!!holds.size);
}

for(const b of moves){
  const action=b.dataset.move as Attack|'dodge'|'guard';
  if(action!=='guard'){b.addEventListener('click',e=>{if(e.detail)b.blur();move(action);});continue;}
  b.addEventListener('pointerdown',e=>{if(e.button!==0)return;e.preventDefault();b.setPointerCapture(e.pointerId);hold('p'+e.pointerId,true);});
  for(const type of ['pointerup','pointercancel','lostpointercapture'])b.addEventListener(type,e=>hold('p'+(e as PointerEvent).pointerId,false));
}
const keys:Record<string,Attack|'dodge'>={Space:'jab',KeyJ:'hook',KeyK:'uppercut',KeyA:'dodge',KeyD:'dodge',ArrowLeft:'dodge',ArrowRight:'dodge'};
window.addEventListener('keydown',e=>{
  if(controls.hidden||e.repeat||e.altKey||e.ctrlKey||e.metaKey||e.target instanceof HTMLInputElement||e.target instanceof HTMLButtonElement)return;
  const a=keys[e.code];
  if(e.key==='Shift'){e.preventDefault();hold(e.code,true);}
  else if(a){e.preventDefault();move(a);}
});
window.addEventListener('keyup',e=>{if(e.key==='Shift')hold(e.code,false);});
function release(){for(const id of [...holds])hold(id,false);}
window.addEventListener('blur',release);
document.addEventListener('visibilitychange',()=>{if(document.hidden)release();});
create.addEventListener('click',()=>void enter('create'));
join.addEventListener('click',()=>void enter('join'));
el('copy-invite').addEventListener('click',async()=>{
  input.focus();input.select();input.setSelectionRange(0,input.value.length);
  try{await navigator.clipboard.writeText(input.value);lobbyStatus.textContent='邀请链接已复制。';}
  catch{lobbyStatus.textContent='已选中邀请链接，请长按或按 Ctrl+C 复制。';}
});
share.addEventListener('click',()=>void navigator.share({title:'来打一局《肥宅格斗》',url:shareURL()}).catch(()=>{}));
for(const id of ['lobby-leave','exit-room'])el(id).addEventListener('click',()=>send('leave'));
el('rematch').addEventListener('click',()=>send('again'));
function animate(){
  if(snapshot&&!controls.hidden){
    const at=performance.now()-recvAt+snapshot.now;
    const s=snapshot;
    if(s.status==='live'&&connected){
      for(const a of s.attacks){
        const lead=a.move==='jab'?116:167;
        if(!played.has(a.id)&&at>=a.at-lead){
          played.add(a.id);
          const prefix=a.move==='jab'?'punch':a.move;
          boxers[a.from]?.onAttack({type:'attack',name:prefix+(a.id%2?'_left':'_right'),humanId:'player',confidence:1,timestamp:0,payload:{}});
        }
      }
    }
    if(lastFlashAt&&performance.now()>lastFlashAt){lastFlashAt=0;el('hit-message').textContent='';}
    el('clock').textContent=String(Math.ceil(Math.max(0,s.remaining-(s.status==='live'&&connected?performance.now()-recvAt:0))/1000));
    if(arena){
      const dt=arena.tick();
      boxers.forEach((p,i)=>{
        const actor=s.players[i];
        p.setGuard(!!actor?.guard);
        if(actor?.evadeUntil>at&&actor.evadeUntil!==lastDodge[i]){lastDodge[i]=actor.evadeUntil;p.onDodge(i===0?'left':'right');}
        p.update(dt);
        if(i===1){p.model.position.x*=-1;p.model.rotation.y*=-1;p.model.rotation.z*=-1;}
      });
      arena.positionShadows(boxers[0]?.model.position,boxers[1]?.model.position);
      arena.render(dt);
    }
  }
  requestAnimationFrame(animate);
}
requestAnimationFrame(animate);
listening();

async function activate(){
try{
  const t=withDeadline();
  try{const res=await fetch('/api/versus',{cache:'no-store',signal:t.signal});
    onlineApi=res.ok&&(await res.json()).version===1;
  }finally{t.clear();}
}catch{/* static hosting or disconnected */}
if(onlineApi){
  try{
    const saved=JSON.parse(sessionStorage.getItem(key)||'null') as Session|null;
    if(saved&&saved.id===invite&&/^[a-zA-Z0-9_-]{24}$/.test(saved.secret)&&[0,1].includes(saved.seat)){
      session=saved;revisionSession++;
      lobbyStatus.textContent='正在恢复房间…';
      void poll();
    }
  }catch{/* no saved session */}
}else{
  lobbyStatus.textContent='这里没有开启好友房服务。GitHub Pages 只能跑单机版；好友对打请使用支持房间服务的游戏地址。';
}
listening();
}
void activate();
