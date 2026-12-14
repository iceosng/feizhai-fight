import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { groundY, SUNSET_HOUSE, stairSurfaceY, walkSurfaceY } from './WalkTerrain';
import { CAMPAIGN } from './Campaign';
import { DISTRICTS, SIDE_PATHS, WALK_LINKS, WALK_ROUTE, type GatePoint, type RoadPoint } from './WalkRoute';

const cube = new T.BoxGeometry(1,1,1);
const pine = new T.ConeGeometry(1,1,7);
const granite = new T.IcosahedronGeometry(1,0);
const cylinder = new T.CylinderGeometry(1,1,1,12);
const plane = new T.PlaneGeometry(1,1);
const canopyShadow = new T.CircleGeometry(1,12);
const INK = 0x374051;
const STONE = 0xa5a7a5;
const CREAM = 0xf6d49c;

interface Block { x:number; z:number; hx:number; hz:number; }
export class MapNeighborhood {
  private readonly materials = new Map<number,T.MeshStandardMaterial>();
  private readonly solid: Block[] = [];
  private readonly statics:T.Mesh[]=[];
  private readonly surfaces=new Map<number,T.BufferGeometry[]>();
  private constructionY: number | undefined;
  readonly markers: {halo:T.MeshBasicMaterial; light:T.MeshBasicMaterial; beacon:T.Mesh; sign:T.Mesh}[] = [];

  constructor(private scene: T.Scene) {
    this.ground();
    this.buildHome();
    this.landmarks();
    this.buildSunsetHouse();
    WALK_ROUTE.forEach(g=>{
      if(g.index>=2 && g.index!==20){
        this.constructionY=groundY(g.x,g.z);
        this.buildSite(g);
        this.constructionY=undefined;
      }
      this.markers.push(this.encounter(g));
    });
    this.batchStatic();
  }

  walkable(x:number,z:number,margin=0.25):boolean {
    return this.solid.every(b=>Math.abs(x-b.x)>=b.hx+margin || Math.abs(z-b.z)>=b.hz+margin);
  }

  canSee(from:RoadPoint,to:RoadPoint):boolean {
    const n=Math.max(1,Math.ceil(Math.hypot(from.x-to.x,from.z-to.z)/0.28));
    for(let i=1;i<n;i++){
      const t=i/n;
      if(!this.walkable(T.MathUtils.lerp(from.x,to.x,t),T.MathUtils.lerp(from.z,to.z,t),0.02))return false;
    }
    return true;
  }

  private material(color:number):T.MeshStandardMaterial {
    let m=this.materials.get(color);
    if(!m){m=new T.MeshStandardMaterial({color,roughness:0.90});this.materials.set(color,m);}
    return m;
  }
  private mesh(geo:T.BufferGeometry,color:number,x:number,y:number,z:number,w:number,h:number,d:number):T.Mesh {
    const o=new T.Mesh(geo,this.material(color));o.position.set(x,y+(this.constructionY??groundY(x,z)),z);o.scale.set(w,h,d);this.statics.push(o);return o;
  }
  private box(color:number,x:number,y:number,z:number,w:number,h:number,d:number,solid=false):T.Mesh {
    if(solid)this.solid.push({x,z,hx:w/2,hz:d/2});
    return this.mesh(cube,color,x,y,z,w,h,d);
  }
  private floor(c:number,x:number,z:number,w:number,d:number,height=0.022):void {
    this.surface(c,x,z,w,d,height);
  }
  private surface(c:number,x:number,z:number,w:number,d:number,height:number,heading=0):void {
    const geo=new T.PlaneGeometry(w,d,Math.max(1,Math.ceil(w/2)),Math.max(1,Math.ceil(d/0.55)));
    geo.rotateX(-Math.PI/2);
    geo.rotateY(heading);
    const points=geo.attributes.position;
    for(let i=0;i<points.count;i++){
      const px=points.getX(i)+x,pz=points.getZ(i)+z;
      points.setXYZ(i,px,groundY(px,pz)+height,pz);
    }
    geo.computeVertexNormals();
    const batch=this.surfaces.get(c)??[];batch.push(geo);this.surfaces.set(c,batch);
  }
  private batchStatic():void {
    const batches=new Map<string,T.Mesh[]>();
    for(const mesh of this.statics){
      const key=mesh.geometry.id+':'+(mesh.material as T.Material).id;
      const batch=batches.get(key)??[];batch.push(mesh);batches.set(key,batch);
    }
    for(const batch of batches.values()){
      if(batch.length===1){this.scene.add(batch[0]);continue;}
      const instances=new T.InstancedMesh(batch[0].geometry,batch[0].material,batch.length);
      batch.forEach((mesh,i)=>{mesh.updateMatrix();instances.setMatrixAt(i,mesh.matrix);});
      instances.instanceMatrix.needsUpdate=true;
      instances.computeBoundingSphere();
      this.scene.add(instances);
    }
    this.statics.length=0;
    for(const [color,list] of this.surfaces){
      const combined=mergeGeometries(list);
      if(combined){this.scene.add(new T.Mesh(combined,this.material(color)));list.forEach(g=>g.dispose());}
      else list.forEach(g=>this.scene.add(new T.Mesh(g,this.material(color))));
    }
    this.surfaces.clear();
  }
  private post(color:number,x:number,z:number,h=1.05,width=0.095):void {
    this.mesh(cylinder,color,x,h/2,z,width,h,width);
  }
  private wall(c:number,x:number,z:number,w:number,d:number,h=1.45):void {
    this.box(c,x,h/2,z,w,h,d,true);
    this.box(0xead4b0,x,h-0.032,z,w+0.07,0.10,d+0.07);
    this.box(0x8b726b,x,0.08,z,w+0.027,0.12,d+0.027);
  }
  private tree(x:number,z:number,i:number,size=1):void {
    const shadow=this.mesh(canopyShadow,0x658779,x+size*.26,.057,z-size*.14,.64*size,.42*size,1);
    shadow.rotation.x=-Math.PI/2-Math.atan2(groundY(x,z+.1)-groundY(x,z-.1),.2);
    this.post(0x9d6b58,x,z,1.35*size,0.12*size);
    this.mesh(i%2?pine:granite,[0x408e73,0x70a57e,0x6ab7a0,0xd29970][i%4],x,1.64*size,z,0.80*size,0.87*size,0.81*size);
    this.mesh(granite,[0x72b886,0x97b16d,0x95ccb3,0xe7b288][i%4],x+0.09*size,2.08*size,z,0.63*size,0.66*size,0.65*size);
  }
  private streetLamp(x:number,z:number):void {
    this.post(INK,x,z,1.68,0.054);
    this.mesh(granite,0xffca80,x,1.75,z,0.16,0.18,0.16);
  }
  private band(a:RoadPoint,b:RoadPoint,width:number,color:number,height:number):void {
    const dx=b.x-a.x,dz=b.z-a.z;
    this.surface(color,(a.x+b.x)/2,(a.z+b.z)/2,width,Math.hypot(dx,dz)+0.50,height,Math.atan2(dx,dz));
  }

