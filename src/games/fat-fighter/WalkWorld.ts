import type { Theme } from './FighterAudio';
import * as T from 'three';
import { CAMPAIGN, checkInStatus, checkInTotal, type Progress } from './Campaign';
import { heroAppearance, growthLevel } from './HeroGrowth';
import { createBoxer, type BoxerAvatar } from './characters/BoxerModel';
import { poseExplorationHero } from './characters/HeroPose';
import { DISTRICTS, IN_BOUNDS, SIDE_PATHS, WALK_LINKS, WALK_ROUTE, nearGate, gateUnlocks } from './WalkRoute';
import { groundY, inside, SUNSET_HOUSE, stairSurfaceY, walkSurfaceY } from './WalkTerrain';
import { MapNeighborhood } from './MapNeighborhood';
import { campaignOpponent } from './characters/Obstacle';
import type { NpcFighter } from './fighters/NpcFighter';

const el = <E extends HTMLElement>(id: string) => document.getElementById(id) as E;
const MOVE: Record<string, readonly [number, number]> = {
  KeyA: [-1,0], ArrowLeft: [-1,0], KeyD: [1,0], ArrowRight: [1,0],
  KeyW: [0,-1], ArrowUp: [0,-1], KeyS: [0,1], ArrowDown: [0,1]
};
const READY = 0xffd082, DONE = 0xa7f1d1, LOCKED = 0x9ca8c0;
const PORCH_DARK = 0x746868, PORCH_WARM = 0xffd38f;

export class WalkWorld {
  readonly scene = new T.Scene();
  readonly camera = new T.PerspectiveCamera(42,1,0.1,240);
  readonly screen = el('walk-world');
  private map = el<HTMLCanvasElement>('walk-minimap');
  private buttons = [...this.screen.querySelectorAll<HTMLButtonElement>('[data-walk-key]')];
  private enter = el<HTMLButtonElement>('walk-enter');
  private overview=false;
  private zoom=0;
  private readonly neighborhood: MapNeighborhood;
  private readonly porchGlass = new T.MeshBasicMaterial({ color: PORCH_DARK, toneMapped:false });
  private readonly porchPools = new T.Group();
  private readonly residents = new Map<number,NpcFighter>();
  private readonly arrows: T.Mesh[] = [];
  private rig = createBoxer('player');
  private avatar = new T.Group();
  private shadow = new T.Mesh(new T.CircleGeometry(0.54,18),new T.MeshBasicMaterial({color:0x253b48,transparent:true,opacity:0.29,depthWrite:false}));
  private keys = new Set<string>();
  private pointers = new Map<number,string>();
  private progress!: Progress;
  private view = new T.Vector2();
  private viewY=0;
  private at = new T.Vector2();
  private heading = 0.35;
  private stride = 0;
  private turn=0;
  private time=0;
  private slouch=0;
  private sway = 0;
  private runBlend = 0;
  private jumpTime = Infinity;
  private touchRun = false;
  private focusKey = '';
  private miniTick = 0;
  private active = false;
  private toast: number | undefined;

