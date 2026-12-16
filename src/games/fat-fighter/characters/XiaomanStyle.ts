import * as THREE from 'three';
import type { OutfitColors, sculptor } from './BoxerModel';
import { mold } from './softMesh';

type Look = 'original' | 'cool' | 'bright';
type Kit = ReturnType<typeof sculptor>;
type Point = readonly [number, number, number];
type LockPoint = readonly [number, number, number, number, number];
const CREAM=0xffe9dd, PEARL=0xfff3e8, ROSE=0xe589a0, DARK_ROSE=0xc96e85;
const CORAL=0xe87f7e, HAIR=0xeb9187, PEACH=0xf2aa98, LIGHT=0xf9bda7;

/** Reference pastels remain in every look; progress changes the fit. */
export function xiaomanOutfit(phase: number, _look: Look): OutfitColors {
  const t = THREE.MathUtils.clamp(phase / 13, 0, 1);
  const start = { top: 0xefb1bf, pants: 0xf6c1cb, trim: 0xffeadd, cuff: 0xd7859c, glove: 0xf0a4b1 };
  const target = { top: 0xf4b7c2, pants: 0xf8c7d1, trim: 0xffeadd, cuff: 0xda88a1, glove: 0xf3a6b4 };
  const result: OutfitColors = {};
  for (const key of ['top','pants','trim','cuff','glove'] as const) {
    result[key] = new THREE.Color(start[key]).lerp(new THREE.Color(target[key]), t).getHex();
  }
  return result;
}

/** A tapered ribbon-shaped solid hair lock. Its section follows the curve,
 * so it retains volume and a clean curl silhouette from the side. */
function hairLock(kit: Kit, parent: THREE.Object3D, color: number, points: readonly LockPoint[]) {
  const p = new THREE.CatmullRomCurve3(points.map(([x,y,z])=>new THREE.Vector3(x,y,z)));
  const r = new THREE.CatmullRomCurve3(points.map(([, , ,rx,rz],i)=>new THREE.Vector3(rx,rz,i)));
  const vertices: number[] = [], indices: number[] = [];
  const rings=30, sides=16;
  const front=new THREE.Vector3(0,0,1), fallback=new THREE.Vector3(0,1,0);
  for(let j=0;j<=rings;j++){
    const t=j/rings, c=p.getPoint(t), v=p.getTangent(t).normalize(), size=r.getPoint(t);
    const e=new THREE.Vector3().crossVectors(v,front);
    if(e.lengthSq()<.0001)e.crossVectors(v,fallback);
    e.normalize();
    const f=new THREE.Vector3().crossVectors(e,v);
    for(let i=0;i<sides;i++){
      const a=i*Math.PI*2/sides;
      const q=c.clone().addScaledVector(e,Math.cos(a)*Math.max(.001,size.x))
        .addScaledVector(f,Math.sin(a)*Math.max(.001,size.y));
      vertices.push(q.x,q.y,q.z);
      if(j!==rings){
        const k=j*sides+i, n=j*sides+(i+1)%sides;
        indices.push(k,k+sides,n,n,k+sides,n+sides);
      }
    }
  }
  const mesh=new THREE.BufferGeometry();
  mesh.setAttribute('position', new THREE.Float32BufferAttribute(vertices,3));
  mesh.setIndex(indices); mesh.computeVertexNormals();
  return kit.part(parent,mesh,color,0,0,0);
}

