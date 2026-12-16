import * as T from 'three';

const rings=19, sides=16;
const ringVertices=rings*sides;
const half=(rings-1)/2;
const wedge=Array.from({length:sides},(_,i)=>[Math.cos(i*2*Math.PI/sides),Math.sin(i*2*Math.PI/sides)]);
export type LimbProfile=readonly number[];
/** Continuous deformable clothing/skin over the old pose targets. Nothing
 * here changes sensor recognition, animation timing, or combat sockets. */
export class SmoothLimb {
  readonly mesh: T.Mesh<T.BufferGeometry,T.Material[]>;
  private readonly geo=new T.BufferGeometry();
  private readonly pos=new T.BufferAttribute(new Float32Array(ringVertices*3),3);
  private readonly norm=new T.BufferAttribute(new Float32Array(ringVertices*3),3);
  private readonly first=new T.Vector3();
  private readonly second=new T.Vector3();
  private readonly bow=new T.Vector3();
  private readonly p0=new T.Vector3();
  private readonly p1=new T.Vector3();
  private readonly p2=new T.Vector3();
  private readonly p3=new T.Vector3();
  private readonly point=new T.Vector3();
  private readonly tangent=new T.Vector3();
  private readonly u=new T.Vector3();
  private readonly v=new T.Vector3();
  private readonly prevU=new T.Vector3();
  private readonly rad=new T.Vector3();
  private readonly z=new T.Vector3(0,0,1);
  private readonly x=new T.Vector3(1,0,0);
  private isBare?:boolean;

  constructor(parent:T.Object3D,name:string,cover:T.Material,
    skin:T.Material, private readonly split:number) {
    const idx:number[]=[];
    for(let i=0;i<rings-1;i++)for(let j=0;j<sides;j++){
      const ia=i*sides+j, ib=i*sides+(j+1)%sides;
      idx.push(ia,ib,ia+sides,ib,ib+sides,ia+sides);
    }
    this.pos.setUsage(T.DynamicDrawUsage); this.norm.setUsage(T.DynamicDrawUsage);
    this.geo.setAttribute('position',this.pos); this.geo.setAttribute('normal',this.norm); this.geo.setIndex(idx);
    this.mesh=new T.Mesh(this.geo,[cover,skin]);this.mesh.frustumCulled=false;this.mesh.name=name;
    parent.add(this.mesh);
  }
  fit(a:T.Vector3,b:T.Vector3,c:T.Vector3,shape:LimbProfile,bare:boolean,depth=.94){
    if(this.isBare!==bare){
      this.isBare=bare;
      this.geo.clearGroups();
      const split=bare?this.split:rings-1;
      this.geo.addGroup(0,split*sides*6,0);
      if(split<rings-1)this.geo.addGroup(split*sides*6,(rings-1-split)*sides*6,1);
    }
    this.first.subVectors(b,a);
    this.second.subVectors(c,b);
    const bendLength=.29*Math.min(this.first.length(),this.second.length());
    this.bow.copy(this.first).normalize().add(this.p1.copy(this.second).normalize()).normalize();
    if(this.bow.lengthSq()<.01)this.bow.copy(this.first).normalize();
    this.bow.multiplyScalar(bendLength);
    for(let row=0;row<rings;row++){
      const part=row<=half, t=part?row/half:(row-half)/half, k=1-t;
      if(part){
        this.p0.copy(a); this.p1.copy(a).addScaledVector(this.first,.41);
        this.p2.copy(b).sub(this.bow);this.p3.copy(b);
      }else{
        this.p0.copy(b);this.p1.copy(b).add(this.bow);
        this.p2.copy(c).addScaledVector(this.second,-.38);this.p3.copy(c);
      }
      this.point.copy(this.p0).multiplyScalar(k*k*k).addScaledVector(this.p1,3*k*k*t)
        .addScaledVector(this.p2,3*k*t*t).addScaledVector(this.p3,t*t*t);
      this.tangent.subVectors(this.p1,this.p0).multiplyScalar(k*k)
        .addScaledVector(this.rad.subVectors(this.p2,this.p1),2*k*t)
        .addScaledVector(this.rad.subVectors(this.p3,this.p2),t*t).normalize();
      if(this.tangent.lengthSq()<.001)this.tangent.set(0,1,0);
      if(row===0)this.u.crossVectors(this.tangent,Math.abs(this.tangent.z)>.91?this.x:this.z);
      else this.u.copy(this.prevU).addScaledVector(this.tangent,-this.prevU.dot(this.tangent));
      if(this.u.lengthSq()<.001)this.u.crossVectors(this.tangent,Math.abs(this.tangent.z)>.91?this.x:this.z);
      this.u.normalize(); this.prevU.copy(this.u);
      this.v.crossVectors(this.tangent,this.u).normalize();
      const ri=(row/(rings-1))*(shape.length-1), low=Math.min(shape.length-2,Math.floor(ri));
      const radius=T.MathUtils.lerp(shape[low],shape[low+1],ri-low);
      for(let j=0;j<sides;j++){
        const [cos,sin]=wedge[j],idx=row*sides+j;
        this.rad.copy(this.u).multiplyScalar(cos).addScaledVector(this.v,sin*depth);
        this.pos.setXYZ(idx,this.point.x+this.rad.x*radius,this.point.y+this.rad.y*radius,this.point.z+this.rad.z*radius);
        this.rad.copy(this.u).multiplyScalar(cos).addScaledVector(this.v,sin/depth).normalize();
        this.norm.setXYZ(idx,this.rad.x,this.rad.y,this.rad.z);
      }
    }
    this.pos.needsUpdate=true; this.norm.needsUpdate=true;
  }
}