  private stepDistance = 0;
  private stepSide = false;
  private score?: Theme;
  private candidateScore?: Theme;
  private scoreDwell = 0;
  constructor(private onEnter:(stage:number)=>void, private onClose:()=>void,
    private onSound?: (event: { kind: 'step'; side: number; run: boolean; room: boolean } | { kind: 'theme'; name: Theme }) => void) {
    this.scene.background = new T.Color(0xbab7cc);
    this.scene.fog = new T.Fog(0xbab7cc,32,88);
    this.scene.add(new T.HemisphereLight(0xffe7d9,0x66829f,2.0));
    const sun = new T.DirectionalLight(0xffedca,2.15);
    sun.position.set(-8,15,9); this.scene.add(sun);
    this.neighborhood = new MapNeighborhood(this.scene);
    this.addPorchLanterns();
    const glow = new T.MeshBasicMaterial({ color: 0xffe2a3, transparent: true, opacity: 0.60, toneMapped: false, depthWrite: false });
    const geometry = new T.CircleGeometry(0.105, 5);
    for(let i=0;i<38;i++){
      const dot = new T.Mesh(geometry,glow);
      dot.rotation.x=-Math.PI/2;
      dot.visible=false;
      this.scene.add(dot);this.arrows.push(dot);
    }
    this.rig.root.scale.setScalar(0.77);
    this.avatar.add(this.rig.root,this.shadow);
    this.shadow.rotation.x = -Math.PI/2;
    this.shadow.position.y = 0.024;
    this.scene.add(this.avatar);
    this.enter.addEventListener('click',()=>this.tryEnter());
    el('walk-overview').addEventListener('click',()=>this.toggleOverview());
    el('walk-back').addEventListener('click',()=>this.onClose());
    window.addEventListener('keydown',this.keyDown);
    window.addEventListener('keyup',e=>this.keys.delete(e.code));
    window.addEventListener('blur',()=>this.resetInput());
    document.addEventListener('visibilitychange',()=>{if (document.hidden) this.resetInput();});
    for (const btn of this.buttons) {
      btn.addEventListener('pointerdown', e=>{
        if (!this.active || this.screen.dataset.busy==='true' || e.button !== 0) return;
        e.preventDefault();
        const code = btn.dataset.walkKey!;
        if (code === 'Space' || code === 'ShiftLeft') return;
        btn.setPointerCapture(e.pointerId);
        this.pointers.set(e.pointerId,btn.dataset.walkKey!);
        btn.dataset.held = 'true';
      });
      for (const tag of ['pointerup','pointercancel','lostpointercapture']) btn.addEventListener(tag,e=>{
        this.pointers.delete((e as PointerEvent).pointerId);
        delete btn.dataset.held;
      });
      // An assistive-tech click can also move without holding a pointer.
      btn.addEventListener('click',e=>{
        if (!this.active || this.screen.dataset.busy === 'true') return;
        const code = btn.dataset.walkKey!;
        if (code === 'Space') this.jump();
        else if (code === 'ShiftLeft') {
          this.touchRun = !this.touchRun;
          btn.setAttribute('aria-pressed', String(this.touchRun));
        } else if (e.detail === 0 && MOVE[code]) {
          this.tryMove(MOVE[code][0]*0.72,MOVE[code][1]*0.72);
        }
      });
    }
  }

  private addPorchLanterns(): void {
    const glass = new T.BoxGeometry(0.32,0.34,0.24);
    const trim = new T.BoxGeometry(0.41,0.09,0.30);
    const metal = new T.MeshStandardMaterial({ color:0x523442, roughness:0.85 });
    const pool = new T.CircleGeometry(0.74,24);
    const poolMaterial = new T.MeshBasicMaterial({
      color:0xffca84, transparent:true, opacity:0.31, depthWrite:false, toneMapped:false,
    });
    for (const x of [-12.44,-9.56]) {
      const lantern = new T.Mesh(glass,this.porchGlass);
      lantern.position.set(x,1.78,1.32);
      this.scene.add(lantern);
      for (const y of [1.58,1.98]) {
        const cap = new T.Mesh(trim,metal);
        cap.position.set(x,y,1.32);
        this.scene.add(cap);
      }
      const spill = new T.Mesh(pool,poolMaterial);
      spill.rotation.x=-Math.PI/2;
      spill.position.set(x,0.133,2.08);
      this.porchPools.add(spill);
    }
    this.porchPools.visible=false;
    this.scene.add(this.porchPools);
  }

  show(progress:Progress, stage = 0, note = '', avatar: BoxerAvatar = 'original'): void {
    const gate = WALK_ROUTE[stage] ?? WALK_ROUTE[0];
    this.progress = progress;
    // Use the existing campaign clear, not the separate daily habit stamp.
    const porchLit=checkInStatus(progress,0)==='stamped';
    this.porchGlass.color.setHex(porchLit?PORCH_WARM:PORCH_DARK);
    this.porchPools.visible=porchLit;
    this.screen.dataset.porchLight=porchLit?'warm':'off';
    this.active = true;
    this.overview=false;this.zoom=0;this.updateOverviewButton();
    this.stepDistance=0;this.stepSide=false;this.score=undefined;this.candidateScore=undefined;this.scoreDwell=0;
    this.resetInput();
    this.at.set(gate.spawn.x,gate.spawn.z);
    this.view.copy(this.at);
    this.viewY=walkSurfaceY(this.at.x,this.at.y);
    this.heading = Math.PI;
    this.stride = this.sway = this.runBlend = this.turn = this.time = 0;
    this.jumpTime = Infinity;
    this.rig.setAvatar(avatar);
    const style = heroAppearance(growthLevel(progress),progress.look);
    this.rig.setOutfit(style.outfit);
    this.slouch=style.slouch;
    this.rig.setGrowthDetails?.(style.t*13,progress.look);
    this.rig.body.scale.set(style.silhouette,style.posture,style.depth);
    this.neighborhood.markers.forEach((visual,i)=>{
      const status=checkInStatus(progress,i);
      const color=status==='ready'?READY:status==='stamped'?DONE:LOCKED;
      visual.light.color.setHex(color);
      visual.halo.color.setHex(color);
      visual.halo.opacity=status==='ready'?0.88:status==='stamped'?0.36:0.40;
      visual.beacon.visible=status==='ready';
    });
    this.updateTrail();
    this.screen.hidden = false;
    this.screen.focus({preventScroll:true});
    el('walk-count').textContent = `已通关 ${checkInTotal(progress)} / 21`;
    this.setBusy(false);
    this.updateFocus(true);
    this.message(note);
    this.drawMap();
  }

