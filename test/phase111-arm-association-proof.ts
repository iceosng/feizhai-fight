import type {strict as Assert} from 'node:assert';
import {observedDistantArmIdentityBreak,observedDistantSeatedAssociationRise} from '../src/games/fat-fighter/ArmMotionEvidence';
// Measured DVIDS 716349 row-group-woman24 full, exact phase110 source
// observations. The person is rowing; these are not strike-positive samples.
type Frame=Parameters<typeof observedDistantArmIdentityBreak>[0][number];
const rows:Record<string,Frame>= {
 "1251":{"at":2216.7,"sourceAt":1251,"sourceInvalid":false,"arms":{"right":{"metric":{"x":0.3710105853868613,"y":1.2539934233280274,"z":-0.42779514671164176},"image":{"x":0.20395729344236896,"y":1.8934699480135573},"elbowImage":{"x":0.11790041760361755,"y":1.428947402396212},"headScreen":2.891042145470468,"borderY":0.705841064453125,"elbow":156.50199736424102,"projectedElbow":170.1086324760327,"reach":1.3759204365693105,"screenSpan":0.14282465958723845,"rearmQuality":true,"rawWrist":{"x":0.31461799144744873,"y":0.705841064453125},"rawShoulder":{"x":0.2854878604412079,"y":0.4354068636894226},"segments":{"upper":0.8382968813578675,"fore":0.5659251317764572,"confidence":0.7991563677787781},"hipImage":{"x":-1.1174160102675088,"y":0.13924170651922071}}}},
 "1293":{"at":2266.5999999999995,"sourceAt":1293,"sourceInvalid":false,"arms":{"right":{"metric":{"x":0.3503749993945199,"y":1.1254963677768506,"z":-0.17939671531638268},"image":{"x":0.2633957008622494,"y":1.8338308076014211},"elbowImage":{"x":0.12356104847797433,"y":1.1438027881145314},"headScreen":2.714962500795758,"borderY":0.7580655813217163,"elbow":155.19817713830412,"projectedElbow":171.05268663528278,"reach":1.1923455436851773,"screenSpan":0.16777171020639509,"rearmQuality":true,"rawWrist":{"x":0.31808987259864807,"y":0.7580655813217163},"rawShoulder":{"x":0.27389952540397644,"y":0.4504006505012512},"segments":{"upper":0.6435120507685912,"fore":0.5772298232260615,"confidence":0.7679628133773804},"hipImage":{"x":-0.8320116793499266,"y":0.48318314548988345}}}},
 "1335":{"at":2299.999999999999,"sourceAt":1335,"sourceInvalid":false,"arms":{"left":{"metric":{"x":0.7660125427555237,"y":0.5899762174816893,"z":-1.7799633085129163},"image":{"x":1.5050169663125734,"y":0.8859131202112849},"elbowImage":{"x":0.6140520434229024,"y":0.582074297326512},"headScreen":1.4311834844007831,"borderY":0.5288363695144653,"elbow":149.21610190383277,"projectedElbow":162.80230416343872,"reach":2.0256150997919202,"screenSpan":0.19162249545866838,"rearmQuality":false,"rawWrist":{"x":0.7129703760147095,"y":0.5288363695144653},"rawShoulder":{"x":0.4245752692222595,"y":0.35907548666000366},"segments":{"upper":0.944489309887806,"fore":1.155677359118343,"confidence":0.4592154324054718},"hipImage":{"x":2.2225994271651013,"y":-0.4551446833892173}},"right":{"metric":{"x":0.9533117272768985,"y":0.9546103447621915,"z":-1.9394792907951799},"image":{"x":1.8686842376159245,"y":1.5021705254339384},"elbowImage":{"x":0.9363564944095402,"y":1.2605838715803896},"headScreen":2.7546081811784178,"borderY":0.8334771394729614,"elbow":161.55644902307534,"projectedElbow":151.17226267593773,"reach":2.3625545663781033,"screenSpan":0.19162249545866838,"rearmQuality":false,"rawWrist":{"x":0.7388675212860107,"y":0.8334771394729614},"rawShoulder":{"x":0.38078558444976807,"y":0.5456274747848511},"segments":{"upper":1.296152686330522,"fore":1.0971185565021708,"confidence":0.776179313659668},"hipImage":{"x":2.6250012319432354,"y":0.4375596447450527},"seatedThigh":true}}},
 "2586":{"at":3566.499999999999,"sourceAt":2586,"sourceInvalid":false,"arms":{"right":{"metric":{"x":0.636938770795746,"y":0.5989301163803465,"z":-2.0043592719841743},"image":{"x":2.977288091283534,"y":1.4708964708496683},"elbowImage":{"x":1.7001752234513128,"y":1.5789434936395033},"headScreen":3.626800942472599,"borderY":0.7681159377098083,"elbow":155.64895901136012,"projectedElbow":149.7137450004876,"reach":2.186747441575981,"screenSpan":0.1329256061384022,"rearmQuality":false,"rawWrist":{"x":0.5372852683067322,"y":0.7681159377098083},"rawShoulder":{"x":0.1415274441242218,"y":0.5725961327552795},"segments":{"upper":1.189163128109687,"fore":1.0476964695154891,"confidence":0.8202963471412659},"hipImage":{"x":3.9824825156682864,"y":-1.4582285517897673},"seatedThigh":true}}},
 "2669":{"at":3616.499999999999,"sourceAt":2669,"sourceInvalid":false,"arms":{"right":{"metric":{"x":0.9736017923378879,"y":0.7723714328216703,"z":-2.4597162233281593},"image":{"x":2.8063726544524727,"y":1.517534358002056},"elbowImage":{"x":1.4353489958461085,"y":1.5770939046379973},"headScreen":3.743593354220087,"borderY":0.7681311368942261,"elbow":157.86557413439087,"projectedElbow":146.90322531785284,"reach":2.7558414285996737,"screenSpan":0.13002037617652346,"rearmQuality":false,"rawWrist":{"x":0.585542619228363,"y":0.7681311368942261},"rawShoulder":{"x":0.22065699100494385,"y":0.5708207488059998},"segments":{"upper":1.4307751070800838,"fore":1.3772693029538887,"confidence":0.8209096789360046},"hipImage":{"x":4.084577755279469,"y":-1.4015651057496734},"seatedThigh":true}}},
 "2753":{"at":3699.9000000000005,"sourceAt":2753,"sourceInvalid":false,"arms":{"right":{"metric":{"x":0.30482622103371637,"y":0.5590106649817955,"z":-1.0090136355590857},"image":{"x":1.4840014363580565,"y":1.030752112952824},"elbowImage":{"x":-0.13550286544627957,"y":1.7938815545473423},"headScreen":2.61002927253374,"borderY":0.6254522204399109,"elbow":68.77216673073487,"projectedElbow":67.51162357024506,"reach":1.1931137688155513,"screenSpan":0.12821908629185588,"rearmQuality":false,"rawWrist":{"x":0.314176470041275,"y":0.6254522204399109},"rawShoulder":{"x":0.12389916181564331,"y":0.49329012632369995},"segments":{"upper":0.8300561594811187,"fore":1.2087594995784792,"confidence":0.8241770267486572},"hipImage":{"x":1.0472430420650367,"y":-2.672730924136465}}}},
 "2794":{"at":3766.5999999999995,"sourceAt":2794,"sourceInvalid":false,"arms":{"right":{"metric":{"x":0.4743886910136113,"y":0.6119944677228804,"z":-1.128350473601451},"image":{"x":1.0105345452334416,"y":0.9123979569696937},"elbowImage":{"x":0.14972216737247226,"y":1.632221447776963},"headScreen":2.0496845011276594,"borderY":0.6032872796058655,"elbow":96.0202343324784,"projectedElbow":74.09535265946604,"reach":1.3684869929822636,"screenSpan":0.14880975710207126,"rearmQuality":false,"rawWrist":{"x":0.24218204617500305,"y":0.6032872796058655},"rawShoulder":{"x":0.09180464595556259,"y":0.4675135612487793},"segments":{"upper":0.8917197122733321,"fore":0.9487526987673077,"confidence":0.8192654848098755},"hipImage":{"x":0.35123440711532833,"y":-2.267593338345697}}}},
 "2920":{"at":3883.2,"sourceAt":2920,"sourceInvalid":false,"arms":{"right":{"metric":{"x":0.454769510450424,"y":0.25666123479504016,"z":-1.2083021424001252},"image":{"x":1.098722532893556,"y":0.6626612319837427},"elbowImage":{"x":0.3440436061988266,"y":1.7938855066350037},"headScreen":1.8812435840887312,"borderY":0.5315808653831482,"elbow":101.61509386648581,"projectedElbow":68.72657028852014,"reach":1.316314690494095,"screenSpan":0.13766559666347453,"rearmQuality":false,"rawWrist":{"x":0.3157121241092682,"y":0.5315808653831482},"rawShoulder":{"x":0.1644558310508728,"y":0.44035521149635315},"segments":{"upper":0.8067532279661013,"fore":0.8902902229878585,"confidence":0.8140385150909424},"hipImage":{"x":0.6669979672298522,"y":-2.3181220293792033}}}}
};
const get=(pts:number[])=>pts.map(t=>structuredClone(rows[String(t)]));
const variants=[{pts:[1251,1293,1335],proof:observedDistantArmIdentityBreak},
 {pts:[2586,2669,2753],proof:observedDistantArmIdentityBreak},
 {pts:[2669,2753,2794,2920],proof:observedDistantSeatedAssociationRise}];