  private ground():void {
    this.constructionY=0;
    this.box(0x57899e,0,-0.78,-24,360,0.32,360);
    this.constructionY=undefined;
    this.surface(0x739887,0,-23,47.4,71,0);
    // Vertical banks give the playable hillside a readable silhouette above the water.
    for(const x of [-23.7,23.7])for(let z=-57.5;z<12;z++){
      const y=groundY(x,z);
      this.box(0x55796e,x,-(y+0.64)/2,z,0.30,y+0.64,1.06);
    }
    for(let x=-23.5;x<24;x++){
      const y=groundY(x,-58.5);
      this.box(0x587b74,x,-(y+.60)/2,-58.5,1.04,y+.60,.28);
    }
    // Interlocking footprints and a river inlet, with the walkable shore paths kept to the east.
    // Street below the residence: porch, footpath, kerb and a quiet public road.
    this.box(0x859495,-5,-0.16,9.7,55,0.34,8.1);
    this.floor(0xbeb5a3,-5,7.47,55,1.58,0.062);
    this.floor(0x8a999f,-5,9.85,55,3.23,0.040);
    this.floor(0xbeb5a3,-5,12.17,55,1.45,0.059);
    this.box(0x6d838c,-5,0.065,8.30,55,0.054,0.11);
    for(let x=-28;x<23;x+=1.52)this.box(0xd8c3a3,x,0.048,9.86,0.76,0.018,0.075);
    for(let n=0;n<9;n++)this.box(0xe2d4b5,-11,0.052,8.52+n*0.35,1.36,0.014,0.19);
    this.roadBench(-16.6,6.48);
    this.tree(0.5,6.48,4,1.18);
    this.floor(0x96ae81,-6,-4,26,23,0.028);
    this.floor(0x83aa92,13,-11,14.7,18,0.030);
    this.floor(0xa38fa1,-6.4,-22.7,27.5,13.2,0.032);
    this.floor(0x95a7ac,-8.2,-33.6,24.2,9.75,0.034);
    this.floor(0x81afa2,13,-35.7,15.75,17.4,0.036);
    this.floor(0xb6a197,-7.5,-48.7,25.4,13.6,0.038);
    const water={x:-22.05,z:-16.25};
    this.floor(0x6dafc0,water.x,water.z,3.1,12.6,0.043);
    this.solid.push({...water,hx:1.55,hz:6.3});
    for(let i=0;i<15;i++){
      this.box(0xa4cdd1,-22.2+(i%3)*0.38,0.048,-22+i*0.72,0.62,0.009,0.075);
    }
    for (const [i,line] of WALK_LINKS.entries()) {
      const row=WALK_ROUTE[i].row;
      // Interior paving belongs to the floor of the house, not to an outdoor road decal.
      for(let p=1;p<line.length;p++){
        const a=line[p-1],b=line[p];
        const house = (r:RoadPoint)=>r.x>-15.3 && r.x<-2.1 && r.z<1.08 && r.z>-12.8;
        if(house(a)||house(b))continue;
        this.band(a,b,row===1?1.52:1.86,[0xc8ba9f,0xb29ca5,0xb5bdc0,0xc1c1aa,0xd1b49f][row],0.054+row*0.002);
        const d=Math.hypot(a.x-b.x,a.z-b.z);
        if(d>2.4){
          for(let j=1;j<d;j+=0.80){
            const t=j/d;
            this.box(DISTRICTS[row].color,T.MathUtils.lerp(a.x,b.x,t),0.071,T.MathUtils.lerp(a.z,b.z,t),0.22,0.012,0.19);
          }
        }
      }
    }
    for (const line of SIDE_PATHS) for(let i=1;i<line.length;i++){
      if(line[i].x<-2.1 && line[i].z>-12.9 && line[i].x>-15.3)continue;
      this.band(line[i-1],line[i],0.93,0xb8b59c,0.045);
    }
    const vegetation=[
      [-20,3],[-17.7,3.3],[-18.5,-6],[-18,-10],[1,1.7],[7,2.1],[13,1.5],[19,1],[-4.8,-14.4],[2.3,-14.6],
      [19.6,-5.0],[20.5,-18.3],[5,-16],[8,-4],[-0.5,-13.5],[-14.3,-15],[-9.4,-15.8],[-20.4,-24.4],[-4.5,-25.1],[0,-25.8],
      [11.1,-25.9],[20.1,-25.8],[-13,-33.3],[-17.7,-34.6],[5,-25.2],[5.1,-32.6],[19,-43.3],
      [18.6,-49],[12.7,-51.9],[2.7,-52.5],[-19.9,-53.5],[-14.6,-55.2],[-2.4,-55.2],[-0.2,-48.9],[-14.6,-46.2]
    ];
    vegetation.forEach(([x,z],i)=>this.tree(x,z,i,i%5===0?1.18:0.88));
    const lamps=[[-13.4,4.9],[-7.7,4.9],[-0.3,-8.0],[8.8,-7.8],[18.3,-11.4],[11,-21],[-2,-18.2],[-6.8,-26],[-20,-27],[-9,-32.1],
      [0.1,-37.1],[5.4,-28],[19.9,-29.2],[20.6,-39.3],[8,-43.1],[-9.1,-43.6],[-16.3,-44.7],[-9.1,-54.4]];
    lamps.forEach(([x,z])=>this.streetLamp(x,z));
  }