function bow(kit: Kit, parent: THREE.Object3D, x: number, y: number, z: number, scale: number, tilt: number, tails: boolean) {
  const group=new THREE.Group();
  group.position.set(x,y,z); group.rotation.z=tilt; group.scale.setScalar(scale);
  parent.add(group);
  for(const side of [-1,1]){
    const wing=new THREE.Shape();
    wing.moveTo(0,0);
    wing.bezierCurveTo(side*.062,.040,side*.128,.116,side*.166,.108);
    wing.quadraticCurveTo(side*.205,.068,side*.190,-.066);
    wing.quadraticCurveTo(side*.155,-.105,0,-.018);
    wing.closePath();
    kit.part(group,new THREE.ExtrudeGeometry(wing,{depth:.024,steps:1,curveSegments:6,bevelSegments:2,bevelThickness:.013,bevelSize:.013}),ROSE,0,0,0);
    kit.piping(group,DARK_ROSE,[[side*.023,-.004,.041],[side*.078,.022,.037],[side*.125,.047,.036]],.010);
    if(tails){
      const flap=new THREE.Shape();
      flap.moveTo(side*.012,.010); flap.quadraticCurveTo(side*.11,-.054,side*.174,-.214);
      flap.lineTo(side*.092,-.203); flap.lineTo(side*.038,-.237);
      flap.quadraticCurveTo(side*.038,-.085,side*.012,.010); flap.closePath();
      kit.part(group,new THREE.ExtrudeGeometry(flap,{depth:.012,steps:1,curveSegments:5,bevelSegments:2,bevelThickness:.006,bevelSize:.007}),DARK_ROSE,0,0,-.029);
    }
  }
  kit.oval(group,0xf5a8b4,0,0,.043,.045,.063,.041);
  return group;
}

