import * as T from 'three';
import type { sculptor } from './BoxerModel';
import { mold } from './softMesh';

type P = readonly [number, number, number];
type Strand = readonly [number, number, number, number, number];

/** Closed, rounded hair lock swept along a curve. Flattened profile lets the
 * locks overlap like hair rather than read as separate spikes or tubes. */
function lock(points: readonly Strand[]): T.BufferGeometry {
  const curve = new T.CatmullRomCurve3(points.map(([x,y,z])=>new T.Vector3(x,y,z)));
  const count = 24, radial = 12;
  const pos:number[] = [], normals:number[] = [], triangle:number[] = [];
  const outward = new T.Vector3(0,0,1);
  for(let j=0;j<=count;j++){
    const t=j/count, center=curve.getPointAt(t), tangent=curve.getTangentAt(t);
    const side=new T.Vector3().crossVectors(tangent,outward).normalize();
    const depth=new T.Vector3().crossVectors(side,tangent).normalize();
    const k=t*(points.length-1), i=Math.min(points.length-2,Math.floor(k)), q=k-i;
    const w=T.MathUtils.lerp(points[i][3],points[i+1][3],q);
    const d=T.MathUtils.lerp(points[i][4],points[i+1][4],q);
    for(let m=0;m<radial;m++){
      const a=m/radial*Math.PI*2, c=Math.cos(a), s=Math.sin(a);
      const v=center.clone().addScaledVector(side,c*w).addScaledVector(depth,s*d);
      pos.push(v.x,v.y,v.z);
      const n=side.clone().multiplyScalar(c/w).addScaledVector(depth,s/d).normalize();
      normals.push(n.x,n.y,n.z);
      if(j===count) continue;
      const ia=j*radial+m,ib=j*radial+(m+1)%radial;
      triangle.push(ia,ia+radial,ib,ib,ia+radial,ib+radial);
    }
  }
  for(let i=1;i<radial-1;i++) triangle.push(0,i,i+1,count*radial,count*radial+i+1,count*radial+i);
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  g.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
  g.setIndex(triangle);
  return g;
}

