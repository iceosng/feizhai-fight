import { randomBytes } from 'node:crypto';

const token=()=>randomBytes(18).toString('base64url');
const valid=s=>typeof s==='string'&&/^[a-zA-Z0-9_-]{24}$/.test(s);
const ONLINE=9500, ROUND=45000, POLL=2400, ROOM_TTL=25*60_000, MAX_ROOMS=96;
const moves={jab:{wind:430,gap:560,damage:12},hook:{wind:580,gap:730,damage:17},uppercut:{wind:700,gap:890,damage:22}};
const player=now=>({secret:token(),last:now,hp:100,guard:false,evadeUntil:0,nextHit:0,nextEvade:0,ready:false,rate:[]});
const reply=(res,code,data)=>{ if(!res.destroyed&&!res.headersSent){res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(data));} };
const error=(res,code,reason)=>reply(res,code,{error:reason});

export function createVersusApi() {
  const rooms=new Map(), admissions=new Map();
  const online=(p,now)=>!!p&&now-p.last<ONLINE;
  const state=(r,now=Date.now())=>({
    rev:r.rev,status:r.status,round:r.round,winner:r.winner,remaining:r.until?Math.max(0,r.until-now):ROUND,now,
    players:r.players.map(p=>({hp:p.hp,guard:p.guard,evadeUntil:p.evadeUntil,ready:p.ready,online:online(p,now)})),
    attacks:r.attacks.filter(Boolean),events:r.events.slice(-14)
  });
  const notify=r=>{
    r.rev++;
    for(const send of [...r.waits.values()])send();
  };
  const clearActions=r=>{
    r.attacks=[null,null];
    for(const p of r.players){p.guard=false;p.evadeUntil=0;}
  };
  const begin=(r,now)=>{
    clearActions(r);r.events=[];r.round++;r.winner=null;r.until=now+ROUND;r.status='live';
    for(const p of r.players){p.hp=100;p.ready=false;p.nextHit=now+600;p.nextEvade=now;}
    notify(r);
  };
  const end=(r,winner)=>{
    clearActions(r);r.until=0;r.status='done';r.winner=winner;notify(r);
  };
  const pulse=(r,now)=>{
    const presence=r.players.map(p=>online(p,now)).join(',');
    if(r.presence!==presence){
      r.presence=presence;
      if(r.status==='live'&&r.players.some(p=>!online(p,now))){
        r.savedTime=Math.max(0,r.until-now);r.status='paused';r.until=0;clearActions(r);
      }else if(r.status==='paused'&&r.players.length===2&&r.players.every(p=>online(p,now))){
        r.until=now+Math.max(800,r.savedTime);r.status='live';
      }
      notify(r);
    }
    if(r.status!=='live')return;
    let hit=false;
    // Resolve on the host clock. Clients never send health, timing or damage.
    const due=r.attacks.filter(a=>a&&a.at<=now).sort((a,b)=>a.at-b.at);
    while(due.length){
      const batch=[due.shift()];
      while(due.length&&due[0].at-batch[0].at<49)batch.push(due.shift());
      for(const a of batch){
        const target=r.players[1-a.from];
        const mode=target.evadeUntil>=a.at?'evade':target.guard?'block':'hit';
        const amount=mode==='evade'?0:mode==='block'?Math.ceil(moves[a.move].damage*.24):moves[a.move].damage;
        const lost=Math.min(target.hp,amount);
        target.hp-=lost;
        r.attacks[a.from]=null;
        r.events.push({id:++r.eventID,from:a.from,move:a.move,mode,amount:lost});
        hit=true;
      }
      if(r.players.some(p=>p.hp===0))break;
    }
    if(r.events.length>28)r.events.splice(0,r.events.length-14);
    if(now>=r.until||r.players.some(p=>p.hp===0)){
      const [a,b]=r.players.map(p=>p.hp);end(r,a===b?-1:a>b?0:1);
    }else if(hit)notify(r);
  };
  const clock=setInterval(()=>{
    const now=Date.now();
    for(const [id,r] of rooms){
      if(now-r.last>ROOM_TTL){rooms.delete(id);for(const send of r.waits.values())send(true);}
      else pulse(r,now);
    }
    for(const [id,q] of admissions)if(now-q.since>60_000)admissions.delete(id);
  },35);
  clock.unref?.();

  function handle(req,res,next){
    if(req.url?.split('?',1)[0]!=='/api/versus')return next();
    if(req.method==='GET')return reply(res,200,{version:1});
    if(req.method!=='POST')return error(res,405,'method');
    try {if(req.headers.origin&&new URL(req.headers.origin).host!==req.headers.host)return error(res,403,'origin');}
    catch {return error(res,403,'origin');}
    if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))return error(res,415,'json');
    let bytes=0;const chunks=[];
    req.on('data',data=>{
      bytes+=data.length;
      if(bytes>1400){error(res,413,'size');req.destroy();}else chunks.push(data);
    });
    req.on('error',()=>error(res,400,'body'));
    req.on('end',()=>{
      let body;
      try {body=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch {return error(res,400,'json');}
      if(!body||typeof body!=='object'||Array.isArray(body))return error(res,400,'json');
      const now=Date.now(), op=body.op;
      if(op==='create'||op==='join'){
        const addr=req.socket.remoteAddress??'?';
        const gate=admissions.get(addr)??{since:now,count:0};
        if(admissions.size>4096&&!admissions.has(addr))return error(res,429,'busy');
        admissions.set(addr,gate);
        if(++gate.count>20)return error(res,429,'busy');
        if(op==='create'){
          if(rooms.size>=MAX_ROOMS)return error(res,503,'busy');
          const id=token(),p=player(now);
          const r={id,last:now,players:[p],presence:'true',attacks:[null,null],events:[],waits:new Map(),round:0,
            seq:0,eventID:0,status:'waiting',rev:1,winner:null,until:0};
          rooms.set(id,r);
          return reply(res,201,{id,seat:0,secret:p.secret,state:state(r,now)});
        }
        const r=valid(body.id)?rooms.get(body.id):undefined;
        if(!r)return error(res,404,'room');
        if(r.players.length>=2)return error(res,409,'full');
        if(!online(r.players[0],now))return error(res,409,'host-away');
        const p=player(now);r.players.push(p);r.last=now;r.presence='true,true';
        begin(r,now);
        return reply(res,200,{id:r.id,seat:1,secret:p.secret,state:state(r,now)});
      }
      const r=valid(body.id)?rooms.get(body.id):undefined;
      if(!r)return error(res,404,'room');
      const seat=valid(body.secret)?r.players.findIndex(p=>p.secret===body.secret):-1;
      if(seat<0)return error(res,403,'seat');
      const p=r.players[seat];
      p.last=now;r.last=now;pulse(r,now);
      if(op==='poll'){
        if(body.rev!==r.rev)return reply(res,200,{state:state(r,now)});
        r.waits.get(seat)?.();
        let timer;
        const send=closed=>{
          clearTimeout(timer);
          if(r.waits.get(seat)===send)r.waits.delete(seat);
          if(closed)error(res,404,'room');else reply(res,200,{state:state(r)});
        };
        r.waits.set(seat,send);
        timer=setTimeout(send,POLL);
        res.on('close',()=>{clearTimeout(timer);if(r.waits.get(seat)===send)r.waits.delete(seat);});
        return;
      }
      if(op!=='action')return error(res,400,'action');
      p.rate=p.rate.filter(t=>now-t<1000);
      if(p.rate.length>=25)return error(res,429,'busy');
      p.rate.push(now);
      const action=body.action;
      if(typeof action!=='string')return error(res,400,'action');
      if(action==='leave'){
        for(const send of r.waits.values())send(true);
        rooms.delete(r.id);
        return reply(res,200,{closed:true});
      }
      if(action==='again'&&r.status==='done'){
        p.ready=true;
        if(r.players.every(q=>q.ready&&online(q,now)))begin(r,now);else notify(r);
      }else if(r.status==='live'){
        if(action==='guard-off'){if(p.guard){p.guard=false;notify(r);}}
        else if(action==='guard-on'){if(!r.attacks[seat]&&!p.guard&&p.evadeUntil<now){p.guard=true;notify(r);}}
        else if(action==='dodge'){
          if(!r.attacks[seat]&&p.nextEvade<=now){p.guard=false;p.evadeUntil=now+360;p.nextEvade=now+950;notify(r);}
        }else if(Object.hasOwn(moves,action)&&now>=p.nextHit&&!p.guard&&p.evadeUntil<now&&!r.attacks[seat]){
          const m=moves[action];r.attacks[seat]={id:++r.seq,from:seat,move:action,at:now+m.wind};
          p.nextHit=now+m.gap;notify(r);
        }
      }
      return reply(res,200,{state:state(r,now)});
    });
  }
  return {handle,close(){clearInterval(clock);for(const r of rooms.values())for(const send of r.waits.values())send(true);rooms.clear();admissions.clear();}};
}
