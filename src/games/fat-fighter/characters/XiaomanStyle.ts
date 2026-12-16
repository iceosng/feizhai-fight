import * as THREE from 'three';
import type { OutfitColors, sculptor } from './BoxerModel';
import { mold } from './softMesh';

/** Distinct lacquered-plum, persimmon and cream palette. Finale variants
 * stay warm or shift toward a deeper overnight training kit. */
export function xiaomanOutfit(phase: number, look: 'original' | 'cool' | 'bright'): OutfitColors {
  const t = THREE.MathUtils.clamp(phase / 13, 0, 1);
  const start = { top: 0xee8745, pants: 0x573453, trim: 0xffedc3, cuff: 0x703456, glove: 0xef7347 };
  const target = look === 'cool'
    ? { top: 0x6b4b9f, pants: 0x342d59, trim: 0xc1f4e9, cuff: 0x432840, glove: 0xab68bd }
    : look === 'bright'
      ? { top: 0xffd16b, pants: 0x874260, trim: 0xfff5d1, cuff: 0xa14353, glove: 0xff8969 }
      : { top: 0xf5af52, pants: 0x69385c, trim: 0xffefba, cuff: 0x733448, glove: 0xf58353 };
  const result: OutfitColors = {};
  for (const key of ['top','pants','trim','cuff','glove'] as const) {
    result[key] = new THREE.Color(start[key]).lerp(new THREE.Color(target[key]), t).getHex();
  }
  return result;
}