export function runPhase111ArmAssociation(assert:typeof Assert){
 for(const {pts,proof} of variants){
  assert(proof(get(pts),'right'),'observed contradictory association');
  assert(!proof(get(pts),'left'));
  for(let i=0;i<pts.length;i++){
   let f=get(pts);f[i].sourceInvalid=true;assert(!proof(f,'right'));
   f=get(pts);f[i].sourceAt=undefined;assert(!proof(f,'right'));
   f=get(pts);delete f[i].arms.right;assert(!proof(f,'right'));
  }
  let f=get(pts);f[1].sourceAt=f[0].sourceAt;assert(!proof(f,'right'));
  f=get(pts);f[1].at=f[0].at;assert(!proof(f,'right'));
  for(let k=0;k<240;k++){
   f=get(pts);const factor=.9+(k%21)*.01,tx=(k%11-5)*.005,ty=(k%9-4)*.004,sign=k%2?1:-1;
   for(const q of f)for(const a of Object.values(q.arms)){
    const x=a!;x.screenSpan*=factor;x.rawWrist!.x=sign*x.rawWrist!.x*factor+tx;x.rawShoulder!.x=sign*x.rawShoulder!.x*factor+tx;
    x.rawWrist!.y=x.rawWrist!.y*factor+ty;x.rawShoulder!.y=x.rawShoulder!.y*factor+ty;
    x.metric.x*=sign;x.image.x*=sign;x.elbowImage.x*=sign;if(x.hipImage)x.hipImage.x*=sign;
   }
   assert(proof(f,'right'),'positive evidence invariant to matched scale/reflection/shift');
   if(pts[0]===1251){f[2].arms.right!.segments!.upper=f[1].arms.right!.segments!.upper;assert(!proof(f,'right'));}
   else{delete f[0].arms.right!.seatedThigh;assert(!proof(f,'right'));}
  }
 }
 let f=get([1251,1293,1335]);delete f[2].arms.right!.seatedThigh;assert(!observedDistantArmIdentityBreak(f,'right'));
 f=get([1251,1293,1335]);f[2].arms.left!.segments!.confidence=.91;assert(!observedDistantArmIdentityBreak(f,'right'));
 f=get([1251,1293,1335]);f[2].arms.right!.rawShoulder={...f[1].arms.right!.rawShoulder!};assert(!observedDistantArmIdentityBreak(f,'right'));
 f=get([2586,2669,2753]);f[2].arms.right!.reach=f[1].arms.right!.reach;assert(!observedDistantArmIdentityBreak(f,'right'));
 f=get([2669,2753,2794,2920]);f[3].arms.right!.reach=f[2].arms.right!.reach+.5;assert(!observedDistantSeatedAssociationRise(f,'right'));
 f=get([2669,2753,2794,2920]);f[3].arms.right!.metric.z=f[2].arms.right!.metric.z-.55;assert(!observedDistantSeatedAssociationRise(f,'right'));
 console.log('phase111 association: three measured windows, 720 matched transform and contradiction pairs; clock, visibility and independent drive controls');
}