  private landmarks():void {
    // A water-bound neighborhood, with docks on both sides and a layered skyline.
    this.constructionY=0;
    for(let i=0;i<66;i++){
      const x=-42+(i*19%85),z=-62+(i*13%79);
      if(Math.abs(x)<25&&z>-59&&z<14)continue;
      this.box(i%3?0x76aaba:0x98c3c5,x,-0.596,z,1.25+(i%4)*.48,.016,.10);
    }
    for(const [i,x,z] of [[0,-41,-50],[1,-33,-65],[2,-14,-70],[3,7,-72],[4,31,-71],[5,43,-57],[6,38,-29]]){
      const m=this.mesh(granite,i%2?0x759393:0x67868f,x,1.3,z,9+i%3*2,6+i%3*1.2,8);
      m.rotation.y=i*.62;
    }
    this.constructionY=undefined;
    for(const [i,x,z] of [[0,-22,-27],[1,22,-22],[2,-21.5,-38],[3,22,-36],[4,19,-53],[5,-21.9,-52]]){
      for(let k=0;k<6;k++){
        const ox=(k%3-1)*.47,oz=(k-2.5)*.74;
        const stone=this.mesh(granite,i%2?0x759594:0x8c9d9a,x+ox,.15,z+oz,.72,.64+(k%3)*.22,.91);
        stone.rotation.y=k*1.2;
      }
    }
    // Streetfront architecture silhouettes; the player's own home is still a cutaway.
    for(const [i,x] of [-19,-13,-6,3,9,16,21].entries()){
      const w=3.9+(i%2)*.6,h=3.2+(i%3)*.68,z=13.7;
      const colors=[0xdfa575,0xa3b6aa,0xd68f81,0xdebe91,0x93a8b9,0xbfa2aa,0xd7ad81];
      this.box(colors[i],x,h/2,z,w,h,2.55);
      this.box(0x596a78,x,h,z,w+.33,.21,2.79);
      for(const dx of [-1.15,0,1.15]){
        this.box(0x647889,x+dx,h-.85,z-1.30,.63,.74,.08);
        this.box(0xe5d6ab,x+dx,h-.85,z-1.35,.46,.56,.08);
        this.box(0x9b7a70,x+dx,.95,z-1.32,.59,1.46,.08);
      }
    }
    // Segmented bay railing, a dock and kayaks on the waterside.
    for(let i=0;i<10;i++) {
      const z=-11.2-i*1.13;
      this.post(0x536874,-20.22,z,.84,.086);
      if(i<9)this.box(0xc3a786,-20.22,.80,z-.565,.095,.11,1.13,true);
    }
    this.constructionY=0;
    this.box(0x916953,-25.78,-.12,-14,4.32,.30,2.68);
    for(let i=0;i<18;i++)this.box(0xcca27a,-27.82+i*.236,.045,-14,.213,.044,2.56);
    for(const x of [-27.42,-24.28])for(const z of [-15.18,-12.82])this.post(0x765c57,x,z,.62,.14);
    for(const [i,z] of [-16.5,-19.1].entries()){
      this.mesh(granite,i?0xc16c69:0xe5ab60,-26.0,-.26,z,.57,.31,1.35).rotation.y=i*.22;
      this.mesh(granite,0x58616b,-26.0,-.08,z,.26,.12,.53).rotation.y=i*.22;
    }
    this.constructionY=undefined;
    // A looping pocket park between the road and the courtyard, with a fountain.
    this.mesh(cylinder,0xbeb2a2,5.30,.12,-1.1,1.50,.24,1.50);
    this.mesh(cylinder,0x609daf,5.30,.26,-1.1,1.31,.08,1.31);
    this.mesh(cylinder,0xe5cba6,5.30,.46,-1.1,.36,.49,.36);
    this.mesh(cylinder,0x9fc2c2,5.30,.74,-1.1,.09,.38,.09);
    this.solid.push({x:5.30,z:-1.1,hx:1.32,hz:1.32});
    for(const [i,x,z] of [[0,3,.3],[1,7.3,.4],[2,8.5,-1.35],[3,4.3,2.4]])this.tree(x,z,i,.93);
    this.roadBench(3.2,-2.7);
    this.sign(5.5,1.00,1.08,'转角公园','河湾社区',0x537b75,1.7);
    this.constructionY=0;
    // Warm layers of shoreline behind the summit (outside the playable boundary).
    for(const [x,z,h] of [[-33,-73,10],[-19,-76,14],[-7,-78,11],[7,-79,16],[23,-73,10],[35,-65,12]]){
      this.mesh(granite,0x9a9eb4,x,h*.33,z,12,h,12).rotation.y=x*.19;
      this.mesh(granite,0x8fa8a8,x+3,h*.17,z+5,10,h*.56,8).rotation.y=.5;
    }
    this.constructionY=undefined;
  }