export function sculptXiaoman(kit: ReturnType<typeof sculptor>, head: THREE.Object3D,
    body: THREE.Object3D, eyes: readonly THREE.Group[]) {
  const hairstyle = new THREE.Group();
  hairstyle.name = 'xiaoman-hair';
  const uniform = new THREE.Group();
  uniform.name = 'xiaoman-uniform';
  const finalPin = new THREE.Group();
  finalPin.name = 'xiaoman-finale-pin';
  head.add(hairstyle, finalPin);
  body.add(uniform);
  const base = 0x342538, fringe = 0x452b42, backlight = 0x71425a;
  const bronze = 0xf3be77, cream = 0xffeed4;

  kit.part(hairstyle, mold([
    [-.39,.31,.27,-.13],[-.22,.48,.38,-.105],[-.035,.548,.436,-.057],
    [.135,.55,.432,-.010],[.30,.502,.39,.014],[.44,.407,.326,.014],
    [.575,.239,.197,.023],[.615,.001,.001,.032]
  ], {
    roundness:.85,
    sculpt(p, a, h) {
      const front = Math.max(0, Math.cos(a));
      if (p.y < .25) p.y += front * (.56 * (1 - h) ** 2);
      p.x *= 1 + .025 * Math.sin(a * 6 - h * 9);
    }
  }), base, 0, 0, 0);
  for (const side of [-1,1]) {
    const x=side*(side === -1 ? .465 : .479), y=side===-1?.535:.589;
    kit.oval(hairstyle, fringe, x,y,-.106,.222,.222,.209).rotation.z=side*.27;
    kit.oval(hairstyle, base, x+side*.055,y+.055,-.153,.203,.218,.204).rotation.z=side*.38;
    kit.piping(hairstyle, backlight, [
      [x+side*.02,y+.20,-.041],[x+side*.114,y+.15,.015],[x+side*.146,y+.044,.047],[x+side*.097,y-.044,.071]
    ],.012);
    // Two cheek-length curls keep the side view recognizable without changing head sockets.
    kit.oval(hairstyle, fringe, side*.491,.061,.146,.089,.254,.121).rotation.z=side*-.13;
    kit.oval(hairstyle, base, side*.481,-.148,.142,.064,.106,.086).rotation.z=side*.29;
    kit.oval(hairstyle, bronze, side*.533,-.216,.153,.055,.055,.034);
    kit.oval(hairstyle, 0xf39a48, side*.534,-.217,.182,.027,.027,.011);
  }
  // Asymmetric side part. Leave the iris and upper-lid area open during play.
  kit.oval(hairstyle, fringe,-.18,.337,.328,.344,.125,.132).rotation.set(.04,-.16,.49);
  kit.oval(hairstyle, base,-.28,.284,.330,.229,.094,.122).rotation.set(.10,-.27,.70);
  kit.oval(hairstyle, fringe,.25,.333,.318,.248,.117,.137).rotation.set(.05,.23,-.55);
  kit.piping(hairstyle, backlight,[[-.409,.331,.384],[-.304,.431,.392],[-.158,.499,.359],[.012,.561,.272]],.014);
  kit.piping(hairstyle, backlight,[[-.318,.303,.432],[-.231,.370,.463],[-.101,.429,.435]],.009);
  kit.piping(hairstyle, backlight,[[.165,.492,.332],[.288,.419,.387],[.367,.325,.369]],.012);

  // Persimmon barrette (+ leaf and stem), readable at 3/4 as well as face-on.
  kit.box(hairstyle,0xffdc9b,.385,.354,.424,.228,.036,.036,.014).rotation.z=-.42;
  kit.oval(hairstyle,0xff7a35,.436,.352,.447,.088,.065,.039).rotation.z=.15;
  kit.oval(hairstyle,0xffa94c,.397,.355,.474,.026,.034,.012);
  kit.oval(hairstyle,0x69a359,.438,.409,.454,.048,.016,.014).rotation.z=.28;
  kit.oval(hairstyle,0x86b968,.478,.395,.455,.043,.016,.014).rotation.z=-.26;
  kit.piping(hairstyle,0x5b5948,[[.436,.392,.465],[.438,.415,.466],[.456,.434,.454]],.007);
  kit.piping(hairstyle,base,[[-.271,.132,.423],[-.218,.184,.417],[-.154,.189,.412],[-.091,.170,.420]],.020);
  kit.piping(hairstyle,base,[[.089,.144,.422],[.151,.156,.426],[.205,.148,.423],[.271,.127,.415]],.018);
  const lids=eyes.map((eye,i)=>{
    const lashes = new THREE.Group();
    eye.add(lashes);
    const sign=i?1:-1;
    kit.piping(lashes,base,[[sign*.055,.090,.043],[sign*.10,.082,.037],[sign*.132,.053,.033]],.013);
    kit.piping(lashes,base,[[sign*.102,.075,.039],[sign*.135,.083,.038],[sign*.150,.104,.029]],.010);
    return lashes;
  });

  // Two ivory track stripes over each shoulder and the little patch logo.
  for(const side of [-1,1]){
    const points=[
      [side*.235,1.50,.206],[side*.354,1.424,.184],[side*.434,1.355,.165],[side*.483,1.285,.166]
    ] as const;
    kit.piping(uniform,cream,points,.021);
    kit.piping(uniform,cream,points.map(([x,y,z])=>[x+side*.024,y-.054,z+.031]),.013);
    kit.piping(uniform,bronze,[[side*.269,1.022,.411],[side*.34,.991,.383],[side*.393,.966,.341]],.013);
  }
  kit.oval(uniform,0x5a3046,.245,1.218,.392,.098,.083,.031);
  kit.oval(uniform,0xf87e37,.245,1.215,.422,.065,.047,.014);
  kit.oval(uniform,0xb4b66a,.252,1.255,.426,.029,.009,.009).rotation.z=.45;
  // Star-shaped hairpin for the bright finale outfit, not worn on other looks.
  const star = new THREE.Shape();
  for(let i=0;i<10;i++){
    const r=i%2?.028:.066,a=Math.PI*i/5;
    const x=Math.sin(a)*r,y=Math.cos(a)*r;
    if(i===0)star.moveTo(x,y);else star.lineTo(x,y);
  }
  star.closePath();
  kit.part(finalPin,new THREE.ShapeGeometry(star),0xffdf85,-.512,.444,.239).rotation.y=-.43;
  return {
    show(visible:boolean, phase:number, look: 'original' | 'cool' | 'bright'){
      hairstyle.visible=uniform.visible=visible;
      for(const lid of lids)lid.visible=visible;
      finalPin.visible=visible && phase>=13 && look==='bright';
    }
  };
}
