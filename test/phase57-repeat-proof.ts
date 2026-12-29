import {fastCloseRepeatProof} from "../src/games/fat-fighter/ArmMotionEvidence";
type A=Parameters<typeof fastCloseRepeatProof>[0];
type F=Parameters<typeof fastCloseRepeatProof>[3][number];
// Numeric measured-geometry fixtures from licensed sport footage, not independent video samples.
const cases:{id:number;hit:A;frames:F[]}[]=[
{id:0,hit:{"metric":{"x":-0.644578,"y":0.144089,"z":-1.30765},"image":{"x":-1.882402,"y":0.073083},"elbowImage":{"x":-0.529559,"y":0.423889},"headScreen":0.902413,"borderY":0.378769,"elbow":134.460972,"projectedElbow":126.787071,"reach":1.464988,"screenSpan":0.240911,"rearmQuality":false,"segments":{"upper":0.718991,"fore":0.868572,"confidence":0.994895},"rawWrist":{"x":0.468151,"y":0.378769},"rawShoulder":{"x":0.921641,"y":0.361162}},frames:[
 {"at":1050.1,"sourceAt":3033,"arms":{"left":{"metric":{"x":-0.329469,"y":0.427867,"z":-0.790201},"image":{"x":-1.040885,"y":0.443975},"elbowImage":{"x":0.284502,"y":1.137979},"headScreen":0.718005,"borderY":0.492185,"elbow":75.832845,"projectedElbow":48.32579,"reach":0.957098,"screenSpan":0.270663,"rearmQuality":false,"segments":{"upper":0.804732,"fore":0.751249,"confidence":0.994992},"rawWrist":{"x":0.664196,"y":0.492185},"rawShoulder":{"x":0.945925,"y":0.372017}},"right":{"metric":{"x":0.275435,"y":0.32032,"z":-0.873102},"image":{"x":-0.628545,"y":0.314806},"elbowImage":{"x":-0.091575,"y":1.205364},"headScreen":1.167647,"borderY":0.586006,"elbow":83.782475,"projectedElbow":35.432836,"reach":0.969936,"screenSpan":0.270663,"rearmQuality":false,"segments":{"upper":0.780393,"fore":0.666675,"confidence":0.978482},"rawWrist":{"x":0.537739,"y":0.586006},"rawShoulder":{"x":0.707863,"y":0.500799}}}},
 {"at":1066.7,"sourceAt":3067,"arms":{"left":{"metric":{"x":-0.275895,"y":0.33066,"z":-0.68254},"image":{"x":-1.009767,"y":0.446871},"elbowImage":{"x":0.362894,"y":1.369327},"headScreen":0.757737,"borderY":0.493684,"elbow":68.537638,"projectedElbow":41.254977,"reach":0.807041,"screenSpan":0.259157,"rearmQuality":false,"segments":{"upper":0.706356,"fore":0.726607,"confidence":0.994732},"rawWrist":{"x":0.684692,"y":0.493684},"rawShoulder":{"x":0.94638,"y":0.377875}},"right":{"metric":{"x":0.347896,"y":0.310123,"z":-0.79831},"image":{"x":-0.626676,"y":0.33975},"elbowImage":{"x":-0.089542,"y":1.269062},"headScreen":1.186485,"borderY":0.58585,"elbow":82.728612,"projectedElbow":34.063485,"reach":0.924396,"screenSpan":0.259157,"rearmQuality":false,"segments":{"upper":0.738315,"fore":0.657479,"confidence":0.967969},"rawWrist":{"x":0.554233,"y":0.58585},"rawShoulder":{"x":0.716641,"y":0.497801}}}},
 {"at":1116.7,"sourceAt":3100,"arms":{"left":{"metric":{"x":-0.427781,"y":0.311904,"z":-0.632409},"image":{"x":-1.133571,"y":0.512918},"elbowImage":{"x":0.316516,"y":1.608423},"headScreen":0.875346,"borderY":0.503613,"elbow":66.131736,"projectedElbow":41.797042,"reach":0.824755,"screenSpan":0.232557,"rearmQuality":false,"segments":{"upper":0.701285,"fore":0.802361,"confidence":0.995069},"rawWrist":{"x":0.684597,"y":0.503613},"rawShoulder":{"x":0.948217,"y":0.384331}},"right":{"metric":{"x":0.504175,"y":0.326828,"z":-0.772794},"image":{"x":-0.748998,"y":0.416876},"elbowImage":{"x":0.065832,"y":1.40077},"headScreen":1.315646,"borderY":0.597168,"elbow":84.503106,"projectedElbow":36.939747,"reach":0.978888,"screenSpan":0.232557,"rearmQuality":false,"segments":{"upper":0.732357,"fore":0.72345,"confidence":0.962825},"rawWrist":{"x":0.572408,"y":0.597168},"rawShoulder":{"x":0.746593,"y":0.500221}}}},
 {"at":1166.7,"sourceAt":3167,"arms":{"left":{"metric":{"x":-0.3494,"y":0.307432,"z":-1.375345},"image":{"x":-4.05617,"y":0.879875},"elbowImage":{"x":-1.800158,"y":0.994691},"headScreen":2.714366,"borderY":0.514309,"elbow":145.773419,"projectedElbow":148.163345,"reach":1.451954,"screenSpan":0.146426,"rearmQuality":false,"segments":{"upper":0.775591,"fore":0.743594,"confidence":0.991982},"rawWrist":{"x":0.331473,"y":0.514309},"rawShoulder":{"x":0.925401,"y":0.385473}},"right":{"metric":{"x":-0.228797,"y":0.360542,"z":-0.681626},"image":{"x":-1.641686,"y":0.746686},"elbowImage":{"x":-0.648006,"y":0.775191},"headScreen":2.061518,"borderY":0.596554,"elbow":135.338968,"projectedElbow":128.250173,"reach":0.804334,"screenSpan":0.146426,"rearmQuality":false,"segments":{"upper":0.563831,"fore":0.298875,"confidence":0.914703},"rawWrist":{"x":0.579716,"y":0.596554},"rawShoulder":{"x":0.820101,"y":0.48722}}}},
]},
{id:2,hit:{"metric":{"x":-0.603147,"y":0.150734,"z":-1.212044},"image":{"x":-1.853574,"y":0.101787},"elbowImage":{"x":-0.505824,"y":0.448592},"headScreen":0.882785,"borderY":0.393313,"elbow":130.048324,"projectedElbow":124.001323,"reach":1.362188,"screenSpan":0.249205,"rearmQuality":false,"segments":{"upper":0.670631,"fore":0.830241,"confidence":0.995365},"rawWrist":{"x":0.473861,"y":0.393313},"rawShoulder":{"x":0.935781,"y":0.367947}},frames:[
 {"at":1016.7,"sourceAt":3033,"arms":{"left":{"metric":{"x":-0.383183,"y":0.436843,"z":-0.858859},"image":{"x":-1.136716,"y":0.367714},"elbowImage":{"x":0.103321,"y":1.060068},"headScreen":0.648833,"borderY":0.474686,"elbow":82.220993,"projectedElbow":55.257117,"reach":1.036967,"screenSpan":0.274348,"rearmQuality":false,"segments":{"upper":0.808206,"fore":0.768233,"confidence":0.995444},"rawWrist":{"x":0.635386,"y":0.474686},"rawShoulder":{"x":0.947241,"y":0.373804}},"right":{"metric":{"x":0.257031,"y":0.2904,"z":-0.894469},"image":{"x":-0.622483,"y":0.26231},"elbowImage":{"x":-0.108638,"y":1.15184},"headScreen":1.105218,"borderY":0.571585,"elbow":83.880274,"projectedElbow":35.401262,"reach":0.974922,"screenSpan":0.274348,"rearmQuality":false,"segments":{"upper":0.767496,"fore":0.688546,"confidence":0.980719},"rawWrist":{"x":0.532668,"y":0.571585},"rawShoulder":{"x":0.703445,"y":0.499621}}}},
 {"at":1050.0,"sourceAt":3067,"arms":{"left":{"metric":{"x":-0.349916,"y":0.337905,"z":-0.691731},"image":{"x":-0.984638,"y":0.437617},"elbowImage":{"x":0.236668,"y":1.354557},"headScreen":0.729812,"borderY":0.490427,"elbow":67.363014,"projectedElbow":43.190613,"reach":0.845644,"screenSpan":0.263435,"rearmQuality":false,"segments":{"upper":0.757382,"fore":0.767392,"confidence":0.995742},"rawWrist":{"x":0.688514,"y":0.490427},"rawShoulder":{"x":0.947902,"y":0.375143}},"right":{"metric":{"x":0.346399,"y":0.264122,"z":-0.863696},"image":{"x":-0.570959,"y":0.28371},"elbowImage":{"x":-0.074892,"y":1.237954},"headScreen":1.098266,"borderY":0.573195,"elbow":85.612464,"projectedElbow":30.929789,"reach":0.967328,"screenSpan":0.263435,"rearmQuality":false,"segments":{"upper":0.726361,"fore":0.696825,"confidence":0.979224},"rawWrist":{"x":0.564699,"y":0.573195},"rawShoulder":{"x":0.71511,"y":0.498456}}}},
 {"at":1083.3,"sourceAt":3100,"arms":{"left":{"metric":{"x":-0.475236,"y":0.303748,"z":-0.592036},"image":{"x":-1.121542,"y":0.54051},"elbowImage":{"x":0.222977,"y":1.493349},"headScreen":0.869794,"borderY":0.50224,"elbow":65.930817,"projectedElbow":46.183133,"reach":0.817692,"screenSpan":0.233614,"rearmQuality":false,"segments":{"upper":0.697321,"fore":0.797468,"confidence":0.996056},"rawWrist":{"x":0.687382,"y":0.50224},"rawShoulder":{"x":0.949391,"y":0.375969}},"right":{"metric":{"x":0.454321,"y":0.29926,"z":-0.758205},"image":{"x":-0.766382,"y":0.442953},"elbowImage":{"x":0.004456,"y":1.392041},"headScreen":1.330399,"borderY":0.601759,"elbow":84.085347,"projectedElbow":38.899672,"reach":0.933188,"screenSpan":0.233614,"rearmQuality":false,"segments":{"upper":0.683628,"fore":0.70955,"confidence":0.973519},"rawWrist":{"x":0.571316,"y":0.601759},"rawShoulder":{"x":0.750354,"y":0.498279}}}},
 {"at":1116.7,"sourceAt":3133,"arms":{"left":{"metric":{"x":-0.365846,"y":0.298336,"z":-0.876689},"image":{"x":-1.806482,"y":0.617355},"elbowImage":{"x":-0.291447,"y":1.286823},"headScreen":1.073923,"borderY":0.508448,"elbow":94.466042,"projectedElbow":78.921574,"reach":0.995706,"screenSpan":0.207849,"rearmQuality":false,"segments":{"upper":0.542104,"fore":0.79405,"confidence":0.996181},"rawWrist":{"x":0.563788,"y":0.508448},"rawShoulder":{"x":0.939263,"y":0.380131}},"right":{"metric":{"x":0.190769,"y":0.283545,"z":-0.685612},"image":{"x":-0.952838,"y":0.507698},"elbowImage":{"x":0.090539,"y":1.271471},"headScreen":1.503023,"borderY":0.60607,"elbow":84.052206,"projectedElbow":49.722068,"reach":0.766064,"screenSpan":0.207849,"rearmQuality":false,"segments":{"upper":0.520005,"fore":0.618997,"confidence":0.962796},"rawWrist":{"x":0.571802,"y":0.60607},"rawShoulder":{"x":0.769848,"y":0.500546}}}},
 {"at":1166.7,"sourceAt":3167,"arms":{"left":{"metric":{"x":-0.379942,"y":0.291633,"z":-1.430951},"image":{"x":-3.778004,"y":0.865965},"elbowImage":{"x":-1.712099,"y":0.857493},"headScreen":2.535876,"borderY":0.52079,"elbow":148.109969,"projectedElbow":153.631271,"reach":1.508982,"screenSpan":0.159077,"rearmQuality":false,"segments":{"upper":0.761961,"fore":0.807347,"confidence":0.989683},"rawWrist":{"x":0.330997,"y":0.52079},"rawShoulder":{"x":0.93199,"y":0.383035}},"right":{"metric":{"x":-0.264513,"y":0.320661,"z":-0.751691},"image":{"x":-1.65244,"y":0.673144},"elbowImage":{"x":-0.750996,"y":0.729174},"headScreen":1.987796,"borderY":0.602915,"elbow":133.525924,"projectedElbow":132.288001,"reach":0.85897,"screenSpan":0.159077,"rearmQuality":false,"segments":{"upper":0.596339,"fore":0.33152,"confidence":0.915584},"rawWrist":{"x":0.556955,"y":0.602915},"rawShoulder":{"x":0.81982,"y":0.495833}}}},
]},
 ];