export function sculptReferenceBoy(kit: ReturnType<typeof sculptor>, head:T.Object3D, body:T.Object3D) {
  const hair=new T.Group();
  hair.name='reference-boy-hair';
  const hoodie=new T.Group();
  hoodie.name='reference-boy-hoodie';
  const embroidery=new T.Group();
  embroidery.name='reference-boy-teddy';
  hoodie.add(embroidery); head.add(hair); body.add(hoodie);
  const umber=0x593628, dark=0x452820, lockMid=0x653e2d, lockLight=0x704533;
  kit.part(hair,mold([
    [-.19,.395,.299,-.086],[-.08,.490,.357,-.065],
    [.08,.546,.395,-.025],[.25,.547,.425,-.025],
    [.367,.475,.388,.009],[.468,.362,.302,.023],
    [.538,.215,.195,.039],[.571,.002,.002,.043]
  ],{roundness:.78,sculpt(p,a,h){
    const front=Math.max(0,Math.cos(a));
    // Raise the frontal hairline; retain full-length temple and nape coverage.
    p.y+=Math.pow(front,2.5)*Math.pow(1-h,1.83)*.465;
    p.x*=1+.017*Math.sin(a*7-h*6);
    const back=Math.max(0,-Math.cos(a));
    p.y+=(1-h)**3*back*(.027*Math.sin(a*10)+.019*Math.sin(a*15));
  }}),umber,0,0,0);
  const add=(color:number, points:readonly Strand[])=>kit.part(hair,lock(points),color,0,0,0);
  // Main crown lifts into a small soft cowlick, plus three wide broken bangs.
  add(lockLight, [[.22,.49,.126,.13,.065],[.09,.563,.151,.125,.075],[-.18,.572,.182,.115,.064],[-.342,.557,.213,.068,.037],[-.415,.634,.226,.007,.005]]);
  add(lockMid, [[.13,.52,.233,.100,.051],[-.045,.455,.339,.123,.076],[-.206,.383,.412,.108,.053],[-.272,.273,.424,.061,.031],[-.213,.251,.426,.006,.005]]);
  add(umber, [[.089,.516,.254,.075,.044],[-.093,.448,.345,.113,.063],[-.263,.371,.415,.105,.051],[-.377,.270,.403,.056,.026],[-.463,.222,.336,.007,.005]]);
  add(lockMid, [[.143,.51,.243,.09,.054],[.262,.438,.334,.117,.068],[.351,.334,.386,.103,.052],[.441,.268,.339,.063,.029],[.502,.286,.299,.006,.005]]);
  add(dark, [[-.186,.457,.107,.084,.053],[-.343,.414,.206,.113,.069],[-.492,.285,.204,.080,.049],[-.524,.137,.172,.044,.026],[-.496,.091,.168,.006,.005]]);
  add(umber, [[.238,.467,.101,.09,.058],[.403,.398,.179,.110,.072],[.504,.27,.151,.078,.056],[.534,.130,.162,.050,.029],[.492,.095,.185,.006,.005]]);
  add(lockMid, [[-.193,.500,.102,.094,.052],[-.315,.451,.180,.103,.061],[-.443,.422,.217,.081,.045],[-.536,.448,.168,.047,.031],[-.559,.470,.137,.005,.004]]);
  add(lockLight, [[.189,.491,.119,.063,.036],[.295,.558,.080,.062,.044],[.313,.625,.065,.041,.026],[.272,.664,.052,.006,.004]]);
  add(umber, [[.218,.485,.090,.059,.034],[.321,.534,.023,.068,.045],[.424,.551,-.047,.041,.032],[.481,.525,-.103,.006,.004]]);
  for(const c of [umber,dark,lockMid,lockLight]){
    kit.material(c).roughness=.83;
  }

  const cloth=0xffeccf, inside=0xcb9e77, rim=0xfff3da, seam=0xe0bc92, cord=0xfff5df;
  // Hood is three-dimensional at the back even when seen from the walk map.
  kit.oval(hoodie,cloth,0,1.51,-.206,.420,.250,.233);
  kit.oval(hoodie,inside,0,1.615,-.212,.352,.155,.185);
  const cowl:P[]=[[0,1.383,.323],[-.188,1.446,.255],[-.343,1.525,.105],[-.421,1.593,-.103],[-.325,1.681,-.259],
    [0,1.735,-.344],[.325,1.681,-.259],[.421,1.593,-.103],[.343,1.525,.105],[.188,1.446,.255]];
  const neckline=new T.CatmullRomCurve3(cowl.map(([x,y,z])=>new T.Vector3(x,y,z)),true);
  kit.part(hoodie,new T.TubeGeometry(neckline,56,.052,10,true),rim,0,0,0);
  kit.piping(hoodie,seam,[[-.332,1.498,.132],[-.208,1.429,.256],[0,1.354,.330],[.208,1.429,.256],[.332,1.498,.132]],.012);

  // Shallow raised embroidery, no image decal. Bear expression stays readable
  // against the cream front when the character moves and the mesh is shadowed.
  const fur=0xd9a464, ear=0xb98052, snout=0xf6cc8c, cocoa=0x744535;
  for(const sign of [-1,1]){
    kit.oval(embroidery,fur, sign*.150,1.299,.353,.063,.065,.026).rotation.y=sign*.18;
    kit.oval(embroidery,ear, sign*.150,1.302,.369,.032,.035,.014);
  }
  kit.oval(embroidery,fur,0,1.222,.404,.190,.116,.042);
  kit.oval(embroidery,snout,0,1.189,.444,.070,.052,.013);
  for(const sign of [-1,1]){
    kit.oval(embroidery,cocoa,sign*.071,1.250,.434,.014,.018,.008);
    kit.piping(embroidery,cocoa,[[0,1.192,.459],[sign*.012,1.183,.459],[sign*.023,1.190,.457]],.0045);
  }
  kit.oval(embroidery,cocoa,0,1.211,.456,.023,.012,.005);
  kit.piping(embroidery,cocoa,[[0,1.207,.460],[0,1.191,.460]],.004);
  for(const sign of [-1,1]){
    const x=sign*.132;
    kit.oval(hoodie,seam,x,1.414,.300,.021,.022,.015);
    kit.piping(hoodie,cord,[[x,1.414,.309],[x+sign*.020,1.365,.347],[x+sign*.036,1.316,.390],
      [x+sign*.055,1.268,.411]],.012);
    kit.oval(hoodie,rim,x+sign*.055,1.263,.412,.014,.029,.013);
  }
  // Kangaroo pocket follows belly and its side openings, instead of a flat patch.
  kit.piping(hoodie,seam,[[-.249,.974,.401],[-.172,.991,.425],[0,.993,.450],[.172,.991,.425],[.249,.974,.401]],.009);
  for(const sign of [-1,1]){
    kit.piping(hoodie,seam,[[sign*.235,.974,.406],[sign*.246,.924,.402],[sign*.281,.866,.353],[sign*.301,.831,.323]],.011);
    kit.piping(hoodie,rim,[[sign*.253,.953,.409],[sign*.268,.906,.385],[sign*.293,.857,.340]],.007);
  }
  kit.piping(hoodie,seam,[[-.330,.813,.275],[-.279,.802,.318],[-.151,.793,.354],[0,.790,.366],
    [.151,.793,.354],[.279,.802,.318],[.330,.813,.275]],.011);
  for(const c of [cloth,inside,rim,seam,cord,fur,ear,snout]){
    kit.material(c).roughness=.88;
  }

  return {show(visible:boolean,_phase?:number,_look?:string){hair.visible=hoodie.visible=visible;}};
}