  private buildSunsetHouse():void {
    const {roof:r, landing:l, stair:s, roofY:y, risers}=SUNSET_HOUSE;
    const x=(r.x0+r.x1)/2,z=(r.z0+r.z1)/2,w=r.x1-r.x0,d=r.z1-r.z0;
    const base=groundY(x,z)-.1,h=y-base,stone=0x705e68,trim=0xe8b997,body=0xb57368,metal=0x594c5c;
    const bottom=groundY(-11.2,s.z1), stepRun=(s.z1-s.z0)/risers;
    this.constructionY=0;
    // Three stacked storeys, window reveals and continuous structural floor lines.
    this.box(body,x,base+h/2,z,w,h,d);
    for(let floor=0;floor<3;floor++){
      const level=base+floor*h/3;
      this.box(trim,x,level+.11,z,w+.12,.23,d+.14);
      for(const tx of [r.x0+1.11,x,r.x1-1.15]){
        const front=r.z1+.022;
        this.box(stone,tx,level+1.01,front,1.18,1.17,.08);
        const warm=(floor+Math.round(tx))%2===0?0xf0b578:0x84a1a9;
        this.box(warm,tx,level+1.04,front+.055,.96,.92,.047);
        this.box(trim,tx,level+1.04,front+.086,.071,.92,.04);
        this.box(trim,tx,level+.51,front+.126,1.34,.11,.31);
      }
      for(const tz of [-55.96,-53.59,-51.2]){
        this.box(stone,r.x1+.039,level+1.01,tz,.105,1.15,1.12);
        this.box(floor===2?0xf0ac78:0x7f9da9,r.x1+.103,level+1.03,tz,.046,.9,.91);
        this.box(trim,r.x1+.139,level+1.04,tz,.046,.92,.072);
      }
    }
    // Accessible exterior stairwell. The entry frames a real doorway and the
    // cutaway side keeps the character visible from the following camera.
    const cx=(s.x0+s.x1)/2, sw=s.x1-s.x0;
    const curb=0x8a6b71, courtyard=0xe0ba96;
    for(const dx of [-1.47,1.47]){
      this.box(curb,cx+dx,bottom+1.07,s.z1+.017,.21,2.19,.38,true);
      this.box(trim,cx+dx,bottom+1.12,s.z1+.183,.224,2.23,.105);
    }
    this.box(curb,cx,bottom+2.21,s.z1,3.25,.34,.47);
    this.sign(cx,bottom+2.29,s.z1+.247,'落日公寓','入口 · 上楼挑战',0x6a4a59,2.13);
    for(let n=0;n<risers;n++){
      const stepZ=s.z1-(n+.5)*stepRun,top=stairSurfaceY(stepZ);
      const slab=Math.max(.17,top-groundY(cx,stepZ)+.09);
      this.box(n===6||n===13?0xe2b18e:n%2?0xa88a85:0xbb9b90,cx,top-slab/2,stepZ,sw,slab,stepRun+.006);
      this.box(courtyard,cx,top+.012,stepZ+stepRun*.38,sw-.05,.027,.047);
    }
    this.box(stone,(l.x0+l.x1)/2,y-.14,(l.z0+l.z1)/2,l.x1-l.x0,.27,l.z1-l.z0);
    for(const lx of [l.x0+.19,l.x1-.28]){
      this.box(stone,lx,(base+y)/2,l.z0+.18,.24,y-base,.24);
      this.box(trim,lx,base+.20,l.z0+.18,.44,.41,.44);
    }
    // West stair railing follows the angle of the risers; landing opens only
    // towards the rooftop doorway, while the remaining sides are protected.
    for(const rx of [s.x0-.015,s.x1+.015]){
      for(let n=0;n<=risers;n+=3){
        const rz=s.z1-n*stepRun;
        this.box(metal,rx,walkSurfaceY(cx,rz)+.37,rz,.075,.77,.075);
      }
      for(const [from,to] of [[0,6],[6,7],[7,13],[13,14],[14,risers]]){
        const a=s.z1-from*stepRun,b=s.z1-to*stepRun;
        const h0=stairSurfaceY(a),h1=stairSurfaceY(b);
        this.box(trim,rx,(h0+h1)/2+.77,(a+b)/2,.11,.10,Math.hypot(h1-h0,a-b)+.04).rotation.x=Math.atan2(h1-h0,a-b);
      }
    }
    this.sign(s.x1+.17,stairSurfaceY(s.z1-6.5*stepRun)+1.06,s.z1-6.5*stepRun,'2F','继续往上',0x795368,0.79);
    this.sign(s.x1+.17,stairSurfaceY(s.z1-13.5*stepRun)+1.06,s.z1-13.5*stepRun,'3F','天台在右前方',0x795368,0.79);
    this.box(metal,(l.x0+l.x1)/2,y+.31,l.z0,l.x1-l.x0,.62,.12);
    this.box(metal,l.x0,y+.31,(l.z0+l.z1)/2,.12,.62,l.z1-l.z0);
    this.box(metal,(s.x1+l.x1)/2,y+.31,l.z1,l.x1-s.x1,.62,.12);

    this.box(0xeac3a2,x,y-.065,z,w+.09,.13,d+.10);
    this.box(0xc68e80,-6.12,y+.025,-53.20,4.06,.06,3.84);
    for(let n=0;n<10;n++)this.box(0xc29383,x,y+.016,r.z0+(.5+n*.70),w-.22,.028,.021);
    for(const [px,pz,pw,pd] of [
      [x,r.z0,w,.16],[x,r.z1,w,.16],[r.x1,z,.16,d],
      [r.x0,(r.z0+l.z0)/2,.16,l.z0-r.z0],[r.x0,(l.z1+r.z1)/2,.16,r.z1-l.z1],
    ]) {
      this.box(stone,px,y+.23,pz,pw,.46,pd);
      this.box(trim,px,y+.47,pz,pw+.07,.11,pd+.07);
    }
    for(const dx of [-1.58,1.58]){
      this.box(metal,-6.1+dx,y+1.14,-55.89,.16,2.28,.14);
      this.mesh(granite,0xffca85,-6.1+dx,y+2.29,-55.89,.16,.16,.17);
    }
    this.box(trim,-6.1,y+2.15,-55.89,3.33,.14,.19);
    this.sign(-6.1,y+1.81,-55.76,'落日天台','21 · 成为自己',0x795368,2.57);
    // Recognizable rooftop utilities leave the fight circle and paths clear.
    this.box(0x806f80,-3.33,y+.34,-56.61,1.2,.68,.86);
    this.box(0xad929e,-3.33,y+.70,-56.61,1.23,.11,.91);
    for(let k=0;k<5;k++)this.box(0x5d5364,-3.70+k*.185,y+.36,-56.16,.071,.46,.027);
    this.box(0x7a6468,-3.01,y+.82,-56.92,.084,1.61,.092);
    this.box(0x7a6468,-3.01,y+1.50,-56.92,.75,.062,.08);
    this.constructionY=undefined;
  }