export function runPhase57RepeatProof(assert:(condition:unknown,message:string)=>void){
 let seed=57570;const noise=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296-.5);
 for(const fixture of cases)for(let i=0;i<1000;i++){
  const {hit,frames,id}=structuredClone(fixture),s=i%2?'left':'right',o=s==='left'?'right':'left';
  const mirror=(a:A)=>{a.metric.x*=-1;a.image.x*=-1;a.elbowImage.x*=-1;if(a.rawWrist)a.rawWrist.x=1.8-a.rawWrist.x;if(a.rawShoulder)a.rawShoulder.x=1.8-a.rawShoulder.x;};
  if(s==='right'){mirror(hit);for(const f of frames){[f.arms.right,f.arms.left]=[f.arms.left,f.arms.right];mirror(f.arms.right!);mirror(f.arms.left!);}}
  for(const f of frames){f.at+=noise()*.01;for(const a of Object.values(f.arms)){if(!a)continue;a.elbow+=noise()*.01;a.projectedElbow+=noise()*.01;a.reach+=noise()*.00001;}}
  assert(fastCloseRepeatProof(hit,1000,3000,frames,s),'observed paired pulse '+id);
  for(let j=0;j<10;j++){
   const f=structuredClone(frames),h=structuredClone(hit),end=f.at(-1)!.arms[s]!,rest=f[f.length-(id===0?2:3)].arms[s]!;
   if(j===0)delete f[1].arms[s];
   if(j===1)delete f[0].arms[o];
   if(j===2)f[1].sourceInvalid=true;
   if(j===3)f[1].sourceAt=f[0].sourceAt;
   if(j===4)end.elbow=130;
   if(j===5)end.metric.z=rest.metric.z-.45;
   if(j===6)end.reach=rest.reach+.30;
   if(j===7){if(id===0)end.rawWrist={...rest.rawWrist!};else f[0].arms[s]!.reach=1.09;}
   if(j===8){if(id===0)end.rawShoulder={x:rest.rawShoulder!.x+.10,y:end.rawShoulder!.y};else f[1].arms[s]!.reach=.94;}
   if(j===9)f[f.length-1].sourceAt=f[f.length-2].sourceAt!+100;
   assert(!fastCloseRepeatProof(h,1000,3000,f,s),'unsafe paired pulse '+id+' '+j);
  }
 }
 console.log('Phase57 complete return and measured late-gap pulse: 2000 geometry perturbations, 20000 counterexamples.');
}

