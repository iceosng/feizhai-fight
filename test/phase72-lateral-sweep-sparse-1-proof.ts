// Geometry of the public-domain solitary video, actual browser delivered source PTS 626-834ms; no source images.
import {lateralSweepKickProof} from '../src/games/fat-fighter/BodyLegs';
type F=Parameters<typeof lateralSweepKickProof>[0][number];
const fixture:F[]=[{"at":626,"wallAt":600,"fromSource":true,"torso":0.2151482254266739,"profile":0.6351420372075666,"feet":{"left":{"x":0.5737370252609253,"y":0.5598060488700867},"right":{"x":0.41787800192832947,"y":0.8149433135986328}},"legs":{"left":{"bend":68.58746105322011,"projected":79.32624679146286,"knee":-0.09224107034919225,"ankle":0.8463773052339969,"screenKnee":-0.14863502783177554,"screenAnkle":0.4833301277507206,"lateral":0.4095394537036186,"trusted":true},"right":{"bend":157.99189653411054,"projected":176.88813937022275,"knee":1.2072245464028304,"ankle":2.421596387414132,"screenKnee":0.8550656020115314,"screenAnkle":1.6691975185812398,"lateral":0.009578193117548248,"trusted":true}},"supportVisible":{"left":true,"right":true},"supportPoints":{"left":{"heel":{"x":0.5588630437850952,"y":0.5833148956298828},"toe":{"x":0.6330270767211914,"y":0.6179104447364807}},"right":{"heel":{"x":0.415825217962265,"y":0.8324516415596008},"toe":{"x":0.42520514130592346,"y":0.8755688667297363}}}},{"at":667,"wallAt":650,"fromSource":true,"torso":0.20061630010604858,"profile":0.6910296296071813,"feet":{"left":{"x":0.6577844023704529,"y":0.5270411968231201},"right":{"x":0.4177263379096985,"y":0.8128870725631714}},"legs":{"left":{"bend":66.7265690413298,"projected":88.47347723818912,"knee":-0.3502691188686504,"ankle":0.6237775231905409,"screenKnee":-0.3557227248458977,"screenAnkle":0.4114602753653459,"lateral":0.8864330627771707,"trusted":true},"right":{"bend":166.0728132318361,"projected":176.42909160526938,"knee":1.227879710310458,"ankle":2.3758595847731567,"screenKnee":0.9646887514732827,"screenAnkle":1.836299012740869,"lateral":0.0005900954795165844,"trusted":true}},"supportVisible":{"left":true,"right":true},"supportPoints":{"left":{"heel":{"x":0.646356463432312,"y":0.5607002973556519},"toe":{"x":0.7187715172767639,"y":0.5590311288833618}},"right":{"heel":{"x":0.4156699776649475,"y":0.8322691321372986},"toe":{"x":0.4229416847229004,"y":0.8747591972351074}}}},{"at":751,"wallAt":699.9000000000005,"fromSource":true,"torso":0.20520681142807007,"profile":0.6964935708459451,"feet":{"left":{"x":0.8049109578132629,"y":0.5132975578308105},"right":{"x":0.41780200600624084,"y":0.8216158747673035}},"legs":{"left":{"bend":139.36288546282734,"projected":159.79036483588445,"knee":-0.002919089832788884,"ankle":0.5327660061016768,"screenKnee":-0.0532135335231595,"screenAnkle":0.29819007731790326,"lateral":1.6023678408178927,"trusted":true},"right":{"bend":165.2174847959898,"projected":178.48377698883638,"knee":1.261644874662615,"ankle":2.482806081714403,"screenKnee":0.9401604624609221,"screenAnkle":1.8006661149837675,"lateral":-0.02006754775208606,"trusted":true}},"supportVisible":{"left":true,"right":true},"supportPoints":{"left":{"heel":{"x":0.8138471841812134,"y":0.5483006238937378},"toe":{"x":0.8736034631729126,"y":0.5125226378440857}},"right":{"heel":{"x":0.419206440448761,"y":0.8447317481040955},"toe":{"x":0.4185144305229187,"y":0.8789183497428894}}}},{"at":792,"wallAt":766.6999999999998,"fromSource":true,"torso":0.20311124622821808,"profile":0.7273824022615553,"feet":{"left":{"x":0.8179576992988586,"y":0.5245925784111023},"right":{"x":0.4177268445491791,"y":0.8213294744491577}},"legs":{"left":{"bend":153.98596158569063,"projected":170.33892019659754,"knee":0.16368637492191895,"ankle":0.6904340023760912,"screenKnee":0.029580505283530067,"screenAnkle":0.3295752597196081,"lateral":1.6368993850707334,"trusted":true},"right":{"bend":157.84584407523852,"projected":176.24351418653566,"knee":1.2685930565028165,"ankle":2.524424919384044,"screenKnee":0.9533378110151707,"screenAnkle":1.7905327475420132,"lateral":-0.054861017622282564,"trusted":true}},"supportVisible":{"left":true,"right":true},"supportPoints":{"left":{"heel":{"x":0.8278652429580688,"y":0.5462978482246399},"toe":{"x":0.8703487515449524,"y":0.5169006586074829}},"right":{"heel":{"x":0.42013853788375854,"y":0.8432442545890808},"toe":{"x":0.41204214096069336,"y":0.8790035843849182}}}}];
export function runPhase72SweepSparse(assert:(v:unknown,m:string)=>void){
  assert(lateralSweepKickProof(fixture,'left',true),'measured lateral game gesture');
  let seed=72117;const rng=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296-.5);
  for(let i=0;i<1200;i++){
    const f=structuredClone(fixture);const side=i%2?'right':'left',other=side==='left'?'right':'left';
    if(i%2)for(const x of f){
      [x.feet.left,x.feet.right]=[x.feet.right,x.feet.left];
      [x.legs.left,x.legs.right]=[x.legs.right,x.legs.left];
      [x.supportVisible.left,x.supportVisible.right]=[x.supportVisible.right,x.supportVisible.left];
      [x.supportPoints!.left,x.supportPoints!.right]=[x.supportPoints!.right,x.supportPoints!.left];
      for(const s of ['left','right'] as const){x.feet[s].x=1-x.feet[s].x;x.legs[s].lateral*=-1;x.supportPoints![s].heel.x=1-x.supportPoints![s].heel.x;x.supportPoints![s].toe.x=1-x.supportPoints![s].toe.x;}
    }
    for(const x of f){x.at+=rng()*.25;x.wallAt!+=rng()*.25;for(const s of ['left','right'] as const){x.legs[s].bend+=rng()*.4;x.legs[s].projected+=rng()*.6;x.legs[s].lateral+=rng()*.006;}}
    assert(lateralSweepKickProof(f,side,true),'measured perturbation '+i);
    for(let k=0;k<12;k++){
      const q=structuredClone(f),end=q[q.length-1],peak=q[q.length-2],ch=q[0];
      if(k===0)end.at=peak.at;
      if(k===1)end.supportVisible[other]=false;
      if(k===2)delete end.supportPoints;
      if(k===3)end.legs[side].trusted=false;
      if(k===4)peak.legs[side].projected=90;
      if(k===5)peak.legs[other].bend=100;
      if(k===6)end.feet[other].x+=.15;
      if(k===7)end.supportPoints![other].toe.y+=.2;
      if(k===8)ch.legs[side].bend=130;
      if(k===9)end.legs[side].lateral*=-1;
      if(k===10)end.fromSource=false;
      if(k===11)end.wallAt=end.wallAt!+130;
      assert(!lateralSweepKickProof(q,side,true),'unsafe '+i+' '+k);
    }
  }
  console.log('phase72 sparse lateral sweep: one measured window, 1200 perturbations, 14400 negative counterexamples');
}