  private roadBench(x:number,z:number):void {
    for(const x2 of [x-.65,x+.65])this.box(0x6c777a,x2,0.23,z,0.16,0.45,0.48);
    for(let k=0;k<3;k++)this.box(0xc38f68,x,0.43,z-.23+k*0.17,1.73,0.11,0.14);
    for(let k=0;k<2;k++)this.box(0xc38f68,x,0.67+k*.15,z-.31,1.73,.11,.11);
  }

  private buildHome():void {
    const wood=0xd1a47e, brick=0xa46c63, trim=0xf2d3a4, plaster=0xddb99d;
    // Open courtyard and threshold; the building has no ceiling so rooms can be read at a glance.
    this.floor(0x9e9c88,-10.8,2.83,8.8,4.31,0.065);
    this.floor(0xbfb49b,-10.8,3.2,4.9,3.68,0.074);
    this.floor(0xb89b7f,-8.75,-5.9,13.12,14.0,0.10);
    this.floor(0xd8b287,-8.75,-2.1,12.82,6.35,0.107);
    this.floor(0xbc97ab,-5.35,-9.03,6.55,7.34,0.108);
    this.floor(0xceb596,-11.75,-9.03,6.5,7.34,0.109);
    for(let z=-11.9;z<=0.71;z+=0.48) this.box(0x9d806e,-8.7,0.111,z,12.3,0.012,0.022);
    // Southern doorstep and continuous walls with explicit gaps.
    this.wall(brick,-13.8,1.05,2.75,0.25,1.42);
    this.wall(brick,-5.96,1.05,7.54,0.25,1.42);
    this.wall(plaster,-15.1,-5.88,0.25,13.98,1.78);
    this.wall(plaster,-8.64,-12.87,13.16,0.26,2.02);
    this.wall(brick,-2.15,-4.09,0.26,7.7,1.62);
    this.wall(brick,-2.15,-11.62,0.26,2.5,1.72);
    // Hallway turns through the wall into the bedroom. The eastern exit is a real opening.
    this.wall(plaster,-11.98,-5.23,6.10,0.22,1.28);
    this.wall(plaster,-4.10,-5.23,3.76,0.22,1.28);
    for(const x of [-12.44,-9.56])this.box(trim,x,1.18,1.05,0.16,2.35,0.35);
    this.box(wood,-11,2.27,1.08,3.04,0.23,0.40);
    this.floor(0x4b827e,-11,1.4,2.31,0.82,0.115);
    for(const x of [-8.99,-5.96])this.box(0xf2ddbb,x,0.90,-5.23,0.15,1.8,0.32);
    for(const z of [-10.37,-7.54])this.box(0xf2ddbb,-2.15,0.9,z,0.36,1.8,0.14);

    // Sofa and coffee table to the left; waking up occurs at the bed to the right.
    this.box(0x688b84,-13.78,0.41,-1.42,1.13,0.76,2.27,true);
    this.box(0x457869,-14.24,0.98,-1.42,0.38,0.77,2.36);
    for(const z of [-2.31,-0.57])this.box(0x5c9a88,-13.73,0.78,z,0.96,0.39,0.28);
    this.floor(0xd48b71,-12.52,-1.48,1.7,2.85,0.122);
    this.box(0xbb8458,-12.20,0.43,-1.25,0.87,0.45,1.39,true);
    this.box(0xeeeeab,-12.2,0.68,-1.38,0.24,0.055,0.19);
    this.box(0x655f5e,-4.62,0.63,-2.3,1.79,1.17,0.63,true);
    this.box(0x354665,-4.62,1.56,-2.34,1.56,0.74,0.13);
    this.box(0x77a8b0,-4.62,1.56,-2.25,1.42,0.62,0.043);
    this.box(0xc3a17d,-12.33,0.75,-11.08,3.72,1.36,1.42,true);
    for (let i=0;i<6;i++){
      this.box([0xb87950,0x6caabb,0xe3ba7e][i%3],-13.77+i*0.52,1.35,-10.74,0.31,0.35+i%2*0.10,0.50);
    }

    this.floor(0x9a688b,-5.56,-8.37,3.76,3.43,0.125);
    this.box(0x6c4859,-4.61,0.41,-11.40,3.35,0.64,2.28,true);
    this.box(0xf6dde2,-4.61,0.83,-11.37,3.24,0.28,2.12);
    this.box(0xa291ca,-4.61,1.01,-10.70,3.22,0.21,0.98);
    for(let i=0;i<8;i++)this.box(0xcbb4dd,-5.99+i*0.38,1.125,-10.51,0.07,0.025,0.62);
    for(const x of [-5.45,-3.77])this.mesh(granite,0xf3c7d8,x,1.05,-11.93,0.62,0.20,0.36);
    this.box(0x8e596a,-4.60,0.97,-12.43,3.48,1.75,0.29);
    this.box(0xaa796f,-7.02,0.51,-11.94,1.04,0.90,0.79,true);
    this.streetLamp(-7.02,-12.07);
    for(const x of [-13.62,-8.5]){
      this.mesh(cylinder,0xb37762,x,0.30,2.35,0.34,0.60,0.34);
      this.mesh(granite,0x709969,x,0.80,2.34,0.52,0.62,0.52);
    }
    this.sign(-11,2.56,1.24,'我家','01 · 门外',0xa0584f,1.9);
    this.sign(-4.58,2.28,-12.48,'卧室','02 · 床边',0x764e75,2.12);
  }