import {plantedPivotJumpVeto} from "../src/games/fat-fighter/BodyLegs";
type J=Parameters<typeof plantedPivotJumpVeto>[0];
const pivots:{scale:number;frames:J[]}[]=[
{"scale":0.169987,"frames":[{"at":1350,"hip":0.503486,"feet":[0.724004,0.684407],"spread":1.624111,"knees":[124.475679,134.285536],"legReach":1.855762,"sourceAt":420,"sourceInvalid":false,"contacts":[{"toe":{"x":0.404379,"y":0.748568},"heel":{"x":0.469821,"y":0.739904}},{"toe":{"x":0.484956,"y":0.707881},"heel":{"x":0.538346,"y":0.6942}}]},{"at":1400,"hip":0.491303,"feet":[0.713886,0.694971],"spread":1.518268,"knees":[116.719415,150.887365],"legReach":1.910295,"sourceAt":460,"sourceInvalid":false,"contacts":[{"toe":{"x":0.410444,"y":0.741623},"heel":{"x":0.470982,"y":0.7266}},{"toe":{"x":0.464993,"y":0.730563},"heel":{"x":0.524182,"y":0.707353}}]},{"at":1516.6,"hip":0.469741,"feet":[0.679354,0.675977],"spread":1.278606,"knees":[124.707397,140.443594],"legReach":2.147481,"sourceAt":580,"sourceInvalid":false,"contacts":[{"toe":{"x":0.40977,"y":0.72719},"heel":{"x":0.464544,"y":0.691466}},{"toe":{"x":0.426066,"y":0.718608},"heel":{"x":0.473061,"y":0.694493}}]}]},
{"scale":0.168851,"frames":[{"at":1349.9,"hip":0.509775,"feet":[0.710142,0.653306],"spread":1.964097,"knees":[111.22785,144.98781],"legReach":1.790655,"sourceAt":410,"sourceInvalid":false,"contacts":[{"toe":{"x":0.501679,"y":0.733467},"heel":{"x":0.565083,"y":0.722026}},{"toe":{"x":0.78673,"y":0.680873},"heel":{"x":0.809125,"y":0.664105}}]},{"at":1416.5,"hip":0.493836,"feet":[0.699251,0.686936],"spread":1.392248,"knees":[115.857715,154.703162],"legReach":1.972878,"sourceAt":450,"sourceInvalid":false,"contacts":[{"toe":{"x":0.49748,"y":0.727493},"heel":{"x":0.562391,"y":0.718273}},{"toe":{"x":0.51467,"y":0.715315},"heel":{"x":0.570126,"y":0.706696}}]},{"at":1533.3,"hip":0.463555,"feet":[0.675023,0.661364],"spread":0.561627,"knees":[122.977951,130.752751],"legReach":1.964695,"sourceAt":570,"sourceInvalid":false,"contacts":[{"toe":{"x":0.530094,"y":0.720455},"heel":{"x":0.562873,"y":0.68237}},{"toe":{"x":0.521782,"y":0.711199},"heel":{"x":0.560239,"y":0.669862}}]}]},
 ];