function skirtGeometry(rings: readonly (readonly [number,number,number,number])[]) {
  const around=80, subdivisions=3;
  const verts:number[]=[], uv:number[]=[], indices:number[]=[];
  for(let row=0;row<=(rings.length-1)*subdivisions;row++){
    const stop=Math.min(rings.length-2,Math.floor(row/subdivisions));
    const a=rings[stop], b=rings[stop+1], t=row/subdivisions-stop;
    const [y,xr,zr,full]=a.map((v,i)=>THREE.MathUtils.lerp(v,b[i],t));
    for(let j=0;j<=around;j++){
      const angle=j/around*Math.PI*2;
      const fold=Math.cos(angle*10+.45), hem=(.55+.45*Math.cos(angle*6+.4))*Math.cos(angle*9+.35);
      verts.push(Math.sin(angle)*(xr + fold*full),y + full*hem*.62,Math.cos(angle)*(zr + fold*full*.76)+.042);
      uv.push(j/around,row/((rings.length-1)*subdivisions));
      if(row===0||j===0)continue;
      const i=row*(around+1)+j-1, o=i-around-1;
      indices.push(o,o+1,i,i,o+1,i+1);
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  g.setIndex(indices);g.computeVertexNormals();
  return g;
}

function petalFlower(kit:Kit, group:THREE.Object3D,x:number,y:number,z:number,rotation:number,size:number,twist:number){
  const ellipse=new THREE.Shape();
  for(let i=0;i<=36;i++){
    const a=i*Math.PI*2/36, r=(.78+.22*Math.cos(a*5))*size;
    const p=[Math.sin(a)*r,Math.cos(a)*r];
    if(i===0)ellipse.moveTo(p[0],p[1]);else ellipse.lineTo(p[0],p[1]);
  }
  ellipse.closePath();
  const blossom=kit.part(group,new THREE.ShapeGeometry(ellipse,5),CREAM,x,y,z);
  blossom.rotation.set(-.37, rotation,twist);
  kit.oval(blossom,0xf7c995,0,0,.004,size*.27,size*.27,.009);
}

export function sculptXiaoman(kit: Kit, head: THREE.Object3D, body: THREE.Object3D) {
  const hairstyle=new THREE.Group(); hairstyle.name='xiaoman-hair';
  const uniform=new THREE.Group(); uniform.name='xiaoman-uniform';
  const finalPin=new THREE.Group(); finalPin.name='xiaoman-finale-pin';
  head.add(hairstyle,finalPin); body.add(uniform);

  // Peach cap above the eyebrows, with a slightly asymmetric part.
  kit.part(hairstyle,mold([
    [-.31,.275,.285,-.122],[-.17,.446,.342,-.114],[.014,.544,.421,-.064],
    [.191,.550,.432,-.041],[.357,.496,.403,-.003],[.49,.395,.327,.027],
    [.58,.223,.218,.045],[.615,.005,.003,.025]
  ],{roundness:.91,sculpt(p,angle,h){
    p.y+=Math.max(0,Math.cos(angle))*.46*(1-h)**2;
    p.x-=h*h*.050;
  }}),HAIR,0,0,0);
  hairLock(kit,hairstyle,PEACH,[[-.056,.557,.179,.020,.031],[-.274,.458,.309,.140,.075],
    [-.396,.303,.350,.131,.072],[-.461,.139,.323,.092,.058],[-.419,.060,.298,.014,.018]]);
  hairLock(kit,hairstyle,HAIR,[[-.034,.552,.228,.017,.028],[-.144,.432,.390,.127,.060],
    [-.161,.284,.429,.123,.061],[-.098,.187,.433,.076,.047],[-.024,.160,.437,.006,.012]]);
  hairLock(kit,hairstyle,PEACH,[[.020,.550,.220,.016,.039],[.134,.443,.391,.108,.052],
    [.257,.302,.417,.139,.065],[.397,.213,.337,.105,.062],[.494,.241,.252,.005,.013]]);
  hairLock(kit,hairstyle,CORAL,[[-.488,.285,.162,.075,.049],[-.503,.073,.179,.089,.067],
    [-.531,-.075,.178,.057,.049],[-.502,-.187,.226,.045,.028],[-.439,-.227,.251,.002,.006]]);
  hairLock(kit,hairstyle,HAIR,[[.417,.221,.193,.064,.059],[.482,.091,.206,.085,.062],
    [.458,-.080,.233,.050,.053],[.401,-.139,.261,.004,.010]]);
  kit.piping(hairstyle,0xf3ae99,[[-.318,.420,.378],[-.402,.356,.395],[-.460,.232,.368]],.007);
  kit.piping(hairstyle,0xf6b4a1,[[.130,.456,.428],[.253,.373,.448],[.363,.259,.417]],.006);
  for(const side of [-1,1])kit.oval(hairstyle,PEARL,side*.528,-.162,.161,.026,.030,.024);

  // One high ponytail opens out to the right into several trimmed curls.
  const tail=new THREE.Group(); tail.name='xiaoman-high-ponytail';
  tail.position.set(.25,.44,-.201); hairstyle.add(tail);
  hairLock(kit,tail,CORAL,[[0,0,0,.10,.104],[.103,.230,-.098,.162,.165],[.299,.116,-.197,.177,.181],
    [.327,-.183,-.211,.173,.168],[.486,-.435,-.136,.154,.153],[.501,-.588,-.063,.126,.115],
    [.368,-.679,-.008,.069,.076],[.253,-.624,.007,.002,.014]]);
  hairLock(kit,tail,HAIR,[[.014,.016,.036,.077,.080],[.159,.207,-.023,.101,.111],[.275,.057,-.070,.108,.104],
    [.303,-.237,-.066,.105,.104],[.476,-.431,.020,.092,.094],[.549,-.517,.032,.045,.054],[.552,-.605,.060,.001,.010]]);
  hairLock(kit,tail,PEACH,[[.018,.048,.086,.060,.055],[.127,.204,.061,.062,.066],[.230,.088,.054,.077,.049],
    [.270,-.218,.045,.080,.042],[.392,-.376,.086,.057,.041],[.549,-.390,.082,.044,.021],[.607,-.305,.063,.002,.007]]);
  kit.piping(tail,LIGHT,[[.031,.089,.137],[.115,.221,.142],[.203,.119,.140],[.244,-.048,.117]],.010);
  bow(kit,hairstyle,.291,.568,.192,.83,-.36,false);
  bow(kit,hairstyle,.358,.308,.448,.48,.19,true);
  kit.oval(finalPin,PEARL,-.400,.359,.417,.039,.037,.018);
  kit.oval(finalPin,0xffd097,-.4,.360,.434,.016,.017,.008);

  // Round white lace collar over the shaped dress front.
  const collar=kit.part(uniform,mold([
    [1.416,.026,.028,.339],[1.444,.155,.084,.244],[1.497,.297,.121,.116],[1.557,.320,.151,.035],[1.579,.232,.122,.013]
  ],{roundness:.79}),CREAM,0,0,0);
  collar.name='xiaoman-lace-collar';
  const neckline:Point[]=[[-.290,1.529,.155],[-.237,1.489,.227],[-.166,1.449,.296],[-.086,1.428,.338],
    [0,1.435,.354],[.086,1.428,.338],[.166,1.449,.296],[.237,1.489,.227],[.290,1.529,.155]];
  kit.piping(uniform,PEARL,neckline,.026);
  for(let i=0;i<neckline.length-1;i++){
    const a=neckline[i], b=neckline[i+1];
    for(const t of [.10,.54]) {
      const [x,y,z]=a.map((n,j)=>THREE.MathUtils.lerp(n,b[j],t));
      kit.oval(uniform,CREAM,x,y-.016,z+.007,.017,.016,.013);
    }
  }
  for(const sign of [-1,1]){
    kit.oval(uniform,0xefb3c3,sign*.428,1.398,.045,.147,.177,.178).rotation.z=sign*.41;
    kit.piping(uniform,CREAM,[[sign*.475,1.287,.172],[sign*.520,1.34,.175],[sign*.562,1.39,.136]],.018);
    kit.piping(uniform,0xe496ab,[[sign*.244,1.164,.360],[sign*.322,1.22,.331],[sign*.383,1.304,.260]],.012);
  }
  bow(kit,uniform,0,1.329,.356,1.05,.035,true);
  const skirt=new THREE.Group(); skirt.name='xiaoman-layered-skirt'; uniform.add(skirt);
  skirt.position.y=1.177;
  // Vertebra-free soft shell with outward splay; collision and legs are still on the base bones.
  const ruffle=kit.part(skirt,skirtGeometry([
    [-.586,.742,.550,.062],[-.563,.763,.56,.058],[-.505,.715,.541,.051],
    [-.431,.672,.505,.031],[-.294,.618,.470,.014],[-.018,.528,.385,.012]
  ]),0xe7a1b2,0,0,0);
  const overdress=kit.part(skirt,skirtGeometry([
    [-.496,.697,.518,.040],[-.463,.708,.519,.035],[-.372,.676,.509,.030],[-.245,.649,.495,.024],
    [-.130,.607,.478,.016],[-.025,.551,.418,.012],[0,.502,.375,.008]
  ]),0xf4b7c4,0,0,0);
  ruffle.material.side=THREE.DoubleSide; overdress.material.side=THREE.DoubleSide;
  const hem:Point[]=[];
  for(let i=0;i<=96;i++){
    const a=i*Math.PI*2/96, fold=Math.cos(a*10+.45);
    hem.push([Math.sin(a)*(.703+fold*.038),-.488+.024*(.55+.45*Math.cos(a*6+.4))*Math.cos(a*9+.35),Math.cos(a)*(.525+fold*.029)+.044]);
  }
  kit.piping(skirt,CREAM,hem,.014);
  for(let i=-3;i<=3;i++){
    const a=i*.325;
    const fold=Math.cos(a*10+.45);
    petalFlower(kit,skirt,Math.sin(a)*(.683+fold*.030),-.425+((i+3)%2)*.024,
      Math.cos(a)*(.525+fold*.024)+.038,a,.040+(i%2===0?.005:-.008),i*.18);
  }

  const hairParts=[HAIR,CORAL,PEACH,LIGHT];
  const dressParts=[0xefb3c3,0xe496ab,0xf4b7c4,0xe7a1b2];
  dressParts.forEach(color=>{kit.material(color).roughness=.72;});
  hairParts.forEach(color=>{kit.material(color).roughness=.61;});
  let fit=1;
  return {
    show(visible:boolean, phase:number, look: Look, mirror=false){
      hairstyle.visible=uniform.visible=visible;
      finalPin.visible=visible && phase>=13 && look==='bright';
      const progress=THREE.MathUtils.clamp(phase/13,0,1);
      fit=1-.045*progress;
      skirt.scale.set(fit,1-.085*progress,fit);
      const shade=mirror ? [.52,.66,.96] : [1,1,1];
      for(const color of dressParts) {
        const target=kit.material(color).color;
        target.setHex(color); target.r*=shade[0]; target.g*=shade[1]; target.b*=shade[2];
      }
    },
    animate(time:number,motion=0){
      const g=THREE.MathUtils.clamp(motion,0,1);
      tail.rotation.z=.045*Math.sin(time*3.0)+g*.085*Math.sin(time*6.0);
      tail.rotation.y=.050*Math.cos(time*2.3)+g*.11;
      skirt.rotation.z=.012*Math.sin(time*2.2)+g*.039*Math.sin(time*4.3);
      skirt.scale.x=fit+.035*g;
      skirt.scale.z=fit+.045*g;
    }
  };
}