  private buildSite(g:GatePoint):void {
    const {x,z,index:i}=g;
    const color=CAMPAIGN[i].color, dark=[0x667981,0x755d82,0x64808d,0x547c72,0x827080][g.row];
    const title=g.place.split(' · ').slice(-1)[0];
    const back=z-1.92;
    switch(i){
      case 2: { // Courtyard clock tower and planted stone ring
        this.mesh(cylinder,0xb7a985,x,0.029,z,2.30,0.06,2.30);
        for(const dx of [-0.69,0.69])this.box(0xb47954,x+dx,1.57,back,0.49,3.14,0.8,true);
        this.box(0xcf9d68,x,2.87,back,1.73,1.24,0.85);
        this.mesh(pine,0x648082,x,3.92,back,1.20,1.04,0.83).rotation.y=Math.PI/4;
        this.mesh(cylinder,CREAM,x,2.91,back+0.46,0.48,0.07,0.48).rotation.x=Math.PI/2;
        this.box(0x4d5364,x+0.04,3.04,back+0.51,0.07,0.31,0.045).rotation.z=-0.21;
        this.box(0x4d5364,x+0.12,2.86,back+0.51,0.28,0.055,0.045).rotation.z=-0.24;
        break;
      }
      case 3: { // camera truss and outdoor filming screen
        this.floor(0x988eb4,x,z-0.4,4.75,3.13,0.07);
        this.box(INK,x,1.82,back,3.36,2.31,0.22,true);
        this.box(0x7f6099,x,1.88,back+0.13,3.04,1.96,0.04);
        for(const side of [-1,1]){
          this.post(INK,x+side*1.79,back+0.54,1.9);
          this.mesh(granite,color,x+side*1.79,2.03,back+0.54,0.23,0.25,0.27);
        }
        break;
      }
      case 4: { // Desks in the exam courtyard facing a slate board
        this.floor(0xc5c298,x,z-0.35,5.2,3.95,0.068);
        this.box(0x476c66,x,1.64,back-0.40,3.7,1.54,0.22,true);
        for(const dx of [-1.85,1.85])this.box(0xb78462,x+dx,0.67,z-0.45,0.67,0.42,0.50,true);
        break;
      }
      case 5: { // Striped boba market cart
        this.box(0x8d547f,x,0.67,back,2.76,1.32,1.36,true);
        for(const side of [-1,1])this.post(dark,x+side*1.28,back+0.55,2.21);
        for(let j=0;j<7;j++)this.box(j%2?0xf3c4a8:0xd48ab5,x-1.36+j*0.45,2.15,back-0.05,0.45,0.18,1.76);
        for(let j=0;j<4;j++)this.mesh(cylinder,0xcda2ba,x-0.93+j*0.57,1.52,back+0.17,0.14,0.29,0.14);
        break;
      }
      case 6:
      case 10: { // Workbench, sorting shelves and packages
        this.box(dark,x,1.38,back-0.25,3.44,2.62,0.75,true);
        for(let j=0;j<3;j++){
          this.box(0xd1a489,x,0.37+j*0.79,back+0.19,3.50,0.11,0.43);
          for (let n=0;n<4;n++) this.box(i===6?0xeadccf:0xc58d60,x-1.23+n*0.77,0.55+j*0.79,back+0.24,0.62,0.30,0.33);
        }
        break;
      }
      case 7:
      case 17: { // Outdoor stage vs. screening room
        this.floor(i===7?0xa76f7a:0x857d98,x,z-0.56,4.1,3.05,0.09);
        this.box(i===7?0x7f4467:0x584d73,x,1.69,back-0.21,4.18,2.86,0.31,true);
        this.box(i===7?0xe5ac90:0xbdb5cc,x,1.78,back,2.66,1.71,0.08);
        for(const dx of [-1.75,1.75])this.box(0x8e4e70,x+dx,1.65,back+0.18,0.55,2.67,0.22);
        break;
      }
      case 8: { // Subway roof and rails
        this.floor(0x8fa6b7,x,z-0.28,4.73,3.12,0.064);
        this.box(color,x,2.55,back,4.38,0.28,2.0);
        for(const dx of [-1.8,1.8])this.post(dark,x+dx,back+0.73,2.49,0.12);
        for(const dz of [-0.34,0.34])this.box(0x516379,x,0.098,back+dz,4.0,0.06,0.08);
        break;
      }
      case 11: { // Rain stairway, clearly a stair instead of a gate
        for(let j=0;j<6;j++)this.box(0x839eaa,x,0.11+j*0.078,back+0.55-j*0.36,3.0,0.22+j*0.155,0.43,true);
        for(const dx of [-1.63,1.63])this.post(dark,x+dx,back+0.33,1.08);
        break;
      }
      case 14:
      case 18: { // Vending machine and the closed elevator
        const isVending=i===14;
        this.box(isVending?0x559a87:0x737d99,x,1.27,back,isVending?1.93:2.87,2.53,0.96,true);
        this.box(isVending?0xc6e2c4:0xc5c6d2,x,1.37,back+0.50,isVending?1.56:2.12,1.89,0.07);
        if(isVending)for(let k=0;k<6;k++)this.box(k%2?CREAM:color,x+(k%3-1)*0.46,1.14+Math.floor(k/3)*0.5,back+0.56,0.23,0.35,0.07);
        else this.box(INK,x,1.33,back+0.55,0.075,2.0,0.04);
        break;
      }
      case 15: { // Wooden bowling runway and pins
        this.floor(0xc89970,x,z-0.65,3.75,4.09,0.078);
        for(const dx of [-1.81,1.81])this.box(dark,x+dx,0.13,z-0.72,0.12,0.18,3.88);
        for(let j=0;j<5;j++){
          const dx=(j%3-1)*0.62;
          this.mesh(cylinder,0xf0dfc1,x+dx,0.38,back+(j<3?-0.1:0.60),0.15,0.68,0.15);
        }
        break;
      }
      case 19: { // Calendar-lined open passage
        this.floor(0xb69eab,x,z-0.52,4.17,3.51,0.078);
        for(let n=0;n<4;n++){
          const dx=-1.4+n*0.92;
          this.box(dark,x+dx,1.1,back,0.71,2.19,0.17,true);
          this.box(n===2?0xf5dcc3:0xeab2bc,x+dx,1.46,back+0.12,0.56,0.69,0.036);
        }
        break;
      }
      default: { // checkout, clinic, office, archive: different furnishings in roofless rooms
        this.floor([0xc1a1ae,0xa2c6ba,0xe1baa5,0xb3b7c7][[9,12,13,16].indexOf(i)]??STONE,x,z-0.60,4.35,3.57,0.074);
        this.wall(dark,x,back-0.52,4.08,0.20,1.93);
        this.box(color,x+(i%3-1)*0.62,0.73,back,2.22,1.36,0.52,true);
        if(i===12){
          this.box(0xf1eed4,x,1.61,back+0.19,0.19,0.64,0.06);
          this.box(0xf1eed4,x,1.61,back+0.19,0.64,0.19,0.06);
        } else if(i===16){
          for(let j=0;j<6;j++)this.box(j%2?0xb48cb0:0xe6bd8c,x-1.4+j*.54,1.49,back+0.12,0.30,0.51,0.24);
        } else for(let j=0;j<3;j++)this.box(0xe6cab4,x-.76+j*.75,1.48,back+0.13,0.40,0.25,0.24);
      }
    }
    this.sign(x,i===2?3.48:2.66,back+0.64,title,`${String(i+1).padStart(2,'0')} · ${DISTRICTS[g.row].label}`,dark,1.98);
  }