export function runPhase57ToePivot(assert:(condition:unknown,message:string)=>void){
 let seed=57103;const noise=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296-.5);
 for(const fixture of pivots)for(let i=0;i<1000;i++){
  const {scale,frames}=structuredClone(fixture),[a,b,c]=frames;
  for(const f of frames)for(const foot of f.contacts!)for(const z of [foot.toe,foot.heel]){
   if(i%2)z.x=1-z.x;z.x+=noise()*.00015;z.y+=noise()*.00015;
  }
  assert(plantedPivotJumpVeto(c,[a,b],scale),'observed toe pivot '+i);
  for(let j=0;j<9;j++){
   const [p,m,e]=structuredClone(frames);
   if(j===0)delete e.contacts;
   if(j===1)delete m.contacts;
   if(j===2)for(const x of e.contacts!){x.toe.y-=.04;x.heel.y-=.04;}
   if(j===3)for(const x of e.contacts!)x.heel.y+=.035;
   if(j===4){delete p.sourceAt;delete m.sourceAt;delete e.sourceAt;}
   if(j===5)e.spread=p.spread;
   if(j===6)e.sourceAt=p.sourceAt!+200;
   if(j===7)m.sourceInvalid=true;
   if(j===8){e.contacts![0].toe.x-=.20;e.contacts![1].toe.x+=.20;}
   assert(!plantedPivotJumpVeto(e,[p,m],scale),'unsafe toe pivot '+j);
  }
 }
 console.log('Phase57 toe support with heel pivot: 2000 observed-geometry perturbations, 18000 counterexamples.');
}