  hide(): void {
    this.active = false;
    this.resetInput();
    window.clearTimeout(this.toast);
    this.screen.hidden = true;
  }

  setBusy(busy:boolean):void {
    this.screen.dataset.busy = String(busy);
    el<HTMLButtonElement>('walk-back').disabled = busy;
    el<HTMLSelectElement>('walk-mode').disabled = busy;
    if (busy) this.resetInput();
    this.updateFocus(true);
  }

  message(note:string):void {
    window.clearTimeout(this.toast);
    el('walk-message').textContent = note;
    if (note) this.toast = window.setTimeout(()=>{ el('walk-message').textContent = ''; },5500);
  }

  update(dt:number,width:number,height:number):void {
    if (!this.active) return;
    this.time+=dt;
    let x=0,z=0;
    if (this.screen.dataset.busy !== 'true') for (const key of new Set([...this.keys,...this.pointers.values()])) {
      x += MOVE[key]?.[0] ?? 0; z += MOVE[key]?.[1] ?? 0;
    }
    x=Math.sign(x); z=Math.sign(z);
    const norm=Math.hypot(x,z);
    const oldX=this.at.x,oldZ=this.at.y;
    const running = !!norm && (this.touchRun || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'));
    const speed = running ? 8.25 : 5.65;
    if (norm) this.tryMove(x/norm*speed*dt,z/norm*speed*dt);
    const distance=Math.hypot(this.at.x-oldX,this.at.y-oldZ);
    const movement=distance>1e-4;
    this.sway += ((movement?1:0)-this.sway)*(1-Math.exp(-12*dt));
    this.runBlend += ((movement && running ? 1 : 0)-this.runBlend)*(1-Math.exp(-10*dt));
    let turn=0;
    if (movement) {
      this.stride += distance*(4.04-.69*this.runBlend);
      const to=Math.atan2(this.at.x-oldX,this.at.y-oldZ);
      const delta=Math.atan2(Math.sin(to-this.heading),Math.cos(to-this.heading));
      this.heading += delta*(1-Math.exp(-14*dt));
      turn=T.MathUtils.clamp(delta,-1,1);
    }
    this.turn+=(turn-this.turn)*(1-Math.exp(-11*dt));
    const floorY=walkSurfaceY(this.at.x,this.at.y);
    this.avatar.position.set(this.at.x,floorY+0.11,this.at.y);
    const footSlope=inside(this.at.x,this.at.y,SUNSET_HOUSE.stair)
      ? (stairSurfaceY(this.at.y+.06)-stairSurfaceY(this.at.y-.06))/.12
      : Math.abs(floorY-groundY(this.at.x,this.at.y))<.01
        ? (groundY(this.at.x,this.at.y+.06)-groundY(this.at.x,this.at.y-.06))/.12 : 0;
    this.shadow.rotation.x=-Math.PI/2-Math.atan(footSlope);
    this.rig.root.rotation.y=this.heading;
    this.jumpTime += dt;
    const pose=poseExplorationHero(this.rig,{time:this.time,stride:this.stride,move:this.sway,run:this.runBlend,
      jump:this.jumpTime,turn:this.turn,grade:footSlope*Math.cos(this.heading),slouch:this.slouch});
    this.screen.dataset.motion = this.jumpTime < .77 ? 'jump' : movement ? (running ? 'run' : 'walk') : 'idle';
    this.screen.dataset.jumpHeight = pose.height.toFixed(3);
    this.view.lerp(this.at,1-Math.exp(-7*dt));
    const aspect=width/Math.max(1,height);
    if (Math.abs(this.camera.aspect-aspect)>0.001) {
      this.camera.aspect=aspect; this.camera.updateProjectionMatrix();
    }
    this.zoom+=((this.overview?1:0)-this.zoom)*(1-Math.exp(-8*dt));
    this.viewY+=(floorY-this.viewY)*(1-Math.exp(-7*dt));
    const altitude=this.viewY;
    const lookX=T.MathUtils.lerp(this.view.x,0,this.zoom);
    const lookZ=T.MathUtils.lerp(this.view.y-1.6,-23.8,this.zoom);
    const lookY=T.MathUtils.lerp(altitude+.15,2.0,this.zoom);
    const framing=Math.max(1,.79/aspect);
    this.camera.position.set(lookX+23*this.zoom*framing,lookY+T.MathUtils.lerp(13.5,81,this.zoom)*framing,lookZ+T.MathUtils.lerp(16.8,61,this.zoom)*framing);
    this.camera.lookAt(lookX,lookY,lookZ);
    if (this.scene.fog instanceof T.Fog) {
      this.scene.fog.near=T.MathUtils.lerp(36,135,this.zoom); this.scene.fog.far=T.MathUtils.lerp(81,228,this.zoom);
    }
    this.screen.dataset.avatarY=this.avatar.position.y.toFixed(2);
    this.screen.dataset.mapView=this.overview?'overview':'follow';
    this.updateFocus();
    this.updateResidents(dt);
    let districtSite=WALK_ROUTE[0],best=Infinity;
    for (const site of WALK_ROUTE) {
      const d=Math.hypot(site.x-this.at.x,site.z-this.at.y);
      if(d<best){best=d;districtSite=site;}
    }
    const inHome=this.at.x>-15.1 && this.at.x<-2.15 && this.at.y<1.05 && this.at.y>-12.87;
    const onRoof=inside(this.at.x,this.at.y,SUNSET_HOUSE.roof);
    const onStair=inside(this.at.x,this.at.y,SUNSET_HOUSE.stair)||inside(this.at.x,this.at.y,SUNSET_HOUSE.landing);
    this.screen.dataset.floor=onRoof?'roof':onStair?'stairs':'ground';
    const district=onRoof?'落日公寓 · 三楼天台':onStair?'落日公寓 · 楼梯间':inHome?(this.at.y<-5.23 && this.at.x>-8.99?'家里 · 卧室':'家里 · 玄关与客厅')
      : DISTRICTS[districtSite.row].label;
    const theme: Theme = onRoof ? 'roof' : onStair || districtSite.row >= 2 ? 'tower' : inHome || districtSite.row === 0 ? 'home' : 'market';
    if (theme !== this.candidateScore) { this.candidateScore = theme; this.scoreDwell = 0; }
    this.scoreDwell += dt;
    if (theme !== this.score && (!this.score || this.scoreDwell >= .42)) {
      this.score = theme;
      this.onSound?.({kind:'theme', name:theme});
    }
    if (movement && this.jumpTime >= .77) {
      this.stepDistance += distance;
      const length = running ? 2.2 : 1.65;
      if (this.stepDistance >= length) {
        this.stepDistance %= length;
        this.stepSide = !this.stepSide;
        this.onSound?.({kind:'step',side:this.stepSide ? .13 : -.13,run:running,room:inHome || onStair});
      }
    } else this.stepDistance = 0;
    const districtLabel=el('walk-district');
    if (districtLabel.textContent!==district) districtLabel.textContent=district;
    const marker=this.neighborhood.markers[this.progress.next];
    if(marker?.beacon.visible)marker.beacon.rotation.y+=dt*1.8;
    this.miniTick+=dt;
    if (this.miniTick>=0.06) {this.miniTick=0;this.drawMap();}
    this.screen.dataset.avatarX=this.at.x.toFixed(2);
    this.screen.dataset.avatarZ=this.at.y.toFixed(2);
  }

  private keyDown=(e:KeyboardEvent)=>{
    if (!this.active || this.screen.dataset.busy==='true' || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.target instanceof Element && e.target.closest('select')) return;
    if (MOVE[e.code]) {e.preventDefault();this.keys.add(e.code);}
    else if (e.code==='ShiftLeft' || e.code==='ShiftRight') this.keys.add(e.code);
    else if (e.code==='Space' && !e.repeat && !(e.target instanceof HTMLButtonElement)) {e.preventDefault();this.jump();}
    else if (e.code==='KeyM' && !e.repeat) {e.preventDefault();this.toggleOverview();}
    else if (e.code==='KeyE' && !e.repeat) {e.preventDefault();this.tryEnter();}
    else if (e.code==='Escape' && !e.repeat) this.onClose();
  };

  private toggleOverview():void {
    if(!this.active || this.screen.dataset.busy==='true')return;
    this.overview=!this.overview;
    this.updateOverviewButton();
    this.screen.focus({preventScroll:true});
  }

  private updateOverviewButton():void {
    const button=el<HTMLButtonElement>('walk-overview');
    el('walk-overview-label').textContent=this.overview?'回到角色':'全景';
    button.setAttribute('aria-pressed',String(this.overview));
  }

  private tryEnter():void {
    if (!this.active || this.screen.dataset.busy==='true') return;
    const gate=this.nearby();
    if (gate && gateUnlocks(this.progress,gate)) this.onEnter(gate.index);
    else if (gate) this.message(`第 ${gate.index+1} 关还没开。先打赢第 ${gate.index} 关。`);
    else this.message('走近对手再挑战。');
  }

  private jump():void {
    if (this.jumpTime >= .77) this.jumpTime = 0;
  }

  private resetInput():void {
    this.keys.clear(); this.pointers.clear();
    this.touchRun = false;
    this.buttons.find(b => b.dataset.walkKey === 'ShiftLeft')?.setAttribute('aria-pressed','false');
    this.buttons.forEach(btn=>delete btn.dataset.held);
  }

  private tryMove(dx:number,dz:number):void {
    const valid=(x:number,z:number)=>this.neighborhood.walkable(x,z)&&WALK_ROUTE.every(g=>Math.hypot(g.x-x,g.z-z)>0.58);
    const roof=SUNSET_HOUSE.roof;
    const upper=(x:number,z:number)=>inside(x,z,roof)||inside(x,z,SUNSET_HOUSE.landing);
    const allowed=(ax:number,az:number,bx:number,bz:number)=>{
      if(!valid(bx,bz))return false;
      const a=walkSurfaceY(ax,az), b=walkSurfaceY(bx,bz);
      // A hard ledge remains solid while sprinting or jumping. Ground and
      // roof share an X/Z map, but players can't cross floors through a wall.
      if(Math.abs(b-a)>.24)return false;
      const outside= !upper(bx,bz) && !inside(bx,bz,SUNSET_HOUSE.stair);
      if(outside && bx>roof.x0-.27 && bx<roof.x1+.27 && bz>roof.z0-.27 && bz<roof.z1+.27)return false;
      if(upper(ax,az)!==upper(bx,bz)){
        const other=upper(ax,az)?{x:bx,z:bz}:{x:ax,z:az};
        if(!inside(other.x,other.z,SUNSET_HOUSE.stair))return false;
      }
      return true;
    };
    const steps=Math.max(1,Math.ceil(Math.hypot(dx,dz)/.19));
    for(let i=0;i<steps;i++){
      const x=T.MathUtils.clamp(this.at.x+dx/steps,IN_BOUNDS.minX,IN_BOUNDS.maxX);
      const z=T.MathUtils.clamp(this.at.y+dz/steps,IN_BOUNDS.minZ,IN_BOUNDS.maxZ);
      if (allowed(this.at.x,this.at.y,x,this.at.y)) this.at.x=x;
      if (allowed(this.at.x,this.at.y,this.at.x,z)) this.at.y=z;
    }
  }

  private updateFocus(force=false):void {
    if (!this.active) return;
    const gate=this.nearby();
    const busy=this.screen.dataset.busy==='true';
    const status=gate?checkInStatus(this.progress,gate.index):'away';
    const key=`${gate?.index ?? -1}:${status}:${busy}`;
    if (this.focusKey===key&&!force) return;
    this.focusKey=key;
    this.screen.dataset.near=gate?String(gate.index+1):'';
    this.screen.dataset.gateState=status;
    this.enter.disabled=busy || !gateUnlocks(this.progress,gate);
    const target=this.progress.cleared?'你已通关，可自由重打。':this.progress.next===20?'沿金色脚印从公寓侧门上楼，最后一关在屋顶。':`沿地上的金色脚印，去${WALK_ROUTE[this.progress.next].place}。`;
    el('walk-venue').textContent=gate?`第 ${gate.index+1} 关 · ${gate.place}`:'沿路寻找下一位对手';
    el('walk-gate-detail').textContent=gate
      ? status==='locked'?`未解锁 · 需先通过第 ${gate.index} 关`:`${CAMPAIGN[gate.index].name} · ${status==='ready'?'待挑战':'已通关，可重打'}`
      : target;
    el('walk-enter-label').textContent=busy?'正在进入…':status==='locked'?'关卡未解锁':'发起挑战';
  }

  private nearby() {
    const here={x:this.at.x,z:this.at.y};
    return nearGate(here,site=>Math.abs(walkSurfaceY(here.x,here.z)-walkSurfaceY(site.x,site.z))<.72 && this.neighborhood.canSee(here,site));
  }

  private updateTrail():void {
    this.arrows.forEach(dot=>dot.visible=false);
    if(this.progress.cleared||this.progress.next===0)return;
    const path=WALK_LINKS[this.progress.next-1];
    let index=0;
    for(let i=1;i<path.length;i++){
      const a=path[i-1],b=path[i];
      const length=Math.hypot(b.x-a.x,b.z-a.z);
      for(let step=0.33;step<length && index<this.arrows.length;step+=0.69){
        const x=T.MathUtils.lerp(a.x,b.x,step/length),z=T.MathUtils.lerp(a.z,b.z,step/length);
        if(!this.neighborhood.walkable(x,z,0.15))continue;
        const dot=this.arrows[index++];
        dot.position.set(x,walkSurfaceY(x,z)+0.168,z);dot.visible=true;
      }
    }
  }

  private updateResidents(dt:number):void {
    for(const site of WALK_ROUTE){
      const distance=Math.hypot(this.at.x-site.x,this.at.y-site.z);
      let npc=this.residents.get(site.index);
      if(!npc && distance<=15.5){
        npc=campaignOpponent(CAMPAIGN[site.index],site.index);
        npc.init(this.scene);this.residents.set(site.index,npc);
      }
      if(!npc)continue;
      npc.model.visible=distance<=16.5;
      if(!npc.model.visible)continue;
      npc.update(dt);
      npc.model.position.set(site.x,walkSurfaceY(site.x,site.z)+.10,site.z);
      // Both residents face their own approach, not a common row of doors.
      npc.model.rotation.y=Math.atan2(site.spawn.x-site.x,site.spawn.z-site.z);
    }
  }

  private drawMap():void {
    const ctx=this.map.getContext('2d')!;
    const w=this.map.width,h=this.map.height;
    const px=(x:number)=>11+(x-IN_BOUNDS.minX)/(IN_BOUNDS.maxX-IN_BOUNDS.minX)*(w-22);
    const py=(z:number)=>9+(z-IN_BOUNDS.minZ)/(IN_BOUNDS.maxZ-IN_BOUNDS.minZ)*(h-18);
    ctx.clearRect(0,0,w,h);
    ctx.lineJoin='round';ctx.lineCap='round';
    ctx.fillStyle='#724f62';ctx.fillRect(px(-15.1),py(-12.87),px(-2.15)-px(-15.1),py(1.05)-py(-12.87));
    const roof=SUNSET_HOUSE.roof, stair=SUNSET_HOUSE.stair;
    ctx.fillStyle='#a76755';
    for (const p of [roof,stair])ctx.fillRect(px(p.x0),py(p.z0),px(p.x1)-px(p.x0),py(p.z1)-py(p.z0));
    const lines=[...SIDE_PATHS,...WALK_LINKS];
    for(const [i,line] of lines.entries()){
      const selected=!this.progress.cleared&&i===SIDE_PATHS.length+this.progress.next-1&&this.progress.next>0;
      ctx.lineWidth=selected?2.45:i<SIDE_PATHS.length?1.05:1.62;
      ctx.strokeStyle=selected?'#ffca78':i<SIDE_PATHS.length?'#4e7b78':'#70829b';
      ctx.beginPath();
      line.forEach((p,j)=>j?ctx.lineTo(px(p.x),py(p.z)):ctx.moveTo(px(p.x),py(p.z)));
      ctx.stroke();
    }
    for(const g of WALK_ROUTE){
      const status=checkInStatus(this.progress,g.index);
      ctx.fillStyle=status==='ready'?'#ffca78':status==='stamped'?'#76d9b8':'#8191a8';
      ctx.beginPath();ctx.arc(px(g.x),py(g.z),status==='ready'?5.6:3.7,0,Math.PI*2);ctx.fill();
    }
    ctx.fillStyle='#fff';ctx.strokeStyle='#24334c';ctx.lineWidth=2;
    ctx.beginPath();ctx.arc(px(this.at.x),py(this.at.y),4.25,0,Math.PI*2);ctx.fill();ctx.stroke();
  }
}