  private sign(x:number,y:number,z:number,text:string,sub:string,ink:number,width:number):void {
    const board=document.createElement('canvas');board.width=320;board.height=112;
    const ctx=board.getContext('2d')!;
    ctx.fillStyle='#'+ink.toString(16).padStart(6,'0');ctx.fillRect(0,0,320,112);
    ctx.strokeStyle='#ffdfae';ctx.lineWidth=3;ctx.strokeRect(6,6,308,100);
    ctx.fillStyle='#fff2d2';ctx.textAlign='center';ctx.font='800 36px "Noto Sans CJK SC","Microsoft YaHei",sans-serif';
    ctx.fillText(text,160,49,275);
    ctx.font='700 23px "Noto Sans CJK SC","Microsoft YaHei",sans-serif';
    ctx.fillText(sub,160,86,275);
    const texture=new T.CanvasTexture(board);texture.colorSpace=T.SRGBColorSpace;
    const plaque=new T.Mesh(plane,new T.MeshBasicMaterial({map:texture,toneMapped:false}));
    plaque.position.set(x,y+(this.constructionY??groundY(x,z)),z);plaque.scale.set(width,width*0.36,1);this.scene.add(plaque);
  }

  private encounter(g:GatePoint){
    const halo=new T.MeshBasicMaterial({transparent:true,opacity:0.44,depthWrite:false,side:T.DoubleSide});
    const light=new T.MeshBasicMaterial({toneMapped:false});
    const shadow=new T.Mesh(new T.CircleGeometry(0.81,20),new T.MeshBasicMaterial({color:0x2c2e43,transparent:true,opacity:.18,depthWrite:false}));
    const y=walkSurfaceY(g.x,g.z);
    const tilt=Math.atan2(walkSurfaceY(g.x,g.z+.05)-walkSurfaceY(g.x,g.z-.05),.10);
    shadow.rotation.x=-Math.PI/2-tilt;shadow.position.set(g.x,y+0.152,g.z);this.scene.add(shadow);
    const ring=new T.Mesh(new T.RingGeometry(0.81,0.91,28),halo);
    ring.rotation.x=-Math.PI/2-tilt;ring.position.set(g.x,y+0.158,g.z);this.scene.add(ring);
    const beacon=new T.Mesh(new T.OctahedronGeometry(0.20),light);
    beacon.position.set(g.x,y+2.90,g.z);this.scene.add(beacon);
    const sign=new T.Mesh(granite,light);sign.scale.set(0.10,0.10,0.10);sign.position.set(g.x,walkSurfaceY(g.x,g.z+.97)+0.19,g.z+0.97);this.scene.add(sign);
    return {halo,light,beacon,sign};
  }
}
